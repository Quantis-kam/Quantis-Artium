import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import {
  spatialFileFormatEnum,
  spatialPinKindEnum,
  tourLevelEnum,
} from './enums';
import { establishments } from './establishments';

export interface CameraPreset3D {
  position: [number, number, number];
  target: [number, number, number];
  dollhousePosition?: [number, number, number];
  dollhouseTarget?: [number, number, number];
  fov?: number;
}

export interface FloorplanZoneBox {
  id: string;
  label: string;
  x: number;
  z: number;
  width: number;
  depth: number;
  height?: number;
  color?: string;
}

export interface FloorplanConfig3D {
  widthMeters: number;
  depthMeters: number;
  wallHeightMeters?: number;
  floorColor?: string;
  wallColor?: string;
  zones?: FloorplanZoneBox[];
}

export interface SpatialPinMetadata {
  cameraYaw?: number;
  cameraPitch?: number;
  shape?: 'table_round' | 'table_rect' | 'bed' | 'beacon';
  widthMeters?: number;
  depthMeters?: number;
}

export const immersiveSpaces = pgTable(
  'immersive_spaces',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    establishmentId: uuid('establishment_id')
      .notNull()
      .references(() => establishments.id, { onDelete: 'cascade' }),
    tourId: uuid('tour_id'),
    slug: text('slug').notNull(),
    title: text('title').notNull(),
    description: text('description'),
    level: tourLevelEnum('level').default('model_3d').notNull(),
    fileFormat: spatialFileFormatEnum('file_format')
      .default('procedural_plan')
      .notNull(),
    modelAssetKey: text('model_asset_key'),
    mobileAssetKey: text('mobile_asset_key'),
    thumbnailKey: text('thumbnail_key'),
    fileSizeBytes: integer('file_size_bytes').default(0).notNull(),
    mobileFileSizeBytes: integer('mobile_file_size_bytes').default(0).notNull(),
    defaultCameraJson: jsonb('default_camera_json').$type<CameraPreset3D>(),
    floorplanConfigJson: jsonb('floorplan_config_json').$type<FloorplanConfig3D>(),
    isPublished: boolean('is_published').default(false).notNull(),
    publishedAt: timestamp('published_at', { withTimezone: true }),
    sortOrder: integer('sort_order').default(0).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    unique('immersive_spaces_establishment_id_id_uq').on(
      table.establishmentId,
      table.id
    ),
    unique('immersive_spaces_establishment_slug_uq').on(
      table.establishmentId,
      table.slug
    ),
    check(
      'immersive_spaces_level_chk',
      sql`${table.level} IN ('scan_3d', 'model_3d')`
    ),
    check(
      'immersive_spaces_file_size_non_neg_chk',
      sql`${table.fileSizeBytes} >= 0 AND ${table.mobileFileSizeBytes} >= 0`
    ),
    index('immersive_spaces_establishment_pub_idx').on(
      table.establishmentId,
      table.isPublished,
      table.sortOrder
    ),
  ]
);

export const spatialPins = pgTable(
  'spatial_pins',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    establishmentId: uuid('establishment_id')
      .notNull()
      .references(() => establishments.id, { onDelete: 'cascade' }),
    spaceId: uuid('space_id').notNull(),
    resourceId: uuid('resource_id'),
    menuItemId: uuid('menu_item_id'),
    kind: spatialPinKindEnum('kind').default('resource').notNull(),
    label: text('label').notNull(),
    description: text('description'),
    posX: doublePrecision('pos_x').default(0).notNull(),
    posY: doublePrecision('pos_y').default(0.9).notNull(),
    posZ: doublePrecision('pos_z').default(0).notNull(),
    color: text('color').default('#d9b26f').notNull(),
    metadataJson: jsonb('metadata_json').$type<SpatialPinMetadata>(),
    sortOrder: integer('sort_order').default(0).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index('spatial_pins_space_sort_idx').on(table.spaceId, table.sortOrder),
    index('spatial_pins_establishment_idx').on(table.establishmentId),
    index('spatial_pins_resource_idx').on(table.resourceId),
  ]
);

export type ImmersiveSpace = typeof immersiveSpaces.$inferSelect;
export type NewImmersiveSpace = typeof immersiveSpaces.$inferInsert;
export type SpatialPin = typeof spatialPins.$inferSelect;
export type NewSpatialPin = typeof spatialPins.$inferInsert;

