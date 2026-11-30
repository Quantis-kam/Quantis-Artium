import { z } from 'zod';

const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email('Adresse e-mail invalide.')
  .max(255, 'Adresse e-mail trop longue.');

const passwordSchema = z
  .string()
  .min(8, 'Le mot de passe doit contenir au moins 8 caractères.')
  .max(128, 'Le mot de passe ne doit pas dépasser 128 caractères.');

const optionalPhoneSchema = z
  .string()
  .trim()
  .max(30, 'Numéro de téléphone trop long.')
  .optional()
  .transform((value) => (value && value.length > 0 ? value : undefined));

export const memberRoleSchema = z.enum(['owner', 'manager', 'staff', 'client']);

export const establishmentTypeSchema = z.enum([
  'hotel',
  'restaurant',
  'hotel_restaurant',
]);

const establishmentCoreShape = {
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
  country: z
    .string()
    .trim()
    .toUpperCase()
    .min(2, 'Code pays invalide.')
    .max(4, 'Code pays invalide.')
    .default('CI'),
};

export const loginSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
});

export const registerClientSchema = z.object({
  mode: z.literal('client'),
  fullName: z
    .string()
    .trim()
    .min(2, 'Le nom complet doit contenir au moins 2 caractères.')
    .max(100, 'Le nom complet est trop long.'),
  email: emailSchema,
  phone: optionalPhoneSchema,
  password: passwordSchema,
});

export const registerPartnerSchema = z.object({
  mode: z.literal('partner'),
  fullName: z
    .string()
    .trim()
    .min(2, 'Le nom complet doit contenir au moins 2 caractères.')
    .max(100, 'Le nom complet est trop long.'),
  email: emailSchema,
  phone: optionalPhoneSchema,
  password: passwordSchema,
  ...establishmentCoreShape,
});

export const createEstablishmentSchema = z.object({
  ...establishmentCoreShape,
  description: z
    .string()
    .trim()
    .max(600, 'La description est trop longue.')
    .optional()
    .transform((value) => (value && value.length > 0 ? value : undefined)),
  phone: optionalPhoneSchema,
  email: z
    .union([emailSchema, z.literal('')])
    .optional()
    .transform((value) => (value && value.length > 0 ? value : undefined)),
});

export const registerSchema = z.discriminatedUnion('mode', [
  registerClientSchema,
  registerPartnerSchema,
]);

export const switchEstablishmentSchema = z.object({
  establishmentId: z.string().uuid('Identifiant établissement invalide.'),
});

export const addMemberSchema = z.object({
  email: emailSchema,
  role: memberRoleSchema,
  fullName: z
    .string()
    .trim()
    .min(2, 'Le nom complet doit contenir au moins 2 caractères.')
    .max(100, 'Le nom complet est trop long.')
    .optional(),
  phone: optionalPhoneSchema,
  password: passwordSchema.optional(),
});

export const updateMemberSchema = z
  .object({
    role: memberRoleSchema.optional(),
    isActive: z.boolean().optional(),
  })
  .refine(
    (data) => data.role !== undefined || data.isActive !== undefined,
    'Aucune modification fournie.'
  );

export const updateOwnProfileSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, 'Le nom complet doit contenir au moins 2 caractères.')
    .max(100, 'Le nom complet est trop long.'),
  phone: z
    .string()
    .trim()
    .max(30, 'Numéro de téléphone trop long.')
    .nullable()
    .optional()
    .transform((value) => (value && value.length > 0 ? value : null)),
});

export type LoginInput = z.infer<typeof loginSchema>;
export type RegisterClientInput = z.infer<typeof registerClientSchema>;
export type RegisterPartnerInput = z.infer<typeof registerPartnerSchema>;
export type RegisterInput = z.infer<typeof registerSchema>;
export type CreateEstablishmentInput = z.infer<typeof createEstablishmentSchema>;
export type AddMemberInput = z.infer<typeof addMemberSchema>;
export type UpdateMemberInput = z.infer<typeof updateMemberSchema>;
export type UpdateOwnProfileInput = z.infer<typeof updateOwnProfileSchema>;

