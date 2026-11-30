import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { users } from './auth';
import {
  currencyCodeEnum,
  subscriptionBillingCycleEnum,
  subscriptionPlanEnum,
  subscriptionStatusEnum,
} from './enums';
import { establishments } from './establishments';

export const apiKeys = pgTable(
  'api_keys',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    establishmentId: uuid('establishment_id')
      .notNull()
      .references(() => establishments.id, { onDelete: 'cascade' }),
    createdByUserId: uuid('created_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    name: text('name').notNull(),
    keyPrefix: text('key_prefix').notNull(),
    // Hachage SHA-256 hex uniquement (jamais de clé brute en base)
    keyHash: text('key_hash').notNull().unique(),
    scopesJson: jsonb('scopes_json').$type<string[]>().notNull(),
    isActive: boolean('is_active').default(true).notNull(),
    lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index('api_keys_establishment_active_idx').on(
      table.establishmentId,
      table.isActive
    ),
  ]
);

export const subscriptions = pgTable(
  'subscriptions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    establishmentId: uuid('establishment_id')
      .notNull()
      .unique()
      .references(() => establishments.id, { onDelete: 'cascade' }),
    plan: subscriptionPlanEnum('plan').default('essentiel').notNull(),
    billingCycle: subscriptionBillingCycleEnum('billing_cycle')
      .default('monthly')
      .notNull(),
    status: subscriptionStatusEnum('status').default('active').notNull(),
    monthlyPriceMinor: integer('monthly_price_minor').default(29000).notNull(),
    currency: currencyCodeEnum('currency').default('XOF').notNull(),
    billingEmail: text('billing_email'),
    whiteLabelEnabled: boolean('white_label_enabled').default(false).notNull(),
    publicApiEnabled: boolean('public_api_enabled').default(false).notNull(),
    currentPeriodStart: timestamp('current_period_start', {
      withTimezone: true,
    })
      .defaultNow()
      .notNull(),
    currentPeriodEnd: timestamp('current_period_end', {
      withTimezone: true,
    }).notNull(),
    cancelAtPeriodEnd: boolean('cancel_at_period_end').default(false).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    check(
      'subscriptions_price_non_neg_chk',
      sql`${table.monthlyPriceMinor} >= 0`
    ),
    check(
      'subscriptions_period_valid_chk',
      sql`${table.currentPeriodEnd} > ${table.currentPeriodStart}`
    ),
  ]
);

export type ApiKey = typeof apiKeys.$inferSelect;
export type NewApiKey = typeof apiKeys.$inferInsert;
export type Subscription = typeof subscriptions.$inferSelect;
export type NewSubscription = typeof subscriptions.$inferInsert;

