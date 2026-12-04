import {
  BlobNotFoundError,
  del,
  get,
  head,
  list,
  put,
} from '@vercel/blob';
import {
  assertSafeStorageKey,
  getContentTypeFromKey,
  type PutObjectInput,
  type StorageAdapter,
  type StoredObject,
} from './adapter';

export interface VercelBlobClient {
  put: typeof put;
  get: typeof get;
  head: typeof head;
  del: typeof del;
  list: typeof list;
}

export interface VercelBlobStorageConfig {
  access?: 'private' | 'public';
  token?: string;
  client?: VercelBlobClient;
}

function isNotFoundError(error: unknown): boolean {
  if (error instanceof BlobNotFoundError) {
    return true;
  }
  if (error && typeof error === 'object') {
    const name = 'name' in error ? String(error.name) : '';
    const message = 'message' in error ? String(error.message) : '';
    if (
      name === 'BlobNotFoundError' ||
      message.toLowerCase().includes('not found') ||
      message.includes('404')
    ) {
      return true;
    }
  }
  return false;
}

async function streamToBuffer(
  stream: ReadableStream<Uint8Array>
): Promise<Buffer> {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      if (value) {
        chunks.push(value);
      }
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks);
}

/**
 * Adaptateur Vercel Blob (privé par défaut).
 * Tous les médias restent servis via `/api/media/*` (ou routes 3D / preuve
 * livraison) afin de préserver le contrôle RBAC et l'isolation des brouillons.
 */
export class VercelBlobStorageAdapter implements StorageAdapter {
  private readonly access: 'private' | 'public';
  private readonly token: string | undefined;
  private readonly client: VercelBlobClient;

  constructor(config: VercelBlobStorageConfig = {}) {
    this.access = config.access ?? 'private';
    this.token = config.token?.trim() || undefined;
    this.client = config.client ?? { put, get, head, del, list };
  }

  private authOptions(): { token?: string } {
    return this.token ? { token: this.token } : {};
  }

  async putObject(input: PutObjectInput): Promise<void> {
    const safeKey = assertSafeStorageKey(input.key);
    await this.client.put(safeKey, input.body, {
      access: this.access,
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType: input.contentType || getContentTypeFromKey(safeKey),
      ...this.authOptions(),
    });
  }

  async getObject(key: string): Promise<StoredObject | null> {
    const safeKey = assertSafeStorageKey(key);
    try {
      const result = await this.client.get(safeKey, {
        access: this.access,
        ...this.authOptions(),
      });
      if (!result || result.statusCode !== 200 || !result.stream) {
        return null;
      }
      const body = await streamToBuffer(result.stream);
      return {
        body,
        contentType:
          result.blob.contentType || getContentTypeFromKey(safeKey),
      };
    } catch (error) {
      if (isNotFoundError(error)) {
        return null;
      }
      throw error;
    }
  }

  async exists(key: string): Promise<boolean> {
    const safeKey = assertSafeStorageKey(key);
    try {
      await this.client.head(safeKey, this.authOptions());
      return true;
    } catch (error) {
      if (isNotFoundError(error)) {
        return false;
      }
      throw error;
    }
  }

  async deleteObject(key: string): Promise<void> {
    const safeKey = assertSafeStorageKey(key);
    try {
      await this.client.del(safeKey, this.authOptions());
    } catch (error) {
      if (isNotFoundError(error)) {
        return;
      }
      throw error;
    }
  }

  async deletePrefix(prefix: string): Promise<void> {
    const clean = prefix.replace(/^\/+/, '');
    if (clean.length === 0 || clean.includes('..')) {
      return;
    }

    let cursor: string | undefined;
    do {
      const page = await this.client.list({
        prefix: clean,
        limit: 1000,
        cursor,
        ...this.authOptions(),
      });
      if (page.blobs.length > 0) {
        const urls = page.blobs.map((b) => b.url || b.pathname);
        await this.client.del(urls, this.authOptions());
      }
      cursor = page.hasMore ? page.cursor : undefined;
    } while (cursor);
  }

  getMediaUrl(key: string): string {
    const safeKey = assertSafeStorageKey(key);
    return `/api/media/${safeKey}`;
  }
}
