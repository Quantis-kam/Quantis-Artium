import {
  getTrackingSecretFromEnv,
  signHmacToken,
  verifyHmacToken,
} from '@/lib/security/hmac-token';

function formatReservationPayload(
  establishmentId: string,
  reservationId: string,
  reservationCode: string
): string {
  return `rsv:${establishmentId}:${reservationId}:${reservationCode}`;
}

export function signReservationTrackingToken(
  establishmentId: string,
  reservationId: string,
  reservationCode: string
): string {
  return signHmacToken(
    formatReservationPayload(establishmentId, reservationId, reservationCode),
    getTrackingSecretFromEnv('RESERVATION_TRACKING_SECRET')
  );
}

export function verifyReservationTrackingToken(
  token: string,
  establishmentId: string,
  reservationId: string,
  reservationCode: string
): boolean {
  return verifyHmacToken(
    token,
    formatReservationPayload(establishmentId, reservationId, reservationCode),
    getTrackingSecretFromEnv('RESERVATION_TRACKING_SECRET')
  );
}

