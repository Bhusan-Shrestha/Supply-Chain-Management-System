// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import type { Request, Response } from 'express';
import { pool } from '../db/postgres.js';
import { randomUUID } from 'node:crypto';
import { getPresignedUrl, deleteObject, getMinio, uploadObject } from '../utils/minio.js';
import { config } from '../config/index.js';
import { z } from 'zod';

const UPLOAD_PURPOSES = [
  'product_image',
  'registration_document',
  'payment_qr',
  'payment_proof',
  'chat_attachment',
  'delivery_photo',
  'return_photo',
] as const;

const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);

function safeExtension(contentType: string) {
  switch (contentType) {
    case 'image/png':
      return 'png';
    case 'image/webp':
      return 'webp';
    case 'image/gif':
      return 'gif';
    default:
      return 'jpg';
  }
}

export const fileController = {
  /**
   * Upload a small file in one request. The browser posts the raw bytes and the
   * backend writes them to MinIO, so no presigned URL (or CORS setup) is needed.
   */
  async uploadDirect(req: Request, res: Response) {
    const { filename, purpose } = z.object({
      filename: z.string().min(1).max(255),
      purpose: z.enum(UPLOAD_PURPOSES),
    }).parse(req.query);

    const contentType = (req.headers['content-type'] ?? '').split(';')[0]?.trim() ?? '';
    if (!IMAGE_TYPES.has(contentType)) {
      throw Object.assign(new Error('Only JPEG, PNG, WebP and GIF images are allowed'), {
        statusCode: 415,
        isOperational: true,
        code: 'unsupported_media_type',
      });
    }
    if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
      throw Object.assign(new Error('The uploaded file is empty'), {
        statusCode: 400,
        isOperational: true,
        code: 'empty_file',
      });
    }
    if (req.body.length > 5 * 1024 * 1024) {
      throw Object.assign(new Error('Images must be 5 MB or smaller'), {
        statusCode: 413,
        isOperational: true,
        code: 'file_too_large',
      });
    }

    const orgId = req.user?.organizationId ?? null;
    const id = randomUUID();
    const cleanName = `${id}.${safeExtension(contentType)}`;
    const objectName = `${purpose}/${orgId ?? 'public'}/${id}/${cleanName}`;

    await uploadObject(objectName, req.body, contentType);
    await pool.query(
      `INSERT INTO files (id, organization_id, filename, content_type, status, object_name, purpose, created_at)
       VALUES ($1, $2, $3, $4, 'uploaded', $5, $6, NOW())`,
      [id, orgId, filename, contentType, objectName, purpose],
    );

    res.status(201).json({ id, objectName, contentType, size: req.body.length });
  },

  /** Serve a product image from MinIO through the API (public, no token in <img>). */
  async getPublicProductImage(req: Request, res: Response) {
    const { imageId } = z.object({ imageId: z.string().uuid() }).parse(req.params);
    const result = await pool.query(
      `SELECT pi.object_name, f.content_type
       FROM product_images pi
       LEFT JOIN files f ON f.object_name = pi.object_name
       WHERE pi.id = $1
       LIMIT 1`,
      [imageId],
    );
    const row = result.rows[0];
    if (!row?.object_name) {
      throw Object.assign(new Error('Image not found'), { statusCode: 404, isOperational: true });
    }

    const stream = await getMinio().getObject(config.MINIO_BUCKET, row.object_name as string);
    res.setHeader('Content-Type', (row.content_type as string | undefined) ?? 'image/jpeg');
    res.setHeader('Cache-Control', 'public, max-age=300');
    stream.on('error', () => {
      if (!res.headersSent) res.status(404).end();
    });
    stream.pipe(res);
  },

  /** Prepare a file upload: returns presigned URL for client to PUT directly to MinIO. */
  async prepareUpload(req: Request, res: Response) {
    const { filename, contentType, purpose } = z.object({
      filename: z.string().min(1).max(255),
      contentType: z.string().min(1).max(100),
      purpose: z.enum(['product_image', 'registration_document', 'payment_qr',
        'payment_proof', 'chat_attachment', 'delivery_photo', 'return_photo']),
    }).parse(req.body);

    const orgId = req.user?.organizationId ?? null;
    const id = randomUUID();
    const objectName = `${purpose}/${orgId ?? 'public'}/${id}/${filename}`;

    await pool.query(
      `INSERT INTO files (id, organization_id, filename, content_type, status, object_name, purpose, created_at)
       VALUES ($1, $2, $3, $4, 'pending', $5, $6, NOW())`,
      [id, orgId, filename, contentType, objectName, purpose],
    );

    const uploadUrl = await getPresignedUrl(objectName, 3600);

    res.status(201).json({
      id,
      objectName,
      uploadUrl,
      expiresIn: 3600,
      method: 'PUT',
    });
  },

  /** Confirm upload completion and mark file as verified. */
  async confirmUpload(req: Request, res: Response) {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const orgId = req.user?.organizationId ?? null;

    await pool.query(
      `UPDATE files SET status = 'uploaded' WHERE id = $1 AND organization_id IS NOT DISTINCT FROM $2`,
      [id, orgId],
    );

    res.json({ id, status: 'uploaded' });
  },

  /** Get a file's download URL (presigned). */
  async getFileUrl(req: Request, res: Response) {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const orgId = req.user?.organizationId ?? null;

    const result = await pool.query(
      `SELECT object_name FROM files WHERE id = $1 AND organization_id IS NOT DISTINCT FROM $2`,
      [id, orgId],
    );
    if (result.rows.length === 0) {
      throw Object.assign(new Error('File not found'), { statusCode: 404, isOperational: true });
    }

    const url = await getPresignedUrl(result.rows[0].object_name, 3600);
    res.json({ id, downloadUrl: url });
  },

  /** Delete a file. */
  async deleteFile(req: Request, res: Response) {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const orgId = req.user?.organizationId ?? null;

    const result = await pool.query(
      `SELECT object_name FROM files WHERE id = $1 AND organization_id IS NOT DISTINCT FROM $2`,
      [id, orgId],
    );
    if (result.rows.length === 0) {
      throw Object.assign(new Error('File not found'), { statusCode: 404, isOperational: true });
    }

    await deleteObject(result.rows[0].object_name);
    await pool.query(`DELETE FROM files WHERE id = $1`, [id]);

    res.json({ id, status: 'deleted' });
  },
};
