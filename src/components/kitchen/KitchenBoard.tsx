'use client';

import {
  ArrowLeft,
  Bell,
  BellOff,
  CheckCircle2,
  ChefHat,
  Clock,
  ExternalLink,
  Phone,
  Radio,
  RefreshCw,
  ShoppingBag,
  Truck,
  UtensilsCrossed,
} from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  CurrencyCode,
  DeliveryStatus,
  OrderStatus,
  ServiceMode,
} from '@/db/schema/enums';
import type { Dictionary } from '@/i18n';
import { formatMoney } from '@/lib/money';
import { getPublicMenuPath } from '@/lib/qr';

export interface SerializedOrderItem {
  id: string;
  orderId: string;
  menuItemId: string | null;
  itemName: string;
  unitPriceMinor: number;
  quantity: number;
  lineTotalMinor: number;
  notes: string | null;
}

export interface SerializedOrderView {
  id: string;
  establishmentId: string;
  customerUserId: string | null;
  orderNumber: string;
  serviceMode: ServiceMode;
  tableLabel: string | null;
  customerName: string;
  customerPhone: string;
  notes: string | null;
  status: OrderStatus;
  deliveryFeeMinor?: number;
  totalMinor: number;
  currency: CurrencyCode;
  confirmedAt: string | null;
  readyAt: string | null;
  servedAt: string | null;
  createdAt: string;
  updatedAt: string;
  items: SerializedOrderItem[];
  delivery?: {
    id: string;
    zoneId: string;
    zoneName: string;
    status: DeliveryStatus;
    deliveryAddress: string;
    deliveryLandmarks: string | null;
    driverId: string | null;
    driverName: string | null;
    feeMinor: number;
  } | null;
}

interface KitchenBoardProps {
  establishmentId: string;
  establishmentSlug: string;
  establishmentName: string;
  canManageOrders: boolean;
  initialOrders: SerializedOrderView[];
  initialNowIso: string;
  labels: Dictionary['kitchenWorkspace'];
}

function playNotificationChime() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) {
      return;
    }
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, now);
    osc.frequency.setValueAtTime(880, now + 0.12);

    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.4);
  } catch {
    // Audio non disponible ou bloqué par le navigateur
  }
}

function getStatusBadgeClasses(status: OrderStatus): string {
  switch (status) {
    case 'pending_payment':
      return 'bg-[#f5ebd8] text-[#8b6429]';
    case 'confirmed':
      return 'bg-[#e6f4ef] text-[#176b54]';
    case 'preparing':
      return 'bg-amber-100 text-amber-800';
    case 'ready':
      return 'bg-[#176b54] text-white';
    case 'served':
      return 'bg-[#ece6db] text-[#5a6270]';
    case 'cancelled':
      return 'bg-red-100 text-red-700';
  }
}

export function KitchenBoard({
  establishmentId,
  establishmentSlug,
  establishmentName,
  canManageOrders,
  initialOrders,
  initialNowIso,
  labels,
}: KitchenBoardProps) {
  const [orders, setOrders] = useState<SerializedOrderView[]>(initialOrders);
  const [viewTab, setViewTab] = useState<'board' | 'history'>('board');
  const [modeFilter, setModeFilter] = useState<'all' | ServiceMode>('all');
  const [streamConnected, setStreamConnected] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);
  const [confirmCancelOrderId, setConfirmCancelOrderId] = useState<
    string | null
  >(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.parse(initialNowIso));

  const fetchOrders = useCallback(async () => {
    setRefreshing(true);
    try {
      const response = await fetch(
        `/api/establishments/${establishmentId}/orders`,
        { cache: 'no-store' }
      );
      if (!response.ok) {
        return;
      }
      const data = (await response.json()) as {
        orders?: SerializedOrderView[];
      };
      if (data.orders) {
        setOrders(data.orders);
      }
    } catch {
      // Conserver l'état courant
    } finally {
      setRefreshing(false);
    }
  }, [establishmentId]);

  // Horloge pour le temps écoulé sur les tickets
  useEffect(() => {
    setNowMs(Date.now());
    const tick = setInterval(() => setNowMs(Date.now()), 30_000);
    return () => clearInterval(tick);
  }, []);

  // Flux temps réel SSE + repli polling
  useEffect(() => {
    const source = new EventSource(
      `/api/establishments/${establishmentId}/kitchen/stream`
    );

    const onReady = () => {
      setStreamConnected(true);
    };

    const onOrderEvent = (event: MessageEvent<string>) => {
      setStreamConnected(true);
      try {
        const payload = JSON.parse(event.data) as { type?: string };
        if (payload.type === 'order.created' && soundEnabled) {
          playNotificationChime();
        }
      } catch {
        // Ignorer
      }
      void fetchOrders();
    };

    const onError = () => {
      setStreamConnected(false);
    };

    source.addEventListener('ready', onReady);
    source.addEventListener('order', onOrderEvent);
    source.onerror = onError;

    const fallbackInterval = setInterval(() => {
      void fetchOrders();
    }, 10_000);

    return () => {
      source.removeEventListener('ready', onReady);
      source.removeEventListener('order', onOrderEvent);
      source.close();
      clearInterval(fallbackInterval);
    };
  }, [establishmentId, fetchOrders, soundEnabled]);

  const filteredByMode = useMemo(() => {
    if (modeFilter === 'all') {
      return orders;
    }
    return orders.filter((order) => order.serviceMode === modeFilter);
  }, [modeFilter, orders]);

  const incomingTickets = useMemo(
    () =>
      filteredByMode
        .filter(
          (o) => o.status === 'confirmed' || o.status === 'pending_payment'
        )
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    [filteredByMode]
  );

  const preparingTickets = useMemo(
    () =>
      filteredByMode
        .filter((o) => o.status === 'preparing')
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    [filteredByMode]
  );

  const readyTickets = useMemo(
    () =>
      filteredByMode
        .filter((o) => o.status === 'ready')
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    [filteredByMode]
  );

  const servedOrCancelledCount = useMemo(
    () =>
      filteredByMode.filter(
        (o) => o.status === 'served' || o.status === 'cancelled'
      ).length,
    [filteredByMode]
  );

  function formatElapsed(createdAtIso: string): string {
    const diffMin = Math.max(
      0,
      Math.floor((nowMs - Date.parse(createdAtIso)) / 60_000)
    );
    if (diffMin < 1) {
      return labels.elapsedJustNow;
    }
    return `${labels.elapsedMinutesPrefix} ${diffMin} ${labels.elapsedMinutesSuffix}`;
  }

  async function handleTransitionStatus(
    orderId: string,
    nextStatus: OrderStatus
  ) {
    setErrorMessage(null);
    setBusyOrderId(orderId);
    try {
      const response = await fetch(
        `/api/establishments/${establishmentId}/orders/${orderId}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: nextStatus }),
        }
      );
      const data = (await response.json()) as {
        order?: SerializedOrderView;
        error?: { message?: string };
      };
      if (!response.ok || !data.order) {
        setErrorMessage(data.error?.message ?? labels.genericError);
        return;
      }

      const updated = data.order;
      setOrders((prev) => prev.map((o) => (o.id === orderId ? updated : o)));
      setConfirmCancelOrderId(null);
    } catch {
      setErrorMessage(labels.genericError);
    } finally {
      setBusyOrderId(null);
    }
  }

  function renderTicketCard(order: SerializedOrderView) {
    const isBusy = busyOrderId === order.id;
    const isConfirmingCancel = confirmCancelOrderId === order.id;

    let primaryTarget: OrderStatus | null = null;
    let primaryLabel: string | null = null;
    if (order.status === 'pending_payment') {
      primaryTarget = 'confirmed';
      primaryLabel = labels.actionConfirm;
    } else if (order.status === 'confirmed') {
      primaryTarget = 'preparing';
      primaryLabel = labels.actionStartPrep;
    } else if (order.status === 'preparing') {
      primaryTarget = 'ready';
      primaryLabel = labels.actionMarkReady;
    } else if (order.status === 'ready') {
      primaryTarget = 'served';
      primaryLabel = labels.actionMarkServed;
    }

    return (
      <article
        key={order.id}
        className="rounded-2xl border border-[#e7dfd1] bg-[#faf7f2] p-4 shadow-xs"
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs font-bold text-[#14181f]">
                {order.orderNumber}
              </span>
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${getStatusBadgeClasses(
                  order.status
                )}`}
              >
                {labels.statusLabels[order.status]}
              </span>
            </div>
            <p className="mt-1 inline-flex items-center gap-1 text-[11px] text-[#5a6270]">
              <Clock className="h-3 w-3" />
              {formatElapsed(order.createdAt)}
            </p>
          </div>

          <span
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
              order.serviceMode === 'dine_in'
                ? 'bg-white text-[#8b6429] ring-1 ring-[#e7dfd1]'
                : order.serviceMode === 'delivery'
                  ? 'bg-[#e6f4ef] text-[#176b54]'
                  : 'bg-[#14181f] text-[#d9b26f]'
            }`}
          >
            {order.serviceMode === 'dine_in' ? (
              <>
                <UtensilsCrossed className="h-3 w-3" />
                {order.tableLabel
                  ? `${labels.tablePrefix} ${order.tableLabel}`
                  : labels.filterDineIn}
              </>
            ) : order.serviceMode === 'delivery' ? (
              <>
                <Truck className="h-3 w-3" />
                {labels.filterDelivery}
              </>
            ) : (
              <>
                <ShoppingBag className="h-3 w-3" />
                {labels.filterTakeaway}
              </>
            )}
          </span>
        </div>

        <div className="mt-3 space-y-1 border-t border-[#e7dfd1] pt-3 text-xs text-[#5a6270]">
          <p className="font-semibold text-[#14181f]">{order.customerName}</p>
          <p className="inline-flex items-center gap-1 text-[11px]">
            <Phone className="h-3 w-3 text-[#8b6429]" />
            {order.customerPhone}
          </p>
          {order.delivery ? (
            <p className="rounded-xl bg-[#e6f4ef]/70 px-2.5 py-1.5 text-[11px] text-[#176b54]">
              <span className="font-semibold">{labels.deliveryZonePrefix}</span>{' '}
              {order.delivery.zoneName} · {labels.deliveryAddressPrefix}{' '}
              {order.delivery.deliveryAddress}
            </p>
          ) : null}
          {order.notes ? (
            <p className="rounded-xl bg-[#f5ebd8] px-2.5 py-1.5 text-[11px] font-medium text-[#8b6429]">
              {labels.notePrefix} {order.notes}
            </p>
          ) : null}
        </div>

        <ul className="mt-3 space-y-1.5 rounded-xl border border-[#e7dfd1] bg-white p-3 text-xs">
          {order.items.map((item) => (
            <li key={item.id} className="space-y-0.5">
              <div className="flex items-start justify-between gap-2 font-medium text-[#14181f]">
                <span>
                  {item.quantity} × {item.itemName}
                </span>
                <span className="shrink-0 text-[#5a6270]">
                  {formatMoney(item.lineTotalMinor, order.currency)}
                </span>
              </div>
              {item.notes ? (
                <p className="text-[11px] italic text-[#8b6429]">
                  {item.notes}
                </p>
              ) : null}
            </li>
          ))}
        </ul>

        <div className="mt-3 flex items-center justify-between text-xs font-semibold text-[#14181f]">
          <span>{formatMoney(order.totalMinor, order.currency)}</span>
        </div>

        {canManageOrders && primaryTarget && primaryLabel ? (
          <div className="mt-3 space-y-2 border-t border-[#e7dfd1] pt-3">
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={isBusy}
                onClick={() =>
                  void handleTransitionStatus(order.id, primaryTarget)
                }
                className="flex-1 rounded-xl bg-[#14181f] px-3 py-2 text-xs font-semibold text-white transition hover:bg-[#232a36] disabled:opacity-50"
              >
                {primaryLabel}
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={() =>
                  setConfirmCancelOrderId(isConfirmingCancel ? null : order.id)
                }
                className="rounded-xl border border-[#e7dfd1] bg-white px-3 py-2 text-xs font-medium text-[#5a6270] hover:border-red-300 hover:text-red-700"
              >
                {labels.actionCancel}
              </button>
            </div>

            {isConfirmingCancel ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 p-2 text-[11px] text-red-700">
                <span>{labels.confirmCancelPrompt}</span>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() =>
                      void handleTransitionStatus(order.id, 'cancelled')
                    }
                    className="rounded-lg bg-red-700 px-2.5 py-1 font-medium text-white"
                  >
                    {labels.confirmYes}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmCancelOrderId(null)}
                    className="rounded-lg bg-white px-2.5 py-1 font-medium text-[#5a6270]"
                  >
                    {labels.confirmNo}
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        ) : null}
      </article>
    );
  }

  return (
    <div className="space-y-8">
      {/* En-tête cuisine */}
      <section className="qa-obsidian-stage rounded-[2rem] p-6 text-white shadow-xl sm:p-8">
        <div className="relative z-10 flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-2">
            <Link
              href="/espace"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#dfc084] transition hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              {labels.backToWorkspace}
            </Link>
            <div className="flex items-center gap-3 pt-1">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/[0.08] text-[#dfc084] ring-1 ring-[#dfc084]/35">
                <ChefHat className="h-5 w-5" />
              </div>
              <div>
                <h1 className="font-display text-2xl font-bold text-white sm:text-3xl">
                  {labels.pageTitle}
                </h1>
                <p className="text-xs font-semibold text-[#dfc084]">
                  {establishmentName}
                </p>
              </div>
            </div>
            <p className="max-w-2xl text-sm text-[#c4cddb]">
              {labels.pageSubtitle}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold ${
                streamConnected
                  ? 'border border-emerald-400/30 bg-emerald-500/15 text-emerald-300'
                  : 'border border-[#dfc084]/35 bg-[#dfc084]/15 text-[#ead098]'
              }`}
            >
              <Radio className="h-3.5 w-3.5" />
              {streamConnected ? labels.liveConnected : labels.liveReconnecting}
            </span>

            <button
              type="button"
              onClick={() => setSoundEnabled((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                soundEnabled
                  ? 'border-emerald-400/30 bg-emerald-500/15 text-emerald-300'
                  : 'border-white/15 bg-white/[0.06] text-[#c4cddb] hover:text-white'
              }`}
            >
              {soundEnabled ? (
                <>
                  <Bell className="h-3.5 w-3.5" />
                  {labels.soundOnButton}
                </>
              ) : (
                <>
                  <BellOff className="h-3.5 w-3.5" />
                  {labels.soundOffButton}
                </>
              )}
            </button>

            <button
              type="button"
              disabled={refreshing}
              onClick={() => void fetchOrders()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.06] px-3 py-1.5 text-xs font-semibold text-white transition hover:border-[#dfc084]/45"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`}
              />
              {labels.refreshButton}
            </button>

            <Link
              href={getPublicMenuPath(establishmentSlug)}
              target="_blank"
              rel="noopener noreferrer"
              className="qa-gold-btn inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-bold"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              {labels.openMenuButton}
            </Link>
          </div>
        </div>

        {/* Compteurs temps réel */}
        <div className="relative z-10 mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-2xl border border-white/10 bg-white/[0.06] p-4">
            <p className="text-xs text-[#9ca7b8]">{labels.statsPending}</p>
            <p className="font-display mt-1 text-2xl font-bold text-emerald-300">
              {incomingTickets.length}
            </p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-white/[0.06] p-4">
            <p className="text-xs text-[#9ca7b8]">{labels.statsPreparing}</p>
            <p className="font-display mt-1 text-2xl font-bold text-[#dfc084]">
              {preparingTickets.length}
            </p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-white/[0.06] p-4">
            <p className="text-xs text-[#9ca7b8]">{labels.statsReady}</p>
            <p className="font-display mt-1 text-2xl font-bold text-white">
              {readyTickets.length}
            </p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-white/[0.06] p-4">
            <p className="text-xs text-[#9ca7b8]">{labels.statsServed}</p>
            <p className="font-display mt-1 text-2xl font-bold text-[#c4cddb]">
              {servedOrCancelledCount}
            </p>
          </div>
        </div>

        {/* Barre filtres vue + mode */}
        <div className="relative z-10 mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-white/10 pt-4">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setViewTab('board')}
              className={`rounded-full px-4 py-1.5 text-xs font-semibold transition ${
                viewTab === 'board'
                  ? 'bg-[#dfc084] text-[#0c0f16]'
                  : 'border border-white/15 bg-white/[0.05] text-[#c4cddb] hover:text-white'
              }`}
            >
              {labels.viewBoardTab}
            </button>
            <button
              type="button"
              onClick={() => setViewTab('history')}
              className={`rounded-full px-4 py-1.5 text-xs font-semibold transition ${
                viewTab === 'history'
                  ? 'bg-[#dfc084] text-[#0c0f16]'
                  : 'border border-white/15 bg-white/[0.05] text-[#c4cddb] hover:text-white'
              }`}
            >
              {labels.viewHistoryTab}
            </button>
          </div>

          <div className="flex flex-wrap gap-2">
            {(['all', 'dine_in', 'takeaway', 'delivery'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setModeFilter(mode)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                  modeFilter === mode
                    ? 'bg-white text-[#0c0f16]'
                    : 'border border-white/15 bg-white/[0.05] text-[#c4cddb] hover:text-white'
                }`}
              >
                {mode === 'all'
                  ? labels.filterAllModes
                  : mode === 'dine_in'
                    ? labels.filterDineIn
                    : mode === 'delivery'
                      ? labels.filterDelivery
                      : labels.filterTakeaway}
              </button>
            ))}
          </div>
        </div>

        {!canManageOrders ? (
          <p className="relative z-10 mt-4 rounded-xl border border-white/12 bg-white/[0.06] px-4 py-2.5 text-xs text-[#c4cddb]">
            {labels.readOnlyNotice}
          </p>
        ) : null}

        {errorMessage ? (
          <p
            role="alert"
            className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-700"
          >
            {errorMessage}
          </p>
        ) : null}
      </section>

      {/* Tableau Kanban ou Historique */}
      {viewTab === 'board' ? (
        <div className="grid gap-6 lg:grid-cols-3">
          {/* Colonne Nouvelles */}
          <section className="rounded-3xl border border-[#e7dfd1] bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between border-b border-[#e7dfd1] pb-3">
              <h2 className="text-sm font-semibold text-[#14181f]">
                {labels.columnConfirmed}
              </h2>
              <span className="rounded-full bg-[#e6f4ef] px-2.5 py-0.5 text-xs font-semibold text-[#176b54]">
                {incomingTickets.length}
              </span>
            </div>
            <div className="mt-4 space-y-3">
              {incomingTickets.length === 0 ? (
                <p className="rounded-2xl border border-dashed border-[#e7dfd1] bg-[#faf7f2] p-4 text-xs text-[#5a6270]">
                  {labels.emptyColumn}
                </p>
              ) : (
                incomingTickets.map((order) => renderTicketCard(order))
              )}
            </div>
          </section>

          {/* Colonne En préparation */}
          <section className="rounded-3xl border border-[#e7dfd1] bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between border-b border-[#e7dfd1] pb-3">
              <h2 className="text-sm font-semibold text-[#14181f]">
                {labels.columnPreparing}
              </h2>
              <span className="rounded-full bg-[#f5ebd8] px-2.5 py-0.5 text-xs font-semibold text-[#8b6429]">
                {preparingTickets.length}
              </span>
            </div>
            <div className="mt-4 space-y-3">
              {preparingTickets.length === 0 ? (
                <p className="rounded-2xl border border-dashed border-[#e7dfd1] bg-[#faf7f2] p-4 text-xs text-[#5a6270]">
                  {labels.emptyColumn}
                </p>
              ) : (
                preparingTickets.map((order) => renderTicketCard(order))
              )}
            </div>
          </section>

          {/* Colonne Prêtes */}
          <section className="rounded-3xl border border-[#e7dfd1] bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between border-b border-[#e7dfd1] pb-3">
              <div className="flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-[#176b54]" />
                <h2 className="text-sm font-semibold text-[#14181f]">
                  {labels.columnReady}
                </h2>
              </div>
              <span className="rounded-full bg-[#14181f] px-2.5 py-0.5 text-xs font-semibold text-[#d9b26f]">
                {readyTickets.length}
              </span>
            </div>
            <div className="mt-4 space-y-3">
              {readyTickets.length === 0 ? (
                <p className="rounded-2xl border border-dashed border-[#e7dfd1] bg-[#faf7f2] p-4 text-xs text-[#5a6270]">
                  {labels.emptyColumn}
                </p>
              ) : (
                readyTickets.map((order) => renderTicketCard(order))
              )}
            </div>
          </section>
        </div>
      ) : (
        <section className="rounded-3xl border border-[#e7dfd1] bg-white p-6 shadow-sm">
          {filteredByMode.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-[#e7dfd1] bg-[#faf7f2] p-6 text-sm text-[#5a6270]">
              {labels.emptyHistory}
            </p>
          ) : (
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {filteredByMode.map((order) => renderTicketCard(order))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}

