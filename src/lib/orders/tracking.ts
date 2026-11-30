import {
  getTrackingSecretFromEnv,
  signHmacToken,
  verifyHmacToken,
} from '@/lib/security/hmac-token';

function formatOrderPayload(
  establishmentId: string,
  orderId: string,
  orderNumber: string
): string {
  return `${establishmentId}:${orderId}:${orderNumber}`;
}

export function signOrderTrackingToken(
  establishmentId: string,
  orderId: string,
  orderNumber: string
): string {
  return signHmacToken(
    formatOrderPayload(establishmentId, orderId, orderNumber),
    getTrackingSecretFromEnv('ORDER_TRACKING_SECRET')
  );
}

export function verifyOrderTrackingToken(
  token: string,
  establishmentId: string,
  orderId: string,
  orderNumber: string
): boolean {
  return verifyHmacToken(
    token,
    formatOrderPayload(establishmentId, orderId, orderNumber),
    getTrackingSecretFromEnv('ORDER_TRACKING_SECRET')
  );
}
