// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

import { Client as MinioClient } from 'minio';
import { config } from '../config/index.js';

let minioClient: MinioClient | null = null;
let bucketInitialized = false;

export function getMinio(): MinioClient {
  if (!minioClient) {
    minioClient = new MinioClient({
      endPoint: config.MINIO_ENDPOINT,
      port: config.MINIO_PORT,
      useSSL: config.MINIO_USE_SSL,
      accessKey: config.MINIO_ROOT_USER,
      secretKey: config.MINIO_ROOT_PASSWORD,
    });
  }
  return minioClient;
}

export async function ensureBucket(): Promise<void> {
  if (bucketInitialized) return;
  const client = getMinio();
  const exists = await client.bucketExists(config.MINIO_BUCKET);
  if (!exists) {
    await client.makeBucket(config.MINIO_BUCKET, 'us-east-1');
    await client.setBucketPolicy(config.MINIO_BUCKET, JSON.stringify({
      Version: '2012-10-17',
      Statement: [
        {
          Sid: 'PublicRead',
          Effect: 'Allow',
          Principal: '*',
          Action: ['s3:GetObject'],
          Resource: [`arn:aws:s3:::${config.MINIO_BUCKET}/*`],
        },
      ],
    }));
  }
  bucketInitialized = true;
}

export async function getPresignedUrl(objectName: string, expiresInSeconds = 3600): Promise<string> {
  const client = getMinio();
  return client.presignedGetObject(config.MINIO_BUCKET, objectName, expiresInSeconds);
}

export async function uploadObject(
  objectName: string,
  file: Buffer,
  contentType: string,
): Promise<string> {
  const client = getMinio();
  await ensureBucket();
  await client.putObject(config.MINIO_BUCKET, objectName, file, file.length, {
    'Content-Type': contentType,
  });
  return objectName;
}

export async function deleteObject(objectName: string): Promise<void> {
  const client = getMinio();
  await client.removeObject(config.MINIO_BUCKET, objectName);
}
