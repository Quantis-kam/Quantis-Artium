import { z } from 'zod';

export const LOYALTY_TIERS = ['bronze', 'argent', 'or', 'platine'] as const;
export const LOYALTY_TX_TYPES = [
  'earn',
  'redeem',
  'bonus',
  'adjustment',
] as const;
export const ANALYTICS_RANGES = ['7d', '30d', '90d'] as const;

export type AnalyticsRange = (typeof ANALYTICS_RANGES)[number];

export const createLoyaltyAccountSchema = z.object({
  customerName: z
    .string()
    .trim()
    .min(2, 'Le nom du client doit contenir au moins 2 caractères.')
    .max(120),
  customerPhone: z
    .string()
    .trim()
    .min(6, 'Numéro de téléphone invalide.')
    .max(30),
  initialPoints: z.coerce.number().int().min(0).max(100_000).default(0),
  initialReason: z
    .string()
    .trim()
    .max(200)
    .optional(),
});

export const createLoyaltyTransactionSchema = z.object({
  txType: z.enum(LOYALTY_TX_TYPES),
  points: z.coerce
    .number()
    .int('Le nombre de points doit être entier.')
    .refine((n) => n !== 0, 'Le nombre de points doit être différent de 0.'),
  reason: z
    .string()
    .trim()
    .min(2, 'Veuillez préciser le motif de ce mouvement de points.')
    .max(200),
  orderId: z
    .preprocess(
      (val) => (val === '' ? null : val),
      z.string().uuid('Commande invalide.').nullable().optional()
    ),
  reservationId: z
    .preprocess(
      (val) => (val === '' ? null : val),
      z.string().uuid('Réservation invalide.').nullable().optional()
    ),
  incrementVisit: z.boolean().optional(),
});

export const analyticsRangeSchema = z.enum(ANALYTICS_RANGES).default('30d');

export type CreateLoyaltyAccountInput = z.infer<
  typeof createLoyaltyAccountSchema
>;
export type CreateLoyaltyTransactionInput = z.infer<
  typeof createLoyaltyTransactionSchema
>;

