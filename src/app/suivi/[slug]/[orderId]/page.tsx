import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteHeader } from '@/components/SiteHeader';
import {
  PublicDeliveryTrackerClient,
  type SerializedLiveDeliveryReceipt,
} from '@/components/delivery/PublicDeliveryTrackerClient';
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

export default async function PublicDeliveryTrackingPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; orderId: string }>;
  searchParams: Promise<{ token?: string }>;
}) {
  const { slug, orderId } = await params;
  const resolvedSearchParams = await searchParams;
  const token = resolvedSearchParams.token?.trim() ?? '';

  if (!token) {
    notFound();
  }

  const [order, session] = await Promise.all([
    getPublicOrderByTrackingToken(slug, orderId, token),
    getServerSession(),
  ]);

  if (!order || !order.delivery) {
    notFound();
  }

  const dict = getDictionary('fr');

  const serialized: SerializedLiveDeliveryReceipt = {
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
    confirmedAt: order.confirmedAt ? order.confirmedAt.toISOString() : null,
    readyAt: order.readyAt ? order.readyAt.toISOString() : null,
    servedAt: order.servedAt ? order.servedAt.toISOString() : null,
    createdAt: order.createdAt.toISOString(),
    items: order.items,
    trackingToken: order.trackingToken,
    payment: order.payment,
    delivery: {
      ...order.delivery,
      locationUpdatedAt: order.delivery.locationUpdatedAt
        ? order.delivery.locationUpdatedAt.toISOString()
        : null,
      assignedAt: order.delivery.assignedAt
        ? order.delivery.assignedAt.toISOString()
        : null,
      acceptedAt: order.delivery.acceptedAt
        ? order.delivery.acceptedAt.toISOString()
        : null,
      pickedUpAt: order.delivery.pickedUpAt
        ? order.delivery.pickedUpAt.toISOString()
        : null,
      deliveredAt: order.delivery.deliveredAt
        ? order.delivery.deliveredAt.toISOString()
        : null,
    },
  };

  return (
    <div className="min-h-screen bg-[#f7f3ec] text-[#12161f]">
      <SiteHeader session={session} />
      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <PublicDeliveryTrackerClient
          initialOrder={serialized}
          labels={dict.publicTracking}
          deliveryStatusLabels={dict.publicMenu.deliveryStatusLabels}
        />
      </main>
      <SiteFooter />
    </div>
  );
}

