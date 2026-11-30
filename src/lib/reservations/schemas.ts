import { z } from 'zod';
import { currencyCodeSchema } from '@/lib/menu/schemas';
import { paymentProviderSchema } from '@/lib/payments/schemas';

export const resourceKindSchema = z.enum(['table', 'room', 'suite', 'lounge']);

export const reservationStatusSchema = z.enum([
  'pending',
  'confirmed',
  'seated_or_checked_in',
  'completed',
  'cancelled',
  'no_show',
]);

const optionalNullableUuid = z.preprocess(
  (raw) => (raw === '' || raw === null || raw === undefined ? null : raw),
  z.string().uuid('Identifiant invalide.').nullable()
);

const optionalNullableText = (maxLen: number) =>
  z
    .string()
    .trim()
    .max(maxLen, `Le texte ne doit pas dépasser ${maxLen} caractères.`)
    .nullable()
    .optional()
    .transform((value) => (value && value.length > 0 ? value : null));

const optionalNullableEmail = z.preprocess(
  (raw) =>
    typeof raw === 'string' && raw.trim().length === 0 ? null : (raw ?? null),
  z
    .string()
    .trim()
    .email("Format d'adresse e-mail invalide.")
    .max(120, "L'adresse e-mail est trop longue.")
    .nullable()
);

export const createResourceSchema = z.object({
  kind: resourceKindSchema,
  code: z
    .string()
    .trim()
    .min(2, 'Le code doit contenir au moins 2 caractères.')
    .max(30, 'Le code ne doit pas dépasser 30 caractères.')
    .transform((val) => val.toUpperCase()),
  name: z
    .string()
    .trim()
    .min(2, 'Le nom doit contenir au moins 2 caractères.')
    .max(100, 'Le nom ne doit pas dépasser 100 caractères.'),
  capacity: z.coerce
    .number()
    .int('La capacité doit être un nombre entier.')
    .min(1, 'La capacité minimale est de 1 personne.')
    .max(100, 'La capacité ne doit pas dépasser 100 personnes.'),
  basePriceMinor: z.coerce
    .number()
    .int('Le tarif doit être un entier en unité mineure.')
    .min(0, 'Le tarif ne peut pas être négatif.')
    .max(100_000_000, 'Le tarif dépasse le plafond autorisé.')
    .default(0),
  currency: currencyCodeSchema.default('XOF'),
  sceneId: optionalNullableUuid.optional(),
  isActive: z.boolean().default(true),
});

export const updateResourceSchema = z
  .object({
    kind: resourceKindSchema.optional(),
    code: z
      .string()
      .trim()
      .min(2, 'Le code doit contenir au moins 2 caractères.')
      .max(30, 'Le code ne doit pas dépasser 30 caractères.')
      .transform((val) => val.toUpperCase())
      .optional(),
    name: z
      .string()
      .trim()
      .min(2, 'Le nom doit contenir au moins 2 caractères.')
      .max(100, 'Le nom ne doit pas dépasser 100 caractères.')
      .optional(),
    capacity: z.coerce
      .number()
      .int('La capacité doit être un nombre entier.')
      .min(1, 'La capacité minimale est de 1 personne.')
      .max(100, 'La capacité ne doit pas dépasser 100 personnes.')
      .optional(),
    basePriceMinor: z.coerce
      .number()
      .int('Le tarif doit être un entier en unité mineure.')
      .min(0, 'Le tarif ne peut pas être négatif.')
      .max(100_000_000, 'Le tarif dépasse le plafond autorisé.')
      .optional(),
    currency: currencyCodeSchema.optional(),
    sceneId: optionalNullableUuid.optional(),
    isActive: z.boolean().optional(),
  })
  .refine((data) => Object.values(data).some((v) => v !== undefined), {
    message: 'Aucune modification fournie pour cette ressource.',
  });

export const availabilityQuerySchema = z
  .object({
    startsAt: z.coerce.date({
      invalid_type_error: 'Date de début invalide.',
    }),
    endsAt: z.coerce.date({
      invalid_type_error: 'Date de fin invalide.',
    }),
    kind: resourceKindSchema.optional(),
    partySize: z.coerce
      .number()
      .int('Le nombre de personnes doit être un entier.')
      .min(1)
      .max(100)
      .optional(),
  })
  .superRefine((data, ctx) => {
    if (data.endsAt.getTime() <= data.startsAt.getTime()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['endsAt'],
        message: "La date de fin doit être postérieure à l'heure de début.",
      });
    }
    if (data.endsAt.getTime() - data.startsAt.getTime() > 60 * 24 * 3600_000) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['endsAt'],
        message: 'La fenêtre de recherche ne peut pas dépasser 60 jours.',
      });
    }
  });

const baseReservationFields = {
  resourceId: optionalNullableUuid.optional(),
  kind: resourceKindSchema,
  guestName: z
    .string()
    .trim()
    .min(2, 'Veuillez indiquer votre nom (minimum 2 caractères).')
    .max(80, 'Le nom ne doit pas dépasser 80 caractères.'),
  guestPhone: z
    .string()
    .trim()
    .min(6, 'Veuillez indiquer un numéro de téléphone valide.')
    .max(25, 'Le numéro de téléphone est trop long.')
    .regex(
      /^[+\d\s().-]+$/,
      'Le numéro de téléphone contient des caractères non autorisés.'
    ),
  guestEmail: optionalNullableEmail.optional(),
  partySize: z.coerce
    .number()
    .int('Le nombre de personnes doit être un entier.')
    .min(1, 'Il faut au minimum 1 personne.')
    .max(50, 'Le nombre maximal de personnes en ligne est de 50.'),
  startsAt: z.coerce.date({
    invalid_type_error: 'Date de début invalide.',
  }),
  endsAt: z.coerce.date({
    invalid_type_error: 'Date de fin invalide.',
  }),
  notes: optionalNullableText(400),
};

export const createPublicReservationSchema = z
  .object({
    ...baseReservationFields,
    paymentProvider: paymentProviderSchema.default('cash_on_site'),
  })
  .superRefine((data, ctx) => {
    const diffMs = data.endsAt.getTime() - data.startsAt.getTime();
    if (diffMs <= 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['endsAt'],
        message: "L'heure de fin doit être postérieure au début.",
      });
    } else if (diffMs < 30 * 60_000) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['endsAt'],
        message: 'La durée minimale d’une réservation est de 30 minutes.',
      });
    } else if (diffMs > 30 * 24 * 3600_000) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['endsAt'],
        message: 'La durée maximale en ligne est de 30 jours.',
      });
    }
    if (data.startsAt.getTime() < Date.now() - 15 * 60_000) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['startsAt'],
        message: 'Le créneau choisi est déjà passé.',
      });
    }
  });

export const createBackofficeReservationSchema = z
  .object({
    ...baseReservationFields,
    status: z.enum(['pending', 'confirmed']).default('confirmed'),
  })
  .superRefine((data, ctx) => {
    if (data.endsAt.getTime() <= data.startsAt.getTime()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['endsAt'],
        message: "La date de fin doit être postérieure à l'heure de début.",
      });
    }
  });

export const updateReservationSchema = z
  .object({
    status: reservationStatusSchema.optional(),
    resourceId: optionalNullableUuid.optional(),
    notes: optionalNullableText(400),
  })
  .refine((data) => Object.values(data).some((v) => v !== undefined), {
    message: 'Aucune modification fournie pour la réservation.',
  });

export type CreateResourceInput = z.infer<typeof createResourceSchema>;
export type UpdateResourceInput = z.infer<typeof updateResourceSchema>;
export type AvailabilityQueryInput = z.infer<typeof availabilityQuerySchema>;
export type CreatePublicReservationInput = z.infer<
  typeof createPublicReservationSchema
>;
export type CreateBackofficeReservationInput = z.infer<
  typeof createBackofficeReservationSchema
>;
export type UpdateReservationInput = z.infer<typeof updateReservationSchema>;

