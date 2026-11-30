import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { users } from './auth';
import {
  currencyCodeEnum,
  reservationStatusEnum,
  resourceKindEnum,
} from './enums';
import { establishments } from './establishments';

export const bookableResources = pgTable(
  'bookable_resources',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    establishmentId: uuid('establishment_id')
      .notNull()
      .references(() => establishments.id, { onDelete: 'cascade' }),
    kind: resourceKindEnum('kind').notNull(),
    code: text('code').notNull(),
    name: text('name').notNull(),
    capacity: integer('capacity').default(2).notNull(),
    basePriceMinor: integer('base_price_minor').default(0).notNull(),
    currency: currencyCodeEnum('currency').default('XOF').notNull(),
    sceneId: uuid('scene_id'),
    isActive: boolean('is_active').default(true).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    unique('bookable_resources_establishment_id_id_uq').on(
      table.establishmentId,
      table.id
    ),
    unique('bookable_resources_establishment_code_uq').on(
      table.establishmentId,
      table.code
    ),
    check('bookable_resources_capacity_pos_chk', sql`${table.capacity} > 0`),
    check(
      'bookable_resources_price_non_neg_chk',
      sql`${table.basePriceMinor} >= 0`
    ),
    index('bookable_resources_establishment_kind_idx').on(
      table.establishmentId,
      table.kind,
      table.isActive
    ),
  ]
);

export const reservations = pgTable(
  'reservations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    establishmentId: uuid('establishment_id')
      .notNull()
      .references(() => establishments.id, { onDelete: 'cascade' }),
    resourceId: uuid('resource_id'),
    customerUserId: uuid('customer_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    reservationCode: text('reservation_code').notNull(),
    kind: resourceKindEnum('kind').notNull(),
    guestName: text('guest_name').notNull(),
    guestPhone: text('guest_phone').notNull(),
    guestEmail: text('guest_email'),
    partySize: integer('party_size').default(2).notNull(),
    startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
    endsAt: timestamp('ends_at', { withTimezone: true }).notNull(),
    status: reservationStatusEnum('status').default('pending').notNull(),
    depositMinor: integer('deposit_minor').default(0).notNull(),
    currency: currencyCodeEnum('currency').default('XOF').notNull(),
    notes: text('notes'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    unique('reservations_establishment_id_id_uq').on(
      table.establishmentId,
      table.id
    ),
    unique('reservations_establishment_code_uq').on(
      table.establishmentId,
      table.reservationCode
    ),
    check(
      'reservations_time_range_chk',
      sql`${table.endsAt} > ${table.startsAt}`
    ),
    check('reservations_party_pos_chk', sql`${table.partySize} > 0`),
    check(
      'reservations_deposit_non_neg_chk',
      sql`${table.depositMinor} >= 0`
    ),
    index('reservations_establishment_window_idx').on(
      table.establishmentId,
      table.startsAt,
      table.endsAt
    ),
    index('reservations_resource_window_idx').on(
      table.resourceId,
      table.startsAt,
      table.endsAt
    ),
  ]
);

export type BookableResource = typeof bookableResources.$inferSelect;
export type NewBookableResource = typeof bookableResources.$inferInsert;
export type Reservation = typeof reservations.$inferSelect;
export type NewReservation = typeof reservations.$inferInsert;

