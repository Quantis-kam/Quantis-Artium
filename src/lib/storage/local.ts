import fs from 'node:fs/promises';
import path from 'node:path';
import { AppError } from '@/lib/errors';
import {
  assertSafeStorageKey,
  getContentTypeFromKey,
  type PutObjectInput,
  type StorageAdapter,
  type StoredObject,
} from './adapter';

export class LocalStorageAdapter implements StorageAdapter {
  private readonly rootDir: string;

  constructor(baseDir: string) {
    this.rootDir = path.resolve(baseDir);
  }

  private resolveSafePath(key: string): string {
    const safeKey = assertSafeStorageKey(key);
    const targetPath = path.resolve(this.rootDir, safeKey);
    if (
      targetPath !== this.rootDir &&
      !targetPath.startsWith(`${this.rootDir}${path.sep}`)
    ) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Chemin de stockage refusé.');
    }
    return targetPath;
  }

  async putObject(input: PutObjectInput): Promise<void> {
    const targetPath = this.resolveSafePath(input.key);
    await fs.mkdir(path.dirname(targetPath), { recursive: true });
    await fs.writeFile(targetPath, input.body);
  }

  async getObject(key: string): Promise<StoredObject | null> {
    const targetPath = this.resolveSafePath(key);
    try {
      const body = await fs.readFile(targetPath);
      return {
        body,
        contentType: getContentTypeFromKey(key),
      };
    } catch (error) {
      if (
        error &&
        typeof error === 'object' &&
        'code' in error &&
        error.code === 'ENOENT'
      ) {
        return null;
      }
      throw error;
    }
  }

  async exists(key: string): Promise<boolean> {
    const targetPath = this.resolveSafePath(key);
    try {
      await fs.access(targetPath);
      return true;
    } catch {
      return false;
    }
  }

  async deleteObject(key: string): Promise<void> {
    const targetPath = this.resolveSafePath(key);
    await fs.rm(targetPath, { force: true });
  }

  async deletePrefix(prefix: string): Promise<void> {
    const targetPath = this.resolveSafePath(prefix);
    await fs.rm(targetPath, { recursive: true, force: true });
  }

  getMediaUrl(key: string): string {
    const safeKey = assertSafeStorageKey(key);
    const cdnBase = process.env.STORAGE_CDN_URL?.replace(/\/+$/, '');
    if (cdnBase) {
      return `${cdnBase}/${safeKey}`;
    }
    return `/api/media/${safeKey}`;
  }
}

