import { sql } from 'drizzle-orm';
import {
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
import { users } from './auth';
import { currencyCodeEnum, orderStatusEnum, serviceModeEnum } from './enums';
import { establishments } from './establishments';

export const orders = pgTable(
  'orders',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    establishmentId: uuid('establishment_id')
      .notNull()
      .references(() => establishments.id, { onDelete: 'cascade' }),
    customerUserId: uuid('customer_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    orderNumber: text('order_number').notNull(),
    serviceMode: serviceModeEnum('service_mode').notNull(),
    tableLabel: text('table_label'),
    customerName: text('customer_name').notNull(),
    customerPhone: text('customer_phone').notNull(),
    notes: text('notes'),
    status: orderStatusEnum('status').default('pending_payment').notNull(),
    deliveryFeeMinor: integer('delivery_fee_minor').default(0).notNull(),
    totalMinor: integer('total_minor').notNull(),
    currency: currencyCodeEnum('currency').default('XOF').notNull(),
    confirmedAt: timestamp('confirmed_at', { withTimezone: true }),
    readyAt: timestamp('ready_at', { withTimezone: true }),
    servedAt: timestamp('served_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    unique('orders_establishment_id_id_uq').on(table.establishmentId, table.id),
    unique('orders_establishment_number_uq').on(
      table.establishmentId,
      table.orderNumber
    ),
    check('orders_total_non_neg_chk', sql`${table.totalMinor} >= 0`),
    check(
      'orders_delivery_fee_non_neg_chk',
      sql`${table.deliveryFeeMinor} >= 0`
    ),
    index('orders_establishment_status_idx').on(
      table.establishmentId,
      table.status,
      table.createdAt
    ),
    index('orders_customer_user_idx').on(table.customerUserId),
  ]
);

export const orderItems = pgTable(
  'order_items',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    establishmentId: uuid('establishment_id').notNull(),
    orderId: uuid('order_id').notNull(),
    menuItemId: uuid('menu_item_id'),
    itemName: text('item_name').notNull(),
    unitPriceMinor: integer('unit_price_minor').notNull(),
    quantity: integer('quantity').notNull(),
    lineTotalMinor: integer('line_total_minor').notNull(),
    notes: text('notes'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    foreignKey({
      columns: [table.establishmentId, table.orderId],
      foreignColumns: [orders.establishmentId, orders.id],
      name: 'order_items_establishment_order_fk',
    }).onDelete('cascade'),
    check('order_items_qty_pos_chk', sql`${table.quantity} > 0`),
    check(
      'order_items_price_non_neg_chk',
      sql`${table.unitPriceMinor} >= 0 AND ${table.lineTotalMinor} >= 0`
    ),
    index('order_items_order_idx').on(table.orderId),
    index('order_items_establishment_idx').on(table.establishmentId),
  ]
);

export type Order = typeof orders.$inferSelect;
export type NewOrder = typeof orders.$inferInsert;
export type OrderItem = typeof orderItems.$inferSelect;
export type NewOrderItem = typeof orderItems.$inferInsert;

