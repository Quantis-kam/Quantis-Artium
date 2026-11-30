import { z } from 'zod';
import { paymentProviderSchema } from '@/lib/payments/schemas';

export const serviceModeSchema = z.enum(['dine_in', 'takeaway', 'delivery']);

export const orderStatusSchema = z.enum([
  'pending_payment',
  'confirmed',
  'preparing',
  'ready',
  'served',
  'cancelled',
]);

const optionalNullableNote = (maxLen: number) =>
  z
    .string()
    .trim()
    .max(maxLen, `Les instructions ne doivent pas dépasser ${maxLen} caractères.`)
    .nullable()
    .optional()
    .transform((value) => {
      if (value === undefined || value === null || value.length === 0) {
        return null;
      }
      return value;
    });

export const orderLineInputSchema = z.object({
  menuItemId: z.string().uuid("Identifiant d'article invalide."),
  quantity: z.coerce
    .number()
    .int('La quantité doit être un nombre entier.')
    .min(1, 'La quantité minimale par article est de 1.')
    .max(50, 'La quantité maximale par ligne est de 50.'),
  notes: optionalNullableNote(160),
});

export const createPublicOrderSchema = z
  .object({
    serviceMode: serviceModeSchema,
    tableLabel: z
      .string()
      .trim()
      .max(40, 'Le numéro de table ne doit pas dépasser 40 caractères.')
      .nullable()
      .optional()
      .transform((value) =>
        value && value.length > 0 ? value : null
      ),
    customerName: z
      .string()
      .trim()
      .min(2, 'Veuillez indiquer votre nom (minimum 2 caractères).')
      .max(80, 'Le nom ne doit pas dépasser 80 caractères.'),
    customerPhone: z
      .string()
      .trim()
      .min(6, 'Veuillez indiquer un numéro de téléphone valide.')
      .max(25, 'Le numéro de téléphone est trop long.')
      .regex(
        /^[+\d\s().-]+$/,
        'Le numéro de téléphone contient des caractères non autorisés.'
      ),
    notes: optionalNullableNote(300),
    deliveryZoneId: z
      .string()
      .uuid('Zone de livraison invalide.')
      .nullable()
      .optional(),
    deliveryAddress: optionalNullableNote(240),
    deliveryLandmarks: optionalNullableNote(240),
    customerLat: z.number().min(-90).max(90).nullable().optional(),
    customerLng: z.number().min(-180).max(180).nullable().optional(),
    paymentProvider: paymentProviderSchema.default('cash_on_site'),
    items: z
      .array(orderLineInputSchema)
      .min(1, 'Votre panier est vide.')
      .max(50, 'La commande dépasse le nombre maximal de lignes autorisé.'),
  })
  .superRefine((data, ctx) => {
    if (data.serviceMode === 'dine_in' && !data.tableLabel) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['tableLabel'],
        message: 'Veuillez indiquer votre numéro ou nom de table.',
      });
    }

    if (data.serviceMode === 'delivery') {
      if (!data.deliveryZoneId) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['deliveryZoneId'],
          message: 'Veuillez choisir votre zone de livraison.',
        });
      }
      if (!data.deliveryAddress || data.deliveryAddress.length < 5) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['deliveryAddress'],
          message:
            'Veuillez indiquer votre adresse de livraison (minimum 5 caractères).',
        });
      }
    }
  });

export const updateOrderStatusSchema = z.object({
  status: orderStatusSchema,
});

export type CreatePublicOrderInput = z.infer<typeof createPublicOrderSchema>;
export type UpdateOrderStatusInput = z.infer<typeof updateOrderStatusSchema>;

