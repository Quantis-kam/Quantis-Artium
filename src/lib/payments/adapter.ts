import crypto from 'node:crypto';
import type { CurrencyCode, PaymentProvider } from '@/db/schema/enums';
import {
  getTrackingSecretFromEnv,
  signHmacToken,
  verifyHmacToken,
} from '@/lib/security/hmac-token';

export interface InitiateGatewayCheckoutParams {
  transactionId: string;
  establishmentId: string;
  provider: PaymentProvider;
  amountMinor: number;
  currency: CurrencyCode;
  description: string;
}

export interface InitiateGatewayCheckoutResult {
  providerReference: string;
  checkoutUrl: string;
}

export interface RefundGatewayResult {
  refundReference: string;
}

export interface PaymentGatewayAdapter {
  initiateCheckout(
    params: InitiateGatewayCheckoutParams
  ): Promise<InitiateGatewayCheckoutResult>;
  refund(params: {
    providerReference: string;
    amountMinor: number;
    currency: CurrencyCode;
  }): Promise<RefundGatewayResult>;
}

function getProviderPrefix(provider: PaymentProvider): string {
  switch (provider) {
    case 'orange_money':
      return 'OM';
    case 'moov_money':
      return 'MOOV';
    case 'wave':
      return 'WAVE';
    case 'card':
      return 'CARD';
    case 'cash_on_site':
      return 'CASH';
  }
}

export function signPaymentCheckoutToken(
  establishmentId: string,
  transactionId: string,
  providerReference: string
): string {
  return signHmacToken(
    `pchk:${establishmentId}:${transactionId}:${providerReference}`,
    getTrackingSecretFromEnv('PAYMENT_WEBHOOK_SECRET')
  );
}

export function verifyPaymentCheckoutToken(
  token: string,
  establishmentId: string,
  transactionId: string,
  providerReference: string
): boolean {
  return verifyHmacToken(
    token,
    `pchk:${establishmentId}:${transactionId}:${providerReference}`,
    getTrackingSecretFromEnv('PAYMENT_WEBHOOK_SECRET')
  );
}

export function signPaymentWebhookBody(rawBody: string): string {
  return crypto
    .createHmac('sha256', getTrackingSecretFromEnv('PAYMENT_WEBHOOK_SECRET'))
    .update(rawBody)
    .digest('hex');
}

export function verifyPaymentWebhookSignature(
  rawBody: string,
  signatureHeader: string | null
): boolean {
  if (!signatureHeader) {
    return false;
  }
  const clean = signatureHeader.trim();
  if (clean.length !== 64) {
    return false;
  }
  const expected = signPaymentWebhookBody(rawBody);
  const providedBuf = Buffer.from(clean, 'utf8');
  const expectedBuf = Buffer.from(expected, 'utf8');
  if (providedBuf.length !== expectedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(providedBuf, expectedBuf);
}

class SandboxAggregatorAdapter implements PaymentGatewayAdapter {
  async initiateCheckout(
    params: InitiateGatewayCheckoutParams
  ): Promise<InitiateGatewayCheckoutResult> {
    const providerReference = `QA-${getProviderPrefix(
      params.provider
    )}-${crypto.randomBytes(5).toString('hex').toUpperCase()}`;

    const token = signPaymentCheckoutToken(
      params.establishmentId,
      params.transactionId,
      providerReference
    );

    const checkoutUrl = `/paiement/${encodeURIComponent(
      params.transactionId
    )}?est=${encodeURIComponent(params.establishmentId)}&token=${encodeURIComponent(
      token
    )}`;

    return {
      providerReference,
      checkoutUrl,
    };
  }

  async refund(params: {
    providerReference: string;
    amountMinor: number;
    currency: CurrencyCode;
  }): Promise<RefundGatewayResult> {
    return {
      refundReference: `RF-${params.providerReference}-${crypto
        .randomBytes(3)
        .toString('hex')
        .toUpperCase()}`,
    };
  }
}

const defaultGatewayAdapter: PaymentGatewayAdapter =
  new SandboxAggregatorAdapter();

export function getPaymentGatewayAdapter(): PaymentGatewayAdapter {
  return defaultGatewayAdapter;
}

