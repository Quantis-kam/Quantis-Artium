import { z } from 'zod';

export const DELIVERY_VEHICLES = ['moto', 'velo', 'voiture', 'pied'] as const;
export const DELIVERY_STATUSES = [
  'pending_dispatch',
  'assigned',
  'accepted',
  'picked_up',
  'en_route',
  'delivered',
  'cancelled',
] as const;

const optionalNullableText = (maxLen: number) =>
  z
    .preprocess((val) => {
      if (val === undefined) return undefined;
      if (val === null) return null;
      if (typeof val === 'string') {
        const trimmed = val.trim();
        return trimmed.length === 0 ? null : trimmed;
      }
      return val;
    }, z.string().max(maxLen, `Texte limité à ${maxLen} caractères.`).nullable().optional());

const optionalCoordinate = (min: number, max: number, label: string) =>
  z
    .preprocess((val) => {
      if (val === undefined) return undefined;
      if (val === null || val === '') return null;
      const num = typeof val === 'number' ? val : Number(val);
      return Number.isFinite(num) ? num : Number.NaN;
    }, z.number({ message: `${label} invalide.` }).min(min, `${label} hors limites.`).max(max, `${label} hors limites.`).nullable().optional());

export const createDeliveryZoneSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Veuillez saisir le nom de la zone (minimum 2 caractères).')
    .max(80, 'Le nom de la zone ne doit pas dépasser 80 caractères.'),
  description: optionalNullableText(240),
  feeMinor: z.coerce
    .number({ message: 'Les frais doivent être un nombre entier.' })
    .int('Les frais doivent être un nombre entier.')
    .min(0, 'Les frais ne peuvent pas être négatifs.'),
  minOrderMinor: z.coerce
    .number({ message: 'Le minimum de commande doit être un nombre entier.' })
    .int('Le minimum de commande doit être un nombre entier.')
    .min(0, 'Le minimum de commande ne peut pas être négatif.')
    .default(0),
  currency: z.enum(['XOF', 'XAF', 'EUR']).default('XOF'),
  estimatedMinutes: z.coerce
    .number({ message: 'Le délai estimé doit être en minutes.' })
    .int('Le délai estimé doit être un entier.')
    .min(5, 'Délai minimum : 5 minutes.')
    .max(240, 'Délai maximum : 240 minutes.')
    .default(35),
  centerLat: optionalCoordinate(-90, 90, 'Latitude'),
  centerLng: optionalCoordinate(-180, 180, 'Longitude'),
  radiusKm: optionalCoordinate(0.5, 100, 'Rayon (km)'),
  isActive: z.boolean().default(true),
  sortOrder: z.coerce.number().int().min(0).max(999).default(0),
});

export const updateDeliveryZoneSchema = createDeliveryZoneSchema
  .partial()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Aucun champ à mettre à jour.',
  });

export const createDeliveryDriverSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, 'Veuillez saisir le nom du livreur (minimum 2 caractères).')
    .max(80, 'Le nom du livreur ne doit pas dépasser 80 caractères.'),
  phone: z
    .string()
    .trim()
    .min(6, 'Veuillez indiquer un numéro de téléphone valide.')
    .max(25, 'Le numéro de téléphone est trop long.')
    .regex(
      /^[+\d\s().-]+$/,
      'Le numéro de téléphone contient des caractères non autorisés.'
    ),
  vehicleType: z.enum(DELIVERY_VEHICLES).default('moto'),
  vehiclePlate: optionalNullableText(30),
  userId: z
    .preprocess(
      (val) => (val === '' ? null : val),
      z.string().uuid('Identifiant utilisateur invalide.').nullable().optional()
    ),
  isActive: z.boolean().default(true),
  isAvailable: z.boolean().default(true),
});

export const updateDeliveryDriverSchema = createDeliveryDriverSchema
  .partial()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Aucun champ à mettre à jour.',
  });

export type CreateDeliveryZoneInput = z.infer<typeof createDeliveryZoneSchema>;
export type UpdateDeliveryZoneInput = z.infer<typeof updateDeliveryZoneSchema>;
export type CreateDeliveryDriverInput = z.infer<
  typeof createDeliveryDriverSchema
>;
export type UpdateDeliveryDriverInput = z.infer<
  typeof updateDeliveryDriverSchema
>;

export const dispatchDeliverySchema = z
  .object({
    mode: z.enum(['manual', 'auto']).default('manual'),
    driverId: z
      .preprocess(
        (val) => (val === '' || val === null ? undefined : val),
        z.string().uuid('Identifiant de livreur invalide.').optional()
      ),
  })
  .refine((data) => data.mode === 'auto' || Boolean(data.driverId), {
    message: 'Sélectionnez un livreur ou utilisez la répartition automatique.',
    path: ['driverId'],
  });

export const courierUpdateStatusSchema = z.object({
  status: z.enum(['accepted', 'picked_up', 'en_route'], {
    message: 'Statut livreur invalide.',
  }),
  lat: optionalCoordinate(-90, 90, 'Latitude'),
  lng: optionalCoordinate(-180, 180, 'Longitude'),
});

export const courierLocationUpdateSchema = z.object({
  lat: z
    .number({ message: 'Latitude requise.' })
    .min(-90, 'Latitude hors limites.')
    .max(90, 'Latitude hors limites.'),
  lng: z
    .number({ message: 'Longitude requise.' })
    .min(-180, 'Longitude hors limites.')
    .max(180, 'Longitude hors limites.'),
});

export const completeDeliveryProofFieldsSchema = z.object({
  otpCode: z
    .preprocess((val) => {
      if (val === undefined || val === null) return undefined;
      if (typeof val === 'string') {
        const trimmed = val.trim();
        return trimmed.length === 0 ? undefined : trimmed;
      }
      return val;
    }, z.string().regex(/^\d{4}$/, 'Le code secret doit contenir exactement 4 chiffres.').optional()),
  recipientName: optionalNullableText(80),
  notes: optionalNullableText(300),
});

export type DispatchDeliveryInput = z.infer<typeof dispatchDeliverySchema>;
export type CourierUpdateStatusInput = z.infer<
  typeof courierUpdateStatusSchema
>;
export type CourierLocationUpdateInput = z.infer<
  typeof courierLocationUpdateSchema
>;
export type CompleteDeliveryProofFieldsInput = z.infer<
  typeof completeDeliveryProofFieldsSchema
>;

