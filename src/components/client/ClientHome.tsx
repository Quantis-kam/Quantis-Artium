'use client';

import {
  ArrowRight,
  Bike,
  CalendarDays,
  Compass,
  Home,
  MapPin,
  Navigation,
  Phone,
  Radio,
  RotateCcw,
  ShoppingBag,
  User,
  Users,
  UtensilsCrossed,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import type {
  ClientConciergeOverview,
  ClientOrderSummaryItem,
  ClientReservationSummaryItem,
} from '@/db/repositories/client-concierge';
import type { OrderStatus, ServiceMode } from '@/db/schema/enums';
import type { Dictionary } from '@/i18n';
import { formatMoney } from '@/lib/money';
import {
  getPublicBookingPath,
  getPublicMenuPath,
  getPublicOrderTrackingPath,
  getPublicTourPath,
} from '@/lib/qr';
import { DishVisual } from '../menu/DishVisual';
import {
  OrderStageIllustration,
  type OrderStageVisual,
} from '../orders/OrderStageIllustrations';

export interface ClientDiscoverPlace {
  id: string;
  slug: string;
  name: string;
  city: string;
  country: string;
  tagline: string | null;
  coverImageUrl: string | null;
  tourQrSlug: string | null;
  hasMenu: boolean;
  hasBooking: boolean;
}

type HomeLabels = Dictionary['clientHome'];
type ConciergeLabels = Dictionary['clientConcierge'];
type JourneyLabels = Dictionary['orderJourney'];

const ACTIVE_ORDER: OrderStatus[] = ['pending_payment', 'confirmed', 'preparing', 'ready'];

function orderVisual(status: OrderStatus, mode: ServiceMode): {
  visual: OrderStageVisual;
  stage: keyof JourneyLabels['stages'];
} {
  switch (status) {
    case 'pending_payment':
      return { visual: 'payment', stage: 'payment' };
    case 'confirmed':
      return { visual: 'received', stage: 'received' };
    case 'preparing':
      return { visual: 'preparing', stage: 'preparing' };
    case 'ready':
      return {
        visual: 'ready',
        stage: mode === 'takeaway' ? 'readyTakeaway' : mode === 'delivery' ? 'readyDelivery' : 'readyDineIn',
      };
    case 'served':
      return mode === 'takeaway'
        ? { visual: 'pickedUp', stage: 'pickedUp' }
        : mode === 'delivery'
          ? { visual: 'delivered', stage: 'delivered' }
          : { visual: 'served', stage: 'served' };
    default:
      return { visual: 'cancelled', stage: 'cancelled' };
  }
}

const STEP_INDEX: Record<OrderStatus, number> = {
  pending_payment: 0,
  confirmed: 1,
  preparing: 2,
  ready: 3,
  served: 4,
  cancelled: 0,
};

const TABS = [
  { id: 'top', Icon: Home },
  { id: 'mes-commandes', Icon: UtensilsCrossed },
  { id: 'mes-reservations', Icon: CalendarDays },
  { id: 'mes-coordonnees', Icon: User },
] as const;
type TabId = (typeof TABS)[number]['id'];

function greeting(labels: HomeLabels): string {
  const h = new Date().getHours();
  return h < 12 ? labels.greetingMorning : h < 18 ? labels.greetingAfternoon : labels.greetingEvening;
}

function whenLabel(startsAtIso: string, labels: HomeLabels): string {
  const start = new Date(startsAtIso);
  const now = new Date();
  const diffMs = start.getTime() - now.getTime();
  if (diffMs <= 0) {
    return labels.whenNow;
  }
  const startDay = new Date(start.getFullYear(), start.getMonth(), start.getDate()).getTime();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const days = Math.round((startDay - today) / 86_400_000);
  if (days === 0) {
    const hours = Math.round(diffMs / 3_600_000);
    return hours <= 1 ? labels.whenToday : labels.whenInHours.replace('{n}', String(hours));
  }
  if (days === 1) {
    return labels.whenTomorrow;
  }
  return labels.whenInDays.replace('{n}', String(days));
}

function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString('fr-FR', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function mapsUrl(name: string, city: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${name} ${city}`)}`;
}

/** Recharge le panier de la carte avec les plats d'une ancienne commande. */
function reorder(order: ClientOrderSummaryItem): string {
  const entries = order.lines
    .filter((l) => l.menuItemId)
    .map((l) => ({ itemId: l.menuItemId as string, quantity: l.quantity }));
  try {
    window.localStorage.setItem(`quantis_cart_${order.establishmentId}`, JSON.stringify(entries));
  } catch {
    // stockage indisponible : on ouvre simplement la carte
  }
  return getPublicMenuPath(order.establishmentSlug, order.serviceMode === 'dine_in' ? order.tableLabel : null);
}

function DishStack({ lines, size = 44 }: { lines: ClientOrderSummaryItem['lines']; size?: number }) {
  const shown = lines.slice(0, 4);
  return (
    <div className="flex -space-x-3">
      {shown.map((line, i) => (
        <div
          key={`${line.itemName}-${i}`}
          className="overflow-hidden rounded-full bg-[#14181f] ring-2 ring-white"
          style={{ width: size, height: size, zIndex: 10 - i }}
        >
          <DishVisual name={line.itemName} imageUrl={line.imageUrl} className="h-full w-full" sizes={`${size}px`} />
        </div>
      ))}
    </div>
  );
}

function SectionTitle({ id, title, action }: { id: string; title: string; action?: React.ReactNode }) {
  return (
    <div id={id} className="flex scroll-mt-20 items-end justify-between gap-3">
      <h2 className="font-display text-2xl font-bold text-[#14181f] sm:text-3xl">{title}</h2>
      {action}
    </div>
  );
}

export function ClientHome({
  user,
  overview,
  discover,
  profileStatus,
  saveProfileAction,
  labels,
  conciergeLabels,
  journeyLabels,
  orderStatusLabels,
  reservationStatusLabels,
  reservationKindLabels,
}: {
  user: { fullName: string; email: string; phone: string | null };
  overview: ClientConciergeOverview;
  discover: ClientDiscoverPlace[];
  profileStatus: 'saved' | 'error' | null;
  saveProfileAction: (formData: FormData) => Promise<void>;
  labels: HomeLabels;
  conciergeLabels: ConciergeLabels;
  journeyLabels: JourneyLabels;
  orderStatusLabels: Dictionary['publicMenu']['statusLabels'];
  reservationStatusLabels: Dictionary['publicBooking']['statusLabels'];
  reservationKindLabels: Dictionary['publicBooking']['kindLabels'];
}) {
  const router = useRouter();
  const [orders, setOrders] = useState(overview.orders);
  const [hello, setHello] = useState('');
  const firstName = user.fullName.split(' ')[0] ?? user.fullName;

  useEffect(() => setHello(greeting(labels)), [labels]);

  // Onglet actif : la dernière section dont le titre est passé sous le haut de l'écran
  const [activeTab, setActiveTab] = useState<TabId>('top');
  useEffect(() => {
    const onScroll = () => {
      let current: TabId = 'top';
      for (const { id } of TABS) {
        const el = id === 'top' ? null : document.getElementById(id);
        if (el && el.getBoundingClientRect().top < window.innerHeight * 0.45) {
          current = id;
        }
      }
      setActiveTab(current);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const activeOrders = useMemo(() => orders.filter((o) => ACTIVE_ORDER.includes(o.status)), [orders]);
  const pastOrders = useMemo(() => orders.filter((o) => !ACTIVE_ORDER.includes(o.status)), [orders]);

  const upcoming = useMemo(() => {
    const now = Date.now() - 2 * 3_600_000;
    return overview.reservations
      .filter((r) => (r.status === 'pending' || r.status === 'confirmed') && Date.parse(r.startsAtIso) > now)
      .sort((a, b) => a.startsAtIso.localeCompare(b.startsAtIso))[0];
  }, [overview.reservations]);

  // Statut des commandes en cours mis à jour en direct (même source que la page de suivi)
  useEffect(() => {
    if (activeOrders.length === 0) {
      return;
    }
    const refresh = async () => {
      const updates = await Promise.all(
        activeOrders.map(async (o) => {
          try {
            const res = await fetch(
              `/api/public/establishments/${encodeURIComponent(o.establishmentSlug)}/orders/${encodeURIComponent(o.id)}?token=${encodeURIComponent(o.trackingToken)}`,
              { cache: 'no-store' }
            );
            if (!res.ok) {
              return null;
            }
            const data = (await res.json()) as { order?: { id: string; status: OrderStatus } };
            return data.order ?? null;
          } catch {
            return null;
          }
        })
      );
      setOrders((prev) =>
        prev.map((o) => {
          const fresh = updates.find((u) => u?.id === o.id);
          return fresh && fresh.status !== o.status ? { ...o, status: fresh.status } : o;
        })
      );
    };
    const timer = setInterval(() => void refresh(), 12_000);
    return () => clearInterval(timer);
  }, [activeOrders]);

  const heroCover =
    activeOrders[0]?.establishmentCoverUrl ??
    upcoming?.establishmentCoverUrl ??
    discover.find((d) => d.coverImageUrl)?.coverImageUrl ??
    null;
  const heroSubtitle = activeOrders.length > 0
    ? labels.heroSubtitleActive
    : upcoming
      ? labels.heroSubtitleUpcoming
      : labels.heroSubtitleIdle;

  const modeLabel = (mode: ServiceMode) =>
    mode === 'dine_in' ? journeyLabels.modeDineIn : mode === 'takeaway' ? journeyLabels.modeTakeaway : journeyLabels.modeDelivery;
  const ModeIcon = (mode: ServiceMode) => (mode === 'dine_in' ? UtensilsCrossed : mode === 'takeaway' ? ShoppingBag : Bike);

  return (
    <div className="pb-28 lg:pb-16">
      {/* ───── Accueil ───── */}
      <section className="relative overflow-hidden bg-[#0b0e14] text-white">
        {heroCover ? (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element -- couverture déjà optimisée */}
            <img src={heroCover} alt="" aria-hidden="true" className="qa-cover-zoom absolute inset-0 h-full w-full object-cover opacity-60" />
            <div className="absolute inset-0 bg-gradient-to-b from-[#0b0e14]/60 via-[#0b0e14]/55 to-[#0b0e14]" />
          </>
        ) : null}
        <div className="relative mx-auto max-w-6xl px-5 pt-10 pb-24 sm:px-6 sm:pt-14">
          <p className="text-sm font-semibold text-[#f0d9a2]">{hello || ' '}</p>
          <h1 className="mt-1 font-display text-4xl font-bold sm:text-5xl">{firstName}</h1>
          <p className="mt-3 max-w-xl text-sm text-white/80 sm:text-base">{heroSubtitle}</p>
        </div>
      </section>

      <div className="relative mx-auto -mt-16 max-w-6xl space-y-12 px-5 sm:px-6">
        {/* ───── Commandes en cours (vivantes) ───── */}
        {activeOrders.map((order) => {
          const v = orderVisual(order.status, order.serviceMode);
          const stage = journeyLabels.stages[v.stage];
          const step = STEP_INDEX[order.status];
          const Icon = ModeIcon(order.serviceMode);
          return (
            <section key={order.id} className="overflow-hidden rounded-[28px] bg-[#14181f] text-white shadow-2xl ring-1 ring-[#d9b26f]/25">
              <div className="grid items-center gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
                <div key={v.visual} className="qa-journey-stage-enter px-6 pt-5 sm:py-4">
                  <OrderStageIllustration stage={v.visual} title={stage.title} />
                </div>
                <div className="px-6 pb-6 sm:py-6 sm:pr-8">
                  <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.2em] text-[#d9b26f] uppercase">
                    <Radio className="h-3 w-3 animate-pulse" />
                    {labels.liveOrderEyebrow} · {order.establishmentName}
                  </p>
                  <h2 className="mt-2 font-display text-3xl font-bold">{stage.title}</h2>
                  <p className="mt-1 text-sm text-white/70">{stage.subtitle}</p>
                  <div className="mt-4 flex gap-1.5" aria-hidden="true">
                    {[1, 2, 3, 4].map((i) => (
                      <span
                        key={i}
                        className={`h-1.5 flex-1 rounded-full transition-all duration-700 ${
                          i < step ? 'bg-[#d9b26f]' : i === step ? 'qa-journey-progress' : 'bg-white/15'
                        }`}
                      />
                    ))}
                  </div>
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <DishStack lines={order.lines} size={38} />
                      <span className="inline-flex items-center gap-1 text-xs text-white/70">
                        <Icon className="h-3.5 w-3.5 text-[#d9b26f]" />
                        {modeLabel(order.serviceMode)}
                        {order.tableLabel && order.serviceMode === 'dine_in' ? ` · ${order.tableLabel}` : ''}
                      </span>
                    </div>
                    <Link
                      href={getPublicOrderTrackingPath(order.establishmentSlug, order.id, order.trackingToken)}
                      className="qa-gold-btn inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-bold"
                    >
                      {labels.trackLiveCta}
                      <ArrowRight className="h-4 w-4" />
                    </Link>
                  </div>
                </div>
              </div>
            </section>
          );
        })}

        {/* ───── Prochaine réservation : la table en 360° ───── */}
        {upcoming ? <UpcomingReservation rsv={upcoming} labels={labels} conciergeLabels={conciergeLabels} kindLabels={reservationKindLabels} lifted={activeOrders.length === 0} /> : null}

        {/* ───── Lieux à découvrir ───── */}
        {discover.length > 0 ? (
          <section className={!upcoming && activeOrders.length === 0 ? 'pt-2' : ''}>
            <SectionTitle
              id="decouvrir"
              title={labels.discoverTitle}
              action={
                <Link href="/etablissements" className="text-xs font-semibold text-[#8b6429] hover:underline">
                  {labels.seeAllCta}
                </Link>
              }
            />
            <p className="mt-1 text-sm text-[#5a6270]">{labels.discoverSubtitle}</p>
            <div className="qa-scrollbar-none -mx-5 mt-5 flex snap-x snap-mandatory gap-4 overflow-x-auto px-5 pb-4 sm:-mx-6 sm:px-6">
              {discover.map((place) => (
                <article key={place.id} className="group relative h-72 w-[78vw] max-w-[320px] shrink-0 snap-start overflow-hidden rounded-[24px] bg-[#14181f] text-white shadow-lg">
                  {place.coverImageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element -- couverture déjà optimisée
                    <img src={place.coverImageUrl} alt="" className="absolute inset-0 h-full w-full object-cover transition duration-700 group-hover:scale-105" loading="lazy" />
                  ) : (
                    <div className="qa-obsidian-stage absolute inset-0" />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-transparent" />
                  {place.tourQrSlug ? (
                    <span className="absolute top-3 left-3 inline-flex items-center gap-1 rounded-full bg-black/55 px-2.5 py-1 text-[11px] font-bold text-[#f0d9a2] backdrop-blur">
                      <Compass className="h-3.5 w-3.5" />
                      {labels.view360Badge}
                    </span>
                  ) : null}
                  <div className="absolute inset-x-0 bottom-0 p-4">
                    <p className="flex items-center gap-1 text-[11px] text-white/70">
                      <MapPin className="h-3 w-3" />
                      {place.city} · {place.country}
                    </p>
                    <h3 className="mt-0.5 font-display text-2xl leading-tight font-bold">{place.name}</h3>
                    {place.tagline ? <p className="line-clamp-1 text-xs text-[#f0d9a2]">{place.tagline}</p> : null}
                    <div className="mt-3 flex gap-2">
                      {place.tourQrSlug ? (
                        <Link href={getPublicTourPath(place.tourQrSlug)} className="qa-gold-btn inline-flex flex-1 items-center justify-center gap-1.5 rounded-full px-3 py-2 text-xs font-bold">
                          <Compass className="h-3.5 w-3.5" />
                          {labels.discoverTourCta}
                        </Link>
                      ) : null}
                      {place.hasMenu ? (
                        <Link href={getPublicMenuPath(place.slug)} className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full bg-white/15 px-3 py-2 text-xs font-semibold backdrop-blur hover:bg-white/25">
                          <UtensilsCrossed className="h-3.5 w-3.5" />
                          {labels.discoverMenuCta}
                        </Link>
                      ) : null}
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </section>
        ) : null}

        {/* ───── Mes commandes ───── */}
        <section>
          <SectionTitle id="mes-commandes" title={labels.ordersTitle} />
          {orders.length === 0 ? (
            <EmptyState visual="preparing" title={labels.ordersEmptyTitle} hint={labels.ordersEmptyHint} cta={{ href: '/etablissements', label: conciergeLabels.exploreDirectoryCta }} />
          ) : (
            <div className="mt-5 grid gap-4 md:grid-cols-2">
              {[...activeOrders, ...pastOrders].map((order) => {
                const v = orderVisual(order.status, order.serviceMode);
                const Icon = ModeIcon(order.serviceMode);
                const canReorder = order.lines.some((l) => l.menuItemId);
                return (
                  <article key={order.id} className="flex gap-4 rounded-3xl bg-white p-4 shadow-sm ring-1 ring-[#e7dfd1]">
                    <div className="relative h-24 w-24 shrink-0 overflow-hidden rounded-2xl bg-[#14181f]">
                      <DishVisual name={order.lines[0]?.itemName ?? order.establishmentName} imageUrl={order.lines[0]?.imageUrl ?? null} className="h-full w-full" sizes="96px" />
                      {order.lines.length > 1 ? (
                        <span className="absolute right-1 bottom-1 rounded-full bg-black/70 px-1.5 py-0.5 text-[10px] font-bold text-white">
                          {labels.itemsMore.replace('{n}', String(order.lines.length - 1))}
                        </span>
                      ) : null}
                    </div>
                    <div className="flex min-w-0 flex-1 flex-col">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="truncate font-semibold text-[#14181f]">{order.establishmentName}</h3>
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                            v.visual === 'cancelled'
                              ? 'bg-red-100 text-red-700'
                              : ACTIVE_ORDER.includes(order.status)
                                ? 'bg-[#fdf3e3] text-[#8b6429]'
                                : 'bg-[#e6f4ef] text-[#176b54]'
                          }`}
                        >
                          {orderStatusLabels[order.status]}
                        </span>
                      </div>
                      <p className="mt-0.5 line-clamp-1 text-xs text-[#5a6270]">{order.itemsSummary}</p>
                      <p className="mt-1 inline-flex items-center gap-1 text-[11px] text-[#8b8f99]">
                        <Icon className="h-3 w-3" />
                        {modeLabel(order.serviceMode)} · {new Date(order.createdAtIso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}
                      </p>
                      <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-2">
                        <span className="text-sm font-bold text-[#14181f]">{formatMoney(order.totalMinor, order.currency)}</span>
                        <div className="flex gap-1.5">
                          <Link
                            href={getPublicOrderTrackingPath(order.establishmentSlug, order.id, order.trackingToken)}
                            className="rounded-full px-3 py-1.5 text-xs font-semibold whitespace-nowrap text-[#8b6429] hover:bg-[#faf7f2]"
                          >
                            {labels.viewTrackingCta}
                          </Link>
                          {canReorder && !ACTIVE_ORDER.includes(order.status) ? (
                            <button
                              type="button"
                              onClick={() => router.push(reorder(order))}
                              className="inline-flex items-center gap-1 rounded-full bg-[#14181f] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#232a36]"
                            >
                              <RotateCcw className="h-3.5 w-3.5 text-[#d9b26f]" />
                              {labels.reorderCta}
                            </button>
                          ) : null}
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* ───── Mes réservations ───── */}
        <section>
          <SectionTitle id="mes-reservations" title={labels.reservationsTitle} />
          {overview.reservations.length === 0 ? (
            <EmptyState visual="received" title={labels.reservationsEmptyTitle} hint={labels.reservationsEmptyHint} cta={{ href: '/etablissements', label: conciergeLabels.exploreDirectoryCta }} />
          ) : (
            <div className="mt-5 grid gap-4 md:grid-cols-2">
              {overview.reservations.map((rsv) => {
                const past = Date.parse(rsv.endsAtIso) < Date.now();
                return (
                  <article key={rsv.id} className={`overflow-hidden rounded-3xl bg-white shadow-sm ring-1 ring-[#e7dfd1] ${past ? 'opacity-75' : ''}`}>
                    <div className="relative h-32 bg-[#14181f]">
                      {rsv.scene?.thumbnailUrl || rsv.establishmentCoverUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element -- vignette déjà optimisée
                        <img src={(rsv.scene?.thumbnailUrl ?? rsv.establishmentCoverUrl) as string} alt="" className="h-full w-full object-cover" loading="lazy" />
                      ) : (
                        <div className="qa-obsidian-stage h-full w-full" />
                      )}
                      <div className="absolute inset-0 bg-gradient-to-t from-black/75 to-transparent" />
                      <div className="absolute inset-x-4 bottom-3 flex items-end justify-between gap-2 text-white">
                        <div className="min-w-0">
                          <p className="truncate font-semibold">{rsv.establishmentName}</p>
                          <p className="truncate text-xs text-white/75">{rsv.resourceName ?? reservationKindLabels[rsv.kind]}</p>
                        </div>
                        <span className="shrink-0 rounded-full bg-white/90 px-2 py-0.5 text-[11px] font-semibold text-[#14181f]">
                          {past ? labels.pastBadge : reservationStatusLabels[rsv.status]}
                        </span>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 p-4">
                      <p className="text-xs text-[#5a6270]">
                        <span className="font-semibold text-[#14181f] capitalize">{formatDateTime(rsv.startsAtIso)}</span> · {labels.guestsLabel.replace('{n}', String(rsv.partySize))}
                      </p>
                      <div className="flex gap-1.5">
                        {rsv.scene && !past ? (
                          <Link href={`${getPublicTourPath(rsv.scene.tourQrSlug)}?scene=${encodeURIComponent(rsv.scene.id)}`} className="inline-flex items-center gap-1 rounded-full bg-[#14181f] px-3 py-1.5 text-xs font-semibold text-[#f0d9a2]">
                            <Compass className="h-3.5 w-3.5" />
                            {labels.view360Badge}
                          </Link>
                        ) : null}
                        <Link href={getPublicBookingPath(rsv.establishmentSlug)} className="rounded-full px-3 py-1.5 text-xs font-semibold text-[#8b6429] ring-1 ring-[#e7dfd1] hover:bg-[#faf7f2]">
                          {conciergeLabels.rebookCta}
                        </Link>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* ───── Coordonnées ───── */}
        <section className="rounded-3xl bg-white p-6 shadow-sm ring-1 ring-[#e7dfd1]">
          <SectionTitle id="mes-coordonnees" title={labels.profileTitle} />
          <p className="mt-1 text-sm text-[#5a6270]">{labels.profileHint}</p>
          {!user.phone ? (
            <p className="mt-4 rounded-2xl bg-[#fdf3e3] p-3 text-xs text-[#8b4a24]">{conciergeLabels.phoneMissingAlert}</p>
          ) : null}
          <form action={saveProfileAction} className="mt-5 grid gap-4 sm:grid-cols-3">
            <label className="block text-xs font-medium text-[#5a6270]">
              {conciergeLabels.fullNameLabel}
              <input type="text" name="fullName" required minLength={2} maxLength={100} defaultValue={user.fullName} className="mt-1 w-full rounded-xl border border-[#e7dfd1] bg-[#faf7f2] px-3.5 py-2.5 text-sm text-[#14181f] outline-none focus:border-[#b88a44]" />
            </label>
            <label className="block text-xs font-medium text-[#5a6270]">
              {conciergeLabels.phoneLabel}
              <span className="relative mt-1 block">
                <Phone className="pointer-events-none absolute top-1/2 left-3.5 h-3.5 w-3.5 -translate-y-1/2 text-[#8b6429]" />
                <input type="tel" name="phone" maxLength={30} defaultValue={user.phone ?? ''} placeholder={conciergeLabels.phonePlaceholder} className="w-full rounded-xl border border-[#e7dfd1] bg-[#faf7f2] py-2.5 pr-3.5 pl-9 text-sm text-[#14181f] outline-none focus:border-[#b88a44]" />
              </span>
            </label>
            <label className="block text-xs font-medium text-[#5a6270]">
              {conciergeLabels.emailLabel}
              <input type="email" disabled value={user.email} className="mt-1 w-full cursor-not-allowed rounded-xl border border-[#e7dfd1] bg-[#f3efe8] px-3.5 py-2.5 text-sm text-[#5a6270]" />
            </label>
            <div className="flex flex-wrap items-center gap-3 sm:col-span-3">
              <button type="submit" className="qa-gold-btn rounded-full px-6 py-2.5 text-sm font-bold">
                {conciergeLabels.saveProfileButton}
              </button>
              {profileStatus === 'saved' ? <span className="text-xs font-medium text-[#176b54]">{conciergeLabels.profileSavedNotice}</span> : null}
              {profileStatus === 'error' ? <span className="text-xs font-medium text-red-700">{conciergeLabels.profileErrorNotice}</span> : null}
            </div>
          </form>
        </section>
      </div>

      {/* ───── Barre d'onglets mobile ───── */}
      <nav
        className="fixed inset-x-0 bottom-0 z-40 border-t border-white/10 bg-[#0b0e14]/95 px-2 pt-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] text-white backdrop-blur-xl lg:hidden"
        aria-label={labels.tabHome}
      >
        <ul className="mx-auto grid max-w-md grid-cols-4">
          {TABS.map(({ id, Icon }) => {
            const label = { top: labels.tabHome, 'mes-commandes': labels.tabOrders, 'mes-reservations': labels.tabReservations, 'mes-coordonnees': labels.tabProfile }[id];
            const active = activeTab === id;
            const badge = id === 'mes-commandes' ? activeOrders.length : 0;
            return (
              <li key={id}>
                <a
                  href={id === 'top' ? '#' : `#${id}`}
                  aria-current={active ? 'true' : undefined}
                  onClick={(e) => {
                    e.preventDefault();
                    if (id === 'top') {
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    } else {
                      document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });
                    }
                  }}
                  className={`relative flex flex-col items-center gap-0.5 py-1 text-[11px] font-semibold transition ${active ? 'text-[#f0d9a2]' : 'text-white/55'}`}
                >
                  <span className={`flex h-7 w-12 items-center justify-center rounded-full transition ${active ? 'bg-[#dfc084]/15' : ''}`}>
                    <Icon className="h-5 w-5" />
                  </span>
                  {label}
                  {badge ? (
                    <span className="absolute top-0 left-1/2 ml-2 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#d9b26f] px-1 text-[9px] font-bold text-[#14181f] ring-2 ring-[#0b0e14]">
                      {badge}
                    </span>
                  ) : null}
                </a>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}

function UpcomingReservation({
  rsv,
  labels,
  conciergeLabels,
  kindLabels,
  lifted,
}: {
  rsv: ClientReservationSummaryItem;
  labels: HomeLabels;
  conciergeLabels: ConciergeLabels;
  kindLabels: Dictionary['publicBooking']['kindLabels'];
  lifted: boolean;
}) {
  const isTable = rsv.kind === 'table';
  const tourHref = rsv.scene ? `${getPublicTourPath(rsv.scene.tourQrSlug)}?scene=${encodeURIComponent(rsv.scene.id)}` : null;
  const visual = rsv.scene?.thumbnailUrl ?? rsv.establishmentCoverUrl;
  return (
    <section className={`overflow-hidden rounded-[28px] bg-white shadow-xl ring-1 ring-[#e7dfd1] ${lifted ? '' : ''}`}>
      <div className="grid md:grid-cols-[1.1fr_1fr]">
        {/* Aperçu 360° de la place réservée */}
        <div className="relative min-h-[220px] bg-[#14181f]">
          {visual ? (
            // eslint-disable-next-line @next/next/no-img-element -- vignette déjà optimisée
            <img src={visual} alt="" className="qa-pan-360 absolute inset-0 h-full w-full object-cover" />
          ) : (
            <div className="qa-obsidian-stage absolute inset-0" />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-black/20" />
          {tourHref ? (
            <Link href={tourHref} className="group absolute inset-0 flex flex-col items-center justify-center gap-2 text-white" aria-label={isTable ? labels.view360TableCta : labels.view360RoomCta}>
              <span className="relative flex h-20 w-20 items-center justify-center rounded-full bg-white/15 ring-2 ring-white/70 backdrop-blur transition group-hover:scale-110">
                <span className="absolute inset-0 animate-ping rounded-full ring-2 ring-[#d9b26f]/60" />
                <Compass className="h-9 w-9 text-[#f0d9a2]" />
              </span>
              <span className="rounded-full bg-black/50 px-3 py-1 text-xs font-bold backdrop-blur">{rsv.scene?.title}</span>
            </Link>
          ) : null}
        </div>
        <div className="p-6">
          <p className="text-[11px] font-semibold tracking-[0.2em] text-[#b88a44] uppercase">{labels.upcomingEyebrow}</p>
          <h2 className="mt-2 font-display text-3xl font-bold text-[#14181f]">{isTable ? labels.tableWaitingTitle : labels.roomWaitingTitle}</h2>
          <p className="mt-1 text-sm text-[#5a6270]">
            {rsv.establishmentName} · {rsv.resourceName ?? kindLabels[rsv.kind]}
          </p>
          <div className="mt-4 flex flex-wrap gap-2 text-xs">
            <span className="inline-flex items-center gap-1 rounded-full bg-[#14181f] px-3 py-1.5 font-bold text-[#f0d9a2] capitalize">
              <CalendarDays className="h-3.5 w-3.5" />
              {whenLabel(rsv.startsAtIso, labels)} · {formatDateTime(rsv.startsAtIso)}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-[#faf7f2] px-3 py-1.5 font-semibold text-[#14181f] ring-1 ring-[#e7dfd1]">
              <Users className="h-3.5 w-3.5 text-[#b88a44]" />
              {labels.guestsLabel.replace('{n}', String(rsv.partySize))}
            </span>
            <span className="rounded-full bg-[#faf7f2] px-3 py-1.5 font-mono font-semibold text-[#8b6429] ring-1 ring-[#e7dfd1]">
              {labels.reservationCodeLabel} {rsv.reservationCode}
            </span>
          </div>
          {tourHref ? <p className="mt-3 text-xs text-[#5a6270]">{labels.view360Hint}</p> : null}
          <div className="mt-5 flex flex-wrap gap-2">
            {tourHref ? (
              <Link href={tourHref} className="qa-gold-btn inline-flex items-center gap-1.5 rounded-full px-4 py-2.5 text-sm font-bold">
                <Compass className="h-4 w-4" />
                {isTable ? labels.view360TableCta : labels.view360RoomCta}
              </Link>
            ) : null}
            {isTable ? (
              <Link href={getPublicMenuPath(rsv.establishmentSlug, rsv.suggestedTableLabel)} className="inline-flex items-center gap-1.5 rounded-full bg-[#14181f] px-4 py-2.5 text-sm font-semibold text-white">
                <UtensilsCrossed className="h-4 w-4 text-[#d9b26f]" />
                {labels.preorderCta}
              </Link>
            ) : null}
            <a href={mapsUrl(rsv.establishmentName, rsv.establishmentCity)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-full px-4 py-2.5 text-sm font-semibold text-[#14181f] ring-1 ring-[#e7dfd1] hover:bg-[#faf7f2]">
              <Navigation className="h-4 w-4 text-[#b88a44]" />
              {labels.directionsCta}
            </a>
          </div>
          <p className="sr-only">{conciergeLabels.orderAtTableCta}</p>
        </div>
      </div>
    </section>
  );
}

function EmptyState({
  visual,
  title,
  hint,
  cta,
}: {
  visual: OrderStageVisual;
  title: string;
  hint: string;
  cta: { href: string; label: string };
}) {
  return (
    <div className="mt-5 flex flex-col items-center gap-4 rounded-3xl bg-[#14181f] p-6 text-center text-white sm:flex-row sm:text-left">
      <div className="w-40 shrink-0">
        <OrderStageIllustration stage={visual} title={title} />
      </div>
      <div className="flex-1">
        <h3 className="font-display text-xl font-bold">{title}</h3>
        <p className="mt-1 text-sm text-white/70">{hint}</p>
        <Link href={cta.href} className="qa-gold-btn mt-4 inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold">
          {cta.label}
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>
    </div>
  );
}
