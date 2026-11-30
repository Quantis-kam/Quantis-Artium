import { sql } from 'drizzle-orm';
import {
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
import { loyaltyTierEnum, loyaltyTxTypeEnum } from './enums';
import { establishments } from './establishments';

export const loyaltyAccounts = pgTable(
  'loyalty_accounts',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    establishmentId: uuid('establishment_id')
      .notNull()
      .references(() => establishments.id, { onDelete: 'cascade' }),
    customerUserId: uuid('customer_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    customerPhone: text('customer_phone').notNull(),
    customerName: text('customer_name').notNull(),
    pointsBalance: integer('points_balance').default(0).notNull(),
    lifetimePoints: integer('lifetime_points').default(0).notNull(),
    tier: loyaltyTierEnum('tier').default('bronze').notNull(),
    visitsCount: integer('visits_count').default(0).notNull(),
    lastActivityAt: timestamp('last_activity_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    unique('loyalty_accounts_establishment_id_id_uq').on(
      table.establishmentId,
      table.id
    ),
    unique('loyalty_accounts_est_phone_uq').on(
      table.establishmentId,
      table.customerPhone
    ),
    check(
      'loyalty_accounts_points_non_neg_chk',
      sql`${table.pointsBalance} >= 0 AND ${table.lifetimePoints} >= 0 AND ${table.visitsCount} >= 0`
    ),
    index('loyalty_accounts_est_points_idx').on(
      table.establishmentId,
      table.lifetimePoints
    ),
  ]
);

export const loyaltyTransactions = pgTable(
  'loyalty_transactions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    establishmentId: uuid('establishment_id')
      .notNull()
      .references(() => establishments.id, { onDelete: 'cascade' }),
    accountId: uuid('account_id').notNull(),
    orderId: uuid('order_id'),
    reservationId: uuid('reservation_id'),
    actorUserId: uuid('actor_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    txType: loyaltyTxTypeEnum('tx_type').notNull(),
    pointsDelta: integer('points_delta').notNull(),
    balanceAfter: integer('balance_after').notNull(),
    reason: text('reason').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    check('loyalty_tx_delta_non_zero_chk', sql`${table.pointsDelta} <> 0`),
    check('loyalty_tx_balance_non_neg_chk', sql`${table.balanceAfter} >= 0`),
    index('loyalty_tx_account_created_idx').on(
      table.establishmentId,
      table.accountId,
      table.createdAt
    ),
  ]
);

export type LoyaltyAccount = typeof loyaltyAccounts.$inferSelect;
export type NewLoyaltyAccount = typeof loyaltyAccounts.$inferInsert;
export type LoyaltyTransaction = typeof loyaltyTransactions.$inferSelect;
export type NewLoyaltyTransaction = typeof loyaltyTransactions.$inferInsert;

