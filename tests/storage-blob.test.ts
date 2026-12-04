import { BlobNotFoundError } from '@vercel/blob';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  getStorageAdapter,
  resetStorageAdapterCache,
  VercelBlobStorageAdapter,
} from '@/lib/storage';
import type { VercelBlobClient } from '@/lib/storage/blob';

function makeStream(content: string): ReadableStream<Uint8Array> {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new TextEncoder().encode(content));
      controller.close();
    },
  });
}

describe('Adaptateur stockage cloud Vercel Blob (privé multi-tenant)', () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    resetStorageAdapterCache();
    process.env = { ...originalEnv };
    vi.restoreAllMocks();
  });

  it('supporte putObject, getObject (200/404), exists (head), deleteObject et deletePrefix paginé', async () => {
    const putMock = vi.fn().mockResolvedValue({
      url: 'https://blob.vercel-storage.com/est1/tours/t1/full.webp',
      pathname: 'est1/tours/t1/full.webp',
    });
    const getMock = vi.fn(async (key: string) => {
      if (key === 'missing.webp') {
        return null;
      }
      return {
        statusCode: 200 as const,
        stream: makeStream('panorama-bytes'),
        headers: new Headers(),
        blob: {
          url: `https://blob.vercel-storage.com/${key}`,
          downloadUrl: `https://blob.vercel-storage.com/${key}`,
          pathname: key,
          contentType: 'image/webp',
          contentDisposition: 'inline',
          cacheControl: 'private',
          uploadedAt: new Date(),
          etag: 'etag-1',
          size: 14,
        },
      };
    });
    const headMock = vi.fn(async (key: string) => {
      if (key === 'missing.webp') {
        throw new BlobNotFoundError();
      }
      return {
        url: `https://blob.vercel-storage.com/${key}`,
        downloadUrl: `https://blob.vercel-storage.com/${key}`,
        pathname: key,
        contentType: 'image/webp',
        contentDisposition: 'inline',
        cacheControl: 'private',
        uploadedAt: new Date(),
        etag: 'etag-1',
        size: 14,
      };
    });
    const delMock = vi.fn().mockResolvedValue(undefined);
    const listMock = vi.fn(async (opts?: { cursor?: string }) => {
      if (!opts?.cursor) {
        return {
          blobs: [
            {
              url: 'https://blob.vercel-storage.com/est1/tours/t1/a.webp',
              pathname: 'est1/tours/t1/a.webp',
            },
          ],
          hasMore: true,
          cursor: 'page-2',
        };
      }
      return {
        blobs: [
          {
            url: 'https://blob.vercel-storage.com/est1/tours/t1/b.webp',
            pathname: 'est1/tours/t1/b.webp',
          },
        ],
        hasMore: false,
      };
    });

    const adapter = new VercelBlobStorageAdapter({
      access: 'private',
      token: 'vercel_blob_rw_test_token',
      client: {
        put: putMock,
        get: getMock,
        head: headMock,
        del: delMock,
        list: listMock,
      } as unknown as VercelBlobClient,
    });

    await adapter.putObject({
      key: 'est1/tours/t1/full.webp',
      body: Buffer.from('hello'),
      contentType: 'image/webp',
    });
    expect(putMock).toHaveBeenCalledWith(
      'est1/tours/t1/full.webp',
      Buffer.from('hello'),
      expect.objectContaining({
        access: 'private',
        addRandomSuffix: false,
        allowOverwrite: true,
        contentType: 'image/webp',
        token: 'vercel_blob_rw_test_token',
      })
    );

    const obj = await adapter.getObject('est1/tours/t1/full.webp');
    expect(obj?.body.toString()).toBe('panorama-bytes');
    expect(obj?.contentType).toBe('image/webp');
    expect(await adapter.getObject('missing.webp')).toBeNull();

    expect(await adapter.exists('est1/tours/t1/full.webp')).toBe(true);
    expect(await adapter.exists('missing.webp')).toBe(false);

    expect(adapter.getMediaUrl('est1/tours/t1/full.webp')).toBe(
      '/api/media/est1/tours/t1/full.webp'
    );
    await expect(adapter.getObject('../secret')).rejects.toThrow();

    await adapter.deleteObject('est1/tours/t1/full.webp');
    expect(delMock).toHaveBeenCalledWith('est1/tours/t1/full.webp', {
      token: 'vercel_blob_rw_test_token',
    });

    await adapter.deletePrefix('est1/tours/t1/');
    expect(delMock).toHaveBeenCalledWith(
      ['https://blob.vercel-storage.com/est1/tours/t1/a.webp'],
      { token: 'vercel_blob_rw_test_token' }
    );
    expect(delMock).toHaveBeenCalledWith(
      ['https://blob.vercel-storage.com/est1/tours/t1/b.webp'],
      { token: 'vercel_blob_rw_test_token' }
    );
  });

  it('résout getStorageAdapter pour STORAGE_DRIVER=vercel-blob et auto-détecte sur Vercel', () => {
    resetStorageAdapterCache();
    process.env.STORAGE_DRIVER = 'vercel-blob';
    delete process.env.BLOB_READ_WRITE_TOKEN;
    delete process.env.BLOB_STORE_ID;

    expect(() => getStorageAdapter()).toThrow(/BLOB_READ_WRITE_TOKEN/);

    process.env.BLOB_READ_WRITE_TOKEN = 'vercel_blob_rw_dummy';
    const explicit = getStorageAdapter();
    expect(explicit).toBeInstanceOf(VercelBlobStorageAdapter);

    resetStorageAdapterCache();
    delete process.env.STORAGE_DRIVER;
    process.env.VERCEL = '1';
    const autoDetected = getStorageAdapter();
    expect(autoDetected).toBeInstanceOf(VercelBlobStorageAdapter);
  });
});
