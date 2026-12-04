import path from 'node:path';
import { loadLocalEnvOnce } from '@/db/env';
import type { StorageAdapter } from './adapter';
import { VercelBlobStorageAdapter } from './blob';
import { LocalStorageAdapter } from './local';
import { S3StorageAdapter } from './s3';

export * from './adapter';
export {
  VercelBlobStorageAdapter,
  type VercelBlobStorageConfig,
} from './blob';
export { LocalStorageAdapter } from './local';
export { S3StorageAdapter, signS3Request, type S3StorageConfig } from './s3';

let cachedAdapter: StorageAdapter | undefined;

function requireStorageEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(
      `Variable d'environnement manquante pour le stockage S3/R2 : ${name}`
    );
  }
  return value;
}

export function getStorageAdapter(): StorageAdapter {
  if (cachedAdapter) {
    return cachedAdapter;
  }

  loadLocalEnvOnce();
  const explicitDriver = process.env.STORAGE_DRIVER?.trim().toLowerCase();
  const hasVercelBlobEnv = Boolean(
    process.env.BLOB_READ_WRITE_TOKEN?.trim() ||
      process.env.BLOB_STORE_ID?.trim()
  );
  const driver =
    explicitDriver || (process.env.VERCEL && hasVercelBlobEnv ? 'vercel-blob' : 'local');

  if (driver === 'local') {
    if (process.env.VERCEL) {
      throw new Error(
        'STORAGE_DRIVER="local" est impossible sur Vercel (disque en lecture seule) : configurez "vercel-blob", "r2" ou "s3".'
      );
    }
    const baseDir = process.env.STORAGE_LOCAL_DIR ?? './storage';
    cachedAdapter = new LocalStorageAdapter(
      path.resolve(process.cwd(), baseDir)
    );
    return cachedAdapter;
  }

  if (driver === 'vercel-blob' || driver === 'blob') {
    const token = process.env.BLOB_READ_WRITE_TOKEN?.trim();
    const storeId = process.env.BLOB_STORE_ID?.trim();
    if (!token && !storeId) {
      throw new Error(
        'Variable d\'environnement manquante pour Vercel Blob : BLOB_READ_WRITE_TOKEN (ou BLOB_STORE_ID).'
      );
    }
    const rawAccess = process.env.STORAGE_BLOB_ACCESS?.trim().toLowerCase();
    const access = rawAccess === 'public' ? 'public' : 'private';
    cachedAdapter = new VercelBlobStorageAdapter({ access, token });
    return cachedAdapter;
  }

  if (driver === 's3' || driver === 'r2') {
    const defaultRegion = driver === 'r2' ? 'auto' : 'us-east-1';
    cachedAdapter = new S3StorageAdapter({
      endpoint: requireStorageEnv('STORAGE_S3_ENDPOINT'),
      region: process.env.STORAGE_S3_REGION?.trim() || defaultRegion,
      bucket: requireStorageEnv('STORAGE_S3_BUCKET'),
      accessKeyId: requireStorageEnv('STORAGE_S3_ACCESS_KEY_ID'),
      secretAccessKey: requireStorageEnv('STORAGE_S3_SECRET_ACCESS_KEY'),
      forcePathStyle: process.env.STORAGE_S3_FORCE_PATH_STYLE !== 'false',
      cdnBaseUrl: process.env.STORAGE_CDN_URL?.trim() || undefined,
    });
    return cachedAdapter;
  }

  throw new Error(`Pilote de stockage non pris en charge : ${driver}`);
}

export function resetStorageAdapterCache(): void {
  cachedAdapter = undefined;
}
