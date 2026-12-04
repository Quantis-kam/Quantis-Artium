import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteHeader } from '@/components/SiteHeader';
import {
  OrderJourney,
  type SerializedTrackedOrder,
} from '@/components/orders/OrderJourney';
import { getPublicOrderByTrackingToken } from '@/db/repositories/orders';
import { getDictionary } from '@/i18n';
import { getServerSession } from '@/lib/auth/session';

export const dynamic = 'force-dynamic';

export function generateMetadata(): Metadata {
  const dict = getDictionary('fr');
  return {
    title: `${dict.publicTracking.pageTitle} | ${dict.brand.name}`,
  };
}

const iso = (value: Date | null | undefined): string | null =>
  value ? value.toISOString() : null;

/**
 * Suivi public d'une commande (sur place, à emporter ou livraison),
 * accessible avec le jeton secret remis au client à la commande.
 */
export default async function PublicOrderTrackingPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; orderId: string }>;
  searchParams: Promise<{ token?: string }>;
}) {
  const { slug, orderId } = await params;
  const token = (await searchParams).token?.trim() ?? '';
  if (!token) {
    notFound();
  }

  const [order, session] = await Promise.all([
    getPublicOrderByTrackingToken(slug, orderId, token),
    getServerSession(),
  ]);
  if (!order) {
    notFound();
  }

  const dict = getDictionary('fr');

  const serialized: SerializedTrackedOrder = {
    id: order.id,
    establishmentId: order.establishmentId,
    establishmentSlug: order.establishmentSlug,
    establishmentName: order.establishmentName,
    orderNumber: order.orderNumber,
    serviceMode: order.serviceMode,
    tableLabel: order.tableLabel,
    notes: order.notes,
    status: order.status,
    deliveryFeeMinor: order.deliveryFeeMinor,
    totalMinor: order.totalMinor,
    currency: order.currency,
    confirmedAt: iso(order.confirmedAt),
    readyAt: iso(order.readyAt),
    servedAt: iso(order.servedAt),
    createdAt: order.createdAt.toISOString(),
    items: order.items,
    trackingToken: order.trackingToken,
    payment: order.payment,
    delivery: order.delivery
      ? {
          id: order.delivery.id,
          zoneId: order.delivery.zoneId,
          zoneName: order.delivery.zoneName,
          status: order.delivery.status,
          deliveryAddress: order.delivery.deliveryAddress,
          deliveryLandmarks: order.delivery.deliveryLandmarks,
          feeMinor: order.delivery.feeMinor,
          estimatedMinutes: order.delivery.estimatedMinutes,
          deliveryOtpCode: order.delivery.deliveryOtpCode,
          driverName: order.delivery.driverName,
          deliveredAt: iso(order.delivery.deliveredAt),
          pickedUpAt: iso(order.delivery.pickedUpAt),
        }
      : null,
  };

  return (
    <div className="min-h-screen bg-[#f7f3ec] text-[#12161f]">
      <SiteHeader session={session} />
      <main className="px-4 py-8 sm:px-6">
        <OrderJourney initialOrder={serialized} labels={dict.orderJourney} />
      </main>
      <SiteFooter />
    </div>
  );
}
