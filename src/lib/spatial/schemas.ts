import { z } from 'zod';

export const IMMERSIVE_LEVELS = ['scan_3d', 'model_3d'] as const;
export type ImmersiveLevel = (typeof IMMERSIVE_LEVELS)[number];

export const SPATIAL_FILE_FORMATS = [
  'glb',
  'gltf',
  'ply',
  'splat',
  'procedural_plan',
] as const;

export const SPATIAL_PIN_KINDS = [
  'resource',
  'menu_spot',
  'camera_preset',
  'info',
] as const;

const vec3Schema = z.tuple([
  z.number().finite().min(-500).max(500),
  z.number().finite().min(-500).max(500),
  z.number().finite().min(-500).max(500),
]);

export const cameraPreset3DSchema = z.object({
  position: vec3Schema,
  target: vec3Schema,
  dollhousePosition: vec3Schema.optional(),
  dollhouseTarget: vec3Schema.optional(),
  fov: z.number().finite().min(20).max(110).optional(),
});

export const floorplanZoneBoxSchema = z.object({
  id: z.string().trim().min(1).max(60),
  label: z.string().trim().min(1).max(80),
  x: z.number().finite().min(-200).max(200),
  z: z.number().finite().min(-200).max(200),
  width: z.number().finite().min(0.5).max(200),
  depth: z.number().finite().min(0.5).max(200),
  height: z.number().finite().min(0.1).max(20).optional(),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .optional(),
});

export const floorplanConfig3DSchema = z.object({
  widthMeters: z.number().finite().min(2).max(200),
  depthMeters: z.number().finite().min(2).max(200),
  wallHeightMeters: z.number().finite().min(1).max(15).optional(),
  floorColor: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .optional(),
  wallColor: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .optional(),
  zones: z.array(floorplanZoneBoxSchema).max(40).optional(),
});

export const createImmersiveSpaceSchema = z.object({
  title: z
    .string()
    .trim()
    .min(2, "Le titre de l'espace 3D doit contenir au moins 2 caractères.")
    .max(120, "Le titre de l'espace 3D est trop long."),
  description: z
    .string()
    .trim()
    .max(500, 'La description ne doit pas dépasser 500 caractères.')
    .nullable()
    .optional()
    .transform((val) => (val && val.length > 0 ? val : null)),
  level: z.enum(IMMERSIVE_LEVELS).default('model_3d'),
  tourId: z
    .preprocess(
      (val) => (val === '' ? null : val),
      z.string().uuid('Identifiant de visite invalide.').nullable().optional()
    ),
  defaultCameraJson: cameraPreset3DSchema.nullable().optional(),
  floorplanConfigJson: floorplanConfig3DSchema.nullable().optional(),
  sortOrder: z.coerce.number().int().min(0).max(999).default(0),
});

export const updateImmersiveSpaceSchema = createImmersiveSpaceSchema
  .partial()
  .extend({
    isPublished: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Aucune modification fournie.',
  });

export const spatialPinMetadataSchema = z.object({
  cameraYaw: z.number().finite().optional(),
  cameraPitch: z.number().finite().optional(),
  shape: z.enum(['table_round', 'table_rect', 'bed', 'beacon']).optional(),
  widthMeters: z.number().finite().min(0.3).max(20).optional(),
  depthMeters: z.number().finite().min(0.3).max(20).optional(),
});

export const createSpatialPinSchema = z.object({
  kind: z.enum(SPATIAL_PIN_KINDS).default('resource'),
  label: z
    .string()
    .trim()
    .min(1, 'Veuillez saisir un libellé pour le repère 3D.')
    .max(80, 'Le libellé du repère est trop long.'),
  description: z
    .string()
    .trim()
    .max(300)
    .nullable()
    .optional()
    .transform((val) => (val && val.length > 0 ? val : null)),
  resourceId: z
    .preprocess(
      (val) => (val === '' ? null : val),
      z.string().uuid('Ressource réservable invalide.').nullable().optional()
    ),
  menuItemId: z
    .preprocess(
      (val) => (val === '' ? null : val),
      z.string().uuid('Article du menu invalide.').nullable().optional()
    ),
  posX: z.coerce.number().finite().min(-250).max(250).default(0),
  posY: z.coerce.number().finite().min(-50).max(50).default(0.9),
  posZ: z.coerce.number().finite().min(-250).max(250).default(0),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/, 'Couleur hexadécimale invalide.')
    .default('#d9b26f'),
  metadataJson: spatialPinMetadataSchema.nullable().optional(),
  sortOrder: z.coerce.number().int().min(0).max(999).default(0),
});

export const updateSpatialPinSchema = createSpatialPinSchema
  .partial()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Aucune modification fournie.',
  });

export type CreateImmersiveSpaceInput = z.infer<
  typeof createImmersiveSpaceSchema
>;
export type UpdateImmersiveSpaceInput = z.infer<
  typeof updateImmersiveSpaceSchema
>;
export type CreateSpatialPinInput = z.infer<typeof createSpatialPinSchema>;
export type UpdateSpatialPinInput = z.infer<typeof updateSpatialPinSchema>;

