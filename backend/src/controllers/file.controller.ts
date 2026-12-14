// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import type { Request, Response } from 'express';
import { pool } from '../db/postgres.js';
import { randomUUID } from 'node:crypto';
import { getStorage, uploadObject } from '../utils/objectStorage.js';
import { config } from '../config/index.js';
import { z } from 'zod';
import { matchesImageType } from '../utils/image-type.js';

const UPLOAD_PURPOSES = [
  'product_image',
  'registration_document',
  'payment_qr',
  'payment_proof',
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
   * backend writes them to object storage, so no presigned URL (or CORS setup) is needed.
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

    if (!matchesImageType(req.body, contentType)) {
      throw Object.assign(new Error('The file is not a valid image of that type'), {
        statusCode: 415,
        isOperational: true,
        code: 'unsupported_media_type',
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

  /** Serve a product image from object storage through the API (public, no token in <img>). */
  async getPublicProductImage(req: Request, res: Response) {
    // By image id, or by product id for that product's main image.
    const { imageId, productId } = z.object({ imageId: z.string().uuid().optional(), productId: z.string().uuid().optional() }).parse(req.params);
    const result = await pool.query(
      `SELECT pi.object_name, f.content_type
       FROM product_images pi
       LEFT JOIN files f ON f.object_name = pi.object_name
       WHERE ${productId ? 'pi.product_id' : 'pi.id'} = $1
       ORDER BY pi.is_primary DESC, pi.sort_order
       LIMIT 1`,
      [productId ?? imageId],
    );
    const row = result.rows[0];
    if (!row?.object_name) {
      throw Object.assign(new Error('Image not found'), { statusCode: 404, isOperational: true });
    }

    const stream = await getStorage().getObject(config.OBJECT_STORAGE_BUCKET, row.object_name as string);
    res.setHeader('Content-Type', (row.content_type as string | undefined) ?? 'image/jpeg');
    res.setHeader('Cache-Control', 'public, max-age=300');
    stream.on('error', () => {
      if (!res.headersSent) res.status(404).end();
    });
    stream.pipe(res);
  },


};
