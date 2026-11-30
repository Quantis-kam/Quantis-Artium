import {
  CalendarCheck2,
  Check,
  Compass,
  ExternalLink,
  MapPin,
  Phone,
  Radio,
  RefreshCw,
  ShoppingBag,
  Sparkles,
  Truck,
  UserCheck,
  UtensilsCrossed,
} from 'lucide-react';
import Link from 'next/link';
import type { ClientConciergeOverview } from '@/db/repositories/client-concierge';
import type { OrderStatus, ReservationStatus } from '@/db/schema/enums';
import type { Dictionary } from '@/i18n';
import {
  formatDateRangeFr,
  formatShortDateFr,
  getReservationStatusBadgeClasses,
} from '@/lib/date';
import { formatMoney } from '@/lib/money';
import { getPublicBookingPath, getPublicMenuPath } from '@/lib/qr';

interface ClientConciergeDashboardProps {
  user: {
    fullName: string;
    email: string;
    phone: string | null;
  };
  overview: ClientConciergeOverview;
  profileStatus?: 'saved' | 'error' | null;
  saveProfileAction: (formData: FormData) => Promise<void>;
  labels: Dictionary['clientConcierge'];
  reservationKindLabels: Dictionary['publicBooking']['kindLabels'];
  reservationStatusLabels: Dictionary['publicBooking']['statusLabels'];
  orderStatusLabels: Dictionary['publicMenu']['statusLabels'];
  serviceModeLabels: {
    dine_in: string;
    takeaway: string;
    delivery: string;
  };
  persSuffix: string;
}

function getOrderStepRank(status: OrderStatus): number {
  switch (status) {
    case 'pending_payment':
    case 'confirmed':
      return 1;
    case 'preparing':
      return 2;
    case 'ready':
      return 3;
    case 'served':
      return 4;
    case 'cancelled':
      return 0;
  }
}

function getReservationStepRank(status: ReservationStatus): number {
  switch (status) {
    case 'pending':
      return 1;
    case 'confirmed':
      return 2;
    case 'seated_or_checked_in':
    case 'completed':
      return 3;
    case 'cancelled':
    case 'no_show':
      return 0;
  }
}

export function ClientConciergeDashboard({
  user,
  overview,
  profileStatus = null,
  saveProfileAction,
  labels,
  reservationKindLabels,
  reservationStatusLabels,
  orderStatusLabels,
  serviceModeLabels,
  persSuffix,
}: ClientConciergeDashboardProps) {
  const activeOrdersCount = overview.orders.filter(
    (o) => o.status !== 'served' && o.status !== 'cancelled'
  ).length;

  const activeReservationsCount = overview.reservations.filter(
    (r) =>
      r.status === 'pending' ||
      r.status === 'confirmed' ||
      r.status === 'seated_or_checked_in'
  ).length;

  const hasPhone = Boolean(user.phone && user.phone.trim().length >= 6);

  const orderSteps = [
    labels.orderStepReceived,
    labels.orderStepPreparing,
    labels.orderStepReady,
    labels.orderStepServed,
  ];

  const rsvSteps = [
    labels.rsvStepSent,
    labels.rsvStepConfirmed,
    labels.rsvStepCheckedIn,
  ];

  return (
    <div className="space-y-8">
      {/* Héro Conciergerie & Suivi Temps Réel */}
      <section className="qa-obsidian-stage rounded-[2rem] border border-[#dfc084]/25 p-7 text-white shadow-xl sm:p-9">
        <div className="relative z-10 space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-6">
            <div className="max-w-2xl space-y-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-2 rounded-full border border-[#dfc084]/35 bg-[#dfc084]/12 px-3.5 py-1 text-xs font-semibold text-[#ead098]">
                  <Sparkles className="h-3.5 w-3.5" />
                  {labels.eyebrow}
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-300">
                  <Radio className="h-3.5 w-3.5 animate-pulse" />
                  {labels.liveSyncBadge}
                </span>
              </div>

              <h1 className="font-display text-3xl font-bold tracking-tight text-white sm:text-4xl">
                {labels.welcomeTitlePrefix} {user.fullName}
              </h1>
              <p className="text-sm leading-relaxed text-[#c6cfdc]">
                {labels.subtitle}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <Link
                href="/espace"
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.06] px-3.5 py-2.5 text-xs font-semibold text-white transition hover:border-[#dfc084]/45"
              >
                <RefreshCw className="h-3.5 w-3.5 text-[#dfc084]" />
                {labels.refreshButton}
              </Link>
              <Link
                href="/etablissements"
                className="qa-gold-btn inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-bold"
              >
                <Compass className="h-4 w-4" />
                {labels.exploreDirectoryCta}
              </Link>
            </div>
          </div>

          {/* 4 Tuiles KPI Suivi Client */}
          <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl border border-white/12 bg-white/[0.05] p-4 backdrop-blur-md">
              <p className="text-xs text-[#adb6c5]">{labels.kpiActiveOrders}</p>
              <p className="font-display mt-1 text-2xl font-bold text-[#ead098]">
                {activeOrdersCount}
              </p>
            </div>
            <div className="rounded-2xl border border-white/12 bg-white/[0.05] p-4 backdrop-blur-md">
              <p className="text-xs text-[#adb6c5]">
                {labels.kpiActiveReservations}
              </p>
              <p className="font-display mt-1 text-2xl font-bold text-emerald-300">
                {activeReservationsCount}
              </p>
            </div>
            <div className="rounded-2xl border border-white/12 bg-white/[0.05] p-4 backdrop-blur-md">
              <p className="text-xs text-[#adb6c5]">{labels.kpiTotalOrders}</p>
              <p className="font-display mt-1 text-2xl font-bold text-white">
                {overview.orders.length}
              </p>
            </div>
            <div className="rounded-2xl border border-white/12 bg-white/[0.05] p-4 backdrop-blur-md">
              <p className="text-xs text-[#adb6c5]">
                {labels.kpiProfileStatus}
              </p>
              <p
                className={`mt-1.5 text-sm font-bold ${
                  hasPhone ? 'text-emerald-300' : 'text-[#dfc084]'
                }`}
              >
                {hasPhone
                  ? labels.kpiProfileReady
                  : labels.kpiProfileIncomplete}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Grille Principale : Suivi Commandes & Réservations à gauche (7 cols) + Coordonnées Express à droite (5 cols) */}
      <div className="grid gap-8 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-7">
          {/* 1. Mes commandes & suivi cuisine / livraison */}
          <section
            id="mes-commandes"
            className="qa-luxury-card scroll-mt-24 rounded-3xl p-6"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShoppingBag className="h-4 w-4 text-[#8b6429]" />
                <h2 className="font-display text-xl font-bold text-[#12161f]">
                  {labels.ordersSectionTitle} ({overview.orders.length})
                </h2>
              </div>
            </div>

            {overview.orders.length === 0 ? (
              <p className="mt-4 rounded-2xl border border-dashed border-[#e5dccb] bg-[#faf7f2] p-5 text-xs text-[#565e6d]">
                {labels.ordersEmpty}
              </p>
            ) : (
              <div className="mt-4 space-y-4">
                {overview.orders.map((ord) => {
                  const stepRank = getOrderStepRank(ord.status);
                  return (
                    <article
                      key={ord.id}
                      className="rounded-2xl border border-[#e5dccb] bg-[#faf7f2] p-4"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <Link
                            href={`/etablissements/${encodeURIComponent(ord.establishmentSlug)}`}
                            className="text-sm font-bold text-[#12161f] hover:text-[#8b6429]"
                          >
                            {ord.establishmentName}
                          </Link>
                          <p className="mt-0.5 text-xs text-[#565e6d]">
                            <span className="font-mono font-semibold text-[#8b6429]">
                              {ord.orderNumber}
                            </span>{' '}
                            · {serviceModeLabels[ord.serviceMode]}
                            {ord.tableLabel ? ` · ${ord.tableLabel}` : ''} ·{' '}
                            {formatShortDateFr(ord.createdAtIso)}
                          </p>
                        </div>
                        <span className="rounded-full bg-[#12161f] px-3 py-1 text-[11px] font-semibold text-[#ead098]">
                          {orderStatusLabels[ord.status]}
                        </span>
                      </div>

                      {/* Barre de progression visuelle 4 étapes */}
                      {stepRank > 0 ? (
                        <div className="mt-3.5 grid grid-cols-4 gap-1.5">
                          {orderSteps.map((stepLabel, idx) => {
                            const reached = stepRank >= idx + 1;
                            const isCurrent = stepRank === idx + 1;
                            return (
                              <div key={stepLabel} className="space-y-1">
                                <div
                                  className={`h-1.5 rounded-full transition-all ${
                                    reached
                                      ? isCurrent
                                        ? 'bg-[#176b54]'
                                        : 'bg-[#b88a44]'
                                      : 'bg-[#e5dccb]'
                                  }`}
                                />
                                <p
                                  className={`text-[10px] font-semibold ${
                                    reached
                                      ? 'text-[#12161f]'
                                      : 'text-[#8c94a2]'
                                  }`}
                                >
                                  {stepLabel}
                                </p>
                              </div>
                            );
                          })}
                        </div>
                      ) : null}

                      {ord.itemsSummary ? (
                        <p className="mt-3 text-xs text-[#565e6d]">
                          {ord.itemsSummary}
                        </p>
                      ) : null}

                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#ece3d3] pt-2.5">
                        <span className="font-mono text-sm font-bold text-[#12161f]">
                          {formatMoney(ord.totalMinor, ord.currency)}
                        </span>

                        <div className="flex flex-wrap gap-2">
                          {ord.serviceMode === 'delivery' ? (
                            <Link
                              href={`/suivi/${encodeURIComponent(
                                ord.establishmentSlug
                              )}/${encodeURIComponent(
                                ord.id
                              )}?token=${encodeURIComponent(ord.trackingToken)}`}
                              className="qa-gold-btn inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold"
                            >
                              <Truck className="h-3.5 w-3.5" />
                              {labels.trackDeliveryCta}
                            </Link>
                          ) : null}
                          <Link
                            href={getPublicMenuPath(
                              ord.establishmentSlug,
                              ord.tableLabel
                            )}
                            className="inline-flex items-center gap-1 rounded-xl border border-[#e5dccb] bg-white px-3 py-1.5 text-xs font-medium text-[#12161f] hover:border-[#b88a44]"
                          >
                            <ExternalLink className="h-3 w-3 text-[#8b6429]" />
                            {labels.openMenuAgainCta}
                          </Link>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          {/* 2. Mes réservations & suivi d'accueil */}
          <section
            id="mes-reservations"
            className="qa-luxury-card scroll-mt-24 rounded-3xl p-6"
          >
            <div className="flex items-center gap-2">
              <CalendarCheck2 className="h-4 w-4 text-[#8b6429]" />
              <h2 className="font-display text-xl font-bold text-[#12161f]">
                {labels.reservationsSectionTitle} (
                {overview.reservations.length})
              </h2>
            </div>

            {overview.reservations.length === 0 ? (
              <p className="mt-4 rounded-2xl border border-dashed border-[#e5dccb] bg-[#faf7f2] p-5 text-xs text-[#565e6d]">
                {labels.reservationsEmpty}
              </p>
            ) : (
              <div className="mt-4 space-y-4">
                {overview.reservations.map((rsv) => {
                  const stepRank = getReservationStepRank(rsv.status);
                  return (
                    <article
                      key={rsv.id}
                      className="rounded-2xl border border-[#e5dccb] bg-[#faf7f2] p-4"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <Link
                            href={`/etablissements/${encodeURIComponent(rsv.establishmentSlug)}`}
                            className="text-sm font-bold text-[#12161f] hover:text-[#8b6429]"
                          >
                            {rsv.establishmentName}
                          </Link>
                          <p className="mt-0.5 flex items-center gap-1 text-xs text-[#565e6d]">
                            <MapPin className="h-3 w-3 text-[#8b6429]" />
                            {rsv.establishmentCity} ·{' '}
                            <span className="font-mono font-semibold text-[#8b6429]">
                              {rsv.reservationCode}
                            </span>
                          </p>
                        </div>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${getReservationStatusBadgeClasses(
                            rsv.status
                          )}`}
                        >
                          {reservationStatusLabels[rsv.status]}
                        </span>
                      </div>

                      {/* Barre de progression visuelle 3 étapes */}
                      {stepRank > 0 ? (
                        <div className="mt-3.5 grid grid-cols-3 gap-1.5">
                          {rsvSteps.map((stepLabel, idx) => {
                            const reached = stepRank >= idx + 1;
                            const isCurrent = stepRank === idx + 1;
                            return (
                              <div key={stepLabel} className="space-y-1">
                                <div
                                  className={`h-1.5 rounded-full transition-all ${
                                    reached
                                      ? isCurrent
                                        ? 'bg-[#176b54]'
                                        : 'bg-[#b88a44]'
                                      : 'bg-[#e5dccb]'
                                  }`}
                                />
                                <p
                                  className={`text-[10px] font-semibold ${
                                    reached
                                      ? 'text-[#12161f]'
                                      : 'text-[#8c94a2]'
                                  }`}
                                >
                                  {stepLabel}
                                </p>
                              </div>
                            );
                          })}
                        </div>
                      ) : null}

                      <p className="mt-3 text-xs text-[#12161f]">
                        <strong>{reservationKindLabels[rsv.kind]}</strong>
                        {rsv.resourceName ? ` · ${rsv.resourceName}` : ''} ·{' '}
                        {rsv.partySize} {persSuffix}
                      </p>
                      <p className="mt-0.5 text-xs text-[#565e6d]">
                        {formatDateRangeFr(rsv.startsAtIso, rsv.endsAtIso)}
                      </p>

                      <div className="mt-3 flex flex-wrap gap-2">
                        {rsv.status !== 'cancelled' &&
                        rsv.status !== 'completed' &&
                        rsv.status !== 'no_show' ? (
                          <Link
                            href={getPublicMenuPath(
                              rsv.establishmentSlug,
                              rsv.suggestedTableLabel
                            )}
                            className="qa-gold-btn inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold"
                          >
                            <UtensilsCrossed className="h-3.5 w-3.5" />
                            {labels.orderAtTableCta}
                          </Link>
                        ) : null}
                        <Link
                          href={getPublicBookingPath(rsv.establishmentSlug)}
                          className="inline-flex items-center gap-1 rounded-xl border border-[#e5dccb] bg-white px-3 py-1.5 text-xs font-medium text-[#12161f] hover:border-[#b88a44]"
                        >
                          <ExternalLink className="h-3 w-3 text-[#8b6429]" />
                          {labels.rebookCta}
                        </Link>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* Carte Coordonnées Express 1 Clic (Sticky à droite) */}
        <section
          id="mes-coordonnees"
          className="qa-luxury-card scroll-mt-24 rounded-3xl p-6 lg:sticky lg:top-24 lg:col-span-5 lg:self-start"
        >
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#12161f] text-[#dfc084]">
              <UserCheck className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-[#12161f]">
                {labels.profileCardTitle}
              </h2>
              <p className="text-xs text-[#565e6d]">
                {labels.profileCardSubtitle}
              </p>
            </div>
          </div>

          {!hasPhone ? (
            <div className="mt-4 rounded-2xl border border-[#dfc084]/60 bg-[#faf5ea] p-3.5 text-xs leading-relaxed text-[#7c581f]">
              {labels.phoneMissingAlert}
            </div>
          ) : null}

          <form action={saveProfileAction} className="mt-5 space-y-3.5">
            <div>
              <label className="block text-xs font-medium text-[#565e6d]">
                {labels.fullNameLabel}
              </label>
              <input
                type="text"
                name="fullName"
                required
                minLength={2}
                maxLength={100}
                defaultValue={user.fullName}
                className="mt-1 w-full rounded-xl border border-[#e5dccb] bg-white px-3.5 py-2.5 text-sm text-[#12161f] outline-none focus:border-[#b88a44]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#565e6d]">
                {labels.phoneLabel}
              </label>
              <div className="relative mt-1">
                <Phone className="pointer-events-none absolute top-1/2 left-3.5 h-3.5 w-3.5 -translate-y-1/2 text-[#8b6429]" />
                <input
                  type="tel"
                  name="phone"
                  maxLength={30}
                  defaultValue={user.phone ?? ''}
                  placeholder={labels.phonePlaceholder}
                  className="w-full rounded-xl border border-[#e5dccb] bg-white py-2.5 pr-3.5 pl-9 font-mono text-sm text-[#12161f] outline-none focus:border-[#b88a44]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#565e6d]">
                {labels.emailLabel}
              </label>
              <input
                type="email"
                disabled
                value={user.email}
                className="mt-1 w-full cursor-not-allowed rounded-xl border border-[#e5dccb] bg-[#f7f3ec] px-3.5 py-2.5 text-sm text-[#565e6d]"
              />
            </div>

            {profileStatus === 'saved' ? (
              <div
                role="status"
                className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800"
              >
                <Check className="h-3.5 w-3.5 shrink-0" />
                <span>{labels.profileSavedNotice}</span>
              </div>
            ) : profileStatus === 'error' ? (
              <div
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700"
              >
                {labels.profileErrorNotice}
              </div>
            ) : null}

            <button
              type="submit"
              className="qa-gold-btn w-full rounded-xl px-4 py-2.5 text-xs font-bold"
            >
              {labels.saveProfileButton}
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
