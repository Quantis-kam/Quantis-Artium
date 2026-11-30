import crypto from 'node:crypto';
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import {
  withEstablishmentContext,
  withPublicReadContext,
} from '@/db/context';
import { dispatchAndLogNotificationTx } from '@/db/repositories/notifications';
import {
  auditLogs,
  deliveries,
  deliveryDrivers,
  deliveryZones,
  establishmentMembers,
  establishments,
  orderItems,
  orders,
} from '@/db/schema';
import type {
  CurrencyCode,
  DeliveryStatus,
  DeliveryVehicle,
  MemberRole,
  OrderStatus,
} from '@/db/schema/enums';
import type {
  CompleteDeliveryProofFieldsInput,
  CourierLocationUpdateInput,
  CourierUpdateStatusInput,
  CreateDeliveryDriverInput,
  CreateDeliveryZoneInput,
  DispatchDeliveryInput,
  UpdateDeliveryDriverInput,
  UpdateDeliveryZoneInput,
} from '@/lib/delivery/schemas';
import {
  ACTIVE_DELIVERY_STATUSES,
  canTransitionDeliveryStatus,
} from '@/lib/delivery/state-machine';
import { AppError } from '@/lib/errors';
import { processDeliveryProofImage } from '@/lib/media/proof-processor';
import {
  renderDeliveryAssignedMessage,
  renderDeliveryDeliveredMessage,
  renderDeliveryEnRouteMessage,
} from '@/lib/notifications/templates';
import { emitDeliveryEvent } from '@/lib/realtime/delivery-bus';
import { emitKitchenEvent } from '@/lib/realtime/kitchen-bus';
import { getStorageAdapter } from '@/lib/storage';

export interface DeliveryZoneView {
  id: string;
  establishmentId: string;
  name: string;
  description: string | null;
  feeMinor: number;
  minOrderMinor: number;
  currency: CurrencyCode;
  estimatedMinutes: number;
  centerLat: number | null;
  centerLng: number | null;
  radiusKm: number | null;
  isActive: boolean;
  sortOrder: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface DeliveryDriverView {
  id: string;
  establishmentId: string;
  userId: string | null;
  fullName: string;
  phone: string;
  vehicleType: DeliveryVehicle;
  vehiclePlate: string | null;
  isActive: boolean;
  isAvailable: boolean;
  currentLat: number | null;
  currentLng: number | null;
  locationUpdatedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export function mapDeliveryZoneRow(
  row: typeof deliveryZones.$inferSelect
): DeliveryZoneView {
  return {
    id: row.id,
    establishmentId: row.establishmentId,
    name: row.name,
    description: row.description,
    feeMinor: row.feeMinor,
    minOrderMinor: row.minOrderMinor,
    currency: row.currency,
    estimatedMinutes: row.estimatedMinutes,
    centerLat: row.centerLat,
    centerLng: row.centerLng,
    radiusKm: row.radiusKm,
    isActive: row.isActive,
    sortOrder: row.sortOrder,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function mapDeliveryDriverRow(
  row: typeof deliveryDrivers.$inferSelect
): DeliveryDriverView {
  return {
    id: row.id,
    establishmentId: row.establishmentId,
    userId: row.userId,
    fullName: row.fullName,
    phone: row.phone,
    vehicleType: row.vehicleType,
    vehiclePlate: row.vehiclePlate,
    isActive: row.isActive,
    isAvailable: row.isAvailable,
    currentLat: row.currentLat,
    currentLng: row.currentLng,
    locationUpdatedAt: row.locationUpdatedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export async function listEstablishmentDeliveryZones(
  establishmentId: string
): Promise<DeliveryZoneView[]> {
  return withEstablishmentContext(establishmentId, async (tx) => {
    const rows = await tx
      .select()
      .from(deliveryZones)
      .where(eq(deliveryZones.establishmentId, establishmentId))
      .orderBy(asc(deliveryZones.sortOrder), asc(deliveryZones.name));
    return rows.map(mapDeliveryZoneRow);
  });
}

export async function listPublicDeliveryZonesByEstablishmentId(
  establishmentId: string
): Promise<DeliveryZoneView[]> {
  return withPublicReadContext(async (tx) => {
    const rows = await tx
      .select()
      .from(deliveryZones)
      .where(
        and(
          eq(deliveryZones.establishmentId, establishmentId),
          eq(deliveryZones.isActive, true)
        )
      )
      .orderBy(asc(deliveryZones.sortOrder), asc(deliveryZones.name));
    return rows.map(mapDeliveryZoneRow);
  });
}

export async function createDeliveryZone(
  establishmentId: string,
  actorUserId: string,
  input: CreateDeliveryZoneInput
): Promise<DeliveryZoneView> {
  return withEstablishmentContext(
    establishmentId,
    async (tx) => {
      const [created] = await tx
        .insert(deliveryZones)
        .values({
          establishmentId,
          name: input.name,
          description: input.description ?? null,
          feeMinor: input.feeMinor,
          minOrderMinor: input.minOrderMinor,
          currency: input.currency,
          estimatedMinutes: input.estimatedMinutes,
          centerLat: input.centerLat ?? null,
          centerLng: input.centerLng ?? null,
          radiusKm: input.radiusKm ?? null,
          isActive: input.isActive,
          sortOrder: input.sortOrder,
        })
        .returning();

      if (!created) {
        throw new AppError(
          500,
          'INTERNAL_ERROR',
          'Impossible de créer cette zone de livraison.'
        );
      }

      await tx.insert(auditLogs).values({
        establishmentId,
        actorUserId,
        action: 'delivery_zone.created',
        targetType: 'delivery_zone',
        targetId: created.id,
        metadataJson: {
          name: created.name,
          feeMinor: created.feeMinor,
          currency: created.currency,
        },
      });

      return mapDeliveryZoneRow(created);
    },
    { userId: actorUserId }
  );
}

export async function updateDeliveryZone(
  establishmentId: string,
  actorUserId: string,
  zoneId: string,
  input: UpdateDeliveryZoneInput
): Promise<DeliveryZoneView> {
  return withEstablishmentContext(
    establishmentId,
    async (tx) => {
      const [updated] = await tx
        .update(deliveryZones)
        .set({
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.description !== undefined
            ? { description: input.description }
            : {}),
          ...(input.feeMinor !== undefined ? { feeMinor: input.feeMinor } : {}),
          ...(input.minOrderMinor !== undefined
            ? { minOrderMinor: input.minOrderMinor }
            : {}),
          ...(input.currency !== undefined ? { currency: input.currency } : {}),
          ...(input.estimatedMinutes !== undefined
            ? { estimatedMinutes: input.estimatedMinutes }
            : {}),
          ...(input.centerLat !== undefined
            ? { centerLat: input.centerLat }
            : {}),
          ...(input.centerLng !== undefined
            ? { centerLng: input.centerLng }
            : {}),
          ...(input.radiusKm !== undefined ? { radiusKm: input.radiusKm } : {}),
          ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
          ...(input.sortOrder !== undefined
            ? { sortOrder: input.sortOrder }
            : {}),
        })
        .where(
          and(
            eq(deliveryZones.id, zoneId),
            eq(deliveryZones.establishmentId, establishmentId)
          )
        )
        .returning();

      if (!updated) {
        throw new AppError(
          404,
          'NOT_FOUND',
          'Zone de livraison introuvable.'
        );
      }

      await tx.insert(auditLogs).values({
        establishmentId,
        actorUserId,
        action: 'delivery_zone.updated',
        targetType: 'delivery_zone',
        targetId: updated.id,
        metadataJson: { name: updated.name, isActive: updated.isActive },
      });

      return mapDeliveryZoneRow(updated);
    },
    { userId: actorUserId }
  );
}

export async function deleteDeliveryZone(
  establishmentId: string,
  actorUserId: string,
  zoneId: string
): Promise<{ deletedId: string }> {
  try {
    return await withEstablishmentContext(
      establishmentId,
      async (tx) => {
        const [deleted] = await tx
          .delete(deliveryZones)
          .where(
            and(
              eq(deliveryZones.id, zoneId),
              eq(deliveryZones.establishmentId, establishmentId)
            )
          )
          .returning();

        if (!deleted) {
          throw new AppError(
            404,
            'NOT_FOUND',
            'Zone de livraison introuvable.'
          );
        }

        await tx.insert(auditLogs).values({
          establishmentId,
          actorUserId,
          action: 'delivery_zone.deleted',
          targetType: 'delivery_zone',
          targetId: deleted.id,
          metadataJson: { name: deleted.name },
        });

        return { deletedId: deleted.id };
      },
      { userId: actorUserId }
    );
  } catch (error) {
    const pgCode =
      error && typeof error === 'object' && 'code' in error
        ? error.code
        : undefined;
    if (pgCode === '23503') {
      throw new AppError(
        409,
        'CONFLICT',
        'Cette zone est déjà associée à des commandes : désactivez-la plutôt que de la supprimer.'
      );
    }
    throw error;
  }
}

export async function listEstablishmentDeliveryDrivers(
  establishmentId: string
): Promise<DeliveryDriverView[]> {
  return withEstablishmentContext(establishmentId, async (tx) => {
    const rows = await tx
      .select()
      .from(deliveryDrivers)
      .where(eq(deliveryDrivers.establishmentId, establishmentId))
      .orderBy(asc(deliveryDrivers.fullName));
    return rows.map(mapDeliveryDriverRow);
  });
}

async function assertUserBelongsToEstablishment(
  tx: Parameters<Parameters<typeof withEstablishmentContext>[1]>[0],
  establishmentId: string,
  userId: string
): Promise<void> {
  const memberRows = await tx
    .select({ id: establishmentMembers.id })
    .from(establishmentMembers)
    .where(
      and(
        eq(establishmentMembers.establishmentId, establishmentId),
        eq(establishmentMembers.userId, userId)
      )
    )
    .limit(1);

  if (memberRows.length === 0) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'Cet utilisateur ne fait pas partie de l’équipe de cet établissement.'
    );
  }
}

export async function createDeliveryDriver(
  establishmentId: string,
  actorUserId: string,
  input: CreateDeliveryDriverInput
): Promise<DeliveryDriverView> {
  return withEstablishmentContext(
    establishmentId,
    async (tx) => {
      if (input.userId) {
        await assertUserBelongsToEstablishment(
          tx,
          establishmentId,
          input.userId
        );
      }

      const [created] = await tx
        .insert(deliveryDrivers)
        .values({
          establishmentId,
          userId: input.userId ?? null,
          fullName: input.fullName,
          phone: input.phone,
          vehicleType: input.vehicleType,
          vehiclePlate: input.vehiclePlate ?? null,
          isActive: input.isActive,
          isAvailable: input.isAvailable,
        })
        .returning();

      if (!created) {
        throw new AppError(
          500,
          'INTERNAL_ERROR',
          'Impossible d’enregistrer le livreur.'
        );
      }

      await tx.insert(auditLogs).values({
        establishmentId,
        actorUserId,
        action: 'delivery_driver.created',
        targetType: 'delivery_driver',
        targetId: created.id,
        metadataJson: {
          fullName: created.fullName,
          vehicleType: created.vehicleType,
        },
      });

      return mapDeliveryDriverRow(created);
    },
    { userId: actorUserId }
  );
}

export async function updateDeliveryDriver(
  establishmentId: string,
  actorUserId: string,
  driverId: string,
  input: UpdateDeliveryDriverInput
): Promise<DeliveryDriverView> {
  return withEstablishmentContext(
    establishmentId,
    async (tx) => {
      if (input.userId) {
        await assertUserBelongsToEstablishment(
          tx,
          establishmentId,
          input.userId
        );
      }

      const [updated] = await tx
        .update(deliveryDrivers)
        .set({
          ...(input.fullName !== undefined ? { fullName: input.fullName } : {}),
          ...(input.phone !== undefined ? { phone: input.phone } : {}),
          ...(input.vehicleType !== undefined
            ? { vehicleType: input.vehicleType }
            : {}),
          ...(input.vehiclePlate !== undefined
            ? { vehiclePlate: input.vehiclePlate }
            : {}),
          ...(input.userId !== undefined ? { userId: input.userId } : {}),
          ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
          ...(input.isAvailable !== undefined
            ? { isAvailable: input.isAvailable }
            : {}),
        })
        .where(
          and(
            eq(deliveryDrivers.id, driverId),
            eq(deliveryDrivers.establishmentId, establishmentId)
          )
        )
        .returning();

      if (!updated) {
        throw new AppError(404, 'NOT_FOUND', 'Livreur introuvable.');
      }

      await tx.insert(auditLogs).values({
        establishmentId,
        actorUserId,
        action: 'delivery_driver.updated',
        targetType: 'delivery_driver',
        targetId: updated.id,
        metadataJson: {
          fullName: updated.fullName,
          isAvailable: updated.isAvailable,
          isActive: updated.isActive,
        },
      });

      return mapDeliveryDriverRow(updated);
    },
    { userId: actorUserId }
  );
}

export async function deleteDeliveryDriver(
  establishmentId: string,
  actorUserId: string,
  driverId: string
): Promise<{ deletedId: string }> {
  return withEstablishmentContext(
    establishmentId,
    async (tx) => {
      const [deleted] = await tx
        .delete(deliveryDrivers)
        .where(
          and(
            eq(deliveryDrivers.id, driverId),
            eq(deliveryDrivers.establishmentId, establishmentId)
          )
        )
        .returning();

      if (!deleted) {
        throw new AppError(404, 'NOT_FOUND', 'Livreur introuvable.');
      }

      await tx.insert(auditLogs).values({
        establishmentId,
        actorUserId,
        action: 'delivery_driver.deleted',
        targetType: 'delivery_driver',
        targetId: deleted.id,
        metadataJson: { fullName: deleted.fullName },
      });

      return { deletedId: deleted.id };
    },
    { userId: actorUserId }
  );
}

export async function countEstablishmentDeliverySummary(
  establishmentId: string
): Promise<{
  activeZonesCount: number;
  availableDriversCount: number;
  activeDeliveriesCount: number;
}> {
  return withEstablishmentContext(establishmentId, async (tx) => {
    const [zonesCountRows, driversCountRows, deliveriesCountRows] =
      await Promise.all([
        tx
          .select({ count: sql<number>`count(*)::int` })
          .from(deliveryZones)
          .where(
            and(
              eq(deliveryZones.establishmentId, establishmentId),
              eq(deliveryZones.isActive, true)
            )
          ),
        tx
          .select({ count: sql<number>`count(*)::int` })
          .from(deliveryDrivers)
          .where(
            and(
              eq(deliveryDrivers.establishmentId, establishmentId),
              eq(deliveryDrivers.isActive, true),
              eq(deliveryDrivers.isAvailable, true)
            )
          ),
        tx
          .select({ count: sql<number>`count(*)::int` })
          .from(deliveries)
          .where(
            and(
              eq(deliveries.establishmentId, establishmentId),
              inArray(deliveries.status, [...ACTIVE_DELIVERY_STATUSES])
            )
          ),
      ]);

    return {
      activeZonesCount: Number(zonesCountRows[0]?.count ?? 0),
      availableDriversCount: Number(driversCountRows[0]?.count ?? 0),
      activeDeliveriesCount: Number(deliveriesCountRows[0]?.count ?? 0),
    };
  });
}

export interface DeliveryRunItemSummary {
  itemName: string;
  quantity: number;
}

export interface DeliveryRunView {
  id: string;
  establishmentId: string;
  orderId: string;
  orderNumber: string;
  orderStatus: OrderStatus;
  orderTotalMinor: number;
  currency: CurrencyCode;
  customerName: string;
  customerPhone: string;
  zoneId: string;
  zoneName: string;
  estimatedMinutes: number;
  driverId: string | null;
  driverUserId: string | null;
  driverName: string | null;
  driverPhone: string | null;
  driverVehicleType: DeliveryVehicle | null;
  status: DeliveryStatus;
  deliveryAddress: string;
  deliveryLandmarks: string | null;
  customerLat: number | null;
  customerLng: number | null;
  driverLat: number | null;
  driverLng: number | null;
  locationUpdatedAt: Date | null;
  feeMinor: number;
  proofRecipientName: string | null;
  hasProofPhoto: boolean;
  proofNotes: string | null;
  proofVerifiedOtp: boolean;
  assignedAt: Date | null;
  acceptedAt: Date | null;
  pickedUpAt: Date | null;
  deliveredAt: Date | null;
  cancelledAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  items: DeliveryRunItemSummary[];
}

async function hydrateDeliveryRunsByIds(
  tx: Parameters<Parameters<typeof withEstablishmentContext>[1]>[0],
  establishmentId: string,
  deliveryIds?: string[]
): Promise<DeliveryRunView[]> {
  const whereClause =
    deliveryIds && deliveryIds.length > 0
      ? and(
          eq(deliveries.establishmentId, establishmentId),
          inArray(deliveries.id, deliveryIds)
        )
      : eq(deliveries.establishmentId, establishmentId);

  const rows = await tx
    .select({
      delivery: deliveries,
      orderNumber: orders.orderNumber,
      orderStatus: orders.status,
      orderTotalMinor: orders.totalMinor,
      customerName: orders.customerName,
      customerPhone: orders.customerPhone,
      zoneName: deliveryZones.name,
      estimatedMinutes: deliveryZones.estimatedMinutes,
      driverUserId: deliveryDrivers.userId,
      driverName: deliveryDrivers.fullName,
      driverPhone: deliveryDrivers.phone,
      driverVehicleType: deliveryDrivers.vehicleType,
    })
    .from(deliveries)
    .innerJoin(
      orders,
      and(
        eq(orders.id, deliveries.orderId),
        eq(orders.establishmentId, deliveries.establishmentId)
      )
    )
    .innerJoin(
      deliveryZones,
      and(
        eq(deliveryZones.id, deliveries.zoneId),
        eq(deliveryZones.establishmentId, deliveries.establishmentId)
      )
    )
    .leftJoin(
      deliveryDrivers,
      and(
        eq(deliveryDrivers.id, deliveries.driverId),
        eq(deliveryDrivers.establishmentId, deliveries.establishmentId)
      )
    )
    .where(whereClause)
    .orderBy(desc(deliveries.createdAt))
    .limit(150);

  if (rows.length === 0) {
    return [];
  }

  const orderIds = rows.map((r) => r.delivery.orderId);
  const itemRows = await tx
    .select({
      orderId: orderItems.orderId,
      itemName: orderItems.itemName,
      quantity: orderItems.quantity,
    })
    .from(orderItems)
    .where(
      and(
        eq(orderItems.establishmentId, establishmentId),
        inArray(orderItems.orderId, orderIds)
      )
    )
    .orderBy(asc(orderItems.createdAt));

  const itemsByOrder = new Map<string, DeliveryRunItemSummary[]>();
  for (const item of itemRows) {
    const list = itemsByOrder.get(item.orderId) ?? [];
    list.push({ itemName: item.itemName, quantity: item.quantity });
    itemsByOrder.set(item.orderId, list);
  }

  return rows.map((row) => {
    const d = row.delivery;
    return {
      id: d.id,
      establishmentId: d.establishmentId,
      orderId: d.orderId,
      orderNumber: row.orderNumber,
      orderStatus: row.orderStatus,
      orderTotalMinor: row.orderTotalMinor,
      currency: d.currency,
      customerName: row.customerName,
      customerPhone: row.customerPhone,
      zoneId: d.zoneId,
      zoneName: row.zoneName,
      estimatedMinutes: row.estimatedMinutes,
      driverId: d.driverId,
      driverUserId: row.driverUserId ?? null,
      driverName: row.driverName ?? null,
      driverPhone: row.driverPhone ?? null,
      driverVehicleType: row.driverVehicleType ?? null,
      status: d.status,
      deliveryAddress: d.deliveryAddress,
      deliveryLandmarks: d.deliveryLandmarks,
      customerLat: d.customerLat,
      customerLng: d.customerLng,
      driverLat: d.driverLat,
      driverLng: d.driverLng,
      locationUpdatedAt: d.locationUpdatedAt,
      feeMinor: d.feeMinor,
      proofRecipientName: d.proofRecipientName,
      hasProofPhoto: Boolean(d.proofPhotoKey),
      proofNotes: d.proofNotes,
      proofVerifiedOtp: d.proofVerifiedOtp,
      assignedAt: d.assignedAt,
      acceptedAt: d.acceptedAt,
      pickedUpAt: d.pickedUpAt,
      deliveredAt: d.deliveredAt,
      cancelledAt: d.cancelledAt,
      createdAt: d.createdAt,
      updatedAt: d.updatedAt,
      items: itemsByOrder.get(d.orderId) ?? [],
    };
  });
}

export async function listEstablishmentDeliveries(
  establishmentId: string,
  options?: {
    scope?: 'all' | 'mine';
    userId?: string;
    status?: DeliveryStatus;
  }
): Promise<DeliveryRunView[]> {
  return withEstablishmentContext(establishmentId, async (tx) => {
    const allRuns = await hydrateDeliveryRunsByIds(tx, establishmentId);

    return allRuns.filter((run) => {
      if (options?.status && run.status !== options.status) {
        return false;
      }
      if (options?.scope === 'mine' && options.userId) {
        return run.driverUserId === options.userId;
      }
      return true;
    });
  });
}

export async function dispatchDelivery(
  establishmentId: string,
  actorUserId: string,
  deliveryId: string,
  input: DispatchDeliveryInput
): Promise<DeliveryRunView> {
  const result = await withEstablishmentContext(
    establishmentId,
    async (tx) => {
      const existingRows = await tx
        .select()
        .from(deliveries)
        .where(
          and(
            eq(deliveries.id, deliveryId),
            eq(deliveries.establishmentId, establishmentId)
          )
        )
        .for('update')
        .limit(1);

      const existing = existingRows[0];
      if (!existing) {
        throw new AppError(404, 'NOT_FOUND', 'Course de livraison introuvable.');
      }

      if (
        existing.status !== 'pending_dispatch' &&
        existing.status !== 'assigned'
      ) {
        throw new AppError(
          409,
          'CONFLICT',
          'Cette course a déjà démarré ou est terminée et ne peut plus être réaffectée.'
        );
      }

      let targetDriver: typeof deliveryDrivers.$inferSelect | null = null;

      if (input.mode === 'auto') {
        const availableDrivers = await tx
          .select()
          .from(deliveryDrivers)
          .where(
            and(
              eq(deliveryDrivers.establishmentId, establishmentId),
              eq(deliveryDrivers.isActive, true),
              eq(deliveryDrivers.isAvailable, true)
            )
          )
          .orderBy(asc(deliveryDrivers.fullName));

        if (availableDrivers.length === 0) {
          throw new AppError(
            409,
            'CONFLICT',
            'Aucun livreur actif et disponible pour la répartition automatique.'
          );
        }

        const activeRunRows = await tx
          .select({ driverId: deliveries.driverId })
          .from(deliveries)
          .where(
            and(
              eq(deliveries.establishmentId, establishmentId),
              inArray(deliveries.status, ['assigned', 'accepted', 'picked_up', 'en_route'])
            )
          );

        const loadByDriver = new Map<string, number>();
        for (const r of activeRunRows) {
          if (r.driverId) {
            loadByDriver.set(r.driverId, (loadByDriver.get(r.driverId) ?? 0) + 1);
          }
        }

        targetDriver = [...availableDrivers].sort((a, b) => {
          const loadDiff =
            (loadByDriver.get(a.id) ?? 0) - (loadByDriver.get(b.id) ?? 0);
          if (loadDiff !== 0) return loadDiff;
          return a.fullName.localeCompare(b.fullName, 'fr');
        })[0]!;
      } else {
        const driverRows = await tx
          .select()
          .from(deliveryDrivers)
          .where(
            and(
              eq(deliveryDrivers.id, input.driverId!),
              eq(deliveryDrivers.establishmentId, establishmentId),
              eq(deliveryDrivers.isActive, true)
            )
          )
          .limit(1);

        targetDriver = driverRows[0] ?? null;
        if (!targetDriver) {
          throw new AppError(
            404,
            'NOT_FOUND',
            'Livreur introuvable ou désactivé.'
          );
        }
      }

      const now = new Date();
      await tx
        .update(deliveries)
        .set({
          driverId: targetDriver.id,
          status: 'assigned',
          assignedAt: now,
          ...(targetDriver.currentLat !== null &&
          targetDriver.currentLng !== null
            ? {
                driverLat: targetDriver.currentLat,
                driverLng: targetDriver.currentLng,
                locationUpdatedAt: targetDriver.locationUpdatedAt ?? now,
              }
            : {}),
        })
        .where(
          and(
            eq(deliveries.id, existing.id),
            eq(deliveries.establishmentId, establishmentId)
          )
        );

      const [orderRows, estRows] = await Promise.all([
        tx
          .select({
            orderNumber: orders.orderNumber,
            customerPhone: orders.customerPhone,
          })
          .from(orders)
          .where(
            and(
              eq(orders.id, existing.orderId),
              eq(orders.establishmentId, establishmentId)
            )
          )
          .limit(1),
        tx
          .select({ name: establishments.name })
          .from(establishments)
          .where(eq(establishments.id, establishmentId))
          .limit(1),
      ]);

      const orderInfo = orderRows[0];
      if (orderInfo) {
        const msg = renderDeliveryAssignedMessage({
          establishmentName: estRows[0]?.name ?? 'Quantis Atrium',
          orderNumber: orderInfo.orderNumber,
          driverName: targetDriver.fullName,
        });
        await dispatchAndLogNotificationTx(tx, {
          establishmentId,
          orderId: existing.orderId,
          channel: 'whatsapp',
          rawRecipient: orderInfo.customerPhone,
          templateKey: msg.templateKey,
          messagePreview: msg.message,
        });
      }

      await tx.insert(auditLogs).values({
        establishmentId,
        actorUserId,
        action: 'delivery.dispatched',
        targetType: 'delivery',
        targetId: existing.id,
        metadataJson: {
          mode: input.mode,
          driverId: targetDriver.id,
          driverName: targetDriver.fullName,
        },
      });

      const hydrated = await hydrateDeliveryRunsByIds(tx, establishmentId, [
        existing.id,
      ]);
      return hydrated[0]!;
    },
    { userId: actorUserId }
  );

  emitDeliveryEvent({
    type: 'delivery.updated',
    establishmentId: result.establishmentId,
    deliveryId: result.id,
    orderId: result.orderId,
    status: result.status,
    driverName: result.driverName,
    driverLat: result.driverLat,
    driverLng: result.driverLng,
    locationUpdatedAt: result.locationUpdatedAt
      ? result.locationUpdatedAt.toISOString()
      : null,
    timestamp: new Date().toISOString(),
  });

  return result;
}

async function assertCourierCanOperateDelivery(
  tx: Parameters<Parameters<typeof withEstablishmentContext>[1]>[0],
  establishmentId: string,
  actorUserId: string,
  actorRole: MemberRole,
  driverId: string | null
): Promise<void> {
  if (!driverId) {
    throw new AppError(
      409,
      'CONFLICT',
      'Cette course doit d’abord être attribuée à un livreur.'
    );
  }

  if (actorRole === 'owner' || actorRole === 'manager') {
    return;
  }

  const driverRows = await tx
    .select({ userId: deliveryDrivers.userId })
    .from(deliveryDrivers)
    .where(
      and(
        eq(deliveryDrivers.id, driverId),
        eq(deliveryDrivers.establishmentId, establishmentId)
      )
    )
    .limit(1);

  const assignedUserId = driverRows[0]?.userId ?? null;
  if (assignedUserId && assignedUserId !== actorUserId) {
    throw new AppError(
      403,
      'FORBIDDEN',
      'Cette course est attribuée à un autre livreur.'
    );
  }
}

export async function courierUpdateDeliveryStatus(
  establishmentId: string,
  actorUserId: string,
  actorRole: MemberRole,
  deliveryId: string,
  input: CourierUpdateStatusInput
): Promise<DeliveryRunView> {
  const result = await withEstablishmentContext(
    establishmentId,
    async (tx) => {
      const existingRows = await tx
        .select()
        .from(deliveries)
        .where(
          and(
            eq(deliveries.id, deliveryId),
            eq(deliveries.establishmentId, establishmentId)
          )
        )
        .for('update')
        .limit(1);

      const existing = existingRows[0];
      if (!existing) {
        throw new AppError(404, 'NOT_FOUND', 'Course de livraison introuvable.');
      }

      await assertCourierCanOperateDelivery(
        tx,
        establishmentId,
        actorUserId,
        actorRole,
        existing.driverId
      );

      if (!canTransitionDeliveryStatus(existing.status, input.status)) {
        throw new AppError(
          409,
          'CONFLICT',
          'Transition de statut non autorisée pour cette course.'
        );
      }

      const now = new Date();
      const hasCoords =
        input.lat !== undefined &&
        input.lat !== null &&
        input.lng !== undefined &&
        input.lng !== null;

      await tx
        .update(deliveries)
        .set({
          status: input.status,
          ...(input.status === 'accepted' && !existing.acceptedAt
            ? { acceptedAt: now }
            : {}),
          ...(input.status === 'picked_up' && !existing.pickedUpAt
            ? { pickedUpAt: now }
            : {}),
          ...(hasCoords
            ? {
                driverLat: input.lat!,
                driverLng: input.lng!,
                locationUpdatedAt: now,
              }
            : {}),
        })
        .where(
          and(
            eq(deliveries.id, existing.id),
            eq(deliveries.establishmentId, establishmentId)
          )
        );

      if (hasCoords && existing.driverId) {
        await tx
          .update(deliveryDrivers)
          .set({
            currentLat: input.lat!,
            currentLng: input.lng!,
            locationUpdatedAt: now,
          })
          .where(
            and(
              eq(deliveryDrivers.id, existing.driverId),
              eq(deliveryDrivers.establishmentId, establishmentId)
            )
          );
      }

      const hydrated = await hydrateDeliveryRunsByIds(tx, establishmentId, [
        existing.id,
      ]);
      const view = hydrated[0]!;

      if (input.status === 'en_route') {
        const estRows = await tx
          .select({ name: establishments.name })
          .from(establishments)
          .where(eq(establishments.id, establishmentId))
          .limit(1);

        const msg = renderDeliveryEnRouteMessage({
          establishmentName: estRows[0]?.name ?? 'Quantis Atrium',
          orderNumber: view.orderNumber,
          driverName: view.driverName ?? 'Votre livreur',
          estimatedMinutes: view.estimatedMinutes,
        });

        await dispatchAndLogNotificationTx(tx, {
          establishmentId,
          orderId: existing.orderId,
          channel: 'whatsapp',
          rawRecipient: view.customerPhone,
          templateKey: msg.templateKey,
          messagePreview: msg.message,
        });
      }

      await tx.insert(auditLogs).values({
        establishmentId,
        actorUserId,
        action: 'delivery.status_updated',
        targetType: 'delivery',
        targetId: existing.id,
        metadataJson: {
          fromStatus: existing.status,
          toStatus: input.status,
        },
      });

      return view;
    },
    { userId: actorUserId }
  );

  emitDeliveryEvent({
    type: 'delivery.updated',
    establishmentId: result.establishmentId,
    deliveryId: result.id,
    orderId: result.orderId,
    status: result.status,
    driverName: result.driverName,
    driverLat: result.driverLat,
    driverLng: result.driverLng,
    locationUpdatedAt: result.locationUpdatedAt
      ? result.locationUpdatedAt.toISOString()
      : null,
    timestamp: new Date().toISOString(),
  });

  return result;
}

export async function courierUpdateDeliveryLocation(
  establishmentId: string,
  actorUserId: string,
  actorRole: MemberRole,
  deliveryId: string,
  coords: CourierLocationUpdateInput
): Promise<DeliveryRunView> {
  const result = await withEstablishmentContext(
    establishmentId,
    async (tx) => {
      const existingRows = await tx
        .select()
        .from(deliveries)
        .where(
          and(
            eq(deliveries.id, deliveryId),
            eq(deliveries.establishmentId, establishmentId)
          )
        )
        .limit(1);

      const existing = existingRows[0];
      if (!existing) {
        throw new AppError(404, 'NOT_FOUND', 'Course de livraison introuvable.');
      }

      await assertCourierCanOperateDelivery(
        tx,
        establishmentId,
        actorUserId,
        actorRole,
        existing.driverId
      );

      if (
        existing.status === 'delivered' ||
        existing.status === 'cancelled' ||
        existing.status === 'pending_dispatch'
      ) {
        throw new AppError(
          409,
          'CONFLICT',
          'Impossible de partager la position pour une course terminée ou non assignée.'
        );
      }

      const now = new Date();
      await tx
        .update(deliveries)
        .set({
          driverLat: coords.lat,
          driverLng: coords.lng,
          locationUpdatedAt: now,
        })
        .where(
          and(
            eq(deliveries.id, existing.id),
            eq(deliveries.establishmentId, establishmentId)
          )
        );

      if (existing.driverId) {
        await tx
          .update(deliveryDrivers)
          .set({
            currentLat: coords.lat,
            currentLng: coords.lng,
            locationUpdatedAt: now,
          })
          .where(
            and(
              eq(deliveryDrivers.id, existing.driverId),
              eq(deliveryDrivers.establishmentId, establishmentId)
            )
          );
      }

      const hydrated = await hydrateDeliveryRunsByIds(tx, establishmentId, [
        existing.id,
      ]);
      return hydrated[0]!;
    },
    { userId: actorUserId }
  );

  emitDeliveryEvent({
    type: 'delivery.updated',
    establishmentId: result.establishmentId,
    deliveryId: result.id,
    orderId: result.orderId,
    status: result.status,
    driverName: result.driverName,
    driverLat: result.driverLat,
    driverLng: result.driverLng,
    locationUpdatedAt: result.locationUpdatedAt
      ? result.locationUpdatedAt.toISOString()
      : null,
    timestamp: new Date().toISOString(),
  });

  return result;
}

export async function completeDeliveryWithProof(
  establishmentId: string,
  actorUserId: string,
  actorRole: MemberRole,
  deliveryId: string,
  fields: CompleteDeliveryProofFieldsInput,
  photoBuffer?: Buffer
): Promise<DeliveryRunView> {
  const processedPhoto = photoBuffer
    ? await processDeliveryProofImage(photoBuffer)
    : null;

  const { view, orderTransitionedToServed } = await withEstablishmentContext(
    establishmentId,
    async (tx) => {
      const existingRows = await tx
        .select()
        .from(deliveries)
        .where(
          and(
            eq(deliveries.id, deliveryId),
            eq(deliveries.establishmentId, establishmentId)
          )
        )
        .for('update')
        .limit(1);

      const existing = existingRows[0];
      if (!existing) {
        throw new AppError(404, 'NOT_FOUND', 'Course de livraison introuvable.');
      }

      await assertCourierCanOperateDelivery(
        tx,
        establishmentId,
        actorUserId,
        actorRole,
        existing.driverId
      );

      if (!canTransitionDeliveryStatus(existing.status, 'delivered')) {
        throw new AppError(
          409,
          'CONFLICT',
          'Cette course ne peut pas être marquée livrée dans son état actuel.'
        );
      }

      let proofVerifiedOtp = false;
      if (fields.otpCode) {
        const expectedBuf = Buffer.from(existing.deliveryOtpCode, 'utf8');
        const providedBuf = Buffer.from(fields.otpCode, 'utf8');
        if (
          expectedBuf.length !== providedBuf.length ||
          !crypto.timingSafeEqual(expectedBuf, providedBuf)
        ) {
          throw new AppError(
            400,
            'VALIDATION_ERROR',
            'Code secret de remise incorrect. Vérifiez les 4 chiffres avec le client.'
          );
        }
        proofVerifiedOtp = true;
      }

      if (!proofVerifiedOtp && !processedPhoto) {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          'Saisissez le code secret à 4 chiffres du client ou joignez une photo preuve de livraison.'
        );
      }

      let proofPhotoKey: string | null = existing.proofPhotoKey;
      if (processedPhoto) {
        proofPhotoKey = `${establishmentId}/deliveries/${deliveryId}/proof.webp`;
        await getStorageAdapter().putObject({
          key: proofPhotoKey,
          body: processedPhoto,
          contentType: 'image/webp',
          cacheControl: 'private, max-age=300',
        });
      }

      const now = new Date();
      await tx
        .update(deliveries)
        .set({
          status: 'delivered',
          deliveredAt: now,
          proofRecipientName: fields.recipientName ?? null,
          proofPhotoKey,
          proofNotes: fields.notes ?? null,
          proofVerifiedOtp,
        })
        .where(
          and(
            eq(deliveries.id, existing.id),
            eq(deliveries.establishmentId, establishmentId)
          )
        );

      const [orderRows, estRows] = await Promise.all([
        tx
          .select()
          .from(orders)
          .where(
            and(
              eq(orders.id, existing.orderId),
              eq(orders.establishmentId, establishmentId)
            )
          )
          .limit(1),
        tx
          .select({ name: establishments.name })
          .from(establishments)
          .where(eq(establishments.id, establishmentId))
          .limit(1),
      ]);

      const linkedOrder = orderRows[0];
      let transitionedServed = false;

      if (
        linkedOrder &&
        linkedOrder.status !== 'served' &&
        linkedOrder.status !== 'cancelled'
      ) {
        await tx
          .update(orders)
          .set({
            status: 'served',
            servedAt: linkedOrder.servedAt ?? now,
          })
          .where(
            and(
              eq(orders.id, linkedOrder.id),
              eq(orders.establishmentId, establishmentId)
            )
          );
        transitionedServed = true;
      }

      if (linkedOrder) {
        const msg = renderDeliveryDeliveredMessage({
          establishmentName: estRows[0]?.name ?? 'Quantis Atrium',
          orderNumber: linkedOrder.orderNumber,
        });
        await dispatchAndLogNotificationTx(tx, {
          establishmentId,
          orderId: linkedOrder.id,
          channel: 'whatsapp',
          rawRecipient: linkedOrder.customerPhone,
          templateKey: msg.templateKey,
          messagePreview: msg.message,
        });
      }

      await tx.insert(auditLogs).values({
        establishmentId,
        actorUserId,
        action: 'delivery.delivered',
        targetType: 'delivery',
        targetId: existing.id,
        metadataJson: {
          proofVerifiedOtp,
          hasProofPhoto: Boolean(proofPhotoKey),
          recipientName: fields.recipientName ?? null,
        },
      });

      const hydrated = await hydrateDeliveryRunsByIds(tx, establishmentId, [
        existing.id,
      ]);

      return {
        view: hydrated[0]!,
        orderTransitionedToServed: transitionedServed,
      };
    },
    { userId: actorUserId }
  );

  emitDeliveryEvent({
    type: 'delivery.updated',
    establishmentId: view.establishmentId,
    deliveryId: view.id,
    orderId: view.orderId,
    status: view.status,
    driverName: view.driverName,
    driverLat: view.driverLat,
    driverLng: view.driverLng,
    locationUpdatedAt: view.locationUpdatedAt
      ? view.locationUpdatedAt.toISOString()
      : null,
    timestamp: new Date().toISOString(),
  });

  if (orderTransitionedToServed) {
    emitKitchenEvent({
      type: 'order.updated',
      establishmentId: view.establishmentId,
      orderId: view.orderId,
      orderNumber: view.orderNumber,
      status: 'served',
      timestamp: new Date().toISOString(),
    });
  }

  return view;
}

export async function getDeliveryProofPhotoKey(
  establishmentId: string,
  deliveryId: string
): Promise<string | null> {
  return withEstablishmentContext(establishmentId, async (tx) => {
    const rows = await tx
      .select({ proofPhotoKey: deliveries.proofPhotoKey })
      .from(deliveries)
      .where(
        and(
          eq(deliveries.id, deliveryId),
          eq(deliveries.establishmentId, establishmentId)
        )
      )
      .limit(1);
    return rows[0]?.proofPhotoKey ?? null;
  });
}

