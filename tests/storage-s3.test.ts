import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  getStorageAdapter,
  resetStorageAdapterCache,
  S3StorageAdapter,
  signS3Request,
} from '@/lib/storage';

describe('Adaptateur stockage cloud S3 / Cloudflare R2 (AWS4-HMAC-SHA256)', () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    resetStorageAdapterCache();
    process.env = { ...originalEnv };
    vi.restoreAllMocks();
  });

  it('génère des en-têtes AWS Signature Version 4 complets et déterministes', () => {
    const headers = signS3Request({
      method: 'PUT',
      url: new URL(
        'https://account.r2.cloudflarestorage.com/quantis-media/palmier/lobby/full-6k.webp'
      ),
      region: 'auto',
      accessKeyId: 'AKIA_TEST_KEY',
      secretAccessKey: 'SECRET_TEST_KEY',
      body: Buffer.from('quantis-webp-bytes'),
      extraHeaders: {
        'content-type': 'image/webp',
        'cache-control': 'public, max-age=31536000',
      },
      now: new Date('2026-11-20T12:00:00.000Z'),
    });

    expect(headers['x-amz-date']).toBe('20261120T120000Z');
    expect(headers['x-amz-content-sha256']).toMatch(/^[a-f0-9]{64}$/);
    expect(headers.Authorization).toMatch(
      /^AWS4-HMAC-SHA256 Credential=AKIA_TEST_KEY\/20261120\/auto\/s3\/aws4_request, SignedHeaders=cache-control;content-type;host;x-amz-content-sha256;x-amz-date, Signature=[a-f0-9]{64}$/
    );
  });

  it('supporte putObject, getObject (200/404), exists (HEAD), deleteObject et deletePrefix paginé', async () => {
    const calls: Array<{ url: string; method: string; bodyLen: number }> = [];

    const mockFetch = vi.fn(
      async (input: string | URL | Request, init?: RequestInit) => {
        const url = typeof input === 'string' ? input : input.toString();
        const method = init?.method ?? 'GET';
        const bodyLen =
          init?.body instanceof Uint8Array ? init.body.byteLength : 0;
        calls.push({ url, method, bodyLen });

        if (method === 'PUT') {
          return new Response(null, { status: 200 });
        }
        if (method === 'HEAD') {
          if (url.endsWith('/missing.webp')) {
            return new Response(null, { status: 404 });
          }
          return new Response(null, { status: 200 });
        }
        if (method === 'GET' && url.includes('list-type=2')) {
          if (!url.includes('continuation-token=')) {
            return new Response(
              `<ListBucketResult>
                <IsTruncated>true</IsTruncated>
                <NextContinuationToken>page&amp;2</NextContinuationToken>
                <Contents><Key>est1/tours/t1/a-1.webp</Key></Contents>
                <Contents><Key>est1/tours/t1/b.webp</Key></Contents>
              </ListBucketResult>`,
              { status: 200 }
            );
          }
          expect(url).toContain('continuation-token=page%262');
          return new Response(
            `<ListBucketResult>
              <IsTruncated>false</IsTruncated>
              <Contents><Key>est1/tours/t1/c.webp</Key></Contents>
            </ListBucketResult>`,
            { status: 200 }
          );
        }
        if (method === 'GET') {
          if (url.endsWith('/missing.webp')) {
            return new Response(null, { status: 404 });
          }
          return new Response(Buffer.from('scene-data'), {
            status: 200,
            headers: { 'content-type': 'image/webp' },
          });
        }
        if (method === 'DELETE') {
          return new Response(null, { status: 204 });
        }
        return new Response(null, { status: 500 });
      }
    ) as unknown as typeof fetch;

    const adapter = new S3StorageAdapter({
      endpoint: 'https://r2.example.com',
      region: 'auto',
      bucket: 'quantis-bucket',
      accessKeyId: 'KEY',
      secretAccessKey: 'SECRET',
      forcePathStyle: true,
      cdnBaseUrl: 'https://cdn.quantis.example',
      fetchImpl: mockFetch,
    });

    await adapter.putObject({
      key: 'est1/tours/t1/full.webp',
      body: Buffer.from('hello'),
      contentType: 'image/webp',
    });
    expect(calls[0]).toEqual({
      url: 'https://r2.example.com/quantis-bucket/est1/tours/t1/full.webp',
      method: 'PUT',
      bodyLen: 5,
    });

    const found = await adapter.getObject('est1/tours/t1/full.webp');
    expect(found?.body.toString()).toBe('scene-data');
    expect(found?.contentType).toBe('image/webp');

    expect(await adapter.getObject('missing.webp')).toBeNull();
    expect(await adapter.exists('est1/tours/t1/full.webp')).toBe(true);
    expect(await adapter.exists('missing.webp')).toBe(false);

    expect(adapter.getMediaUrl('est1/tours/t1/full.webp')).toBe(
      'https://cdn.quantis.example/est1/tours/t1/full.webp'
    );

    await expect(adapter.getObject('../secret')).rejects.toThrow();

    await adapter.deletePrefix('est1/tours/t1/');
    const deleteUrls = calls
      .filter((c) => c.method === 'DELETE')
      .map((c) => c.url);
    expect(deleteUrls).toEqual([
      'https://r2.example.com/quantis-bucket/est1/tours/t1/a-1.webp',
      'https://r2.example.com/quantis-bucket/est1/tours/t1/b.webp',
      'https://r2.example.com/quantis-bucket/est1/tours/t1/c.webp',
    ]);
  });

  it('résout getStorageAdapter selon STORAGE_DRIVER=r2 et refuse toute configuration incomplète', () => {
    resetStorageAdapterCache();
    process.env.STORAGE_DRIVER = 'r2';
    delete process.env.STORAGE_S3_ENDPOINT;
    delete process.env.STORAGE_S3_BUCKET;
    delete process.env.STORAGE_S3_ACCESS_KEY_ID;
    delete process.env.STORAGE_S3_SECRET_ACCESS_KEY;

    expect(() => getStorageAdapter()).toThrow(/STORAGE_S3_ENDPOINT/);

    process.env.STORAGE_S3_ENDPOINT = 'https://acc.r2.cloudflarestorage.com';
    process.env.STORAGE_S3_BUCKET = 'quantis';
    process.env.STORAGE_S3_ACCESS_KEY_ID = 'ak';
    process.env.STORAGE_S3_SECRET_ACCESS_KEY = 'sk';
    delete process.env.STORAGE_CDN_URL;

    const adapter = getStorageAdapter();
    expect(adapter).toBeInstanceOf(S3StorageAdapter);
    expect(adapter.getMediaUrl('palmier/hero.webp')).toBe(
      '/api/media/palmier/hero.webp'
    );
  });
});

