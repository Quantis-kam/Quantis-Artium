import { z } from 'zod';

export const currencyCodeSchema = z.enum(['XOF', 'XAF', 'EUR']);

const optionalNullableDescription = (maxLen: number) =>
  z
    .string()
    .trim()
    .max(maxLen, `La description ne doit pas dépasser ${maxLen} caractères.`)
    .nullable()
    .optional()
    .transform((value) => {
      if (value === undefined) {
        return undefined;
      }
      if (value === null || value.length === 0) {
        return null;
      }
      return value;
    });

export const createMenuCategorySchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Le nom de la catégorie doit contenir au moins 2 caractères.')
    .max(80, 'Le nom de la catégorie ne doit pas dépasser 80 caractères.'),
  description: optionalNullableDescription(300),
  sortOrder: z.coerce
    .number()
    .int("L'ordre d'affichage doit être un entier.")
    .min(0, "L'ordre d'affichage doit être positif ou nul.")
    .max(9999, "L'ordre d'affichage est trop élevé.")
    .default(0),
  isActive: z.boolean().default(true),
});

export const updateMenuCategorySchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, 'Le nom de la catégorie doit contenir au moins 2 caractères.')
      .max(80, 'Le nom de la catégorie ne doit pas dépasser 80 caractères.')
      .optional(),
    description: optionalNullableDescription(300),
    sortOrder: z.coerce
      .number()
      .int("L'ordre d'affichage doit être un entier.")
      .min(0, "L'ordre d'affichage doit être positif ou nul.")
      .max(9999, "L'ordre d'affichage est trop élevé.")
      .optional(),
    isActive: z.boolean().optional(),
  })
  .refine((data) => Object.values(data).some((v) => v !== undefined), {
    message: 'Aucune modification fournie pour la catégorie.',
  });

export const createMenuItemSchema = z.object({
  categoryId: z.string().uuid('Identifiant de catégorie invalide.'),
  name: z
    .string()
    .trim()
    .min(2, "Le nom de l'article doit contenir au moins 2 caractères.")
    .max(120, "Le nom de l'article ne doit pas dépasser 120 caractères."),
  description: optionalNullableDescription(500),
  priceMinor: z.coerce
    .number()
    .int('Le prix doit être un entier en unité mineure.')
    .min(0, 'Le prix ne peut pas être négatif.')
    .max(100_000_000, 'Le prix saisi dépasse le plafond autorisé.'),
  currency: currencyCodeSchema.default('XOF'),
  prepTimeMinutes: z.preprocess(
    (raw) => (raw === '' || raw === null || raw === undefined ? null : raw),
    z.coerce
      .number()
      .int('Le temps de préparation doit être un nombre entier de minutes.')
      .min(1, 'Le temps de préparation doit être supérieur à 0 minute.')
      .max(480, 'Le temps de préparation ne doit pas dépasser 480 minutes.')
      .nullable()
  ),
  isAvailable: z.boolean().default(true),
  isFeatured: z.boolean().default(false),
  sortOrder: z.coerce
    .number()
    .int("L'ordre d'affichage doit être un entier.")
    .min(0, "L'ordre d'affichage doit être positif ou nul.")
    .max(9999, "L'ordre d'affichage est trop élevé.")
    .default(0),
});

export const updateMenuItemSchema = z
  .object({
    categoryId: z.string().uuid('Identifiant de catégorie invalide.').optional(),
    name: z
      .string()
      .trim()
      .min(2, "Le nom de l'article doit contenir au moins 2 caractères.")
      .max(120, "Le nom de l'article ne doit pas dépasser 120 caractères.")
      .optional(),
    description: optionalNullableDescription(500),
    priceMinor: z.coerce
      .number()
      .int('Le prix doit être un entier en unité mineure.')
      .min(0, 'Le prix ne peut pas être négatif.')
      .max(100_000_000, 'Le prix saisi dépasse le plafond autorisé.')
      .optional(),
    currency: currencyCodeSchema.optional(),
    prepTimeMinutes: z
      .preprocess(
        (raw) => (raw === '' || raw === null ? null : raw),
        z.coerce
          .number()
          .int('Le temps de préparation doit être un nombre entier de minutes.')
          .min(1, 'Le temps de préparation doit être supérieur à 0 minute.')
          .max(480, 'Le temps de préparation ne doit pas dépasser 480 minutes.')
          .nullable()
      )
      .optional(),
    isAvailable: z.boolean().optional(),
    isFeatured: z.boolean().optional(),
    sortOrder: z.coerce
      .number()
      .int("L'ordre d'affichage doit être un entier.")
      .min(0, "L'ordre d'affichage doit être positif ou nul.")
      .max(9999, "L'ordre d'affichage est trop élevé.")
      .optional(),
  })
  .refine((data) => Object.values(data).some((v) => v !== undefined), {
    message: "Aucune modification fournie pour l'article.",
  });

export type CurrencyCodeValue = z.infer<typeof currencyCodeSchema>;
export type CreateMenuCategoryInput = z.infer<typeof createMenuCategorySchema>;
export type UpdateMenuCategoryInput = z.infer<typeof updateMenuCategorySchema>;
export type CreateMenuItemInput = z.infer<typeof createMenuItemSchema>;
export type UpdateMenuItemInput = z.infer<typeof updateMenuItemSchema>;

