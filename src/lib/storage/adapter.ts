import { AppError } from '@/lib/errors';

const SAFE_KEY_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9/_\-.]{0,510}$/;

export function assertSafeStorageKey(key: string): string {
  const trimmed = key.trim();
  if (
    !SAFE_KEY_PATTERN.test(trimmed) ||
    trimmed.includes('..') ||
    trimmed.includes('//')
  ) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Clé de stockage invalide.');
  }
  return trimmed;
}

export function getContentTypeFromKey(key: string): string {
  const lower = key.toLowerCase();
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.avif')) return 'image/avif';
  if (lower.endsWith('.json')) return 'application/json';
  return 'application/octet-stream';
}

export interface PutObjectInput {
  key: string;
  body: Buffer;
  contentType: string;
  cacheControl?: string;
}

export interface StoredObject {
  body: Buffer;
  contentType: string;
}

export interface StorageAdapter {
  putObject(input: PutObjectInput): Promise<void>;
  getObject(key: string): Promise<StoredObject | null>;
  exists(key: string): Promise<boolean>;
  deleteObject(key: string): Promise<void>;
  deletePrefix(prefix: string): Promise<void>;
  getMediaUrl(key: string): string;
}

