import { z } from 'zod';

export const API_KEY_SCOPES = ['catalog:read', 'spatial:read'] as const;
export type ApiKeyScope = (typeof API_KEY_SCOPES)[number];

export const apiKeyScopeSchema = z.enum(API_KEY_SCOPES);

export const subscriptionPlanSchema = z.enum([
  'essentiel',
  'pro',
  'premium_3d',
  'groupe',
]);

export const subscriptionBillingCycleSchema = z.enum(['monthly', 'annual']);

const hexColorSchema = z
  .string()
  .trim()
  .regex(/^#[0-9A-Fa-f]{6}$/, 'Couleur hexadécimale attendue (#RRGGBB).');

const HOSTNAME_REGEX =
  /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;

const nullableHostnameSchema = z
  .union([z.string().trim().max(253), z.null(), z.undefined()])
  .transform((val) => {
    if (!val) return null;
    return val.toLowerCase();
  })
  .refine(
    (val) => val === null || HOSTNAME_REGEX.test(val),
    'Nom de domaine personnalisé invalide (ex. visite.monhotel.com).'
  );

const nullableEmailSchema = z
  .union([z.string().trim().max(160), z.null(), z.undefined()])
  .transform((val) => {
    if (!val) return null;
    return val.toLowerCase();
  })
  .refine(
    (val) => val === null || z.string().email().safeParse(val).success,
    'Adresse e-mail invalide.'
  );

export const updateBrandingSchema = z.object({
  primaryColor: hexColorSchema,
  accentColor: hexColorSchema,
  tagline: z
    .union([z.string().trim().max(160), z.null(), z.undefined()])
    .transform((val) => (val ? val : '')),
  customDomain: nullableHostnameSchema,
  supportEmail: nullableEmailSchema,
  hideQuantisBranding: z.boolean(),
});

export const changeSubscriptionSchema = z.object({
  plan: subscriptionPlanSchema,
  billingCycle: subscriptionBillingCycleSchema,
  billingEmail: nullableEmailSchema,
  cancelAtPeriodEnd: z.boolean().optional(),
});

export const platformPatchSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('update_branding'),
    payload: updateBrandingSchema,
  }),
  z.object({
    action: z.literal('change_subscription'),
    payload: changeSubscriptionSchema,
  }),
]);

export const createApiKeySchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Le nom de la clé doit contenir au moins 2 caractères.')
    .max(80, 'Le nom de la clé ne doit pas dépasser 80 caractères.'),
  scopes: z
    .array(apiKeyScopeSchema)
    .min(1, 'Sélectionnez au moins une portée.')
    .max(2),
  expiresInDays: z
    .number()
    .int()
    .min(1, 'La validité minimale est de 1 jour.')
    .max(730, 'La validité maximale est de 730 jours.')
    .nullable()
    .optional(),
});

export type UpdateBrandingInput = z.infer<typeof updateBrandingSchema>;
export type ChangeSubscriptionInput = z.infer<typeof changeSubscriptionSchema>;
export type PlatformPatchInput = z.infer<typeof platformPatchSchema>;
export type CreateApiKeyInput = z.infer<typeof createApiKeySchema>;

