'use client';

import {
  CheckCircle2,
  Compass,
  KeyRound,
  MapPin,
  Navigation,
  PackageCheck,
  Radio,
  RefreshCw,
  ShieldCheck,
  Truck,
} from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import type { SerializedPublicOrderReceipt } from '@/components/menu/PublicMenuView';
import type { DeliveryStatus } from '@/db/schema/enums';
import type { Dictionary } from '@/i18n';
import { formatMoney } from '@/lib/money';
import { getPublicMenuPath } from '@/lib/qr';

export interface SerializedLiveDeliveryReceipt
  extends SerializedPublicOrderReceipt {
  delivery: NonNullable<SerializedPublicOrderReceipt['delivery']> & {
    driverLat: number | null;
    driverLng: number | null;
    customerLat: number | null;
    customerLng: number | null;
    locationUpdatedAt: string | null;
    assignedAt: string | null;
    acceptedAt: string | null;
    pickedUpAt: string | null;
    hasProofPhoto: boolean;
    proofRecipientName: string | null;
    proofVerifiedOtp: boolean;
  };
}

interface PublicDeliveryTrackerClientProps {
  initialOrder: SerializedLiveDeliveryReceipt;
  labels: Dictionary['publicTracking'];
  deliveryStatusLabels: Dictionary['publicMenu']['deliveryStatusLabels'];
}

function stepRank(deliveryStatus: DeliveryStatus): number {
  switch (deliveryStatus) {
    case 'pending_dispatch':
      return 2;
    case 'assigned':
      return 3;
    case 'accepted':
    case 'picked_up':
      return 4;
    case 'en_route':
      return 5;
    case 'delivered':
      return 6;
    case 'cancelled':
      return 0;
  }
}

export function PublicDeliveryTrackerClient({
  initialOrder,
  labels,
  deliveryStatusLabels,
}: PublicDeliveryTrackerClientProps) {
  const [order, setOrder] =
    useState<SerializedLiveDeliveryReceipt>(initialOrder);
  const [streamConnected, setStreamConnected] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const fetchLatest = useCallback(async () => {
    setRefreshing(true);
    try {
      const res = await fetch(
        `/api/public/establishments/${encodeURIComponent(
          order.establishmentSlug
        )}/orders/${encodeURIComponent(order.id)}?token=${encodeURIComponent(
          order.trackingToken
        )}`,
        { cache: 'no-store' }
      );
      if (!res.ok) return;
      const data = (await res.json()) as {
        order?: SerializedLiveDeliveryReceipt;
      };
      if (data.order && data.order.delivery) {
        setOrder(data.order);
      }
    } catch {
      // Conserver état courant
    } finally {
      setRefreshing(false);
    }
  }, [order.establishmentSlug, order.id, order.trackingToken]);

  useEffect(() => {
    const streamUrl = `/api/public/establishments/${encodeURIComponent(
      order.establishmentSlug
    )}/orders/${encodeURIComponent(order.id)}/stream?token=${encodeURIComponent(
      order.trackingToken
    )}`;

    const source = new EventSource(streamUrl);
    source.addEventListener('ready', () => {
      setStreamConnected(true);
    });
    source.addEventListener('delivery', () => {
      void fetchLatest();
    });
    source.addEventListener('order', () => {
      void fetchLatest();
    });
    source.onerror = () => {
      setStreamConnected(false);
    };

    const interval = setInterval(() => {
      void fetchLatest();
    }, 15_000);

    return () => {
      clearInterval(interval);
      source.close();
    };
  }, [order.establishmentSlug, order.id, order.trackingToken, fetchLatest]);

  const currentRank = stepRank(order.delivery.status);
  const timelineSteps = [
    { rank: 1, label: labels.stepOrderReceived },
    { rank: 2, label: labels.stepKitchenPreparing },
    { rank: 3, label: labels.stepAssigned },
    { rank: 4, label: labels.stepPickedUp },
    { rank: 5, label: labels.stepEnRoute },
    { rank: 6, label: labels.stepDelivered },
  ];

  const proofPhotoUrl = order.delivery.hasProofPhoto
    ? `/api/public/establishments/${encodeURIComponent(
        order.establishmentSlug
      )}/orders/${encodeURIComponent(
        order.id
      )}/proof?token=${encodeURIComponent(order.trackingToken)}`
    : null;

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="qa-obsidian-stage rounded-[2rem] border border-[#dfc084]/25 p-6 text-white shadow-xl sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Link
            href={getPublicMenuPath(order.establishmentSlug)}
            className="text-xs font-medium text-[#dfc084] hover:underline"
          >
            {labels.backToMenu}
          </Link>

          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium ${
                streamConnected
                  ? 'bg-emerald-500/20 text-emerald-200 ring-1 ring-emerald-400/30'
                  : 'bg-[#dfc084]/15 text-[#ead098]'
              }`}
            >
              <Radio
                className={`h-3.5 w-3.5 ${streamConnected ? 'animate-pulse' : ''}`}
              />
              {streamConnected ? labels.liveConnected : labels.livePolling}
            </span>
            <button
              type="button"
              onClick={() => void fetchLatest()}
              disabled={refreshing}
              className="inline-flex items-center gap-1 rounded-xl border border-white/15 bg-white/8 px-3 py-1.5 text-xs font-medium text-white hover:bg-white/15"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`}
              />
              {labels.refreshButton}
            </button>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-start justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#dfc084]/35 bg-[#dfc084]/15 px-3 py-1 text-xs font-medium text-[#ead098]">
              <Compass className="h-3.5 w-3.5" />
              {labels.badge}
            </span>
            <h1 className="font-display mt-2.5 text-3xl font-bold tracking-tight text-white sm:text-4xl">
              {labels.pageTitle}
            </h1>
            <p className="mt-1 text-sm text-[#c6cfdc]">
              {order.establishmentName} · {labels.orderPrefix}{' '}
              <span className="font-mono font-semibold text-[#dfc084]">
                {order.orderNumber}
              </span>
            </p>
          </div>

          <span className="rounded-full bg-[#dfc084] px-4 py-1.5 text-xs font-bold text-[#0b0e14]">
            {deliveryStatusLabels[order.delivery.status]}
          </span>
        </div>

        {/* Code secret OTP de remise */}
        {order.delivery.status !== 'delivered' &&
        order.delivery.status !== 'cancelled' ? (
          <div className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#dfc084]/35 bg-white/[0.06] p-4 backdrop-blur-md">
            <div className="flex items-start gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#dfc084] text-[#0b0e14]">
                <KeyRound className="h-5 w-5" />
              </div>
              <div>
                <p className="text-sm font-semibold text-white">
                  {labels.otpTitle}
                </p>
                <p className="text-xs text-[#c6cfdc]">{labels.otpHint}</p>
              </div>
            </div>
            <span className="rounded-2xl border border-[#dfc084]/45 bg-[#0b0e14] px-5 py-2.5 font-mono text-2xl font-bold tracking-[0.28em] text-[#ead098]">
              {order.delivery.deliveryOtpCode}
            </span>
          </div>
        ) : null}

        {/* Frise de progression */}
        <ol className="mt-6 grid gap-3 sm:grid-cols-6">
          {timelineSteps.map((step) => {
            const done = currentRank >= step.rank;
            const current = currentRank === step.rank;
            return (
              <li
                key={step.rank}
                className={`rounded-2xl border p-3 text-xs transition ${
                  current
                    ? 'border-[#dfc084] bg-[#dfc084] font-semibold text-[#0b0e14] shadow-md'
                    : done
                      ? 'border-emerald-400/35 bg-emerald-500/15 text-emerald-200'
                      : 'border-white/10 bg-white/[0.03] text-[#8d98aa]'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono font-bold">{step.rank}</span>
                  {done ? <CheckCircle2 className="h-3.5 w-3.5" /> : null}
                </div>
                <p className="mt-2 font-medium leading-snug">{step.label}</p>
              </li>
            );
          })}
        </ol>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        {/* Livreur & GPS en direct */}
        <section className="space-y-4 rounded-3xl border border-[#e7dfd1] bg-white p-6 shadow-sm">
          <h2 className="flex items-center gap-2 text-base font-semibold text-[#14181f]">
            <Truck className="h-4 w-4 text-[#8b6429]" />
            {labels.driverCardTitle}
          </h2>

          {order.delivery.driverName ? (
            <div className="space-y-3 text-sm">
              <p className="font-semibold text-[#14181f]">
                {order.delivery.driverName}
              </p>

              {order.delivery.driverLat !== null &&
              order.delivery.driverLng !== null ? (
                <div className="space-y-1.5 rounded-2xl border border-[#b5dfd1] bg-[#e6f4ef]/60 p-4 text-xs">
                  <div className="flex items-center gap-1.5 font-semibold text-[#176b54]">
                    <Navigation className="h-4 w-4" />
                    <span>{labels.gpsLiveBadge}</span>
                  </div>
                  <p className="font-mono text-[#14181f]">
                    {labels.gpsCoordinatesPrefix}{' '}
                    {order.delivery.driverLat.toFixed(5)},{' '}
                    {order.delivery.driverLng.toFixed(5)}
                  </p>
                  {order.delivery.locationUpdatedAt ? (
                    <p className="text-[#5a6270]">
                      {labels.gpsLastUpdatePrefix}{' '}
                      {new Intl.DateTimeFormat('fr-FR', {
                        timeStyle: 'medium',
                      }).format(new Date(order.delivery.locationUpdatedAt))}
                    </p>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : (
            <p className="text-sm text-[#5a6270]">{labels.driverUnassigned}</p>
          )}

          <div className="space-y-1.5 border-t border-[#efe8da] pt-4 text-xs text-[#5a6270]">
            <p className="flex items-center gap-1.5 font-semibold text-[#14181f]">
              <MapPin className="h-3.5 w-3.5 text-[#8b6429]" />
              {labels.addressCardTitle}
            </p>
            <p className="text-[#14181f]">{order.delivery.deliveryAddress}</p>
            {order.delivery.deliveryLandmarks ? (
              <p>{order.delivery.deliveryLandmarks}</p>
            ) : null}
            <p>
              {labels.zonePrefix} <strong>{order.delivery.zoneName}</strong> ·{' '}
              {labels.etaPrefix} ~{order.delivery.estimatedMinutes}{' '}
              {labels.etaSuffix}
            </p>
          </div>
        </section>

        {/* Preuve de livraison & Récapitulatif */}
        <section className="space-y-4 rounded-3xl border border-[#e7dfd1] bg-white p-6 shadow-sm">
          {order.delivery.status === 'delivered' ? (
            <div className="space-y-3 rounded-2xl border border-[#b5dfd1] bg-[#e6f4ef]/60 p-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#176b54]">
                <PackageCheck className="h-4 w-4" />
                <span>{labels.proofCardTitle}</span>
              </div>
              {order.delivery.proofVerifiedOtp ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-white px-3 py-1 text-xs font-medium text-[#176b54]">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  {labels.proofOtpBadge}
                </span>
              ) : null}
              {order.delivery.proofRecipientName ? (
                <p className="text-xs text-[#14181f]">
                  {labels.proofRecipientPrefix}{' '}
                  <strong>{order.delivery.proofRecipientName}</strong>
                </p>
              ) : null}
              {proofPhotoUrl ? (
                <div className="overflow-hidden rounded-xl border border-[#b5dfd1] bg-white">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={proofPhotoUrl}
                    alt={labels.proofPhotoAlt}
                    className="max-h-56 w-full object-cover"
                  />
                </div>
              ) : null}
            </div>
          ) : null}

          <div className="space-y-2">
            <h2 className="text-base font-semibold text-[#14181f]">
              {labels.itemsTitle}
            </h2>
            <ul className="space-y-1.5 rounded-2xl border border-[#e7dfd1] bg-[#faf7f2] p-4 text-xs">
              {order.items.map((item) => (
                <li
                  key={item.id}
                  className="flex items-center justify-between gap-2 text-[#14181f]"
                >
                  <span>
                    {item.quantity} × {item.itemName}
                  </span>
                  <span className="font-medium">
                    {formatMoney(item.lineTotalMinor, order.currency)}
                  </span>
                </li>
              ))}
              <li className="flex items-center justify-between border-t border-[#e7dfd1] pt-2 text-[#5a6270]">
                <span>{labels.deliveryFeeLabel}</span>
                <span>{formatMoney(order.delivery.feeMinor, order.currency)}</span>
              </li>
              <li className="flex items-center justify-between pt-1 text-sm font-semibold text-[#14181f]">
                <span>{labels.totalLabel}</span>
                <span>{formatMoney(order.totalMinor, order.currency)}</span>
              </li>
            </ul>
          </div>
        </section>
      </div>
    </div>
  );
}

