import { and, eq, gte, inArray, lte } from 'drizzle-orm';
import { withEstablishmentContext } from '@/db/context';
import {
  deliveries,
  inventoryItems,
  loyaltyAccounts,
  loyaltyTransactions,
  menuItems,
  orderItems,
  orders,
  paymentTransactions,
  reservations,
  reviews,
} from '@/db/schema';
import type {
  CurrencyCode,
  PaymentProvider,
  ServiceMode,
} from '@/db/schema/enums';
import type { AnalyticsRange } from '@/lib/growth/schemas';

export interface AnalyticsSummaryMetrics {
  grossRevenueMinor: number;
  ordersCount: number;
  servedOrdersCount: number;
  averageOrderValueMinor: number;
  reservationsCount: number;
  reservationsConfirmedCount: number;
  totalGuestsCount: number;
  deliveriesCompletedCount: number;
  averageRating: number | null;
  reviewsCount: number;
  loyaltyAccountsCount: number;
  loyaltyPointsIssued: number;
  inventoryValueMinor: number;
  lowStockCount: number;
}

export interface RevenueByServiceModeItem {
  mode: ServiceMode;
  count: number;
  revenueMinor: number;
}

export interface RevenueByPaymentProviderItem {
  provider: PaymentProvider;
  count: number;
  amountMinor: number;
}

export interface AnalyticsDailyPoint {
  dateKey: string;
  label: string;
  revenueMinor: number;
  ordersCount: number;
  reservationsCount: number;
}

export interface TopMenuItemStat {
  name: string;
  quantity: number;
  revenueMinor: number;
}

export interface EstablishmentAnalyticsView {
  range: AnalyticsRange;
  currency: CurrencyCode;
  summary: AnalyticsSummaryMetrics;
  byServiceMode: RevenueByServiceModeItem[];
  byPaymentProvider: RevenueByPaymentProviderItem[];
  dailySeries: AnalyticsDailyPoint[];
  topMenuItems: TopMenuItemStat[];
}

function getDaysForRange(range: AnalyticsRange): number {
  switch (range) {
    case '7d':
      return 7;
    case '30d':
      return 30;
    case '90d':
      return 90;
  }
}

function formatDayKey(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function formatShortDayLabel(d: Date): string {
  return d.toLocaleDateString('fr-FR', {
    day: '2-digit',
    month: 'short',
    timeZone: 'UTC',
  });
}

export async function getEstablishmentAnalytics(
  establishmentId: string,
  range: AnalyticsRange = '30d'
): Promise<EstablishmentAnalyticsView> {
  const days = getDaysForRange(range);
  const now = new Date();
  const startDate = new Date(now.getTime() - (days - 1) * 24 * 3600_000);
  startDate.setUTCHours(0, 0, 0, 0);

  return withEstablishmentContext(establishmentId, async (tx) => {
    const [
      orderRows,
      paymentRows,
      reservationRows,
      deliveryRows,
      reviewRows,
      loyaltyAccountRows,
      loyaltyTxRows,
      inventoryRows,
      currencyMenuRow,
    ] = await Promise.all([
      tx
        .select({
          id: orders.id,
          serviceMode: orders.serviceMode,
          status: orders.status,
          totalMinor: orders.totalMinor,
          currency: orders.currency,
          createdAt: orders.createdAt,
        })
        .from(orders)
        .where(
          and(
            eq(orders.establishmentId, establishmentId),
            inArray(orders.status, ['confirmed', 'preparing', 'ready', 'served']),
            gte(orders.createdAt, startDate),
            lte(orders.createdAt, now)
          )
        ),
      tx
        .select({
          provider: paymentTransactions.provider,
          amountMinor: paymentTransactions.amountMinor,
          currency: paymentTransactions.currency,
        })
        .from(paymentTransactions)
        .where(
          and(
            eq(paymentTransactions.establishmentId, establishmentId),
            eq(paymentTransactions.status, 'succeeded'),
            gte(paymentTransactions.createdAt, startDate),
            lte(paymentTransactions.createdAt, now)
          )
        ),
      tx
        .select({
          status: reservations.status,
          partySize: reservations.partySize,
          startsAt: reservations.startsAt,
          createdAt: reservations.createdAt,
        })
        .from(reservations)
        .where(
          and(
            eq(reservations.establishmentId, establishmentId),
            gte(reservations.createdAt, startDate),
            lte(reservations.createdAt, now)
          )
        ),
      tx
        .select({ status: deliveries.status })
        .from(deliveries)
        .where(
          and(
            eq(deliveries.establishmentId, establishmentId),
            eq(deliveries.status, 'delivered'),
            gte(deliveries.createdAt, startDate),
            lte(deliveries.createdAt, now)
          )
        ),
      tx
        .select({ rating: reviews.rating })
        .from(reviews)
        .where(
          and(
            eq(reviews.establishmentId, establishmentId),
            eq(reviews.isPublished, true)
          )
        ),
      tx
        .select({ id: loyaltyAccounts.id })
        .from(loyaltyAccounts)
        .where(eq(loyaltyAccounts.establishmentId, establishmentId)),
      tx
        .select({ pointsDelta: loyaltyTransactions.pointsDelta })
        .from(loyaltyTransactions)
        .where(
          and(
            eq(loyaltyTransactions.establishmentId, establishmentId),
            gte(loyaltyTransactions.createdAt, startDate)
          )
        ),
      tx
        .select({
          currentQty: inventoryItems.currentQty,
          reorderThreshold: inventoryItems.reorderThreshold,
          unitCostMinor: inventoryItems.unitCostMinor,
          isActive: inventoryItems.isActive,
          currency: inventoryItems.currency,
        })
        .from(inventoryItems)
        .where(eq(inventoryItems.establishmentId, establishmentId)),
      tx
        .select({ currency: menuItems.currency })
        .from(menuItems)
        .where(eq(menuItems.establishmentId, establishmentId))
        .limit(1),
    ]);

    const orderIds = orderRows.map((o) => o.id);
    const orderItemRows =
      orderIds.length > 0
        ? await tx
            .select({
              itemName: orderItems.itemName,
              quantity: orderItems.quantity,
              lineTotalMinor: orderItems.lineTotalMinor,
            })
            .from(orderItems)
            .where(
              and(
                eq(orderItems.establishmentId, establishmentId),
                inArray(orderItems.orderId, orderIds)
              )
            )
        : [];

    const currency: CurrencyCode =
      orderRows[0]?.currency ??
      paymentRows[0]?.currency ??
      inventoryRows[0]?.currency ??
      currencyMenuRow[0]?.currency ??
      'XOF';

    // 1. CA & commandes par mode de service
    const serviceMap = new Map<ServiceMode, { count: number; revenueMinor: number }>([
      ['dine_in', { count: 0, revenueMinor: 0 }],
      ['takeaway', { count: 0, revenueMinor: 0 }],
      ['delivery', { count: 0, revenueMinor: 0 }],
    ]);
    let grossRevenueMinor = 0;
    let servedOrdersCount = 0;

    // Préparer série journalière
    const dailyMap = new Map<string, AnalyticsDailyPoint>();
    for (let i = 0; i < days; i += 1) {
      const d = new Date(startDate.getTime() + i * 24 * 3600_000);
      const key = formatDayKey(d);
      dailyMap.set(key, {
        dateKey: key,
        label: formatShortDayLabel(d),
        revenueMinor: 0,
        ordersCount: 0,
        reservationsCount: 0,
      });
    }

    for (const o of orderRows) {
      grossRevenueMinor += o.totalMinor;
      if (o.status === 'served') servedOrdersCount += 1;

      const sm = serviceMap.get(o.serviceMode);
      if (sm) {
        sm.count += 1;
        sm.revenueMinor += o.totalMinor;
      }

      const day = dailyMap.get(formatDayKey(o.createdAt));
      if (day) {
        day.revenueMinor += o.totalMinor;
        day.ordersCount += 1;
      }
    }

    // 2. Paiements par agrégateur
    const providerMap = new Map<
      PaymentProvider,
      { count: number; amountMinor: number }
    >([
      ['wave', { count: 0, amountMinor: 0 }],
      ['orange_money', { count: 0, amountMinor: 0 }],
      ['moov_money', { count: 0, amountMinor: 0 }],
      ['card', { count: 0, amountMinor: 0 }],
      ['cash_on_site', { count: 0, amountMinor: 0 }],
    ]);
    for (const p of paymentRows) {
      const entry = providerMap.get(p.provider);
      if (entry) {
        entry.count += 1;
        entry.amountMinor += p.amountMinor;
      }
    }

    // 3. Top plats vendus
    const itemStatsMap = new Map<
      string,
      { quantity: number; revenueMinor: number }
    >();
    for (const li of orderItemRows) {
      const existing = itemStatsMap.get(li.itemName) ?? {
        quantity: 0,
        revenueMinor: 0,
      };
      existing.quantity += li.quantity;
      existing.revenueMinor += li.lineTotalMinor;
      itemStatsMap.set(li.itemName, existing);
    }
    const topMenuItems: TopMenuItemStat[] = Array.from(itemStatsMap.entries())
      .map(([name, val]) => ({ name, ...val }))
      .sort(
        (a, b) => b.revenueMinor - a.revenueMinor || b.quantity - a.quantity
      )
      .slice(0, 6);

    // 4. Réservations, avis, fidélité & stocks
    let reservationsConfirmedCount = 0;
    let totalGuestsCount = 0;
    for (const r of reservationRows) {
      if (
        r.status === 'confirmed' ||
        r.status === 'seated_or_checked_in' ||
        r.status === 'completed'
      ) {
        reservationsConfirmedCount += 1;
        totalGuestsCount += r.partySize;
      }
      const day = dailyMap.get(formatDayKey(r.createdAt));
      if (day) {
        day.reservationsCount += 1;
      }
    }

    const reviewsCount = reviewRows.length;
    const averageRating =
      reviewsCount > 0
        ? Math.round(
            (reviewRows.reduce((acc, r) => acc + r.rating, 0) / reviewsCount) *
              10
          ) / 10
        : null;

    const loyaltyPointsIssued = loyaltyTxRows
      .filter((t) => t.pointsDelta > 0)
      .reduce((acc, t) => acc + t.pointsDelta, 0);

    let inventoryValueMinor = 0;
    let lowStockCount = 0;
    for (const inv of inventoryRows) {
      if (!inv.isActive) continue;
      inventoryValueMinor += Math.round(inv.currentQty * inv.unitCostMinor);
      if (inv.currentQty <= inv.reorderThreshold) {
        lowStockCount += 1;
      }
    }

    const ordersCount = orderRows.length;

    return {
      range,
      currency,
      summary: {
        grossRevenueMinor,
        ordersCount,
        servedOrdersCount,
        averageOrderValueMinor:
          ordersCount > 0 ? Math.round(grossRevenueMinor / ordersCount) : 0,
        reservationsCount: reservationRows.length,
        reservationsConfirmedCount,
        totalGuestsCount,
        deliveriesCompletedCount: deliveryRows.length,
        averageRating,
        reviewsCount,
        loyaltyAccountsCount: loyaltyAccountRows.length,
        loyaltyPointsIssued,
        inventoryValueMinor,
        lowStockCount,
      },
      byServiceMode: Array.from(serviceMap.entries()).map(([mode, stat]) => ({
        mode,
        ...stat,
      })),
      byPaymentProvider: Array.from(providerMap.entries()).map(
        ([provider, stat]) => ({
          provider,
          ...stat,
        })
      ),
      dailySeries: Array.from(dailyMap.values()),
      topMenuItems,
    };
  });
}

