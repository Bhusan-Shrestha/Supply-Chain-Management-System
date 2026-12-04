// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-explicit-any @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import { pool } from '../db/postgres.js';
import { camelizeKeys, camelizeRows } from '../utils/camel.js';
import { Client as MinioClient } from 'minio';
import { config } from '../config/index.js';

let minioClient: MinioClient | null = null;

export function getMinioClient(): MinioClient {
  if (!minioClient) {
    minioClient = new MinioClient({
      endPoint: config.MINIO_ENDPOINT.split(':')[0]!,
      port: parseInt(config.MINIO_ENDPOINT.split(':')[1] ?? '9000', 10),
      useSSL: config.MINIO_USE_SSL,
      accessKey: config.MINIO_ROOT_USER,
      secretKey: config.MINIO_ROOT_PASSWORD,
    });
  }
  return minioClient;
}

export const fileModel = {
  /** Prepare a file upload: create metadata record and return MinIO presigned upload URL. */
  async prepareUpload(id: string, orgId: string | null, filename: string, contentType: string, purpose: string) {
    // Validate content type
    const allowedTypes = [
      'image/jpeg', 'image/png', 'image/webp',
      'application/pdf',
      'text/csv', 'text/plain',
    ];
    if (!allowedTypes.includes(contentType)) {
      throw Object.assign(new Error(`Unsupported content type: ${contentType}`), {
        statusCode: 400, isOperational: true, code: 'unsupported_content_type',
      });
    }

    const objectName = `uploads/${orgId}/${id}/${encodeURIComponent(filename)}`;

    // Create metadata record in PostgreSQL
    await pool.query(
      `INSERT INTO files (id, organization_id, filename, content_type, status, object_name, purpose, created_at)
       VALUES ($1, $2, $3, $4, 'pending', $5, $6, NOW())`,
      [id, orgId, filename, contentType, objectName, purpose],
    );

    // Generate presigned PUT URL for MinIO (valid 1 hour)
    const uploadUrl = await getMinioClient().presignedPutObject(config.MINIO_BUCKET, objectName, 3600);

    return {
      id,
      filename,
      contentType,
      status: 'pending',
      uploadUrl,
      objectName,
      purpose,
    };
  },

  /** Verify file upload: mark as verified in metadata. */
  async verifyUpload(id: string, orgId: string | null) {
    await pool.query(`UPDATE files SET status = 'verified' WHERE id = $1 AND organization_id = $2`, [id, orgId]);
    return { id, verified: true };
  },

  /** Get file metadata. */
  async getFile(id: string, orgId: string | null) {
    const result = await pool.query(`SELECT * FROM files WHERE id = $1 AND organization_id = $2`, [id, orgId]);
    return result.rows.length ? camelizeKeys(result.rows[0]) : null;
  },

  /** Get presigned download URL. */
  async getDownloadUrl(id: string, orgId: string | null) {
    const file = await this.getFile(id, orgId);
    if (!file) throw Object.assign(new Error('File not found'), { statusCode: 404, isOperational: true });
    const downloadUrl = await getMinioClient().presignedGetObject(config.MINIO_BUCKET, (file).objectName, 3600);
    return { id, downloadUrl, expiresAt: new Date(Date.now() + 3600000).toISOString() };
  },

  /** List files for an organization. */
  async listFiles(orgId: string | null) {
    const result = await pool.query(`SELECT * FROM files WHERE organization_id = $1 ORDER BY created_at DESC`, [orgId]);
    return camelizeRows(result.rows);
  },

  /** Delete a file and its metadata record (also removes the MinIO object). */
  async deleteFile(id: string, orgId: string | null) {
    const file = await this.getFile(id, orgId);
    if (!file) throw Object.assign(new Error('File not found'), { statusCode: 404, isOperational: true });
    try {
      await getMinioClient().removeObject(config.MINIO_BUCKET, (file).objectName);
    } catch {
      // Object may already be missing; proceed to delete metadata
    }
    await pool.query(`DELETE FROM files WHERE id = $1 AND organization_id = $2`, [id, orgId]);
    return { id, deleted: true };
  },

  /** Upload file content: read raw body and store in MinIO. */
  async uploadFile(id: string, orgId: string | null, req: any) {
    const file = await this.getFile(id, orgId);
    if (!file) throw Object.assign(new Error('File not found'), { statusCode: 404, isOperational: true });
    if (file.status !== 'verified') throw Object.assign(new Error('File not verified'), { statusCode: 400, isOperational: true });

    const chunks: Buffer[] = [];
    for await (const chunk of req) {
      chunks.push(Buffer.from(chunk));
    }
    const content = Buffer.concat(chunks);

    const objectName = `uploads/${orgId}/${id}/${encodeURIComponent(file.filename)}`;
    await getMinioClient().putObject(config.MINIO_BUCKET, objectName, content, content.length, {
      'Content-Type': file.contentType,
    });

    await pool.query(`UPDATE files SET status = 'uploaded', updated_at = NOW() WHERE id = $1`, [id]);
    return { id, uploaded: true };
  },
};

