import { index, integer, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { captureRequestStatusEnum, establishmentTypeEnum } from './enums';
import { establishments } from './establishments';
import { users } from './auth';

export const captureRequests = pgTable(
  'capture_requests',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    establishmentId: uuid('establishment_id').references(
      () => establishments.id,
      { onDelete: 'set null' }
    ),
    requesterUserId: uuid('requester_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    establishmentName: text('establishment_name').notNull(),
    establishmentType: establishmentTypeEnum('establishment_type').notNull(),
    city: text('city').notNull(),
    address: text('address'),
    contactName: text('contact_name').notNull(),
    contactPhone: text('contact_phone').notNull(),
    contactEmail: text('contact_email'),
    estimatedRoomsCount: integer('estimated_rooms_count'),
    preferredDate: text('preferred_date'),
    notes: text('notes'),
    status: captureRequestStatusEnum('status').default('pending').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index('capture_requests_status_idx').on(table.status),
    index('capture_requests_establishment_idx').on(table.establishmentId),
  ]
);

export type CaptureRequest = typeof captureRequests.$inferSelect;
export type NewCaptureRequest = typeof captureRequests.$inferInsert;

