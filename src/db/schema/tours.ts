import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  doublePrecision,
  foreignKey,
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
  hotspotKindEnum,
  processingStatusEnum,
  roomCategoryEnum,
  tourLevelEnum,
} from './enums';
import { establishments } from './establishments';

export interface HotspotMetadata {
  icon?: string;
  priceCents?: number;
  currency?: string;
  targetYaw?: number;
  targetPitch?: number;
  externalUrl?: string;
}

export const tours = pgTable(
  'tours',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    establishmentId: uuid('establishment_id')
      .notNull()
      .references(() => establishments.id, { onDelete: 'cascade' }),
    slug: text('slug').notNull(),
    title: text('title').notNull(),
    description: text('description'),
    level: tourLevelEnum('level').default('panorama_360').notNull(),
    isPublished: boolean('is_published').default(false).notNull(),
    publishedAt: timestamp('published_at', { withTimezone: true }),
    qrCodeSlug: text('qr_code_slug').notNull().unique(),
    initialSceneId: uuid('initial_scene_id'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    unique('tours_establishment_id_id_uq').on(table.establishmentId, table.id),
    unique('tours_establishment_slug_uq').on(table.establishmentId, table.slug),
    index('tours_establishment_published_idx').on(
      table.establishmentId,
      table.isPublished
    ),
  ]
);

export const scenes = pgTable(
  'scenes',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    establishmentId: uuid('establishment_id').notNull(),
    tourId: uuid('tour_id').notNull(),
    title: text('title').notNull(),
    roomCategory: roomCategoryEnum('room_category').default('other').notNull(),
    sortOrder: integer('sort_order').default(0).notNull(),
    // Angles en radians pour Photo Sphere Viewer ; FOV en degrés
    initialYaw: doublePrecision('initial_yaw').default(0).notNull(),
    initialPitch: doublePrecision('initial_pitch').default(0).notNull(),
    initialFov: doublePrecision('initial_fov').default(75).notNull(),
    // Variantes progressives pour réseaux mobiles lents
    fallbackImageKey: text('fallback_image_key'),
    thumbnailKey: text('thumbnail_key'),
    previewImageKey: text('preview_image_key'),
    fullImageKey: text('full_image_key'),
    tileManifestKey: text('tile_manifest_key'),
    widthPx: integer('width_px'),
    heightPx: integer('height_px'),
    fileSizeBytes: integer('file_size_bytes'),
    processingStatus: processingStatusEnum('processing_status')
      .default('pending')
      .notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    unique('scenes_establishment_id_id_uq').on(table.establishmentId, table.id),
    foreignKey({
      columns: [table.establishmentId, table.tourId],
      foreignColumns: [tours.establishmentId, tours.id],
      name: 'scenes_establishment_tour_fk',
    }).onDelete('cascade'),
    check(
      'scenes_pitch_range_chk',
      sql`${table.initialPitch} >= -1.5708 AND ${table.initialPitch} <= 1.5708`
    ),
    check(
      'scenes_fov_range_chk',
      sql`${table.initialFov} >= 20 AND ${table.initialFov} <= 120`
    ),
    index('scenes_tour_sort_idx').on(table.tourId, table.sortOrder),
    index('scenes_establishment_idx').on(table.establishmentId),
  ]
);

export const hotspots = pgTable(
  'hotspots',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    establishmentId: uuid('establishment_id').notNull(),
    sceneId: uuid('scene_id').notNull(),
    targetSceneId: uuid('target_scene_id'),
    kind: hotspotKindEnum('kind').default('navigation').notNull(),
    label: text('label').notNull(),
    description: text('description'),
    // Coordonnées sphériques en radians
    yaw: doublePrecision('yaw').notNull(),
    pitch: doublePrecision('pitch').notNull(),
    metadataJson: jsonb('metadata_json').$type<HotspotMetadata>(),
    sortOrder: integer('sort_order').default(0).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    foreignKey({
      columns: [table.establishmentId, table.sceneId],
      foreignColumns: [scenes.establishmentId, scenes.id],
      name: 'hotspots_establishment_scene_fk',
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.establishmentId, table.targetSceneId],
      foreignColumns: [scenes.establishmentId, scenes.id],
      name: 'hotspots_establishment_target_scene_fk',
    }).onDelete('cascade'),
    check(
      'hotspots_pitch_range_chk',
      sql`${table.pitch} >= -1.5708 AND ${table.pitch} <= 1.5708`
    ),
    check(
      'hotspots_no_self_loop_chk',
      sql`${table.targetSceneId} IS NULL OR ${table.targetSceneId} <> ${table.sceneId}`
    ),
    check(
      'hotspots_navigation_target_chk',
      sql`${table.kind} <> 'navigation' OR ${table.targetSceneId} IS NOT NULL`
    ),
    index('hotspots_scene_idx').on(table.sceneId, table.sortOrder),
    index('hotspots_establishment_idx').on(table.establishmentId),
  ]
);

export type Tour = typeof tours.$inferSelect;
export type NewTour = typeof tours.$inferInsert;
export type Scene = typeof scenes.$inferSelect;
export type NewScene = typeof scenes.$inferInsert;
export type Hotspot = typeof hotspots.$inferSelect;
export type NewHotspot = typeof hotspots.$inferInsert;

