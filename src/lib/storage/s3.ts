import crypto from 'node:crypto';
import { AppError } from '@/lib/errors';
import {
  assertSafeStorageKey,
  getContentTypeFromKey,
  type PutObjectInput,
  type StorageAdapter,
  type StoredObject,
} from './adapter';

export interface S3StorageConfig {
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  forcePathStyle?: boolean;
  cdnBaseUrl?: string;
  fetchImpl?: typeof fetch;
}

const EMPTY_PAYLOAD_SHA256 =
  'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';

function sha256Hex(data: Buffer | string): string {
  if (typeof data === 'string' && data.length === 0) {
    return EMPTY_PAYLOAD_SHA256;
  }
  if (Buffer.isBuffer(data) && data.length === 0) {
    return EMPTY_PAYLOAD_SHA256;
  }
  return crypto.createHash('sha256').update(data).digest('hex');
}

function hmacSha256(key: Buffer | string, data: string): Buffer {
  return crypto.createHmac('sha256', key).update(data, 'utf8').digest();
}

/**
 * Encodage RFC 3986 strict exigé par AWS Signature Version 4.
 */
function encodeRfc3986(value: string): string {
  return encodeURIComponent(value).replace(
    /[!'()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`
  );
}

function encodeCanonicalPath(pathname: string): string {
  return pathname
    .split('/')
    .map((segment) => encodeRfc3986(segment))
    .join('/');
}

function formatAmzDates(date: Date): { amzDate: string; dateStamp: string } {
  const iso = date.toISOString();
  // Format compact YYYYMMDDTHHMMSSZ sans millisecondes ni séparateurs
  const amzDate = `${iso.slice(0, 4)}${iso.slice(5, 7)}${iso.slice(8, 10)}T${iso.slice(11, 13)}${iso.slice(14, 16)}${iso.slice(17, 19)}Z`;
  const dateStamp = amzDate.slice(0, 8);
  return { amzDate, dateStamp };
}

function deriveSigningKey(
  secretAccessKey: string,
  dateStamp: string,
  region: string,
  service: string
): Buffer {
  const kDate = hmacSha256(`AWS4${secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, region);
  const kService = hmacSha256(kRegion, service);
  return hmacSha256(kService, 'aws4_request');
}

export interface SignS3RequestInput {
  method: 'GET' | 'HEAD' | 'PUT' | 'DELETE';
  url: URL;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  body?: Buffer;
  extraHeaders?: Record<string, string>;
  now?: Date;
}

/**
 * Signe une requête S3 / Cloudflare R2 selon AWS4-HMAC-SHA256.
 */
export function signS3Request(
  input: SignS3RequestInput
): Record<string, string> {
  const { amzDate, dateStamp } = formatAmzDates(input.now ?? new Date());
  const payloadHash = sha256Hex(input.body ?? '');

  const normalizedHeaders = new Map<string, string>();
  normalizedHeaders.set('host', input.url.host);
  normalizedHeaders.set('x-amz-content-sha256', payloadHash);
  normalizedHeaders.set('x-amz-date', amzDate);

  if (input.extraHeaders) {
    for (const [rawKey, rawValue] of Object.entries(input.extraHeaders)) {
      const key = rawKey.toLowerCase().trim();
      const value = rawValue.trim().replace(/\s+/g, ' ');
      if (value.length > 0) {
        normalizedHeaders.set(key, value);
      }
    }
  }

  const sortedHeaderKeys = Array.from(normalizedHeaders.keys()).sort();
  const canonicalHeaders = sortedHeaderKeys
    .map((k) => `${k}:${normalizedHeaders.get(k)}\n`)
    .join('');
  const signedHeaders = sortedHeaderKeys.join(';');

  const queryPairs: Array<[string, string]> = [];
  input.url.searchParams.forEach((value, key) => {
    queryPairs.push([encodeRfc3986(key), encodeRfc3986(value)]);
  });
  queryPairs.sort((a, b) =>
    a[0] === b[0] ? a[1].localeCompare(b[1]) : a[0].localeCompare(b[0])
  );
  const canonicalQueryString = queryPairs
    .map(([k, v]) => `${k}=${v}`)
    .join('&');

  const canonicalUri = encodeCanonicalPath(input.url.pathname || '/');
  const canonicalRequest = [
    input.method,
    canonicalUri,
    canonicalQueryString,
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n');

  const credentialScope = `${dateStamp}/${input.region}/s3/aws4_request`;
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join('\n');

  const signingKey = deriveSigningKey(
    input.secretAccessKey,
    dateStamp,
    input.region,
    's3'
  );
  const signature = crypto
    .createHmac('sha256', signingKey)
    .update(stringToSign, 'utf8')
    .digest('hex');

  const resultHeaders: Record<string, string> = {
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': amzDate,
    Authorization: `AWS4-HMAC-SHA256 Credential=${input.accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
  };

  if (input.extraHeaders) {
    for (const [rawKey, rawValue] of Object.entries(input.extraHeaders)) {
      if (rawValue.trim().length > 0) {
        resultHeaders[rawKey.toLowerCase().trim()] = rawValue.trim();
      }
    }
  }

  return resultHeaders;
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

function parseListObjectsV2Xml(xml: string): {
  keys: string[];
  nextContinuationToken: string | null;
} {
  const keys: string[] = [];
  const keyMatches = xml.matchAll(/<Key>([\s\S]*?)<\/Key>/g);
  for (const match of keyMatches) {
    if (match[1]) {
      keys.push(decodeXmlEntities(match[1]));
    }
  }

  const truncatedMatch = /<IsTruncated>(true|false)<\/IsTruncated>/i.exec(xml);
  const isTruncated = truncatedMatch?.[1]?.toLowerCase() === 'true';

  let nextContinuationToken: string | null = null;
  if (isTruncated) {
    const tokenMatch =
      /<NextContinuationToken>([\s\S]*?)<\/NextContinuationToken>/.exec(xml);
    if (tokenMatch?.[1]) {
      nextContinuationToken = decodeXmlEntities(tokenMatch[1]);
    }
  }

  return { keys, nextContinuationToken };
}

/**
 * Adaptateur S3 / Cloudflare R2 compatible AWS Signature v4 sans dépendance tiers.
 */
export class S3StorageAdapter implements StorageAdapter {
  private readonly endpointUrl: URL;
  private readonly region: string;
  private readonly bucket: string;
  private readonly accessKeyId: string;
  private readonly secretAccessKey: string;
  private readonly forcePathStyle: boolean;
  private readonly cdnBaseUrl: string | undefined;
  private readonly fetchImpl: typeof fetch;

  constructor(config: S3StorageConfig) {
    this.endpointUrl = new URL(config.endpoint.replace(/\/+$/, ''));
    this.region = config.region;
    this.bucket = config.bucket;
    this.accessKeyId = config.accessKeyId;
    this.secretAccessKey = config.secretAccessKey;
    this.forcePathStyle = config.forcePathStyle ?? true;
    this.cdnBaseUrl = config.cdnBaseUrl?.replace(/\/+$/, '');
    this.fetchImpl = config.fetchImpl ?? fetch;
  }

  private buildObjectUrl(key?: string, query?: Record<string, string>): URL {
    const url = new URL(this.endpointUrl.toString());
    const basePath =
      url.pathname === '/' ? '' : url.pathname.replace(/\/+$/, '');
    const cleanKey = key ? assertSafeStorageKey(key) : '';

    if (this.forcePathStyle) {
      url.pathname = cleanKey
        ? `${basePath}/${this.bucket}/${cleanKey}`
        : `${basePath}/${this.bucket}`;
    } else {
      url.hostname = `${this.bucket}.${url.hostname}`;
      url.pathname = cleanKey ? `${basePath}/${cleanKey}` : `${basePath}/`;
    }

    if (query) {
      for (const [k, v] of Object.entries(query)) {
        url.searchParams.set(k, v);
      }
    }

    return url;
  }

  private async signedFetch(input: {
    method: 'GET' | 'HEAD' | 'PUT' | 'DELETE';
    url: URL;
    body?: Buffer;
    extraHeaders?: Record<string, string>;
  }): Promise<Response> {
    const headers = signS3Request({
      method: input.method,
      url: input.url,
      region: this.region,
      accessKeyId: this.accessKeyId,
      secretAccessKey: this.secretAccessKey,
      body: input.body,
      extraHeaders: input.extraHeaders,
    });

    return this.fetchImpl(input.url.toString(), {
      method: input.method,
      headers,
      body: input.body ? new Uint8Array(input.body) : undefined,
    });
  }

  async putObject(input: PutObjectInput): Promise<void> {
    const url = this.buildObjectUrl(input.key);
    const response = await this.signedFetch({
      method: 'PUT',
      url,
      body: input.body,
      extraHeaders: {
        'content-type': input.contentType,
        ...(input.cacheControl ? { 'cache-control': input.cacheControl } : {}),
      },
    });

    if (!response.ok) {
      throw new AppError(
        500,
        'INTERNAL_ERROR',
        `Échec d'envoi S3/R2 (${response.status}) pour la clé ${input.key}.`
      );
    }
  }

  async getObject(key: string): Promise<StoredObject | null> {
    const url = this.buildObjectUrl(key);
    const response = await this.signedFetch({
      method: 'GET',
      url,
    });

    if (response.status === 404) {
      return null;
    }

    if (!response.ok) {
      throw new AppError(
        500,
        'INTERNAL_ERROR',
        `Échec de lecture S3/R2 (${response.status}) pour la clé ${key}.`
      );
    }

    const arrayBuffer = await response.arrayBuffer();
    return {
      body: Buffer.from(arrayBuffer),
      contentType:
        response.headers.get('content-type') ?? getContentTypeFromKey(key),
    };
  }

  async exists(key: string): Promise<boolean> {
    const url = this.buildObjectUrl(key);
    const response = await this.signedFetch({
      method: 'HEAD',
      url,
    });

    if (response.status === 404) {
      return false;
    }

    if (!response.ok) {
      throw new AppError(
        500,
        'INTERNAL_ERROR',
        `Échec de vérification S3/R2 (${response.status}) pour la clé ${key}.`
      );
    }

    return true;
  }

  async deleteObject(key: string): Promise<void> {
    const url = this.buildObjectUrl(key);
    const response = await this.signedFetch({
      method: 'DELETE',
      url,
    });

    if (!response.ok && response.status !== 404) {
      throw new AppError(
        500,
        'INTERNAL_ERROR',
        `Échec de suppression S3/R2 (${response.status}) pour la clé ${key}.`
      );
    }
  }

  async deletePrefix(prefix: string): Promise<void> {
    const safePrefix = assertSafeStorageKey(prefix);
    let continuationToken: string | null = null;

    do {
      const query: Record<string, string> = {
        'list-type': '2',
        prefix: safePrefix,
      };
      if (continuationToken) {
        query['continuation-token'] = continuationToken;
      }

      const listUrl = this.buildObjectUrl(undefined, query);
      const response = await this.signedFetch({
        method: 'GET',
        url: listUrl,
      });

      if (!response.ok) {
        throw new AppError(
          500,
          'INTERNAL_ERROR',
          `Échec de listing S3/R2 (${response.status}) pour le préfixe ${safePrefix}.`
        );
      }

      const xml = await response.text();
      const parsed = parseListObjectsV2Xml(xml);
      const batchSize = 10;
      for (let i = 0; i < parsed.keys.length; i += batchSize) {
        const batch = parsed.keys.slice(i, i + batchSize);
        await Promise.all(batch.map((objectKey) => this.deleteObject(objectKey)));
      }
      continuationToken = parsed.nextContinuationToken;
    } while (continuationToken);
  }

  getMediaUrl(key: string): string {
    const safeKey = assertSafeStorageKey(key);
    if (this.cdnBaseUrl) {
      return `${this.cdnBaseUrl}/${safeKey}`;
    }
    return `/api/media/${safeKey}`;
  }
}

