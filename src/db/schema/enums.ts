import { pgEnum } from 'drizzle-orm/pg-core';

export const establishmentTypeEnum = pgEnum('establishment_type', [
  'hotel',
  'restaurant',
  'hotel_restaurant',
]);

export const subscriptionPlanEnum = pgEnum('subscription_plan', [
  'essentiel',
  'pro',
  'premium_3d',
  'groupe',
]);

export const establishmentStatusEnum = pgEnum('establishment_status', [
  'draft',
  'active',
  'suspended',
]);

export const memberRoleEnum = pgEnum('member_role', [
  'owner',
  'manager',
  'staff',
  'client',
]);

export const tourLevelEnum = pgEnum('tour_level', [
  'panorama_360',
  'scan_3d',
  'model_3d',
]);

export const roomCategoryEnum = pgEnum('room_category', [
  'lobby',
  'dining_room',
  'terrace',
  'suite',
  'room',
  'bar',
  'pool',
  'facade',
  'other',
]);

export const processingStatusEnum = pgEnum('processing_status', [
  'pending',
  'processing',
  'ready',
  'failed',
]);

export const hotspotKindEnum = pgEnum('hotspot_kind', [
  'navigation',
  'info',
  'menu_item',
  'booking_spot',
]);

export const captureRequestStatusEnum = pgEnum('capture_request_status', [
  'pending',
  'contacted',
  'scheduled',
  'captured',
  'cancelled',
]);

// Phase 2 — Menu, Commandes, Réservations, Paiements & Notifications
export const currencyCodeEnum = pgEnum('currency_code', ['XOF', 'XAF', 'EUR']);

export const serviceModeEnum = pgEnum('service_mode', [
  'dine_in',
  'takeaway',
  'delivery',
]);

export const orderStatusEnum = pgEnum('order_status', [
  'pending_payment',
  'confirmed',
  'preparing',
  'ready',
  'served',
  'cancelled',
]);

export const resourceKindEnum = pgEnum('resource_kind', [
  'table',
  'room',
  'suite',
  'lounge',
]);

export const reservationStatusEnum = pgEnum('reservation_status', [
  'pending',
  'confirmed',
  'seated_or_checked_in',
  'completed',
  'cancelled',
  'no_show',
]);

export const paymentProviderEnum = pgEnum('payment_provider', [
  'orange_money',
  'moov_money',
  'wave',
  'card',
  'cash_on_site',
]);

export const paymentStatusEnum = pgEnum('payment_status', [
  'pending',
  'processing',
  'succeeded',
  'failed',
  'cancelled',
  'refunded',
]);

export const notificationChannelEnum = pgEnum('notification_channel', [
  'whatsapp',
  'sms',
  'email',
]);

export const notificationStatusEnum = pgEnum('notification_status', [
  'queued',
  'sent',
  'delivered',
  'failed',
]);

// Phase 3 — Site grand public & Avis clients
export const reviewContextEnum = pgEnum('review_context', [
  'stay',
  'dining',
  'tour',
]);

// Phase 4 — Livraison
export const deliveryStatusEnum = pgEnum('delivery_status', [
  'pending_dispatch',
  'assigned',
  'accepted',
  'picked_up',
  'en_route',
  'delivered',
  'cancelled',
]);

export const deliveryVehicleEnum = pgEnum('delivery_vehicle', [
  'moto',
  'velo',
  'voiture',
  'pied',
]);

// Phase 5 — 3D immersive (Scan 3D, Plan glTF & Marqueurs spatiaux)
export const spatialFileFormatEnum = pgEnum('spatial_file_format', [
  'glb',
  'gltf',
  'ply',
  'splat',
  'procedural_plan',
]);

export const spatialPinKindEnum = pgEnum('spatial_pin_kind', [
  'resource',
  'menu_spot',
  'camera_preset',
  'info',
]);

// Phase 6 — Gestion opérationnelle (Stocks, Caisse & Planning personnel)
export const inventoryUnitEnum = pgEnum('inventory_unit', [
  'unit',
  'kg',
  'l',
  'bottle',
  'pack',
]);

export const inventoryMovementTypeEnum = pgEnum('inventory_movement_type', [
  'restock',
  'sale_deduction',
  'adjustment',
  'waste',
]);

export const cashSessionStatusEnum = pgEnum('cash_session_status', [
  'open',
  'closed',
]);

export const shiftStationEnum = pgEnum('shift_station', [
  'salle',
  'cuisine',
  'accueil',
  'livraison',
  'management',
]);

export const shiftStatusEnum = pgEnum('shift_status', [
  'scheduled',
  'confirmed',
  'completed',
  'absent',
]);

// Phase 6 Module 6.2 — Programme de fidélité clients
export const loyaltyTierEnum = pgEnum('loyalty_tier', [
  'bronze',
  'argent',
  'or',
  'platine',
]);

export const loyaltyTxTypeEnum = pgEnum('loyalty_tx_type', [
  'earn',
  'redeem',
  'bonus',
  'adjustment',
]);

// Phase 6 Module 6.3 — Abonnements libre-service
export const subscriptionBillingCycleEnum = pgEnum(
  'subscription_billing_cycle',
  ['monthly', 'annual']
);

export const subscriptionStatusEnum = pgEnum('subscription_status', [
  'trial',
  'active',
  'past_due',
  'cancelled',
]);

export type EstablishmentType = (typeof establishmentTypeEnum.enumValues)[number];
export type SubscriptionPlan = (typeof subscriptionPlanEnum.enumValues)[number];
export type EstablishmentStatus =
  (typeof establishmentStatusEnum.enumValues)[number];
export type MemberRole = (typeof memberRoleEnum.enumValues)[number];
export type TourLevel = (typeof tourLevelEnum.enumValues)[number];
export type RoomCategory = (typeof roomCategoryEnum.enumValues)[number];
export type ProcessingStatus = (typeof processingStatusEnum.enumValues)[number];
export type HotspotKind = (typeof hotspotKindEnum.enumValues)[number];
export type CaptureRequestStatus =
  (typeof captureRequestStatusEnum.enumValues)[number];
export type CurrencyCode = (typeof currencyCodeEnum.enumValues)[number];
export type ServiceMode = (typeof serviceModeEnum.enumValues)[number];
export type OrderStatus = (typeof orderStatusEnum.enumValues)[number];
export type ResourceKind = (typeof resourceKindEnum.enumValues)[number];
export type ReservationStatus =
  (typeof reservationStatusEnum.enumValues)[number];
export type PaymentProvider = (typeof paymentProviderEnum.enumValues)[number];
export type PaymentStatus = (typeof paymentStatusEnum.enumValues)[number];
export type NotificationChannel =
  (typeof notificationChannelEnum.enumValues)[number];
export type NotificationStatus =
  (typeof notificationStatusEnum.enumValues)[number];
export type ReviewContext = (typeof reviewContextEnum.enumValues)[number];
export type DeliveryStatus = (typeof deliveryStatusEnum.enumValues)[number];
export type DeliveryVehicle = (typeof deliveryVehicleEnum.enumValues)[number];
export type SpatialFileFormat =
  (typeof spatialFileFormatEnum.enumValues)[number];
export type SpatialPinKind = (typeof spatialPinKindEnum.enumValues)[number];
export type InventoryUnit = (typeof inventoryUnitEnum.enumValues)[number];
export type InventoryMovementType =
  (typeof inventoryMovementTypeEnum.enumValues)[number];
export type CashSessionStatus =
  (typeof cashSessionStatusEnum.enumValues)[number];
export type ShiftStation = (typeof shiftStationEnum.enumValues)[number];
export type ShiftStatus = (typeof shiftStatusEnum.enumValues)[number];
export type LoyaltyTier = (typeof loyaltyTierEnum.enumValues)[number];
export type LoyaltyTxType = (typeof loyaltyTxTypeEnum.enumValues)[number];
export type SubscriptionBillingCycle =
  (typeof subscriptionBillingCycleEnum.enumValues)[number];
export type SubscriptionStatus =
  (typeof subscriptionStatusEnum.enumValues)[number];

