'use client';

import {
  ArrowLeft,
  Award,
  BarChart3,
  CalendarCheck2,
  Coins,
  Package,
  Star,
} from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import type { EstablishmentAnalyticsView } from '@/db/repositories/analytics';
import type { Dictionary } from '@/i18n';
import type { AnalyticsRange } from '@/lib/growth/schemas';
import { formatMoney } from '@/lib/money';

interface AnalyticsDashboardClientProps {
  establishmentId: string;
  establishmentName: string;
  initialAnalytics: EstablishmentAnalyticsView;
  labels: Dictionary['analyticsWorkspace'];
  providerLabels: Dictionary['paymentsCheckout']['providerLabels'];
}

export function AnalyticsDashboardClient({
  establishmentId,
  establishmentName,
  initialAnalytics,
  labels,
  providerLabels,
}: AnalyticsDashboardClientProps) {
  const [analytics, setAnalytics] =
    useState<EstablishmentAnalyticsView>(initialAnalytics);
  const [loading, setLoading] = useState(false);

  async function handleRangeChange(nextRange: AnalyticsRange) {
    if (nextRange === analytics.range && !loading) {
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(
        `/api/establishments/${encodeURIComponent(establishmentId)}/analytics?range=${nextRange}`,
        { cache: 'no-store' }
      );
      if (!res.ok) return;
      const data = (await res.json()) as {
        analytics?: EstablishmentAnalyticsView;
      };
      if (data.analytics) {
        setAnalytics(data.analytics);
      }
    } finally {
      setLoading(false);
    }
  }

  const maxDailyRevenue = Math.max(
    1,
    ...analytics.dailySeries.map((d) => d.revenueMinor)
  );
  const hasAnyDailyRevenue = analytics.dailySeries.some(
    (d) => d.revenueMinor > 0
  );
  const maxServiceRevenue = Math.max(
    1,
    ...analytics.byServiceMode.map((s) => s.revenueMinor)
  );
  const maxProviderAmount = Math.max(
    1,
    ...analytics.byPaymentProvider.map((p) => p.amountMinor)
  );

  return (
    <div className="space-y-6">
      <section className="qa-obsidian-stage rounded-[2rem] p-6 text-white shadow-xl sm:p-8">
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-4">
          <div>
            <Link
              href="/espace"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#dfc084] transition hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              {labels.backToWorkspace}
            </Link>
            <h1 className="font-display mt-2 text-2xl font-bold tracking-tight text-white sm:text-3xl">
              {labels.pageTitle} — {establishmentName}
            </h1>
            <p className="mt-1.5 max-w-2xl text-sm text-[#c4cddb]">
              {labels.pageSubtitle}
            </p>
          </div>

          <div className="flex items-center gap-1.5 rounded-2xl border border-white/12 bg-white/[0.06] p-1.5">
            {(
              [
                { id: '7d', label: labels.range7d },
                { id: '30d', label: labels.range30d },
                { id: '90d', label: labels.range90d },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                disabled={loading}
                onClick={() => void handleRangeChange(opt.id)}
                className={`rounded-xl px-3.5 py-1.5 text-xs font-semibold transition ${
                  analytics.range === opt.id
                    ? 'bg-[#dfc084] text-[#0c0f16] shadow-xs'
                    : 'text-[#c4cddb] hover:bg-white/10 hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {loading ? (
        <p className="text-xs font-medium text-[#8b6429]">{labels.loading}</p>
      ) : null}

      {/* 4 KPI cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-3xl border border-[#14181f]/15 bg-[#14181f] p-5 text-white shadow-sm">
          <div className="flex items-center justify-between text-xs text-slate-300">
            <span>{labels.kpiRevenueTitle}</span>
            <Coins className="h-4 w-4 text-[#d9b26f]" />
          </div>
          <p className="mt-2 text-2xl font-semibold text-[#d9b26f]">
            {formatMoney(analytics.summary.grossRevenueMinor, analytics.currency)}
          </p>
          <p className="mt-1 text-xs text-slate-300">
            {analytics.summary.ordersCount} {labels.kpiOrdersSuffix} ·{' '}
            {labels.kpiAvgBasketLabel}{' '}
            {formatMoney(
              analytics.summary.averageOrderValueMinor,
              analytics.currency
            )}
          </p>
        </div>

        <div className="rounded-3xl border border-[#e7dfd1] bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs text-[#5a6270]">
            <span>{labels.kpiReservationsTitle}</span>
            <CalendarCheck2 className="h-4 w-4 text-[#8b6429]" />
          </div>
          <p className="mt-2 text-2xl font-semibold text-[#14181f]">
            {analytics.summary.reservationsCount}
          </p>
          <p className="mt-1 text-xs text-[#5a6270]">
            {labels.kpiConfirmedLabel}{' '}
            {analytics.summary.reservationsConfirmedCount} ·{' '}
            {analytics.summary.totalGuestsCount} {labels.kpiGuestsSuffix}
          </p>
        </div>

        <div className="rounded-3xl border border-[#e7dfd1] bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs text-[#5a6270]">
            <span>{labels.kpiReviewsLoyaltyTitle}</span>
            <Award className="h-4 w-4 text-[#8b6429]" />
          </div>
          <p className="mt-2 flex items-center gap-1.5 text-2xl font-semibold text-[#14181f]">
            <Star className="h-5 w-5 fill-[#d9b26f] text-[#d9b26f]" />
            {analytics.summary.averageRating !== null
              ? analytics.summary.averageRating.toFixed(1)
              : '—'}
          </p>
          <p className="mt-1 text-xs text-[#5a6270]">
            {analytics.summary.reviewsCount} {labels.kpiReviewsSuffix} ·{' '}
            {analytics.summary.loyaltyAccountsCount}{' '}
            {labels.kpiLoyaltyMembersSuffix}
          </p>
        </div>

        <div className="rounded-3xl border border-[#e7dfd1] bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs text-[#5a6270]">
            <span>{labels.kpiInventoryTitle}</span>
            <Package className="h-4 w-4 text-[#8b6429]" />
          </div>
          <p className="mt-2 text-2xl font-semibold text-[#176b54]">
            {formatMoney(
              analytics.summary.inventoryValueMinor,
              analytics.currency
            )}
          </p>
          <p className="mt-1 text-xs text-[#5a6270]">
            {labels.kpiLowStockPrefix} {analytics.summary.lowStockCount} ·{' '}
            {labels.kpiDeliveriesPrefix}{' '}
            {analytics.summary.deliveriesCompletedCount}
          </p>
        </div>
      </div>

      {/* Courbe / histogramme SVG interactif du chiffre d'affaires */}
      <section className="rounded-3xl border border-[#e7dfd1] bg-white p-6 shadow-sm">
        <div className="flex items-center gap-2">
          <BarChart3 className="h-4 w-4 text-[#8b6429]" />
          <h2 className="text-base font-semibold text-[#14181f]">
            {labels.dailyChartTitle}
          </h2>
        </div>

        {!hasAnyDailyRevenue ? (
          <p className="mt-4 text-xs text-[#5a6270]">
            {labels.dailyChartEmpty}
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <svg
              viewBox="0 0 720 210"
              className="h-52 w-full min-w-[460px]"
              role="img"
              aria-label={labels.dailyChartTitle}
            >
              {analytics.dailySeries.map((pt, idx) => {
                const count = analytics.dailySeries.length;
                const slotW = 700 / Math.max(1, count);
                const barW = Math.max(4, slotW * 0.68);
                const barH = Math.max(
                  pt.revenueMinor > 0 ? 6 : 2,
                  (pt.revenueMinor / maxDailyRevenue) * 155
                );
                const x = 10 + idx * slotW + (slotW - barW) / 2;
                const y = 175 - barH;
                return (
                  <g key={pt.dateKey}>
                    <title>
                      {`${pt.label} : ${formatMoney(pt.revenueMinor, analytics.currency)} (${pt.ordersCount})`}
                    </title>
                    <rect
                      x={x}
                      y={y}
                      width={barW}
                      height={barH}
                      rx={3}
                      fill={pt.revenueMinor > 0 ? '#176b54' : '#e7dfd1'}
                    />
                  </g>
                );
              })}
              <line
                x1="10"
                y1="178"
                x2="710"
                y2="178"
                stroke="#e7dfd1"
                strokeWidth="1"
              />
              {analytics.dailySeries.length > 0 ? (
                <>
                  <text x="10" y="198" fontSize="11" fill="#5a6270">
                    {analytics.dailySeries[0]?.label}
                  </text>
                  <text
                    x="710"
                    y="198"
                    fontSize="11"
                    textAnchor="end"
                    fill="#5a6270"
                  >
                    {
                      analytics.dailySeries[analytics.dailySeries.length - 1]
                        ?.label
                    }
                  </text>
                </>
              ) : null}
            </svg>
          </div>
        )}
      </section>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Canal de commande */}
        <section className="rounded-3xl border border-[#e7dfd1] bg-white p-6 shadow-sm">
          <h3 className="text-sm font-semibold text-[#14181f]">
            {labels.serviceModeTitle}
          </h3>
          <div className="mt-4 space-y-3">
            {analytics.byServiceMode.map((item) => {
              const pct = Math.round(
                (item.revenueMinor / maxServiceRevenue) * 100
              );
              return (
                <div key={item.mode} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[#14181f]">
                      {labels.serviceModeLabels[item.mode]} ({item.count})
                    </span>
                    <span className="font-semibold text-[#176b54]">
                      {formatMoney(item.revenueMinor, analytics.currency)}
                    </span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-[#faf7f2]">
                    <div
                      className="h-full rounded-full bg-[#176b54]"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Moyens de paiement */}
        <section className="rounded-3xl border border-[#e7dfd1] bg-white p-6 shadow-sm">
          <h3 className="text-sm font-semibold text-[#14181f]">
            {labels.paymentProviderTitle}
          </h3>
          <div className="mt-4 space-y-3">
            {analytics.byPaymentProvider.map((item) => {
              const pct = Math.round(
                (item.amountMinor / maxProviderAmount) * 100
              );
              return (
                <div key={item.provider} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[#14181f]">
                      {providerLabels[item.provider]} ({item.count})
                    </span>
                    <span className="font-semibold text-[#8b6429]">
                      {formatMoney(item.amountMinor, analytics.currency)}
                    </span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-[#faf7f2]">
                    <div
                      className="h-full rounded-full bg-[#d9b26f]"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Top plats */}
        <section className="rounded-3xl border border-[#e7dfd1] bg-white p-6 shadow-sm">
          <h3 className="text-sm font-semibold text-[#14181f]">
            {labels.topItemsTitle}
          </h3>
          {analytics.topMenuItems.length === 0 ? (
            <p className="mt-3 text-xs text-[#5a6270]">
              {labels.topItemsEmpty}
            </p>
          ) : (
            <div className="mt-4 space-y-2.5">
              {analytics.topMenuItems.map((item) => (
                <div
                  key={item.name}
                  className="flex items-center justify-between gap-2 rounded-xl border border-[#efe8da] bg-[#fcfaf6] px-3 py-2 text-xs"
                >
                  <div>
                    <p className="font-semibold text-[#14181f]">{item.name}</p>
                    <p className="text-[11px] text-[#5a6270]">
                      {item.quantity} {labels.unitsSoldSuffix}
                    </p>
                  </div>
                  <span className="font-semibold text-[#176b54]">
                    {formatMoney(item.revenueMinor, analytics.currency)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

