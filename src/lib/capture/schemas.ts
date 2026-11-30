import { z } from 'zod';
import { establishmentTypeSchema } from '@/lib/auth/schemas';

export const createCaptureRequestSchema = z.object({
  establishmentName: z
    .string()
    .trim()
    .min(2, "Le nom de l'établissement doit contenir au moins 2 caractères.")
    .max(120, "Le nom de l'établissement est trop long."),
  establishmentType: establishmentTypeSchema,
  city: z
    .string()
    .trim()
    .min(2, 'La ville doit contenir au moins 2 caractères.')
    .max(80, 'Le nom de ville est trop long.'),
  address: z
    .string()
    .trim()
    .max(200, "L'adresse est trop longue.")
    .optional()
    .transform((v) => (v && v.length > 0 ? v : undefined)),
  contactName: z
    .string()
    .trim()
    .min(2, 'Le nom du contact doit contenir au moins 2 caractères.')
    .max(100, 'Le nom du contact est trop long.'),
  contactPhone: z
    .string()
    .trim()
    .min(6, 'Veuillez saisir un numéro de téléphone joignable.')
    .max(30, 'Numéro de téléphone trop long.'),
  contactEmail: z
    .string()
    .trim()
    .toLowerCase()
    .email('Adresse e-mail invalide.')
    .max(255)
    .optional()
    .or(z.literal(''))
    .transform((v) => (v && v.length > 0 ? v : undefined)),
  estimatedRoomsCount: z
    .union([z.number(), z.string(), z.null(), z.undefined()])
    .transform((v) => {
      if (v === '' || v === null || v === undefined) return undefined;
      const n = Number(v);
      return Number.isFinite(n) ? Math.round(n) : NaN;
    })
    .refine(
      (n) => n === undefined || (!Number.isNaN(n) && n >= 1 && n <= 500),
      "Le nombre d'espaces estimé doit être compris entre 1 et 500."
    ),
  preferredDate: z
    .string()
    .trim()
    .max(40, 'Date souhaitée invalide.')
    .optional()
    .transform((v) => (v && v.length > 0 ? v : undefined)),
  notes: z
    .string()
    .trim()
    .max(800, 'Le message ne doit pas dépasser 800 caractères.')
    .optional()
    .transform((v) => (v && v.length > 0 ? v : undefined)),
  forActiveEstablishment: z.boolean().optional().default(false),
});

export type CreateCaptureRequestInput = z.infer<
  typeof createCaptureRequestSchema
>;

