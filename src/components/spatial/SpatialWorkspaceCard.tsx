import { ArrowRight, Box } from 'lucide-react';
import Link from 'next/link';
import type { Dictionary } from '@/i18n';

interface SpatialWorkspaceCardProps {
  canReadSpatial: boolean;
  totalSpacesCount: number;
  publishedSpacesCount: number;
  totalPinsCount: number;
  labels: Dictionary['spatialWorkspace'];
}

export function SpatialWorkspaceCard({
  canReadSpatial,
  totalSpacesCount,
  publishedSpacesCount,
  totalPinsCount,
  labels,
}: SpatialWorkspaceCardProps) {
  if (!canReadSpatial) {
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
            <Box className="h-4 w-4" />
          </div>
          <h2 className="text-base font-semibold text-[#14181f]">
            {labels.cardTitle}
          </h2>
          <span className="rounded-full bg-[#e6f4ef] px-2.5 py-0.5 text-xs font-medium text-[#176b54]">
            {totalSpacesCount}{' '}
            {totalSpacesCount <= 1
              ? labels.spacesCountSingular
              : labels.spacesCountPlural}
          </span>
          <span className="rounded-full bg-[#f5ebd8] px-2.5 py-0.5 text-xs font-medium text-[#8b6429]">
            {publishedSpacesCount}{' '}
            {publishedSpacesCount <= 1
              ? labels.publishedCountSingular
              : labels.publishedCountPlural}
          </span>
          <span className="rounded-full border border-[#e7dfd1] bg-[#faf7f2] px-2.5 py-0.5 text-xs font-medium text-[#14181f]">
            {totalPinsCount}{' '}
            {totalPinsCount <= 1
              ? labels.pinsCountSingular
              : labels.pinsCountPlural}
          </span>
        </div>
        <p className="text-sm leading-relaxed text-[#5a6270]">
          {labels.cardSubtitle}
        </p>
      </div>

      <div>
        <Link
          href="/espace/3d"
          className="inline-flex items-center gap-2 rounded-xl bg-[#14181f] px-4 py-2 text-xs font-medium text-white transition hover:bg-[#232a36]"
        >
          {labels.openStudioButton}
          <ArrowRight className="h-3.5 w-3.5 text-[#d9b26f]" />
        </Link>
      </div>
    </section>
  );
}

