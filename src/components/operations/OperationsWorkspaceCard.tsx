import { ArrowRight, ClipboardList } from 'lucide-react';
import Link from 'next/link';
import type { Dictionary } from '@/i18n';

interface OperationsWorkspaceCardProps {
  canReadOperations: boolean;
  totalItemsCount: number;
  lowStockCount: number;
  openRegisterName: string | null;
  upcomingShiftsCount: number;
  labels: Dictionary['operationsWorkspace'];
}

export function OperationsWorkspaceCard({
  canReadOperations,
  totalItemsCount,
  lowStockCount,
  openRegisterName,
  upcomingShiftsCount,
  labels,
}: OperationsWorkspaceCardProps) {
  if (!canReadOperations) {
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
            <ClipboardList className="h-4 w-4" />
          </div>
          <h2 className="text-base font-semibold text-[#14181f]">
            {labels.cardTitle}
          </h2>
          <span className="rounded-full bg-[#e6f4ef] px-2.5 py-0.5 text-xs font-medium text-[#176b54]">
            {totalItemsCount}{' '}
            {totalItemsCount <= 1
              ? labels.itemsCountSingular
              : labels.itemsCountPlural}
          </span>
          {lowStockCount > 0 ? (
            <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-800">
              {lowStockCount} {labels.lowStockBadgeSuffix}
            </span>
          ) : null}
          <span
            className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
              openRegisterName
                ? 'bg-[#f5ebd8] text-[#8b6429]'
                : 'border border-[#e7dfd1] bg-[#faf7f2] text-[#5a6270]'
            }`}
          >
            {openRegisterName
              ? labels.cashOpenBadge
              : labels.cashClosedBadge}
          </span>
          <span className="rounded-full border border-[#e7dfd1] bg-[#faf7f2] px-2.5 py-0.5 text-xs font-medium text-[#14181f]">
            {upcomingShiftsCount}{' '}
            {upcomingShiftsCount <= 1
              ? labels.shiftsCountSingular
              : labels.shiftsCountPlural}
          </span>
        </div>
        <p className="text-sm leading-relaxed text-[#5a6270]">
          {labels.cardSubtitle}
        </p>
      </div>

      <div>
        <Link
          href="/espace/gestion"
          className="inline-flex items-center gap-2 rounded-xl bg-[#14181f] px-4 py-2 text-xs font-medium text-white transition hover:bg-[#232a36]"
        >
          {labels.openHubButton}
          <ArrowRight className="h-3.5 w-3.5 text-[#d9b26f]" />
        </Link>
      </div>
    </section>
  );
}

