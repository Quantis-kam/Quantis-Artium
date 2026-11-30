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
  currencyCodeEnum,
  deliveryStatusEnum,
  deliveryVehicleEnum,
} from './enums';
import { establishments } from './establishments';

export const deliveryZones = pgTable(
  'delivery_zones',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    establishmentId: uuid('establishment_id')
      .notNull()
      .references(() => establishments.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    description: text('description'),
    feeMinor: integer('fee_minor').default(0).notNull(),
    minOrderMinor: integer('min_order_minor').default(0).notNull(),
    currency: currencyCodeEnum('currency').default('XOF').notNull(),
    estimatedMinutes: integer('estimated_minutes').default(35).notNull(),
    centerLat: doublePrecision('center_lat'),
    centerLng: doublePrecision('center_lng'),
    radiusKm: doublePrecision('radius_km'),
    isActive: boolean('is_active').default(true).notNull(),
    sortOrder: integer('sort_order').default(0).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    unique('delivery_zones_establishment_id_id_uq').on(
      table.establishmentId,
      table.id
    ),
    check('delivery_zones_fee_non_neg_chk', sql`${table.feeMinor} >= 0`),
    check(
      'delivery_zones_min_order_non_neg_chk',
      sql`${table.minOrderMinor} >= 0`
    ),
    check('delivery_zones_eta_pos_chk', sql`${table.estimatedMinutes} > 0`),
    index('delivery_zones_establishment_active_idx').on(
      table.establishmentId,
      table.isActive,
      table.sortOrder
    ),
  ]
);

export const deliveryDrivers = pgTable(
  'delivery_drivers',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    establishmentId: uuid('establishment_id')
      .notNull()
      .references(() => establishments.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    fullName: text('full_name').notNull(),
    phone: text('phone').notNull(),
    vehicleType: deliveryVehicleEnum('vehicle_type').default('moto').notNull(),
    vehiclePlate: text('vehicle_plate'),
    isActive: boolean('is_active').default(true).notNull(),
    isAvailable: boolean('is_available').default(true).notNull(),
    currentLat: doublePrecision('current_lat'),
    currentLng: doublePrecision('current_lng'),
    locationUpdatedAt: timestamp('location_updated_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    unique('delivery_drivers_establishment_id_id_uq').on(
      table.establishmentId,
      table.id
    ),
    index('delivery_drivers_establishment_avail_idx').on(
      table.establishmentId,
      table.isActive,
      table.isAvailable
    ),
    index('delivery_drivers_establishment_user_idx').on(
      table.establishmentId,
      table.userId
    ),
  ]
);

export const deliveries = pgTable(
  'deliveries',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    establishmentId: uuid('establishment_id')
      .notNull()
      .references(() => establishments.id, { onDelete: 'cascade' }),
    orderId: uuid('order_id').notNull(),
    zoneId: uuid('zone_id').notNull(),
    driverId: uuid('driver_id'),
    status: deliveryStatusEnum('status').default('pending_dispatch').notNull(),
    deliveryAddress: text('delivery_address').notNull(),
    deliveryLandmarks: text('delivery_landmarks'),
    customerLat: doublePrecision('customer_lat'),
    customerLng: doublePrecision('customer_lng'),
    driverLat: doublePrecision('driver_lat'),
    driverLng: doublePrecision('driver_lng'),
    locationUpdatedAt: timestamp('location_updated_at', { withTimezone: true }),
    feeMinor: integer('fee_minor').default(0).notNull(),
    currency: currencyCodeEnum('currency').default('XOF').notNull(),
    deliveryOtpCode: text('delivery_otp_code').notNull(),
    proofRecipientName: text('proof_recipient_name'),
    proofPhotoKey: text('proof_photo_key'),
    proofNotes: text('proof_notes'),
    proofVerifiedOtp: boolean('proof_verified_otp').default(false).notNull(),
    assignedAt: timestamp('assigned_at', { withTimezone: true }),
    acceptedAt: timestamp('accepted_at', { withTimezone: true }),
    pickedUpAt: timestamp('picked_up_at', { withTimezone: true }),
    deliveredAt: timestamp('delivered_at', { withTimezone: true }),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    unique('deliveries_establishment_order_uq').on(
      table.establishmentId,
      table.orderId
    ),
    check('deliveries_fee_non_neg_chk', sql`${table.feeMinor} >= 0`),
    index('deliveries_establishment_status_idx').on(
      table.establishmentId,
      table.status,
      table.createdAt
    ),
    index('deliveries_driver_status_idx').on(table.driverId, table.status),
  ]
);

export type DeliveryZone = typeof deliveryZones.$inferSelect;
export type NewDeliveryZone = typeof deliveryZones.$inferInsert;
export type DeliveryDriver = typeof deliveryDrivers.$inferSelect;
export type NewDeliveryDriver = typeof deliveryDrivers.$inferInsert;
export type Delivery = typeof deliveries.$inferSelect;
export type NewDelivery = typeof deliveries.$inferInsert;

