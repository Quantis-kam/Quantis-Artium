import { z } from 'zod';

export const INVENTORY_UNITS = ['unit', 'kg', 'l', 'bottle', 'pack'] as const;
export const INVENTORY_MOVEMENT_TYPES = [
  'restock',
  'sale_deduction',
  'adjustment',
  'waste',
] as const;
export const SHIFT_STATIONS = [
  'salle',
  'cuisine',
  'accueil',
  'livraison',
  'management',
] as const;
export const SHIFT_STATUSES = [
  'scheduled',
  'confirmed',
  'completed',
  'absent',
] as const;

export const createInventoryItemSchema = z.object({
  sku: z
    .string()
    .trim()
    .min(2, 'Le code article (SKU) doit contenir au moins 2 caractères.')
    .max(40, 'Le code article est trop long.')
    .regex(/^[a-zA-Z0-9_-]+$/, 'Le code SKU ne doit contenir que des lettres, chiffres, - ou _.'),
  name: z
    .string()
    .trim()
    .min(2, 'Le nom de l’article doit contenir au moins 2 caractères.')
    .max(120),
  category: z.string().trim().min(2).max(50).default('cuisine'),
  unit: z.enum(INVENTORY_UNITS).default('unit'),
  currentQty: z.coerce.number().finite().min(0).max(1_000_000).default(0),
  reorderThreshold: z.coerce.number().finite().min(0).max(1_000_000).default(0),
  unitCostMinor: z.coerce.number().int().min(0).max(100_000_000).default(0),
  currency: z.enum(['XOF', 'XAF', 'EUR']).default('XOF'),
  menuItemId: z
    .preprocess(
      (val) => (val === '' ? null : val),
      z.string().uuid('Article du menu invalide.').nullable().optional()
    ),
  supplierName: z
    .string()
    .trim()
    .max(120)
    .nullable()
    .optional()
    .transform((val) => (val && val.length > 0 ? val : null)),
});

export const updateInventoryItemSchema = createInventoryItemSchema
  .omit({ currentQty: true })
  .partial()
  .extend({
    isActive: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Aucune modification fournie.',
  });

export const createInventoryMovementSchema = z.object({
  movementType: z.enum(INVENTORY_MOVEMENT_TYPES),
  quantity: z.coerce
    .number()
    .finite()
    .refine((n) => n !== 0, 'La quantité du mouvement doit être non nulle.'),
  unitCostMinor: z
    .preprocess(
      (val) => (val === '' || val === undefined ? null : val),
      z.coerce.number().int().min(0).max(100_000_000).nullable().optional()
    ),
  notes: z
    .string()
    .trim()
    .max(250)
    .nullable()
    .optional()
    .transform((val) => (val && val.length > 0 ? val : null)),
});

export const openCashSessionSchema = z.object({
  registerName: z
    .string()
    .trim()
    .min(2)
    .max(80)
    .default('Caisse principale'),
  openingFloatMinor: z.coerce.number().int().min(0).max(100_000_000).default(0),
  currency: z.enum(['XOF', 'XAF', 'EUR']).default('XOF'),
  notes: z
    .string()
    .trim()
    .max(300)
    .nullable()
    .optional()
    .transform((val) => (val && val.length > 0 ? val : null)),
});

export const closeCashSessionSchema = z.object({
  countedCashMinor: z.coerce.number().int().min(0).max(500_000_000),
  notes: z
    .string()
    .trim()
    .max(300)
    .nullable()
    .optional()
    .transform((val) => (val && val.length > 0 ? val : null)),
});

export const createStaffShiftSchema = z
  .object({
    staffUserId: z.string().uuid('Collaborateur invalide.'),
    station: z.enum(SHIFT_STATIONS).default('salle'),
    roleLabel: z
      .string()
      .trim()
      .min(2, 'Veuillez indiquer le poste occupé.')
      .max(80),
    startsAt: z.string().datetime({ message: 'Date de début invalide.' }),
    endsAt: z.string().datetime({ message: 'Date de fin invalide.' }),
    notes: z
      .string()
      .trim()
      .max(250)
      .nullable()
      .optional()
      .transform((val) => (val && val.length > 0 ? val : null)),
  })
  .refine((data) => new Date(data.endsAt) > new Date(data.startsAt), {
    message: "L'heure de fin doit être postérieure à l'heure de début.",
    path: ['endsAt'],
  });

export const updateStaffShiftSchema = z
  .object({
    station: z.enum(SHIFT_STATIONS).optional(),
    roleLabel: z.string().trim().min(2).max(80).optional(),
    startsAt: z.string().datetime().optional(),
    endsAt: z.string().datetime().optional(),
    status: z.enum(SHIFT_STATUSES).optional(),
    notes: z
      .string()
      .trim()
      .max(250)
      .nullable()
      .optional()
      .transform((val) => (val && val.length > 0 ? val : null)),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Aucune modification fournie.',
  });

export type CreateInventoryItemInput = z.infer<typeof createInventoryItemSchema>;
export type UpdateInventoryItemInput = z.infer<typeof updateInventoryItemSchema>;
export type CreateInventoryMovementInput = z.infer<
  typeof createInventoryMovementSchema
>;
export type OpenCashSessionInput = z.infer<typeof openCashSessionSchema>;
export type CloseCashSessionInput = z.infer<typeof closeCashSessionSchema>;
export type CreateStaffShiftInput = z.infer<typeof createStaffShiftSchema>;
export type UpdateStaffShiftInput = z.infer<typeof updateStaffShiftSchema>;

