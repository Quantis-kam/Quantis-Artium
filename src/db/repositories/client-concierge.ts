import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { withPublicReadContext } from '@/db/context';
import {
  bookableResources,
  establishments,
  orderItems,
  orders,
  reservations,
} from '@/db/schema';
import type {
  CurrencyCode,
  OrderStatus,
  ReservationStatus,
  ResourceKind,
  ServiceMode,
} from '@/db/schema/enums';
import { signOrderTrackingToken } from '@/lib/orders/tracking';

export interface ClientEstablishmentReservationHint {
  reservationId: string;
  reservationCode: string;
  kind: ResourceKind;
  resourceCode: string | null;
  resourceName: string | null;
  suggestedTableLabel: string;
  guestPhone: string;
  startsAtIso: string;
}

export interface ClientEstablishmentPrefillContext {
  activeReservation: ClientEstablishmentReservationHint | null;
  lastKnownPhone: string | null;
}

export interface ClientReservationSummaryItem {
  id: string;
  reservationCode: string;
  establishmentId: string;
  establishmentSlug: string;
  establishmentName: string;
  establishmentCity: string;
  kind: ResourceKind;
  resourceCode: string | null;
  resourceName: string | null;
  suggestedTableLabel: string;
  partySize: number;
  startsAtIso: string;
  endsAtIso: string;
  status: ReservationStatus;
  depositMinor: number;
  currency: CurrencyCode;
}

export interface ClientOrderSummaryItem {
  id: string;
  orderNumber: string;
  establishmentId: string;
  establishmentSlug: string;
  establishmentName: string;
  serviceMode: ServiceMode;
  tableLabel: string | null;
  status: OrderStatus;
  totalMinor: number;
  currency: CurrencyCode;
  createdAtIso: string;
  itemsCount: number;
  itemsSummary: string;
  trackingToken: string;
}

export interface ClientConciergeOverview {
  reservations: ClientReservationSummaryItem[];
  orders: ClientOrderSummaryItem[];
}

function buildSuggestedTableLabel(
  resourceCode: string | null,
  resourceName: string | null,
  reservationCode: string
): string {
  if (resourceCode && resourceName) {
    return `${resourceCode} — ${resourceName}`.slice(0, 40);
  }
  if (resourceName) {
    return resourceName.slice(0, 40);
  }
  if (resourceCode) {
    return resourceCode.slice(0, 40);
  }
  return reservationCode.slice(0, 40);
}

/**
 * Récupère sous RLS (`withPublicReadContext(..., userId)`) la réservation active
 * de l'utilisateur connecté dans un établissement donné ainsi que son dernier
 * numéro connu afin de pré-remplir automatiquement table/chambre et téléphone.
 */
export async function getClientContextForEstablishment(
  userId: string,
  establishmentId: string
): Promise<ClientEstablishmentPrefillContext> {
  return withPublicReadContext(async (tx) => {
    const activeRsvRows = await tx
      .select({
        id: reservations.id,
        reservationCode: reservations.reservationCode,
        kind: reservations.kind,
        guestPhone: reservations.guestPhone,
        startsAt: reservations.startsAt,
        status: reservations.status,
        resourceCode: bookableResources.code,
        resourceName: bookableResources.name,
      })
      .from(reservations)
      .leftJoin(
        bookableResources,
        and(
          eq(bookableResources.id, reservations.resourceId),
          eq(bookableResources.establishmentId, reservations.establishmentId)
        )
      )
      .where(
        and(
          eq(reservations.customerUserId, userId),
          eq(reservations.establishmentId, establishmentId),
          inArray(reservations.status, [
            'seated_or_checked_in',
            'confirmed',
            'pending',
          ])
        )
      )
      .orderBy(
        sql`CASE
          WHEN ${reservations.status} = 'seated_or_checked_in' THEN 0
          WHEN ${reservations.status} = 'confirmed' THEN 1
          ELSE 2
        END`,
        desc(reservations.createdAt)
      )
      .limit(1);

    const activeRow = activeRsvRows[0] ?? null;

    let lastKnownPhone: string | null = activeRow?.guestPhone ?? null;
    if (!lastKnownPhone) {
      const [recentRsv] = await tx
        .select({ phone: reservations.guestPhone })
        .from(reservations)
        .where(eq(reservations.customerUserId, userId))
        .orderBy(desc(reservations.createdAt))
        .limit(1);

      if (recentRsv?.phone) {
        lastKnownPhone = recentRsv.phone;
      } else {
        const [recentOrder] = await tx
          .select({ phone: orders.customerPhone })
          .from(orders)
          .where(eq(orders.customerUserId, userId))
          .orderBy(desc(orders.createdAt))
          .limit(1);
        lastKnownPhone = recentOrder?.phone ?? null;
      }
    }

    return {
      activeReservation: activeRow
        ? {
            reservationId: activeRow.id,
            reservationCode: activeRow.reservationCode,
            kind: activeRow.kind,
            resourceCode: activeRow.resourceCode ?? null,
            resourceName: activeRow.resourceName ?? null,
            suggestedTableLabel: buildSuggestedTableLabel(
              activeRow.resourceCode ?? null,
              activeRow.resourceName ?? null,
              activeRow.reservationCode
            ),
            guestPhone: activeRow.guestPhone,
            startsAtIso: activeRow.startsAt.toISOString(),
          }
        : null,
      lastKnownPhone,
    };
  }, userId);
}

/**
 * Vue personnelle « Mon Espace Client » : liste les réservations et commandes
 * appartenant strictement à `userId` (`customer_user_id = app_current_user_id()`).
 */
export async function getClientConciergeOverview(
  userId: string
): Promise<ClientConciergeOverview> {
  return withPublicReadContext(async (tx) => {
    const [rsvRows, orderRows] = await Promise.all([
      tx
        .select({
          reservation: reservations,
          establishmentSlug: establishments.slug,
          establishmentName: establishments.name,
          establishmentCity: establishments.city,
          resourceCode: bookableResources.code,
          resourceName: bookableResources.name,
        })
        .from(reservations)
        .innerJoin(
          establishments,
          eq(establishments.id, reservations.establishmentId)
        )
        .leftJoin(
          bookableResources,
          and(
            eq(bookableResources.id, reservations.resourceId),
            eq(bookableResources.establishmentId, reservations.establishmentId)
          )
        )
        .where(eq(reservations.customerUserId, userId))
        .orderBy(desc(reservations.startsAt))
        .limit(20),
      tx
        .select({
          order: orders,
          establishmentSlug: establishments.slug,
          establishmentName: establishments.name,
        })
        .from(orders)
        .innerJoin(establishments, eq(establishments.id, orders.establishmentId))
        .where(eq(orders.customerUserId, userId))
        .orderBy(desc(orders.createdAt))
        .limit(20),
    ]);

    const orderIds = orderRows.map((r) => r.order.id);
    const itemsByOrderId = new Map<
      string,
      Array<{ itemName: string; quantity: number }>
    >();

    if (orderIds.length > 0) {
      const itemRows = await tx
        .select({
          orderId: orderItems.orderId,
          itemName: orderItems.itemName,
          quantity: orderItems.quantity,
        })
        .from(orderItems)
        .where(inArray(orderItems.orderId, orderIds));

      for (const item of itemRows) {
        const list = itemsByOrderId.get(item.orderId) ?? [];
        list.push({ itemName: item.itemName, quantity: item.quantity });
        itemsByOrderId.set(item.orderId, list);
      }
    }

    return {
      reservations: rsvRows.map((r) => ({
        id: r.reservation.id,
        reservationCode: r.reservation.reservationCode,
        establishmentId: r.reservation.establishmentId,
        establishmentSlug: r.establishmentSlug,
        establishmentName: r.establishmentName,
        establishmentCity: r.establishmentCity,
        kind: r.reservation.kind,
        resourceCode: r.resourceCode ?? null,
        resourceName: r.resourceName ?? null,
        suggestedTableLabel: buildSuggestedTableLabel(
          r.resourceCode ?? null,
          r.resourceName ?? null,
          r.reservation.reservationCode
        ),
        partySize: r.reservation.partySize,
        startsAtIso: r.reservation.startsAt.toISOString(),
        endsAtIso: r.reservation.endsAt.toISOString(),
        status: r.reservation.status,
        depositMinor: r.reservation.depositMinor,
        currency: r.reservation.currency,
      })),
      orders: orderRows.map((r) => {
        const lines = itemsByOrderId.get(r.order.id) ?? [];
        const itemsCount = lines.reduce((acc, l) => acc + l.quantity, 0);
        const itemsSummary = lines
          .slice(0, 3)
          .map((l) => `${l.quantity}× ${l.itemName}`)
          .join(', ');

        return {
          id: r.order.id,
          orderNumber: r.order.orderNumber,
          establishmentId: r.order.establishmentId,
          establishmentSlug: r.establishmentSlug,
          establishmentName: r.establishmentName,
          serviceMode: r.order.serviceMode,
          tableLabel: r.order.tableLabel,
          status: r.order.status,
          totalMinor: r.order.totalMinor,
          currency: r.order.currency,
          createdAtIso: r.order.createdAt.toISOString(),
          itemsCount,
          itemsSummary,
          trackingToken: signOrderTrackingToken(
            r.order.establishmentId,
            r.order.id,
            r.order.orderNumber
          ),
        };
      }),
    };
  }, userId);
}

