import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { currencyCodeEnum } from './enums';
import { establishments } from './establishments';

export const menuCategories = pgTable(
  'menu_categories',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    establishmentId: uuid('establishment_id')
      .notNull()
      .references(() => establishments.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    description: text('description'),
    sortOrder: integer('sort_order').default(0).notNull(),
    isActive: boolean('is_active').default(true).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    unique('menu_categories_establishment_id_id_uq').on(
      table.establishmentId,
      table.id
    ),
    index('menu_categories_establishment_sort_idx').on(
      table.establishmentId,
      table.sortOrder
    ),
  ]
);

export const menuItems = pgTable(
  'menu_items',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    establishmentId: uuid('establishment_id').notNull(),
    categoryId: uuid('category_id').notNull(),
    name: text('name').notNull(),
    description: text('description'),
    priceMinor: integer('price_minor').notNull(),
    currency: currencyCodeEnum('currency').default('XOF').notNull(),
    imageKey: text('image_key'),
    prepTimeMinutes: integer('prep_time_minutes'),
    isAvailable: boolean('is_available').default(true).notNull(),
    isFeatured: boolean('is_featured').default(false).notNull(),
    sortOrder: integer('sort_order').default(0).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    unique('menu_items_establishment_id_id_uq').on(
      table.establishmentId,
      table.id
    ),
    foreignKey({
      columns: [table.establishmentId, table.categoryId],
      foreignColumns: [menuCategories.establishmentId, menuCategories.id],
      name: 'menu_items_establishment_category_fk',
    }).onDelete('cascade'),
    check('menu_items_price_non_neg_chk', sql`${table.priceMinor} >= 0`),
    check(
      'menu_items_prep_time_pos_chk',
      sql`${table.prepTimeMinutes} IS NULL OR ${table.prepTimeMinutes} > 0`
    ),
    index('menu_items_category_sort_idx').on(table.categoryId, table.sortOrder),
    index('menu_items_establishment_idx').on(table.establishmentId),
  ]
);

export type MenuCategory = typeof menuCategories.$inferSelect;
export type NewMenuCategory = typeof menuCategories.$inferInsert;
export type MenuItem = typeof menuItems.$inferSelect;
export type NewMenuItem = typeof menuItems.$inferInsert;

