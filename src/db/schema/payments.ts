import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import {
  currencyCodeEnum,
  paymentProviderEnum,
  paymentStatusEnum,
} from './enums';
import { establishments } from './establishments';

export const paymentTransactions = pgTable(
  'payment_transactions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    establishmentId: uuid('establishment_id')
      .notNull()
      .references(() => establishments.id, { onDelete: 'cascade' }),
    orderId: uuid('order_id'),
    reservationId: uuid('reservation_id'),
    provider: paymentProviderEnum('provider').notNull(),
    status: paymentStatusEnum('status').default('pending').notNull(),
    amountMinor: integer('amount_minor').notNull(),
    currency: currencyCodeEnum('currency').default('XOF').notNull(),
    platformFeeMinor: integer('platform_fee_minor').default(0).notNull(),
    // Références opaques agrégateur uniquement (jamais de numéro de carte ni d'identifiant brut)
    providerReference: text('provider_reference').unique(),
    checkoutUrl: text('checkout_url'),
    webhookEventId: text('webhook_event_id').unique(),
    paidAt: timestamp('paid_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    check(
      'payment_tx_target_chk',
      sql`${table.orderId} IS NOT NULL OR ${table.reservationId} IS NOT NULL`
    ),
    check(
      'payment_tx_amount_pos_chk',
      sql`${table.amountMinor} > 0 AND ${table.platformFeeMinor} >= 0`
    ),
    index('payment_tx_establishment_status_idx').on(
      table.establishmentId,
      table.status,
      table.createdAt
    ),
  ]
);

export type PaymentTransaction = typeof paymentTransactions.$inferSelect;
export type NewPaymentTransaction = typeof paymentTransactions.$inferInsert;

