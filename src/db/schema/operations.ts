import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  doublePrecision,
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
  cashSessionStatusEnum,
  currencyCodeEnum,
  inventoryMovementTypeEnum,
  inventoryUnitEnum,
  shiftStationEnum,
  shiftStatusEnum,
} from './enums';
import { establishments } from './establishments';

export const inventoryItems = pgTable(
  'inventory_items',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    establishmentId: uuid('establishment_id')
      .notNull()
      .references(() => establishments.id, { onDelete: 'cascade' }),
    menuItemId: uuid('menu_item_id'),
    sku: text('sku').notNull(),
    name: text('name').notNull(),
    category: text('category').default('cuisine').notNull(),
    unit: inventoryUnitEnum('unit').default('unit').notNull(),
    currentQty: doublePrecision('current_qty').default(0).notNull(),
    reorderThreshold: doublePrecision('reorder_threshold').default(0).notNull(),
    unitCostMinor: integer('unit_cost_minor').default(0).notNull(),
    currency: currencyCodeEnum('currency').default('XOF').notNull(),
    supplierName: text('supplier_name'),
    isActive: boolean('is_active').default(true).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    unique('inventory_items_establishment_id_id_uq').on(
      table.establishmentId,
      table.id
    ),
    unique('inventory_items_establishment_sku_uq').on(
      table.establishmentId,
      table.sku
    ),
    check('inventory_items_qty_non_neg_chk', sql`${table.currentQty} >= 0`),
    check(
      'inventory_items_threshold_non_neg_chk',
      sql`${table.reorderThreshold} >= 0`
    ),
    check('inventory_items_cost_non_neg_chk', sql`${table.unitCostMinor} >= 0`),
    index('inventory_items_establishment_active_idx').on(
      table.establishmentId,
      table.isActive
    ),
  ]
);

export const inventoryMovements = pgTable(
  'inventory_movements',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    establishmentId: uuid('establishment_id')
      .notNull()
      .references(() => establishments.id, { onDelete: 'cascade' }),
    itemId: uuid('item_id').notNull(),
    actorUserId: uuid('actor_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    movementType: inventoryMovementTypeEnum('movement_type').notNull(),
    deltaQty: doublePrecision('delta_qty').notNull(),
    balanceAfter: doublePrecision('balance_after').notNull(),
    unitCostMinor: integer('unit_cost_minor'),
    notes: text('notes'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    check('inventory_movements_delta_non_zero_chk', sql`${table.deltaQty} <> 0`),
    check(
      'inventory_movements_balance_non_neg_chk',
      sql`${table.balanceAfter} >= 0`
    ),
    check(
      'inventory_movements_cost_non_neg_chk',
      sql`${table.unitCostMinor} IS NULL OR ${table.unitCostMinor} >= 0`
    ),
    index('inventory_movements_item_created_idx').on(
      table.establishmentId,
      table.itemId,
      table.createdAt
    ),
  ]
);

export const cashRegisterSessions = pgTable(
  'cash_register_sessions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    establishmentId: uuid('establishment_id')
      .notNull()
      .references(() => establishments.id, { onDelete: 'cascade' }),
    openedByUserId: uuid('opened_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    closedByUserId: uuid('closed_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    registerName: text('register_name').default('Caisse principale').notNull(),
    status: cashSessionStatusEnum('status').default('open').notNull(),
    openingFloatMinor: integer('opening_float_minor').default(0).notNull(),
    expectedCashMinor: integer('expected_cash_minor').default(0).notNull(),
    countedCashMinor: integer('counted_cash_minor'),
    varianceMinor: integer('variance_minor').default(0).notNull(),
    mobileAndCardMinor: integer('mobile_and_card_minor').default(0).notNull(),
    currency: currencyCodeEnum('currency').default('XOF').notNull(),
    notes: text('notes'),
    openedAt: timestamp('opened_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
    closedAt: timestamp('closed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    check(
      'cash_register_opening_non_neg_chk',
      sql`${table.openingFloatMinor} >= 0`
    ),
    check(
      'cash_register_expected_non_neg_chk',
      sql`${table.expectedCashMinor} >= 0`
    ),
    check(
      'cash_register_counted_non_neg_chk',
      sql`${table.countedCashMinor} IS NULL OR ${table.countedCashMinor} >= 0`
    ),
    check(
      'cash_register_mobile_card_non_neg_chk',
      sql`${table.mobileAndCardMinor} >= 0`
    ),
    index('cash_register_est_status_idx').on(
      table.establishmentId,
      table.status,
      table.openedAt
    ),
  ]
);

export const staffShifts = pgTable(
  'staff_shifts',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    establishmentId: uuid('establishment_id')
      .notNull()
      .references(() => establishments.id, { onDelete: 'cascade' }),
    staffUserId: uuid('staff_user_id').notNull(),
    station: shiftStationEnum('station').default('salle').notNull(),
    roleLabel: text('role_label').notNull(),
    startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
    endsAt: timestamp('ends_at', { withTimezone: true }).notNull(),
    status: shiftStatusEnum('status').default('scheduled').notNull(),
    notes: text('notes'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    check(
      'staff_shifts_time_range_chk',
      sql`${table.endsAt} > ${table.startsAt}`
    ),
    index('staff_shifts_est_starts_idx').on(
      table.establishmentId,
      table.startsAt
    ),
    index('staff_shifts_staff_user_idx').on(
      table.establishmentId,
      table.staffUserId,
      table.startsAt
    ),
  ]
);

export type InventoryItem = typeof inventoryItems.$inferSelect;
export type NewInventoryItem = typeof inventoryItems.$inferInsert;
export type InventoryMovement = typeof inventoryMovements.$inferSelect;
export type NewInventoryMovement = typeof inventoryMovements.$inferInsert;
export type CashRegisterSession = typeof cashRegisterSessions.$inferSelect;
export type NewCashRegisterSession = typeof cashRegisterSessions.$inferInsert;
export type StaffShift = typeof staffShifts.$inferSelect;
export type NewStaffShift = typeof staffShifts.$inferInsert;

