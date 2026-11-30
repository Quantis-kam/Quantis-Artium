import crypto from 'node:crypto';
import { loadLocalEnvOnce } from '@/db/env';

export function signHmacToken(payload: string, secret: string): string {
  return crypto.createHmac('sha256', secret).update(payload).digest('base64url');
}

export function verifyHmacToken(
  token: string,
  payload: string,
  secret: string
): boolean {
  const cleanToken = token.trim();
  if (cleanToken.length < 16 || cleanToken.length > 128) {
    return false;
  }
  const expected = signHmacToken(payload, secret);
  const providedBuf = Buffer.from(cleanToken, 'utf8');
  const expectedBuf = Buffer.from(expected, 'utf8');
  if (providedBuf.length !== expectedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(providedBuf, expectedBuf);
}

export function getTrackingSecretFromEnv(
  envKey = 'ORDER_TRACKING_SECRET'
): string {
  loadLocalEnvOnce();
  return (
    process.env[envKey] ||
    process.env.ORDER_TRACKING_SECRET ||
    'quantis-dev-order-tracking-secret'
  );
}

