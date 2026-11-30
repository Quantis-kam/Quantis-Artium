import { ArrowRight, Bike, Truck } from 'lucide-react';
import Link from 'next/link';
import type { Dictionary } from '@/i18n';

interface DeliveryWorkspaceCardProps {
  canReadDelivery: boolean;
  canUseCourier: boolean;
  activeZonesCount: number;
  availableDriversCount: number;
  activeDeliveriesCount: number;
  labels: Dictionary['deliveryWorkspace'];
}

export function DeliveryWorkspaceCard({
  canReadDelivery,
  canUseCourier,
  activeZonesCount,
  availableDriversCount,
  activeDeliveriesCount,
  labels,
}: DeliveryWorkspaceCardProps) {
  if (!canReadDelivery) {
    return (
      <section className="flex h-full items-center rounded-3xl border border-[#e7dfd1] bg-white p-6 text-sm text-[#5a6270] shadow-sm">
        {labels.noPermissionNotice}
      </section>
    );
  }

  return (
    <section className="flex h-full flex-col justify-between gap-5 rounded-3xl border border-[#e7dfd1] bg-white p-6 shadow-sm transition hover:border-[#d3b683] hover:shadow-md">
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#14181f] text-[#d9b26f]">
            <Truck className="h-4 w-4" />
          </div>
          <h2 className="text-base font-semibold text-[#14181f]">
            {labels.cardTitle}
          </h2>
          <span className="rounded-full bg-[#e6f4ef] px-2.5 py-0.5 text-xs font-medium text-[#176b54]">
            {activeZonesCount}{' '}
            {activeZonesCount <= 1
              ? labels.zonesCountSingular
              : labels.zonesCountPlural}
          </span>
          <span className="rounded-full bg-[#f5ebd8] px-2.5 py-0.5 text-xs font-medium text-[#8b6429]">
            {availableDriversCount}{' '}
            {availableDriversCount <= 1
              ? labels.driversCountSingular
              : labels.driversCountPlural}
          </span>
          {activeDeliveriesCount > 0 ? (
            <span className="rounded-full border border-[#e7dfd1] bg-[#faf7f2] px-2.5 py-0.5 text-xs font-medium text-[#14181f]">
              {activeDeliveriesCount} {labels.activeRunsSuffix}
            </span>
          ) : null}
        </div>
        <p className="text-sm leading-relaxed text-[#5a6270]">
          {labels.cardSubtitle}
        </p>
      </div>

      <div className="flex flex-wrap gap-2.5">
        {canUseCourier ? (
          <Link
            href="/espace/livreur"
            className="inline-flex items-center gap-2 rounded-xl border border-[#e7dfd1] bg-[#faf7f2] px-4 py-2 text-xs font-medium text-[#14181f] transition hover:border-[#b88a44]"
          >
            <Bike className="h-3.5 w-3.5 text-[#8b6429]" />
            {labels.openCourierAppButton}
          </Link>
        ) : null}

        <Link
          href="/espace/livraison"
          className="inline-flex items-center gap-2 rounded-xl bg-[#14181f] px-4 py-2 text-xs font-medium text-white transition hover:bg-[#232a36]"
        >
          {labels.openManagerButton}
          <ArrowRight className="h-3.5 w-3.5 text-[#d9b26f]" />
        </Link>
      </div>
    </section>
  );
}

