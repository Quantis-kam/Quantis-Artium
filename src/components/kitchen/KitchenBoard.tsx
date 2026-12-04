"use client";

import {
  ArrowLeft,
  Bell,
  BellOff,
  BellRing,
  ChefHat,
  ExternalLink,
  Maximize2,
  Minimize2,
  Radio,
  RefreshCw,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  CurrencyCode,
  DeliveryStatus,
  OrderStatus,
  ServiceMode,
} from "@/db/schema/enums";
import type { Dictionary } from "@/i18n";
import { getPublicMenuPath } from "@/lib/qr";
import {
  OrderStageIllustration,
  type OrderStageVisual,
} from "../orders/OrderStageIllustrations";
import { KitchenTicket, type KitchenDishInfo } from "./KitchenTicket";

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
  labels: Dictionary["kitchenWorkspace"];
  dishInfo?: Record<string, KitchenDishInfo>;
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
    osc.type = "sine";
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

export function KitchenBoard({
  establishmentId,
  establishmentSlug,
  establishmentName,
  canManageOrders,
  initialOrders,
  initialNowIso,
  labels,
  dishInfo = {},
}: KitchenBoardProps) {
  const [orders, setOrders] = useState<SerializedOrderView[]>(initialOrders);
  const [viewTab, setViewTab] = useState<"board" | "history">("board");
  const [modeFilter, setModeFilter] = useState<"all" | ServiceMode>("all");
  const [streamConnected, setStreamConnected] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);
  const [confirmCancelOrderId, setConfirmCancelOrderId] = useState<
    string | null
  >(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.parse(initialNowIso));
  const rootRef = useRef<HTMLDivElement>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const knownOrderIds = useRef<Set<string>>(
    new Set(initialOrders.map((o) => o.id)),
  );
  const [freshIds, setFreshIds] = useState<Set<string>>(() => new Set());
  const [toast, setToast] = useState<{
    key: number;
    orderNumber: string;
  } | null>(null);
  const soundEnabledRef = useRef(soundEnabled);
  soundEnabledRef.current = soundEnabled;

  const fetchOrders = useCallback(async () => {
    setRefreshing(true);
    try {
      const response = await fetch(
        `/api/establishments/${establishmentId}/orders`,
        { cache: "no-store" },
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
    const tick = setInterval(() => setNowMs(Date.now()), 15_000);
    return () => clearInterval(tick);
  }, []);

  // Flux temps réel SSE + repli polling
  useEffect(() => {
    const source = new EventSource(
      `/api/establishments/${establishmentId}/kitchen/stream`,
    );

    const onReady = () => {
      setStreamConnected(true);
    };

    const onOrderEvent = (event: MessageEvent<string>) => {
      setStreamConnected(true);
      try {
        JSON.parse(event.data);
      } catch {
        // Ignorer
      }
      void fetchOrders();
    };

    const onError = () => {
      setStreamConnected(false);
    };

    source.addEventListener("ready", onReady);
    source.addEventListener("order", onOrderEvent);
    source.onerror = onError;

    const fallbackInterval = setInterval(() => {
      void fetchOrders();
    }, 10_000);

    return () => {
      source.removeEventListener("ready", onReady);
      source.removeEventListener("order", onOrderEvent);
      source.close();
      clearInterval(fallbackInterval);
    };
  }, [establishmentId, fetchOrders]);

  // Détection des nouveaux tickets : animation d'impression, bandeau et sonnerie
  useEffect(() => {
    const arrivals = orders.filter(
      (o) =>
        !knownOrderIds.current.has(o.id) &&
        (o.status === "confirmed" || o.status === "pending_payment"),
    );
    for (const o of orders) {
      knownOrderIds.current.add(o.id);
    }
    if (arrivals.length === 0) {
      return;
    }
    setFreshIds((prev) => new Set([...prev, ...arrivals.map((o) => o.id)]));
    setToast({
      key: Date.now(),
      orderNumber: arrivals[arrivals.length - 1]!.orderNumber,
    });
    if (soundEnabledRef.current) {
      playNotificationChime();
    }
  }, [orders]);

  useEffect(() => {
    if (!toast) {
      return;
    }
    const timer = setTimeout(() => setToast(null), 4200);
    return () => clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    const onChange = () =>
      setIsFullscreen(document.fullscreenElement === rootRef.current);
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  function toggleFullscreen() {
    if (document.fullscreenElement) {
      void document.exitFullscreen();
    } else {
      void rootRef.current?.requestFullscreen?.();
    }
  }

  const filteredByMode = useMemo(() => {
    if (modeFilter === "all") {
      return orders;
    }
    return orders.filter((order) => order.serviceMode === modeFilter);
  }, [modeFilter, orders]);

  const incomingTickets = useMemo(
    () =>
      filteredByMode
        .filter(
          (o) => o.status === "confirmed" || o.status === "pending_payment",
        )
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    [filteredByMode],
  );

  const preparingTickets = useMemo(
    () =>
      filteredByMode
        .filter((o) => o.status === "preparing")
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    [filteredByMode],
  );

  const readyTickets = useMemo(
    () =>
      filteredByMode
        .filter((o) => o.status === "ready")
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    [filteredByMode],
  );

  const servedOrCancelledCount = useMemo(
    () =>
      filteredByMode.filter(
        (o) => o.status === "served" || o.status === "cancelled",
      ).length,
    [filteredByMode],
  );

  async function handleTransitionStatus(
    orderId: string,
    nextStatus: OrderStatus,
  ) {
    setErrorMessage(null);
    setBusyOrderId(orderId);
    try {
      const response = await fetch(
        `/api/establishments/${establishmentId}/orders/${orderId}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: nextStatus }),
        },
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
    return (
      <KitchenTicket
        key={order.id}
        order={order}
        nowMs={nowMs}
        dishInfo={dishInfo}
        labels={labels}
        canManage={canManageOrders}
        busy={busyOrderId === order.id}
        confirmingCancel={confirmCancelOrderId === order.id}
        isNew={freshIds.has(order.id)}
        onTransition={(next) => void handleTransitionStatus(order.id, next)}
        onToggleCancel={() =>
          setConfirmCancelOrderId((current) =>
            current === order.id ? null : order.id,
          )
        }
      />
    );
  }

  function renderColumn(
    title: string,
    visual: OrderStageVisual,
    tickets: SerializedOrderView[],
    emptyText: string,
    accent: string,
  ) {
    return (
      <section className="flex min-w-0 flex-col rounded-3xl bg-[#efe8dc]/70 p-3 ring-1 ring-[#e7dfd1]">
        <header className="flex items-center gap-3 rounded-2xl bg-[#14181f] py-2 pr-4 pl-2 text-white">
          <span className="w-20 shrink-0">
            <OrderStageIllustration stage={visual} title={title} />
          </span>
          <h2 className="flex-1 text-sm font-bold">{title}</h2>
          <span
            key={tickets.length}
            className={`qa-qty-pop flex h-9 min-w-9 items-center justify-center rounded-full px-2 font-mono text-base font-bold ${accent}`}
          >
            {tickets.length}
          </span>
        </header>
        <div className="mt-3 space-y-4">
          {tickets.length === 0 ? (
            <p className="rounded-2xl border-2 border-dashed border-[#d9cdb8] p-6 text-center text-xs text-[#5a6270]">
              {emptyText}
            </p>
          ) : (
            tickets.map((order) => renderTicketCard(order))
          )}
        </div>
      </section>
    );
  }

  return (
    <div
      ref={rootRef}
      className={`space-y-8 ${isFullscreen ? "overflow-y-auto bg-[#f7f3ec] p-6" : ""}`}
    >
      {toast ? (
        <div
          key={toast.key}
          role="status"
          className="qa-kitchen-toast fixed top-5 left-1/2 z-[70] flex items-center gap-3 rounded-2xl bg-[#14181f] px-5 py-3 text-white shadow-2xl ring-2 ring-[#d9b26f]"
        >
          <BellRing className="h-6 w-6 animate-bounce text-[#d9b26f]" />
          <div>
            <p className="text-sm font-bold">
              {labels.newOrderToast.replace("{order}", toast.orderNumber)}
            </p>
            <p className="text-[11px] text-[#c4cddb]">
              {labels.newOrderToastHint}
            </p>
          </div>
        </div>
      ) : null}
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
                  ? "border border-emerald-400/30 bg-emerald-500/15 text-emerald-300"
                  : "border border-[#dfc084]/35 bg-[#dfc084]/15 text-[#ead098]"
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
                  ? "border-emerald-400/30 bg-emerald-500/15 text-emerald-300"
                  : "border-white/15 bg-white/[0.06] text-[#c4cddb] hover:text-white"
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
                className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`}
              />
              {labels.refreshButton}
            </button>

            <button
              type="button"
              onClick={toggleFullscreen}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.06] px-3 py-1.5 text-xs font-semibold text-white transition hover:border-[#dfc084]/45"
            >
              {isFullscreen ? (
                <Minimize2 className="h-3.5 w-3.5" />
              ) : (
                <Maximize2 className="h-3.5 w-3.5" />
              )}
              {isFullscreen
                ? labels.exitFullscreenButton
                : labels.fullscreenButton}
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
              onClick={() => setViewTab("board")}
              className={`rounded-full px-4 py-1.5 text-xs font-semibold transition ${
                viewTab === "board"
                  ? "bg-[#dfc084] text-[#0c0f16]"
                  : "border border-white/15 bg-white/[0.05] text-[#c4cddb] hover:text-white"
              }`}
            >
              {labels.viewBoardTab}
            </button>
            <button
              type="button"
              onClick={() => setViewTab("history")}
              className={`rounded-full px-4 py-1.5 text-xs font-semibold transition ${
                viewTab === "history"
                  ? "bg-[#dfc084] text-[#0c0f16]"
                  : "border border-white/15 bg-white/[0.05] text-[#c4cddb] hover:text-white"
              }`}
            >
              {labels.viewHistoryTab}
            </button>
          </div>

          <div className="flex flex-wrap gap-2">
            {(["all", "dine_in", "takeaway", "delivery"] as const).map(
              (mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setModeFilter(mode)}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                    modeFilter === mode
                      ? "bg-white text-[#0c0f16]"
                      : "border border-white/15 bg-white/[0.05] text-[#c4cddb] hover:text-white"
                  }`}
                >
                  {mode === "all"
                    ? labels.filterAllModes
                    : mode === "dine_in"
                      ? labels.filterDineIn
                      : mode === "delivery"
                        ? labels.filterDelivery
                        : labels.filterTakeaway}
                </button>
              ),
            )}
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
      {viewTab === "board" ? (
        <div className="grid items-start gap-5 lg:grid-cols-3">
          {renderColumn(
            labels.columnConfirmed,
            "received",
            incomingTickets,
            labels.emptyConfirmed,
            "bg-[#f0d9a2] text-[#14181f]",
          )}
          {renderColumn(
            labels.columnPreparing,
            "preparing",
            preparingTickets,
            labels.emptyPreparing,
            "bg-[#c97b4b] text-white",
          )}
          {renderColumn(
            labels.columnReady,
            "ready",
            readyTickets,
            labels.emptyReady,
            "bg-[#2f9e7a] text-white",
          )}
        </div>
      ) : (
        <section className="rounded-3xl border border-[#e7dfd1] bg-white p-6 shadow-sm">
          {filteredByMode.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-[#e7dfd1] bg-[#faf7f2] p-6 text-sm text-[#5a6270]">
              {labels.emptyHistory}
            </p>
          ) : (
            <div className="grid items-start gap-4 md:grid-cols-2 lg:grid-cols-3">
              {filteredByMode.map((order) => renderTicketCard(order))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
