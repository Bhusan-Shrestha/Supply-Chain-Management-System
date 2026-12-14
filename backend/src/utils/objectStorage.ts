// eslint-disable-file @typescript-eslint/no-unsafe-member-access @typescript-eslint/no-unsafe-assignment @typescript-eslint/no-unsafe-argument @typescript-eslint/no-unsafe-return @typescript-eslint/no-unsafe-call

// `minio` is only the S3 client library: it talks to any S3-compatible storage.
import { Client as StorageClient } from 'minio';
import { config } from '../config/index.js';

let storageClient: StorageClient | null = null;
let bucketInitialized = false;

export function getStorage(): StorageClient {
  if (!storageClient) {
    storageClient = new StorageClient({
      endPoint: config.OBJECT_STORAGE_ENDPOINT,
      port: config.OBJECT_STORAGE_PORT,
      useSSL: config.OBJECT_STORAGE_USE_SSL,
      region: config.OBJECT_STORAGE_REGION,
      accessKey: config.OBJECT_STORAGE_ACCESS_KEY,
      secretKey: config.OBJECT_STORAGE_SECRET_KEY,
    });
  }
  return storageClient;
}

export async function ensureBucket(): Promise<void> {
  if (bucketInitialized) return;
  const client = getStorage();
  const exists = await client.bucketExists(config.OBJECT_STORAGE_BUCKET);
  if (!exists) {
    await client.makeBucket(config.OBJECT_STORAGE_BUCKET, config.OBJECT_STORAGE_REGION);
  }
  bucketInitialized = true;
}

export async function uploadObject(
  objectName: string,
  file: Buffer,
  contentType: string,
): Promise<string> {
  const client = getStorage();
  await ensureBucket();
  await client.putObject(config.OBJECT_STORAGE_BUCKET, objectName, file, file.length, {
    'Content-Type': contentType,
  });
  return objectName;
}

export async function deleteObject(objectName: string): Promise<void> {
  const client = getStorage();
  await client.removeObject(config.OBJECT_STORAGE_BUCKET, objectName);
}
