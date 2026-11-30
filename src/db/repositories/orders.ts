import crypto from 'node:crypto';
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import {
  withEstablishmentContext,
  withPublicReadContext,
} from '@/db/context';
import { dispatchAndLogNotificationTx } from '@/db/repositories/notifications';
import { createPaymentTxInTransaction } from '@/db/repositories/payments';
import {
  auditLogs,
  deliveries,
  deliveryDrivers,
  deliveryZones,
  establishments,
  menuCategories,
  menuItems,
  orderItems,
  orders,
  paymentTransactions,
  users,
} from '@/db/schema';
import type {
  CurrencyCode,
  DeliveryStatus,
  OrderStatus,
  PaymentProvider,
  PaymentStatus,
  ServiceMode,
} from '@/db/schema/enums';
import { generateDeliveryOtpCode } from '@/lib/delivery/otp';
import { AppError } from '@/lib/errors';
import { formatMoney } from '@/lib/money';
import {
  renderOrderConfirmedMessage,
  renderOrderReadyMessage,
} from '@/lib/notifications/templates';
import type { CreatePublicOrderInput } from '@/lib/orders/schemas';
import {
  ACTIVE_KITCHEN_STATUSES,
  canTransitionOrderStatus,
} from '@/lib/orders/state-machine';
import {
  signOrderTrackingToken,
  verifyOrderTrackingToken,
} from '@/lib/orders/tracking';
import { emitKitchenEvent } from '@/lib/realtime/kitchen-bus';

export interface OrderItemView {
  id: string;
  orderId: string;
  menuItemId: string | null;
  itemName: string;
  unitPriceMinor: number;
  quantity: number;
  lineTotalMinor: number;
  notes: string | null;
}

export interface WorkspaceDeliverySummaryView {
  id: string;
  zoneId: string;
  zoneName: string;
  status: DeliveryStatus;
  deliveryAddress: string;
  deliveryLandmarks: string | null;
  driverId: string | null;
  driverName: string | null;
  feeMinor: number;
}

export interface OrderView {
  id: string;
  establishmentId: string;
  customerUserId: string | null;
  orderNumber: string;
  serviceMode: ServiceMode;
  tableLabel: string | null;
  customerName: string;
  customerPhone: string;
  notes: string | null;
  status: OrderStatus;
  deliveryFeeMinor: number;
  totalMinor: number;
  currency: CurrencyCode;
  confirmedAt: Date | null;
  readyAt: Date | null;
  servedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  items: OrderItemView[];
  delivery: WorkspaceDeliverySummaryView | null;
}

export interface PublicDeliverySummaryView {
  id: string;
  zoneId: string;
  zoneName: string;
  status: DeliveryStatus;
  deliveryAddress: string;
  deliveryLandmarks: string | null;
  feeMinor: number;
  estimatedMinutes: number;
  deliveryOtpCode: string;
  driverName: string | null;
  driverLat: number | null;
  driverLng: number | null;
  customerLat: number | null;
  customerLng: number | null;
  locationUpdatedAt: Date | null;
  assignedAt: Date | null;
  acceptedAt: Date | null;
  pickedUpAt: Date | null;
  deliveredAt: Date | null;
  hasProofPhoto: boolean;
  proofRecipientName: string | null;
  proofVerifiedOtp: boolean;
}

export interface PublicPaymentRefView {
  id: string;
  provider: PaymentProvider;
  status: PaymentStatus;
  amountMinor: number;
  currency: CurrencyCode;
  providerReference: string | null;
  checkoutUrl: string | null;
}

export interface PublicOrderReceiptView {
  id: string;
  establishmentId: string;
  establishmentSlug: string;
  establishmentName: string;
  orderNumber: string;
  serviceMode: ServiceMode;
  tableLabel: string | null;
  notes: string | null;
  status: OrderStatus;
  deliveryFeeMinor: number;
  totalMinor: number;
  currency: CurrencyCode;
  confirmedAt: Date | null;
  readyAt: Date | null;
  servedAt: Date | null;
  createdAt: Date;
  items: OrderItemView[];
  trackingToken: string;
  payment: PublicPaymentRefView | null;
  delivery: PublicDeliverySummaryView | null;
}

function mapOrderItemRow(row: typeof orderItems.$inferSelect): OrderItemView {
  return {
    id: row.id,
    orderId: row.orderId,
    menuItemId: row.menuItemId,
    itemName: row.itemName,
    unitPriceMinor: row.unitPriceMinor,
    quantity: row.quantity,
    lineTotalMinor: row.lineTotalMinor,
    notes: row.notes,
  };
}

function mapOrderRow(
  row: typeof orders.$inferSelect,
  items: OrderItemView[],
  delivery: WorkspaceDeliverySummaryView | null = null
): OrderView {
  return {
    id: row.id,
    establishmentId: row.establishmentId,
    customerUserId: row.customerUserId,
    orderNumber: row.orderNumber,
    serviceMode: row.serviceMode,
    tableLabel: row.tableLabel,
    customerName: row.customerName,
    customerPhone: row.customerPhone,
    notes: row.notes,
    status: row.status,
    deliveryFeeMinor: row.deliveryFeeMinor,
    totalMinor: row.totalMinor,
    currency: row.currency,
    confirmedAt: row.confirmedAt,
    readyAt: row.readyAt,
    servedAt: row.servedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    items,
    delivery,
  };
}

interface HydratedDeliveryRecord {
  workspace: WorkspaceDeliverySummaryView;
  publicView: PublicDeliverySummaryView;
}

async function loadDeliveriesByOrderIds(
  tx: Parameters<Parameters<typeof withEstablishmentContext>[1]>[0],
  establishmentId: string,
  orderIds: string[]
): Promise<Map<string, HydratedDeliveryRecord>> {
  const result = new Map<string, HydratedDeliveryRecord>();
  if (orderIds.length === 0) {
    return result;
  }

  const rows = await tx
    .select({
      delivery: deliveries,
      zoneName: deliveryZones.name,
      estimatedMinutes: deliveryZones.estimatedMinutes,
      driverName: deliveryDrivers.fullName,
    })
    .from(deliveries)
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
    .where(
      and(
        eq(deliveries.establishmentId, establishmentId),
        inArray(deliveries.orderId, orderIds)
      )
    );

  for (const row of rows) {
    const d = row.delivery;
    result.set(d.orderId, {
      workspace: {
        id: d.id,
        zoneId: d.zoneId,
        zoneName: row.zoneName,
        status: d.status,
        deliveryAddress: d.deliveryAddress,
        deliveryLandmarks: d.deliveryLandmarks,
        driverId: d.driverId,
        driverName: row.driverName ?? null,
        feeMinor: d.feeMinor,
      },
      publicView: {
        id: d.id,
        zoneId: d.zoneId,
        zoneName: row.zoneName,
        status: d.status,
        deliveryAddress: d.deliveryAddress,
        deliveryLandmarks: d.deliveryLandmarks,
        feeMinor: d.feeMinor,
        estimatedMinutes: row.estimatedMinutes,
        deliveryOtpCode: d.deliveryOtpCode,
        driverName: row.driverName ?? null,
        driverLat: d.driverLat,
        driverLng: d.driverLng,
        customerLat: d.customerLat,
        customerLng: d.customerLng,
        locationUpdatedAt: d.locationUpdatedAt,
        assignedAt: d.assignedAt,
        acceptedAt: d.acceptedAt,
        pickedUpAt: d.pickedUpAt,
        deliveredAt: d.deliveredAt,
        hasProofPhoto: Boolean(d.proofPhotoKey),
        proofRecipientName: d.proofRecipientName,
        proofVerifiedOtp: d.proofVerifiedOtp,
      },
    });
  }

  return result;
}

function generateOrderNumber(): string {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  const d = String(now.getUTCDate()).padStart(2, '0');
  const suffix = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `CMD-${y}${m}${d}-${suffix}`;
}

export async function createPublicOrderBySlug(
  slug: string,
  input: CreatePublicOrderInput,
  customerUserId?: string
): Promise<PublicOrderReceiptView> {
  const cleanSlug = slug.trim();
  if (!cleanSlug || cleanSlug.length > 120) {
    throw new AppError(404, 'NOT_FOUND', 'Établissement introuvable.');
  }

  const establishment = await withPublicReadContext(async (tx) => {
    const rows = await tx
      .select({
        id: establishments.id,
        slug: establishments.slug,
        name: establishments.name,
      })
      .from(establishments)
      .where(
        and(
          eq(establishments.slug, cleanSlug),
          eq(establishments.status, 'active')
        )
      )
      .limit(1);
    return rows[0] ?? null;
  });

  if (!establishment) {
    throw new AppError(
      404,
      'NOT_FOUND',
      'Établissement introuvable ou indisponible.'
    );
  }

  const attemptInsert = async (orderNumber: string) => {
    return withEstablishmentContext(
      establishment.id,
      async (tx) => {
        const uniqueIds = Array.from(
          new Set(input.items.map((line) => line.menuItemId))
        );

        const catalogRows = await tx
          .select({
            id: menuItems.id,
            name: menuItems.name,
            priceMinor: menuItems.priceMinor,
            currency: menuItems.currency,
            isAvailable: menuItems.isAvailable,
            categoryActive: menuCategories.isActive,
          })
          .from(menuItems)
          .innerJoin(
            menuCategories,
            and(
              eq(menuCategories.id, menuItems.categoryId),
              eq(menuCategories.establishmentId, menuItems.establishmentId)
            )
          )
          .where(
            and(
              eq(menuItems.establishmentId, establishment.id),
              inArray(menuItems.id, uniqueIds)
            )
          );

        const catalogMap = new Map(catalogRows.map((row) => [row.id, row]));

        let orderCurrency: CurrencyCode | null = null;
        let totalMinor = 0;

        const preparedLines = input.items.map((line) => {
          const item = catalogMap.get(line.menuItemId);
          if (!item) {
            throw new AppError(
              404,
              'NOT_FOUND',
              'Un article sélectionné est introuvable dans cet établissement.'
            );
          }
          if (!item.isAvailable || !item.categoryActive) {
            throw new AppError(
              409,
              'CONFLICT',
              `L'article « ${item.name} » n'est plus disponible actuellement.`
            );
          }
          if (orderCurrency === null) {
            orderCurrency = item.currency;
          } else if (orderCurrency !== item.currency) {
            throw new AppError(
              400,
              'VALIDATION_ERROR',
              'Une commande doit contenir uniquement des articles dans une même devise.'
            );
          }

          const unitPriceMinor = item.priceMinor;
          const lineTotalMinor = unitPriceMinor * line.quantity;
          totalMinor += lineTotalMinor;

          return {
            menuItemId: item.id,
            itemName: item.name,
            unitPriceMinor,
            quantity: line.quantity,
            lineTotalMinor,
            notes: line.notes ?? null,
          };
        });

        const effectiveCurrency: CurrencyCode = orderCurrency ?? 'XOF';
        const itemsSubtotalMinor = totalMinor;

        let matchedZone: typeof deliveryZones.$inferSelect | null = null;
        let deliveryFeeMinor = 0;

        if (input.serviceMode === 'delivery') {
          if (!input.deliveryZoneId || !input.deliveryAddress) {
            throw new AppError(
              400,
              'VALIDATION_ERROR',
              'Zone et adresse de livraison requises.'
            );
          }

          const zoneRows = await tx
            .select()
            .from(deliveryZones)
            .where(
              and(
                eq(deliveryZones.id, input.deliveryZoneId),
                eq(deliveryZones.establishmentId, establishment.id),
                eq(deliveryZones.isActive, true)
              )
            )
            .limit(1);

          matchedZone = zoneRows[0] ?? null;
          if (!matchedZone) {
            throw new AppError(
              400,
              'VALIDATION_ERROR',
              "Cette zone de livraison n'est pas disponible."
            );
          }
          if (matchedZone.currency !== effectiveCurrency) {
            throw new AppError(
              400,
              'VALIDATION_ERROR',
              'La devise de la zone de livraison ne correspond pas à la carte.'
            );
          }
          if (itemsSubtotalMinor < matchedZone.minOrderMinor) {
            throw new AppError(
              400,
              'VALIDATION_ERROR',
              `Le montant minimum pour la zone « ${matchedZone.name} » est de ${formatMoney(matchedZone.minOrderMinor, matchedZone.currency)}.`
            );
          }

          deliveryFeeMinor = matchedZone.feeMinor;
          totalMinor = itemsSubtotalMinor + deliveryFeeMinor;
        }

        const now = new Date();
        const tableLabel =
          input.serviceMode === 'dine_in' ? input.tableLabel : null;
        const isOnlinePrepay =
          input.paymentProvider !== 'cash_on_site' && totalMinor > 0;

        const [createdOrder] = await tx
          .insert(orders)
          .values({
            establishmentId: establishment.id,
            customerUserId: customerUserId ?? null,
            orderNumber,
            serviceMode: input.serviceMode,
            tableLabel,
            customerName: input.customerName,
            customerPhone: input.customerPhone,
            notes: input.notes ?? null,
            status: isOnlinePrepay ? 'pending_payment' : 'confirmed',
            deliveryFeeMinor,
            totalMinor,
            currency: effectiveCurrency,
            confirmedAt: isOnlinePrepay ? null : now,
          })
          .returning();

        if (!createdOrder) {
          throw new AppError(
            500,
            'INTERNAL_ERROR',
            "Impossible d'enregistrer la commande."
          );
        }

        if (customerUserId && input.customerPhone.trim().length > 0) {
          await tx
            .update(users)
            .set({ phone: input.customerPhone.trim() })
            .where(
              and(
                eq(users.id, customerUserId),
                sql`(${users.phone} IS NULL OR btrim(${users.phone}) = '')`
              )
            );
        }

        const insertedItems = await tx
          .insert(orderItems)
          .values(
            preparedLines.map((line) => ({
              establishmentId: establishment.id,
              orderId: createdOrder.id,
              menuItemId: line.menuItemId,
              itemName: line.itemName,
              unitPriceMinor: line.unitPriceMinor,
              quantity: line.quantity,
              lineTotalMinor: line.lineTotalMinor,
              notes: line.notes,
            }))
          )
          .returning();

        let publicDeliveryView: PublicDeliverySummaryView | null = null;
        if (input.serviceMode === 'delivery' && matchedZone) {
          const [createdDelivery] = await tx
            .insert(deliveries)
            .values({
              establishmentId: establishment.id,
              orderId: createdOrder.id,
              zoneId: matchedZone.id,
              status: 'pending_dispatch',
              deliveryAddress: input.deliveryAddress!,
              deliveryLandmarks: input.deliveryLandmarks ?? null,
              customerLat: input.customerLat ?? null,
              customerLng: input.customerLng ?? null,
              feeMinor: deliveryFeeMinor,
              currency: effectiveCurrency,
              deliveryOtpCode: generateDeliveryOtpCode(),
            })
            .returning();

          if (!createdDelivery) {
            throw new AppError(
              500,
              'INTERNAL_ERROR',
              "Impossible d'enregistrer les informations de livraison."
            );
          }

          publicDeliveryView = {
            id: createdDelivery.id,
            zoneId: matchedZone.id,
            zoneName: matchedZone.name,
            status: createdDelivery.status,
            deliveryAddress: createdDelivery.deliveryAddress,
            deliveryLandmarks: createdDelivery.deliveryLandmarks,
            feeMinor: createdDelivery.feeMinor,
            estimatedMinutes: matchedZone.estimatedMinutes,
            deliveryOtpCode: createdDelivery.deliveryOtpCode,
            driverName: null,
            driverLat: null,
            driverLng: null,
            customerLat: createdDelivery.customerLat,
            customerLng: createdDelivery.customerLng,
            locationUpdatedAt: null,
            assignedAt: null,
            acceptedAt: null,
            pickedUpAt: null,
            deliveredAt: null,
            hasProofPhoto: false,
            proofRecipientName: null,
            proofVerifiedOtp: false,
          };
        }

        let paymentRef: PublicPaymentRefView | null = null;
        if (isOnlinePrepay && input.paymentProvider !== 'cash_on_site') {
          const createdPay = await createPaymentTxInTransaction(tx, {
            establishmentId: establishment.id,
            orderId: createdOrder.id,
            provider: input.paymentProvider,
            amountMinor: createdOrder.totalMinor,
            currency: createdOrder.currency,
            description: `Commande ${createdOrder.orderNumber} — ${establishment.name}`,
            actorUserId: customerUserId ?? null,
          });
          paymentRef = {
            id: createdPay.id,
            provider: createdPay.provider,
            status: createdPay.status,
            amountMinor: createdPay.amountMinor,
            currency: createdPay.currency,
            providerReference: createdPay.providerReference,
            checkoutUrl: createdPay.checkoutUrl,
          };
        } else {
          const msg = renderOrderConfirmedMessage({
            establishmentName: establishment.name,
            orderNumber: createdOrder.orderNumber,
            totalMinor: createdOrder.totalMinor,
            currency: createdOrder.currency,
          });
          await dispatchAndLogNotificationTx(tx, {
            establishmentId: establishment.id,
            orderId: createdOrder.id,
            channel: 'whatsapp',
            rawRecipient: createdOrder.customerPhone,
            templateKey: msg.templateKey,
            messagePreview: msg.message,
          });
        }

        await tx.insert(auditLogs).values({
          establishmentId: establishment.id,
          actorUserId: customerUserId ?? null,
          action: 'order.created',
          targetType: 'order',
          targetId: createdOrder.id,
          metadataJson: {
            orderNumber: createdOrder.orderNumber,
            serviceMode: createdOrder.serviceMode,
            tableLabel: createdOrder.tableLabel,
            deliveryFeeMinor: createdOrder.deliveryFeeMinor,
            totalMinor: createdOrder.totalMinor,
            currency: createdOrder.currency,
            paymentProvider: input.paymentProvider,
            linesCount: insertedItems.length,
          },
        });

        const trackingToken = signOrderTrackingToken(
          establishment.id,
          createdOrder.id,
          createdOrder.orderNumber
        );

        return {
          id: createdOrder.id,
          establishmentId: establishment.id,
          establishmentSlug: establishment.slug,
          establishmentName: establishment.name,
          orderNumber: createdOrder.orderNumber,
          serviceMode: createdOrder.serviceMode,
          tableLabel: createdOrder.tableLabel,
          notes: createdOrder.notes,
          status: createdOrder.status,
          deliveryFeeMinor: createdOrder.deliveryFeeMinor,
          totalMinor: createdOrder.totalMinor,
          currency: createdOrder.currency,
          confirmedAt: createdOrder.confirmedAt,
          readyAt: createdOrder.readyAt,
          servedAt: createdOrder.servedAt,
          createdAt: createdOrder.createdAt,
          items: insertedItems.map(mapOrderItemRow),
          trackingToken,
          payment: paymentRef,
          delivery: publicDeliveryView,
        } satisfies PublicOrderReceiptView;
      },
      customerUserId ? { userId: customerUserId } : {}
    );
  };

  let receipt: PublicOrderReceiptView;
  try {
    receipt = await attemptInsert(generateOrderNumber());
  } catch (error) {
    const pgCode =
      error && typeof error === 'object' && 'code' in error
        ? error.code
        : undefined;
    if (pgCode === '23505') {
      receipt = await attemptInsert(generateOrderNumber());
    } else {
      throw error;
    }
  }

  emitKitchenEvent({
    type: 'order.created',
    establishmentId: receipt.establishmentId,
    orderId: receipt.id,
    orderNumber: receipt.orderNumber,
    status: receipt.status,
    timestamp: receipt.createdAt.toISOString(),
  });

  return receipt;
}

export async function getPublicOrderByTrackingToken(
  slug: string,
  orderId: string,
  token: string
): Promise<PublicOrderReceiptView | null> {
  const cleanSlug = slug.trim();
  if (!cleanSlug || cleanSlug.length > 120) {
    return null;
  }

  const establishment = await withPublicReadContext(async (tx) => {
    const rows = await tx
      .select({
        id: establishments.id,
        slug: establishments.slug,
        name: establishments.name,
      })
      .from(establishments)
      .where(
        and(
          eq(establishments.slug, cleanSlug),
          eq(establishments.status, 'active')
        )
      )
      .limit(1);
    return rows[0] ?? null;
  });

  if (!establishment) {
    return null;
  }

  return withEstablishmentContext(establishment.id, async (tx) => {
    const orderRows = await tx
      .select()
      .from(orders)
      .where(
        and(
          eq(orders.id, orderId),
          eq(orders.establishmentId, establishment.id)
        )
      )
      .limit(1);

    const order = orderRows[0];
    if (!order) {
      return null;
    }

    if (
      !verifyOrderTrackingToken(
        token,
        establishment.id,
        order.id,
        order.orderNumber
      )
    ) {
      return null;
    }

    const [itemRows, payRows, deliveryMap] = await Promise.all([
      tx
        .select()
        .from(orderItems)
        .where(
          and(
            eq(orderItems.establishmentId, establishment.id),
            eq(orderItems.orderId, order.id)
          )
        )
        .orderBy(asc(orderItems.createdAt)),
      tx
        .select()
        .from(paymentTransactions)
        .where(
          and(
            eq(paymentTransactions.establishmentId, establishment.id),
            eq(paymentTransactions.orderId, order.id)
          )
        )
        .orderBy(desc(paymentTransactions.createdAt))
        .limit(1),
      loadDeliveriesByOrderIds(tx, establishment.id, [order.id]),
    ]);

    const latestPay = payRows[0];
    const deliveryRecord = deliveryMap.get(order.id);

    return {
      id: order.id,
      establishmentId: establishment.id,
      establishmentSlug: establishment.slug,
      establishmentName: establishment.name,
      orderNumber: order.orderNumber,
      serviceMode: order.serviceMode,
      tableLabel: order.tableLabel,
      notes: order.notes,
      status: order.status,
      deliveryFeeMinor: order.deliveryFeeMinor,
      totalMinor: order.totalMinor,
      currency: order.currency,
      confirmedAt: order.confirmedAt,
      readyAt: order.readyAt,
      servedAt: order.servedAt,
      createdAt: order.createdAt,
      items: itemRows.map(mapOrderItemRow),
      trackingToken: token.trim(),
      payment: latestPay
        ? {
            id: latestPay.id,
            provider: latestPay.provider,
            status: latestPay.status,
            amountMinor: latestPay.amountMinor,
            currency: latestPay.currency,
            providerReference: latestPay.providerReference,
            checkoutUrl: latestPay.checkoutUrl,
          }
        : null,
      delivery: deliveryRecord?.publicView ?? null,
    };
  });
}

export async function verifyPublicOrderTrackingAccess(
  slug: string,
  orderId: string,
  token: string
): Promise<{
  establishmentId: string;
  orderId: string;
  proofPhotoKey: string | null;
} | null> {
  const cleanSlug = slug.trim();
  if (!cleanSlug || cleanSlug.length > 120) {
    return null;
  }

  const establishment = await withPublicReadContext(async (tx) => {
    const rows = await tx
      .select({ id: establishments.id })
      .from(establishments)
      .where(
        and(
          eq(establishments.slug, cleanSlug),
          eq(establishments.status, 'active')
        )
      )
      .limit(1);
    return rows[0] ?? null;
  });

  if (!establishment) {
    return null;
  }

  return withEstablishmentContext(establishment.id, async (tx) => {
    const orderRows = await tx
      .select({ id: orders.id, orderNumber: orders.orderNumber })
      .from(orders)
      .where(
        and(
          eq(orders.id, orderId),
          eq(orders.establishmentId, establishment.id)
        )
      )
      .limit(1);

    const order = orderRows[0];
    if (!order) {
      return null;
    }

    if (
      !verifyOrderTrackingToken(
        token,
        establishment.id,
        order.id,
        order.orderNumber
      )
    ) {
      return null;
    }

    const delRows = await tx
      .select({ proofPhotoKey: deliveries.proofPhotoKey })
      .from(deliveries)
      .where(
        and(
          eq(deliveries.establishmentId, establishment.id),
          eq(deliveries.orderId, order.id)
        )
      )
      .limit(1);

    return {
      establishmentId: establishment.id,
      orderId: order.id,
      proofPhotoKey: delRows[0]?.proofPhotoKey ?? null,
    };
  });
}

export async function listEstablishmentOrders(
  establishmentId: string,
  filters?: {
    status?: OrderStatus;
    serviceMode?: ServiceMode;
    limit?: number;
  }
): Promise<OrderView[]> {
  return withEstablishmentContext(establishmentId, async (tx) => {
    const conditions = [eq(orders.establishmentId, establishmentId)];
    if (filters?.status) {
      conditions.push(eq(orders.status, filters.status));
    }
    if (filters?.serviceMode) {
      conditions.push(eq(orders.serviceMode, filters.serviceMode));
    }

    const orderRows = await tx
      .select()
      .from(orders)
      .where(and(...conditions))
      .orderBy(desc(orders.createdAt))
      .limit(filters?.limit ?? 120);

    if (orderRows.length === 0) {
      return [];
    }

    const orderIds = orderRows.map((o) => o.id);
    const [itemRows, deliveryMap] = await Promise.all([
      tx
        .select()
        .from(orderItems)
        .where(
          and(
            eq(orderItems.establishmentId, establishmentId),
            inArray(orderItems.orderId, orderIds)
          )
        )
        .orderBy(asc(orderItems.createdAt)),
      loadDeliveriesByOrderIds(tx, establishmentId, orderIds),
    ]);

    const itemsByOrder = new Map<string, OrderItemView[]>();
    for (const row of itemRows) {
      const list = itemsByOrder.get(row.orderId) ?? [];
      list.push(mapOrderItemRow(row));
      itemsByOrder.set(row.orderId, list);
    }

    return orderRows.map((row) =>
      mapOrderRow(
        row,
        itemsByOrder.get(row.id) ?? [],
        deliveryMap.get(row.id)?.workspace ?? null
      )
    );
  });
}

export async function countActiveKitchenOrders(
  establishmentId: string
): Promise<number> {
  return withEstablishmentContext(establishmentId, async (tx) => {
    const result = await tx
      .select({ count: sql<number>`count(*)::int` })
      .from(orders)
      .where(
        and(
          eq(orders.establishmentId, establishmentId),
          inArray(orders.status, [...ACTIVE_KITCHEN_STATUSES])
        )
      );
    return Number(result[0]?.count ?? 0);
  });
}

export async function updateEstablishmentOrderStatus(
  establishmentId: string,
  actorUserId: string,
  orderId: string,
  nextStatus: OrderStatus
): Promise<OrderView> {
  const updatedOrderView = await withEstablishmentContext(
    establishmentId,
    async (tx) => {
      const existingRows = await tx
        .select()
        .from(orders)
        .where(
          and(
            eq(orders.id, orderId),
            eq(orders.establishmentId, establishmentId)
          )
        )
        .limit(1);

      const existing = existingRows[0];
      if (!existing) {
        throw new AppError(404, 'NOT_FOUND', 'Commande introuvable.');
      }

      if (!canTransitionOrderStatus(existing.status, nextStatus)) {
        throw new AppError(
          409,
          'CONFLICT',
          'Changement de statut non autorisé pour cette commande.'
        );
      }

      const now = new Date();
      const updates: Partial<typeof orders.$inferInsert> = {
        status: nextStatus,
      };
      if (nextStatus === 'confirmed' && !existing.confirmedAt) {
        updates.confirmedAt = now;
      }
      if (nextStatus === 'ready' && !existing.readyAt) {
        updates.readyAt = now;
      }
      if (nextStatus === 'served' && !existing.servedAt) {
        updates.servedAt = now;
      }

      const [updated] = await tx
        .update(orders)
        .set(updates)
        .where(
          and(
            eq(orders.id, orderId),
            eq(orders.establishmentId, establishmentId)
          )
        )
        .returning();

      if (!updated) {
        throw new AppError(404, 'NOT_FOUND', 'Commande introuvable.');
      }

      await tx.insert(auditLogs).values({
        establishmentId,
        actorUserId,
        action: 'order.status_updated',
        targetType: 'order',
        targetId: updated.id,
        metadataJson: {
          orderNumber: updated.orderNumber,
          fromStatus: existing.status,
          toStatus: updated.status,
        },
      });

      if (existing.status !== 'ready' && updated.status === 'ready') {
        const [estRow] = await tx
          .select({ name: establishments.name })
          .from(establishments)
          .where(eq(establishments.id, establishmentId))
          .limit(1);
        const msg = renderOrderReadyMessage({
          establishmentName: estRow?.name ?? 'Quantis Atrium',
          orderNumber: updated.orderNumber,
        });
        await dispatchAndLogNotificationTx(tx, {
          establishmentId,
          orderId: updated.id,
          channel: 'whatsapp',
          rawRecipient: updated.customerPhone,
          templateKey: msg.templateKey,
          messagePreview: msg.message,
        });
      }

      const [itemRows, deliveryMap] = await Promise.all([
        tx
          .select()
          .from(orderItems)
          .where(
            and(
              eq(orderItems.establishmentId, establishmentId),
              eq(orderItems.orderId, updated.id)
            )
          )
          .orderBy(asc(orderItems.createdAt)),
        loadDeliveriesByOrderIds(tx, establishmentId, [updated.id]),
      ]);

      return mapOrderRow(
        updated,
        itemRows.map(mapOrderItemRow),
        deliveryMap.get(updated.id)?.workspace ?? null
      );
    },
    { userId: actorUserId }
  );

  emitKitchenEvent({
    type: 'order.updated',
    establishmentId,
    orderId: updatedOrderView.id,
    orderNumber: updatedOrderView.orderNumber,
    status: updatedOrderView.status,
    timestamp: new Date().toISOString(),
  });

  return updatedOrderView;
}

