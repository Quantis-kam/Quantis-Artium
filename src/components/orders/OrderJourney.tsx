'use client';

import {
  ArrowLeft,
  Bell,
  BellRing,
  Bike,
  KeyRound,
  MapPin,
  Radio,
  RefreshCw,
  ShoppingBag,
  UtensilsCrossed,
} from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  SerializedPublicDeliveryRef,
  SerializedPublicOrderReceipt,
} from '@/components/menu/PublicMenuView';
import type { Dictionary } from '@/i18n';
import { formatMoney } from '@/lib/money';
import { getPublicMenuPath } from '@/lib/qr';
import { OrderStageIllustration, type OrderStageVisual } from './OrderStageIllustrations';

type JourneyLabels = Dictionary['orderJourney'];

export interface SerializedTrackedOrder extends SerializedPublicOrderReceipt {
  delivery?:
    | (SerializedPublicDeliveryRef & {
        pickedUpAt?: string | null;
      })
    | null;
}

interface JourneyStep {
  key: string;
  label: string;
  at: string | null;
}

interface JourneyState {
  visual: OrderStageVisual;
  stageKey: keyof JourneyLabels['stages'];
  steps: JourneyStep[];
  /** Index de l'étape en cours (-1 : rien de commencé, ex. paiement attendu). */
  current: number;
  finished: boolean;
}

export function computeJourney(order: SerializedTrackedOrder, labels: JourneyLabels): JourneyState {
  const received: JourneyStep = { key: 'received', label: labels.stepReceived, at: order.confirmedAt ?? null };
  const preparing: JourneyStep = { key: 'preparing', label: labels.stepPreparing, at: null };
  const ready: JourneyStep = { key: 'ready', label: labels.stepReady, at: order.readyAt };

  if (order.serviceMode === 'delivery') {
    const d = order.delivery;
    const steps = [
      received,
      preparing,
      ready,
      { key: 'enRoute', label: labels.stepEnRoute, at: d?.pickedUpAt ?? null },
      { key: 'delivered', label: labels.stepDelivered, at: d?.deliveredAt ?? null },
    ];
    if (order.status === 'cancelled' || d?.status === 'cancelled') {
      return { visual: 'cancelled', stageKey: 'cancelled', steps, current: -1, finished: true };
    }
    if (order.status === 'pending_payment') {
      return { visual: 'payment', stageKey: 'payment', steps, current: -1, finished: false };
    }
    if (d?.status === 'delivered') {
      return { visual: 'delivered', stageKey: 'delivered', steps, current: 4, finished: true };
    }
    if (d && ['accepted', 'picked_up', 'en_route'].includes(d.status) && order.status !== 'confirmed' && order.status !== 'preparing') {
      return { visual: 'enRoute', stageKey: 'enRoute', steps, current: 3, finished: false };
    }
    if (order.status === 'ready' || order.status === 'served') {
      return { visual: 'ready', stageKey: 'readyDelivery', steps, current: 2, finished: false };
    }
    if (order.status === 'preparing') {
      return { visual: 'preparing', stageKey: 'preparing', steps, current: 1, finished: false };
    }
    return { visual: 'received', stageKey: 'received', steps, current: 0, finished: false };
  }

  const takeaway = order.serviceMode === 'takeaway';
  const last: JourneyStep = takeaway
    ? { key: 'pickedUp', label: labels.stepPickedUp, at: order.servedAt }
    : { key: 'served', label: labels.stepServed, at: order.servedAt };
  const steps = [received, preparing, ready, last];

  switch (order.status) {
    case 'cancelled':
      return { visual: 'cancelled', stageKey: 'cancelled', steps, current: -1, finished: true };
    case 'pending_payment':
      return { visual: 'payment', stageKey: 'payment', steps, current: -1, finished: false };
    case 'preparing':
      return { visual: 'preparing', stageKey: 'preparing', steps, current: 1, finished: false };
    case 'ready':
      return {
        visual: 'ready',
        stageKey: takeaway ? 'readyTakeaway' : 'readyDineIn',
        steps,
        current: 2,
        finished: false,
      };
    case 'served':
      return {
        visual: takeaway ? 'pickedUp' : 'served',
        stageKey: takeaway ? 'pickedUp' : 'served',
        steps,
        current: 3,
        finished: true,
      };
    default:
      return { visual: 'received', stageKey: 'received', steps, current: 0, finished: false };
  }
}

function formatTime(iso: string | null): string {
  if (!iso) {
    return '';
  }
  return new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
}

const CONFETTI_COLORS = ['#d9b26f', '#b88a44', '#c97b4b', '#176b54', '#f0d9a2', '#ffffff'];

/** Petit carillon « c'est prêt » synthétisé (aucun fichier audio). */
function playChime() {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) {
      return;
    }
    const ctx = new Ctx();
    [880, 1174.66, 1567.98].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const t = ctx.currentTime + i * 0.16;
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(0.18, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.9);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 1);
    });
    setTimeout(() => void ctx.close(), 1600);
  } catch {
    // audio indisponible : on ignore
  }
}

export function OrderJourney({
  initialOrder,
  labels,
}: {
  initialOrder: SerializedTrackedOrder;
  labels: JourneyLabels;
}) {
  const [order, setOrder] = useState<SerializedTrackedOrder>(initialOrder);
  const [connected, setConnected] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [tipIndex, setTipIndex] = useState(0);
  const [confetti, setConfetti] = useState(0);
  const [notifyState, setNotifyState] = useState<'unsupported' | 'default' | 'granted' | 'denied'>('unsupported');

  const journey = useMemo(() => computeJourney(order, labels), [order, labels]);
  const previousVisual = useRef(journey.visual);
  const baseTitle = useRef<string | null>(null);

  const orderUrl = `/api/public/establishments/${encodeURIComponent(order.establishmentSlug)}/orders/${encodeURIComponent(order.id)}`;
  const tokenQuery = `token=${encodeURIComponent(order.trackingToken)}`;

  const fetchLatest = useCallback(async () => {
    setRefreshing(true);
    try {
      const res = await fetch(`${orderUrl}?${tokenQuery}`, { cache: 'no-store' });
      if (res.ok) {
        const data = (await res.json()) as { order?: SerializedTrackedOrder };
        if (data.order) {
          setOrder(data.order);
        }
      }
    } catch {
      // on garde l'état courant
    } finally {
      setRefreshing(false);
    }
  }, [orderUrl, tokenQuery]);

  // Temps réel (SSE) + filet de sécurité par actualisation régulière
  useEffect(() => {
    if (journey.finished) {
      return;
    }
    const source = new EventSource(`${orderUrl}/stream?${tokenQuery}`);
    source.addEventListener('ready', () => setConnected(true));
    source.addEventListener('order', () => void fetchLatest());
    source.addEventListener('delivery', () => void fetchLatest());
    source.onerror = () => setConnected(false);
    const poll = setInterval(() => void fetchLatest(), 15_000);
    return () => {
      clearInterval(poll);
      source.close();
    };
  }, [orderUrl, tokenQuery, fetchLatest, journey.finished]);

  // Horloge pour « il y a X min » et messages de cuisine qui défilent
  useEffect(() => {
    const clock = setInterval(() => setNow(Date.now()), 30_000);
    const tips = setInterval(() => setTipIndex((i) => i + 1), 4_000);
    return () => {
      clearInterval(clock);
      clearInterval(tips);
    };
  }, []);

  useEffect(() => {
    if (typeof window !== 'undefined' && 'Notification' in window) {
      setNotifyState(Notification.permission);
    }
  }, []);

  // Célébration au passage à « prête » (ou livrée)
  useEffect(() => {
    const prev = previousVisual.current;
    previousVisual.current = journey.visual;
    if (prev === journey.visual) {
      return;
    }
    const celebrate = journey.visual === 'ready' || journey.visual === 'delivered';
    if (!celebrate) {
      return;
    }
    setConfetti((n) => n + 1);
    playChime();
    if ('vibrate' in navigator) {
      navigator.vibrate?.([120, 80, 120]);
    }
    if (baseTitle.current === null) {
      baseTitle.current = document.title;
    }
    document.title = labels.tabTitleReady.replace('{order}', order.orderNumber);
    if ('Notification' in window && Notification.permission === 'granted' && document.hidden) {
      new Notification(labels.notificationTitle, {
        body: labels.notificationBody.replace('{order}', order.orderNumber).replace('{name}', order.establishmentName),
      });
    }
  }, [journey.visual, labels, order.orderNumber, order.establishmentName]);

  useEffect(() => {
    const restore = () => {
      if (!document.hidden && baseTitle.current !== null) {
        document.title = baseTitle.current;
        baseTitle.current = null;
      }
    };
    document.addEventListener('visibilitychange', restore);
    return () => document.removeEventListener('visibilitychange', restore);
  }, []);

  async function enableNotifications() {
    if (!('Notification' in window)) {
      return;
    }
    const result = await Notification.requestPermission();
    setNotifyState(result);
  }

  const stage = labels.stages[journey.stageKey];
  const orderedAt = order.confirmedAt ?? order.createdAt;
  const elapsedMin = Math.max(0, Math.floor((now - new Date(order.createdAt).getTime()) / 60_000));
  const elapsedText = elapsedMin < 1 ? labels.elapsedJustNow : labels.elapsedMinutes.replace('{n}', String(elapsedMin));
  const progress =
    journey.current < 0 ? 0 : Math.min(100, (journey.current / (journey.steps.length - 1)) * 100);
  const modeLabel =
    order.serviceMode === 'dine_in'
      ? labels.modeDineIn
      : order.serviceMode === 'takeaway'
        ? labels.modeTakeaway
        : labels.modeDelivery;
  const ModeIcon = order.serviceMode === 'dine_in' ? UtensilsCrossed : order.serviceMode === 'takeaway' ? ShoppingBag : Bike;
  const paymentLabel =
    order.payment?.status === 'succeeded'
      ? labels.paymentPaid
      : order.payment?.provider === 'cash_on_site' || !order.payment
        ? labels.paymentOnSite
        : labels.paymentPending;
  const tips = labels.preparingTips;
  const showNotify = !journey.finished && journey.visual !== 'ready' && notifyState === 'default';

  return (
    <div className="mx-auto w-full max-w-3xl space-y-5">
      <Link
        href={getPublicMenuPath(order.establishmentSlug)}
        className="inline-flex items-center gap-1.5 text-xs font-medium text-[#5a6270] transition hover:text-[#14181f]"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        {labels.backToMenu}
      </Link>

      {/* ───── Scène principale ───── */}
      <section className="relative overflow-hidden rounded-[28px] bg-[#14181f] text-white shadow-xl">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(217,178,111,0.22),transparent_60%)]"
        />
        {confetti > 0 ? (
          <div key={confetti} aria-hidden="true" className="pointer-events-none absolute inset-0 z-20 overflow-hidden">
            {Array.from({ length: 36 }).map((_, i) => (
              <span
                key={i}
                className="qa-confetti"
                style={{
                  left: `${(i * 37) % 100}%`,
                  background: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
                  animationDelay: `${(i % 9) * 0.08}s`,
                  transform: `rotate(${i * 23}deg)`,
                }}
              />
            ))}
          </div>
        ) : null}

        <div className="relative flex flex-wrap items-center justify-between gap-3 px-6 pt-5 sm:px-8">
          <div>
            <p className="text-[11px] font-semibold tracking-[0.24em] text-[#d9b26f] uppercase">{order.establishmentName}</p>
            <p className="mt-1 font-mono text-sm font-semibold text-white/90">
              {labels.orderPrefix} {order.orderNumber}
            </p>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-semibold ${
              connected ? 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-400/30' : 'bg-white/10 text-white/70'
            }`}
          >
            <Radio className={`h-3 w-3 ${connected ? 'animate-pulse' : ''}`} />
            {journey.finished ? labels.liveBadge : connected ? labels.liveConnected : labels.livePolling}
          </span>
        </div>

        <div key={journey.visual} className="qa-journey-stage-enter relative mx-auto w-full max-w-md px-8 pt-2">
          <OrderStageIllustration stage={journey.visual} title={stage.title} />
        </div>

        <div className="relative px-6 pb-7 text-center sm:px-8" aria-live="polite">
          <h1 className="font-display text-3xl font-bold tracking-tight sm:text-4xl">{stage.title}</h1>
          <p className="mx-auto mt-2 max-w-md text-sm text-white/75">
            {journey.visual === 'preparing' ? tips[tipIndex % tips.length] : stage.subtitle}
          </p>
          <p className="mt-3 text-xs text-white/50">
            {labels.orderedAt.replace('{time}', formatTime(orderedAt))} · {elapsedText}
          </p>
          {showNotify ? (
            <button
              type="button"
              onClick={() => void enableNotifications()}
              className="mt-4 inline-flex items-center gap-2 rounded-full border border-[#d9b26f]/40 bg-[#d9b26f]/10 px-4 py-2 text-xs font-semibold text-[#f0d9a2] transition hover:bg-[#d9b26f]/20"
            >
              <Bell className="h-3.5 w-3.5" />
              {labels.notifyButton}
            </button>
          ) : notifyState === 'granted' && !journey.finished ? (
            <p className="mt-4 inline-flex items-center gap-1.5 text-xs text-[#f0d9a2]">
              <BellRing className="h-3.5 w-3.5" />
              {labels.notifyEnabled}
            </p>
          ) : null}
        </div>

        {/* ───── Frise des étapes ───── */}
        {journey.visual !== 'cancelled' ? (
          <div className="relative border-t border-white/10 bg-black/20 px-6 py-6 sm:px-10">
            <div className="relative mx-3">
              <div className="absolute top-[13px] right-0 left-0 h-1 rounded-full bg-white/10" />
              <div className="qa-journey-progress absolute top-[13px] left-0 h-1 rounded-full" style={{ width: `${progress}%` }} />
              <ol className="relative flex justify-between">
                {journey.steps.map((step, i) => {
                  const done = i < journey.current || (journey.finished && i <= journey.current);
                  const current = i === journey.current && !journey.finished;
                  return (
                    <li key={step.key} className="flex w-0 flex-col items-center">
                      <span
                        className={`flex h-7 w-7 items-center justify-center rounded-full text-[11px] font-bold transition-all duration-500 ${
                          done
                            ? 'bg-[#d9b26f] text-[#14181f]'
                            : current
                              ? 'qa-journey-dot-current scale-110 bg-[#f0d9a2] text-[#14181f]'
                              : 'bg-[#2a313d] text-white/50'
                        }`}
                      >
                        {done ? '✓' : i + 1}
                      </span>
                      <span className={`mt-2 text-center text-[11px] font-semibold whitespace-nowrap sm:text-xs ${done || current ? 'text-white' : 'text-white/45'}`}>
                        {step.label}
                      </span>
                      <span className="mt-0.5 h-4 text-[10px] text-white/45">{formatTime(step.at)}</span>
                    </li>
                  );
                })}
              </ol>
            </div>
          </div>
        ) : null}
      </section>

      {/* ───── Livraison ───── */}
      {order.delivery ? (
        <section className="grid gap-4 sm:grid-cols-2">
          <div className="rounded-3xl border border-[#e7dfd1] bg-white p-5 shadow-sm">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-[#8b6429]">
              <Bike className="h-4 w-4" /> {labels.driverTitle}
            </p>
            <p className="mt-2 text-base font-semibold text-[#14181f]">{order.delivery.driverName ?? labels.driverUnassigned}</p>
            <p className="mt-3 flex items-start gap-1.5 text-xs text-[#5a6270]">
              <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#b88a44]" />
              <span>
                <span className="font-medium text-[#14181f]">{labels.addressTitle} : </span>
                {order.delivery.deliveryAddress}
              </span>
            </p>
            <p className="mt-1 text-xs text-[#5a6270]">{labels.etaLabel.replace('{n}', String(order.delivery.estimatedMinutes))}</p>
          </div>
          <div className="rounded-3xl border border-[#d9b26f]/50 bg-[#faf7f2] p-5 shadow-sm">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-[#8b6429]">
              <KeyRound className="h-4 w-4" /> {labels.otpTitle}
            </p>
            <p className="mt-2 font-mono text-4xl font-bold tracking-[0.35em] text-[#14181f]">{order.delivery.deliveryOtpCode}</p>
            <p className="mt-2 text-xs text-[#5a6270]">{labels.otpHint}</p>
          </div>
        </section>
      ) : null}

      {/* ───── Récapitulatif ───── */}
      <section className="rounded-3xl border border-[#e7dfd1] bg-white p-5 shadow-sm sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#efe6d6] pb-3">
          <h2 className="text-sm font-semibold text-[#14181f]">{labels.itemsTitle}</h2>
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
            <span className="inline-flex items-center gap-1 rounded-full bg-[#faf7f2] px-2.5 py-1 text-[#14181f] ring-1 ring-[#e7dfd1]">
              <ModeIcon className="h-3.5 w-3.5 text-[#b88a44]" />
              {modeLabel}
              {order.serviceMode === 'dine_in' && order.tableLabel ? ` · ${order.tableLabel}` : ''}
            </span>
            <span
              className={`rounded-full px-2.5 py-1 ${
                order.payment?.status === 'succeeded' ? 'bg-[#e6f4ef] text-[#176b54]' : 'bg-[#fdf3e3] text-[#8b6429]'
              }`}
            >
              {paymentLabel}
            </span>
          </div>
        </div>
        <ul className="mt-3 space-y-2">
          {order.items.map((line) => (
            <li key={line.id} className="flex items-center justify-between gap-3 text-sm">
              <span className="text-[#14181f]">
                <span className="mr-2 inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-[#14181f] px-1.5 text-[11px] font-bold text-[#d9b26f]">
                  {line.quantity}
                </span>
                {line.itemName}
              </span>
              <span className="shrink-0 font-medium text-[#14181f]">{formatMoney(line.lineTotalMinor, order.currency)}</span>
            </li>
          ))}
        </ul>
        {order.delivery ? (
          <div className="mt-3 flex items-center justify-between text-xs text-[#5a6270]">
            <span>{labels.deliveryFeeLabel}</span>
            <span>{formatMoney(order.delivery.feeMinor, order.currency)}</span>
          </div>
        ) : null}
        <div className="mt-3 flex items-center justify-between border-t border-[#efe6d6] pt-3 text-base font-bold text-[#14181f]">
          <span>{labels.totalLabel}</span>
          <span>{formatMoney(order.totalMinor, order.currency)}</span>
        </div>

        {order.status === 'pending_payment' && order.payment?.checkoutUrl ? (
          <Link
            href={order.payment.checkoutUrl}
            className="mt-4 block w-full rounded-2xl bg-[#176b54] px-4 py-3 text-center text-sm font-semibold text-white transition hover:bg-[#125542]"
          >
            {labels.payNowButton}
          </Link>
        ) : null}

        <div className="mt-4 flex flex-wrap gap-2">
          {!journey.finished ? (
            <button
              type="button"
              onClick={() => void fetchLatest()}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#e7dfd1] bg-[#faf7f2] px-3 py-2 text-xs font-medium text-[#14181f] hover:border-[#b88a44] disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              {labels.refreshButton}
            </button>
          ) : null}
          <Link
            href={getPublicMenuPath(order.establishmentSlug)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#14181f] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#232a36]"
          >
            {labels.newOrderButton}
          </Link>
        </div>
      </section>
    </div>
  );
}
