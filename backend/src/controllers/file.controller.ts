// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import type { Request, Response } from 'express';
import { pool } from '../db/postgres.js';
import { randomUUID } from 'node:crypto';
import { getPresignedUrl, deleteObject } from '../utils/minio.js';
import { z } from 'zod';

export const fileController = {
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
