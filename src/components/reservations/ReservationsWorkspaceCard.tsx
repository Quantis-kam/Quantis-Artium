import { ArrowRight, CalendarCheck2, ExternalLink } from 'lucide-react';
import Link from 'next/link';
import type { Dictionary } from '@/i18n';
import { getPublicBookingPath } from '@/lib/qr';

interface ReservationsWorkspaceCardProps {
  establishmentSlug: string;
  canReadReservations: boolean;
  upcomingCount: number;
  labels: Dictionary['reservationsWorkspace'];
}

export function ReservationsWorkspaceCard({
  establishmentSlug,
  canReadReservations,
  upcomingCount,
  labels,
}: ReservationsWorkspaceCardProps) {
  if (!canReadReservations) {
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
            <CalendarCheck2 className="h-4 w-4" />
          </div>
          <h2 className="text-base font-semibold text-[#14181f]">
            {labels.cardTitle}
          </h2>
          <span className="rounded-full bg-[#e6f4ef] px-2.5 py-0.5 text-xs font-medium text-[#176b54]">
            {upcomingCount}{' '}
            {upcomingCount === 1
              ? labels.upcomingSingular
              : labels.upcomingPlural}
          </span>
        </div>
        <p className="text-sm leading-relaxed text-[#5a6270]">
          {labels.cardSubtitle}
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2.5">
        <Link
          href="/espace/reservations"
          className="inline-flex items-center gap-2 rounded-xl bg-[#14181f] px-4 py-2 text-xs font-medium text-white transition hover:bg-[#232a36]"
        >
          {labels.openManagerButton}
          <ArrowRight className="h-3.5 w-3.5 text-[#d9b26f]" />
        </Link>
        <Link
          href={getPublicBookingPath(establishmentSlug)}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 rounded-xl border border-[#e7dfd1] bg-[#faf7f2] px-4 py-2 text-xs font-medium text-[#14181f] transition hover:border-[#b88a44]"
        >
          <ExternalLink className="h-3.5 w-3.5 text-[#8b6429]" />
          {labels.openPublicBookingButton}
        </Link>
      </div>
    </section>
  );
}

