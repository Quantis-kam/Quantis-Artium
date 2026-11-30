import { z } from 'zod';

export const paymentProviderSchema = z.enum([
  'orange_money',
  'moov_money',
  'wave',
  'card',
  'cash_on_site',
]);

export const onlinePaymentProviderSchema = z.enum([
  'orange_money',
  'moov_money',
  'wave',
  'card',
]);

export const paymentStatusSchema = z.enum([
  'pending',
  'processing',
  'succeeded',
  'failed',
  'cancelled',
  'refunded',
]);

export const initiateCheckoutSchema = z.object({
  targetType: z.enum(['order', 'reservation']),
  targetId: z.string().uuid('Identifiant cible invalide.'),
  trackingToken: z.string().trim().min(16).max(128),
  provider: onlinePaymentProviderSchema,
});

export const paymentWebhookPayloadSchema = z.object({
  eventId: z.string().trim().min(4).max(120),
  establishmentId: z.string().uuid('Identifiant établissement invalide.'),
  providerReference: z.string().trim().min(4).max(120),
  outcome: z.enum(['succeeded', 'failed', 'cancelled']),
});

export const sandboxCompletePaymentSchema = z.object({
  establishmentId: z.string().uuid('Identifiant établissement invalide.'),
  token: z.string().trim().min(16).max(128),
  outcome: z.enum(['succeeded', 'failed', 'cancelled']),
});

export type PaymentProviderValue = z.infer<typeof paymentProviderSchema>;
export type OnlinePaymentProviderValue = z.infer<
  typeof onlinePaymentProviderSchema
>;
export type InitiateCheckoutInput = z.infer<typeof initiateCheckoutSchema>;
export type PaymentWebhookPayload = z.infer<typeof paymentWebhookPayloadSchema>;

