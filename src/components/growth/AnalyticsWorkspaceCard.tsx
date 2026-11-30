import { ArrowRight, BarChart3 } from 'lucide-react';
import Link from 'next/link';
import type { CurrencyCode } from '@/db/schema/enums';
import type { Dictionary } from '@/i18n';
import { formatMoney } from '@/lib/money';

interface AnalyticsWorkspaceCardProps {
  canReadAnalytics: boolean;
  revenue30dMinor: number;
  orders30dCount: number;
  currency: CurrencyCode;
  labels: Dictionary['analyticsWorkspace'];
}

export function AnalyticsWorkspaceCard({
  canReadAnalytics,
  revenue30dMinor,
  orders30dCount,
  currency,
  labels,
}: AnalyticsWorkspaceCardProps) {
  if (!canReadAnalytics) {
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
            <BarChart3 className="h-4 w-4" />
          </div>
          <h2 className="text-base font-semibold text-[#14181f]">
            {labels.cardTitle}
          </h2>
          <span className="rounded-full bg-[#e6f4ef] px-2.5 py-0.5 text-xs font-medium text-[#176b54]">
            {formatMoney(revenue30dMinor, currency)} {labels.cardPeriodBadge}
          </span>
          <span className="rounded-full bg-[#f5ebd8] px-2.5 py-0.5 text-xs font-medium text-[#8b6429]">
            {orders30dCount}{' '}
            {orders30dCount <= 1
              ? labels.ordersCountSingular
              : labels.ordersCountPlural}
          </span>
        </div>
        <p className="text-sm leading-relaxed text-[#5a6270]">
          {labels.cardSubtitle}
        </p>
      </div>

      <div>
        <Link
          href="/espace/statistiques"
          className="inline-flex items-center gap-2 rounded-xl bg-[#14181f] px-4 py-2 text-xs font-medium text-white transition hover:bg-[#232a36]"
        >
          {labels.openDashboardButton}
          <ArrowRight className="h-3.5 w-3.5 text-[#d9b26f]" />
        </Link>
      </div>
    </section>
  );
}

