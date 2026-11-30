import { z } from 'zod';

export const roomCategorySchema = z.enum([
  'lobby',
  'dining_room',
  'terrace',
  'suite',
  'room',
  'bar',
  'pool',
  'facade',
  'other',
]);

export const createTourSchema = z.object({
  title: z
    .string()
    .trim()
    .min(2, 'Le titre de la visite doit contenir au moins 2 caractères.')
    .max(120, 'Le titre de la visite est trop long.'),
  description: z
    .string()
    .trim()
    .max(500, 'La description ne doit pas dépasser 500 caractères.')
    .optional()
    .transform((v) => (v && v.length > 0 ? v : undefined)),
});

export const createSceneMetadataSchema = z.object({
  title: z
    .string()
    .trim()
    .min(2, 'Le titre de la scène doit contenir au moins 2 caractères.')
    .max(120, 'Le titre de la scène est trop long.'),
  roomCategory: roomCategorySchema.default('other'),
  initialYaw: z.coerce
    .number()
    .finite()
    .min(-6.2832, 'Angle horizontal invalide.')
    .max(6.2832, 'Angle horizontal invalide.')
    .default(0),
  initialPitch: z.coerce
    .number()
    .finite()
    .min(-1.5708, 'Angle vertical hors limites.')
    .max(1.5708, 'Angle vertical hors limites.')
    .default(0),
  initialFov: z.coerce
    .number()
    .finite()
    .min(20, 'Le champ de vision doit être compris entre 20° et 120°.')
    .max(120, 'Le champ de vision doit être compris entre 20° et 120°.')
    .default(75),
});

export type CreateTourInput = z.infer<typeof createTourSchema>;
export type CreateSceneMetadataInput = z.infer<typeof createSceneMetadataSchema>;
export type RoomCategoryValue = z.infer<typeof roomCategorySchema>;

export const hotspotKindSchema = z.enum([
  'navigation',
  'info',
  'menu_item',
  'booking_spot',
]);

export const updateTourSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(2, 'Le titre de la visite doit contenir au moins 2 caractères.')
      .max(120, 'Le titre de la visite est trop long.')
      .optional(),
    description: z
      .string()
      .trim()
      .max(500, 'La description ne doit pas dépasser 500 caractères.')
      .nullable()
      .optional(),
    initialSceneId: z
      .string()
      .uuid('Identifiant de scène initiale invalide.')
      .optional(),
    isPublished: z.boolean().optional(),
  })
  .refine(
    (data) =>
      data.title !== undefined ||
      data.description !== undefined ||
      data.initialSceneId !== undefined ||
      data.isPublished !== undefined,
    'Aucune modification fournie.'
  );

export const updateSceneSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(2, 'Le titre de la scène doit contenir au moins 2 caractères.')
      .max(120, 'Le titre de la scène est trop long.')
      .optional(),
    roomCategory: roomCategorySchema.optional(),
    initialYaw: z
      .number()
      .finite()
      .min(-6.2832, 'Angle horizontal invalide.')
      .max(6.2832, 'Angle horizontal invalide.')
      .optional(),
    initialPitch: z
      .number()
      .finite()
      .min(-1.5708, 'Angle vertical hors limites.')
      .max(1.5708, 'Angle vertical hors limites.')
      .optional(),
    initialFov: z
      .number()
      .finite()
      .min(20, 'Le champ de vision doit être compris entre 20° et 120°.')
      .max(120, 'Le champ de vision doit être compris entre 20° et 120°.')
      .optional(),
    sortOrder: z.number().int().min(0).optional(),
  })
  .refine(
    (data) =>
      data.title !== undefined ||
      data.roomCategory !== undefined ||
      data.initialYaw !== undefined ||
      data.initialPitch !== undefined ||
      data.initialFov !== undefined ||
      data.sortOrder !== undefined,
    'Aucune modification fournie.'
  );

export const createHotspotSchema = z
  .object({
    kind: hotspotKindSchema.default('navigation'),
    targetSceneId: z
      .string()
      .uuid('Identifiant de scène cible invalide.')
      .nullable()
      .optional()
      .transform((v) => v ?? null),
    label: z
      .string()
      .trim()
      .min(1, 'Le libellé du point cliquable est requis.')
      .max(80, 'Le libellé ne doit pas dépasser 80 caractères.'),
    description: z
      .string()
      .trim()
      .max(300, 'La description ne doit pas dépasser 300 caractères.')
      .nullable()
      .optional()
      .transform((v) => (v && v.length > 0 ? v : null)),
    yaw: z
      .number()
      .finite()
      .min(-6.2832, 'Angle horizontal invalide.')
      .max(6.2832, 'Angle horizontal invalide.'),
    pitch: z
      .number()
      .finite()
      .min(-1.5708, 'Angle vertical hors limites.')
      .max(1.5708, 'Angle vertical hors limites.'),
  })
  .refine(
    (data) => data.kind !== 'navigation' || data.targetSceneId !== null,
    'Veuillez choisir la pièce de destination.'
  );

export const updateHotspotSchema = z
  .object({
    kind: hotspotKindSchema.optional(),
    targetSceneId: z
      .string()
      .uuid('Identifiant de scène cible invalide.')
      .nullable()
      .optional(),
    label: z
      .string()
      .trim()
      .min(1, 'Le libellé du point cliquable est requis.')
      .max(80, 'Le libellé ne doit pas dépasser 80 caractères.')
      .optional(),
    description: z
      .string()
      .trim()
      .max(300, 'La description ne doit pas dépasser 300 caractères.')
      .nullable()
      .optional(),
    yaw: z
      .number()
      .finite()
      .min(-6.2832, 'Angle horizontal invalide.')
      .max(6.2832, 'Angle horizontal invalide.')
      .optional(),
    pitch: z
      .number()
      .finite()
      .min(-1.5708, 'Angle vertical hors limites.')
      .max(1.5708, 'Angle vertical hors limites.')
      .optional(),
  })
  .refine(
    (data) =>
      data.kind !== undefined ||
      data.targetSceneId !== undefined ||
      data.label !== undefined ||
      data.description !== undefined ||
      data.yaw !== undefined ||
      data.pitch !== undefined,
    'Aucune modification fournie.'
  );

export type HotspotKindValue = z.infer<typeof hotspotKindSchema>;
export type UpdateTourInput = z.infer<typeof updateTourSchema>;
export type UpdateSceneInput = z.infer<typeof updateSceneSchema>;
export type CreateHotspotInput = z.infer<typeof createHotspotSchema>;
export type UpdateHotspotInput = z.infer<typeof updateHotspotSchema>;

export const ALL_ROOM_CATEGORIES: readonly RoomCategoryValue[] =
  roomCategorySchema.options;
export const ALL_HOTSPOT_KINDS: readonly HotspotKindValue[] =
  hotspotKindSchema.options;

