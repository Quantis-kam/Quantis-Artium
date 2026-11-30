import { sql } from 'drizzle-orm';
import {
  check,
  index,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import {
  notificationChannelEnum,
  notificationStatusEnum,
} from './enums';
import { establishments } from './establishments';

export const notificationLogs = pgTable(
  'notification_logs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    establishmentId: uuid('establishment_id')
      .notNull()
      .references(() => establishments.id, { onDelete: 'cascade' }),
    orderId: uuid('order_id'),
    reservationId: uuid('reservation_id'),
    channel: notificationChannelEnum('channel').notNull(),
    // Numéro ou contact masqué pour éviter d'exposer des PII brutes dans les journaux
    recipientMasked: text('recipient_masked').notNull(),
    templateKey: text('template_key').notNull(),
    messagePreview: text('message_preview').notNull(),
    status: notificationStatusEnum('status').default('queued').notNull(),
    providerMessageId: text('provider_message_id'),
    sentAt: timestamp('sent_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    check(
      'notification_target_chk',
      sql`${table.orderId} IS NOT NULL OR ${table.reservationId} IS NOT NULL`
    ),
    index('notification_logs_establishment_idx').on(
      table.establishmentId,
      table.createdAt
    ),
  ]
);

export type NotificationLog = typeof notificationLogs.$inferSelect;
export type NewNotificationLog = typeof notificationLogs.$inferInsert;

