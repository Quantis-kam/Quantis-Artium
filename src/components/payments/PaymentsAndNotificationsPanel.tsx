'use client';

import {
  ArrowLeft,
  Bell,
  MessageSquare,
  RotateCcw,
  Wallet,
} from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import type {
  CurrencyCode,
  NotificationChannel,
  NotificationStatus,
  PaymentProvider,
  PaymentStatus,
} from '@/db/schema/enums';
import type { Dictionary } from '@/i18n';
import { formatMoney } from '@/lib/money';

export interface SerializedPaymentTransaction {
  id: string;
  establishmentId: string;
  orderId: string | null;
  reservationId: string | null;
  orderNumber: string | null;
  reservationCode: string | null;
  provider: PaymentProvider;
  status: PaymentStatus;
  amountMinor: number;
  currency: CurrencyCode;
  platformFeeMinor: number;
  providerReference: string | null;
  checkoutUrl: string | null;
  webhookEventId: string | null;
  paidAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SerializedNotificationLog {
  id: string;
  establishmentId: string;
  orderId: string | null;
  reservationId: string | null;
  channel: NotificationChannel;
  recipientMasked: string;
  templateKey: string;
  messagePreview: string;
  status: NotificationStatus;
  providerMessageId: string | null;
  sentAt: string | null;
  createdAt: string;
}

interface PaymentsAndNotificationsPanelProps {
  establishmentId: string;
  establishmentName: string;
  canRefund: boolean;
  initialTransactions: SerializedPaymentTransaction[];
  initialNotifications: SerializedNotificationLog[];
  labels: Dictionary['paymentsWorkspace'];
}

function getPaymentBadgeClasses(status: PaymentStatus): string {
  switch (status) {
    case 'succeeded':
      return 'bg-[#e6f4ef] text-[#176b54]';
    case 'pending':
    case 'processing':
      return 'bg-[#f5ebd8] text-[#8b6429]';
    case 'refunded':
      return 'bg-[#ece6db] text-[#5a6270]';
    case 'failed':
    case 'cancelled':
      return 'bg-red-100 text-red-700';
  }
}

function getNotificationBadgeClasses(status: NotificationStatus): string {
  switch (status) {
    case 'sent':
    case 'delivered':
      return 'bg-[#e6f4ef] text-[#176b54]';
    case 'queued':
      return 'bg-[#f5ebd8] text-[#8b6429]';
    case 'failed':
      return 'bg-red-100 text-red-700';
  }
}

function formatDateTimeFr(iso: string): string {
  return new Intl.DateTimeFormat('fr-FR', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(iso));
}

export function PaymentsAndNotificationsPanel({
  establishmentId,
  establishmentName,
  canRefund,
  initialTransactions,
  initialNotifications,
  labels,
}: PaymentsAndNotificationsPanelProps) {
  const [activeTab, setActiveTab] = useState<'transactions' | 'notifications'>(
    'transactions'
  );
  const [transactions, setTransactions] =
    useState<SerializedPaymentTransaction[]>(initialTransactions);
  const [notifications] =
    useState<SerializedNotificationLog[]>(initialNotifications);
  const [statusFilter, setStatusFilter] = useState<'all' | PaymentStatus>('all');
  const [providerFilter, setProviderFilter] = useState<'all' | PaymentProvider>(
    'all'
  );
  const [channelFilter, setChannelFilter] = useState<
    'all' | NotificationChannel
  >('all');
  const [confirmRefundId, setConfirmRefundId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);

  const succeededByCurrency = useMemo(() => {
    const map = new Map<CurrencyCode, { gross: number; fee: number }>();
    for (const tx of transactions) {
      if (tx.status === 'succeeded') {
        const cur = map.get(tx.currency) ?? { gross: 0, fee: 0 };
        map.set(tx.currency, {
          gross: cur.gross + tx.amountMinor,
          fee: cur.fee + tx.platformFeeMinor,
        });
      }
    }
    return Array.from(map.entries());
  }, [transactions]);

  const pendingCount = useMemo(
    () =>
      transactions.filter(
        (t) => t.status === 'pending' || t.status === 'processing'
      ).length,
    [transactions]
  );

  const filteredTransactions = useMemo(() => {
    return transactions.filter((tx) => {
      if (statusFilter !== 'all' && tx.status !== statusFilter) return false;
      if (providerFilter !== 'all' && tx.provider !== providerFilter)
        return false;
      return true;
    });
  }, [providerFilter, statusFilter, transactions]);

  const filteredNotifications = useMemo(() => {
    if (channelFilter === 'all') {
      return notifications;
    }
    return notifications.filter((n) => n.channel === channelFilter);
  }, [channelFilter, notifications]);

  async function handleRefund(transactionId: string) {
    setFeedback(null);
    setBusyId(transactionId);
    try {
      const response = await fetch(
        `/api/establishments/${establishmentId}/payments/${transactionId}/refund`,
        { method: 'POST' }
      );
      const data = (await response.json()) as {
        transaction?: SerializedPaymentTransaction;
        error?: { message?: string };
      };
      if (!response.ok || !data.transaction) {
        setFeedback({
          kind: 'error',
          text: data.error?.message ?? labels.genericError,
        });
        return;
      }

      const updated = data.transaction;
      setTransactions((prev) =>
        prev.map((t) =>
          t.id === transactionId ? { ...t, ...updated } : t
        )
      );
      setConfirmRefundId(null);
      setFeedback({ kind: 'success', text: labels.refundSuccessMessage });
    } catch {
      setFeedback({ kind: 'error', text: labels.genericError });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-8">
      {/* En-tête */}
      <section className="qa-obsidian-stage rounded-[2rem] p-6 text-white shadow-xl sm:p-8">
        <div className="relative z-10 space-y-2">
          <Link
            href="/espace"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#dfc084] transition hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            {labels.backToWorkspace}
          </Link>
          <div className="flex items-center gap-3 pt-1">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/[0.08] text-[#dfc084] ring-1 ring-[#dfc084]/35">
              <Wallet className="h-5 w-5" />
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

        {/* Compteurs */}
        <div className="relative z-10 mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-2xl border border-white/10 bg-white/[0.06] p-4">
            <p className="text-xs text-[#9ca7b8]">{labels.statsSucceeded}</p>
            <p className="font-display mt-1 text-xl font-bold text-emerald-300">
              {succeededByCurrency.length > 0
                ? succeededByCurrency
                    .map(([cur, v]) => formatMoney(v.gross, cur))
                    .join(' · ')
                : formatMoney(0, 'XOF')}
            </p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-white/[0.06] p-4">
            <p className="text-xs text-[#9ca7b8]">{labels.statsCommission}</p>
            <p className="font-display mt-1 text-xl font-bold text-[#dfc084]">
              {succeededByCurrency.length > 0
                ? succeededByCurrency
                    .map(([cur, v]) => formatMoney(v.fee, cur))
                    .join(' · ')
                : formatMoney(0, 'XOF')}
            </p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-white/[0.06] p-4">
            <p className="text-xs text-[#9ca7b8]">{labels.statsPending}</p>
            <p className="font-display mt-1 text-xl font-bold text-white">
              {pendingCount}
            </p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-white/[0.06] p-4">
            <p className="text-xs text-[#9ca7b8]">
              {labels.statsNotifications}
            </p>
            <p className="font-display mt-1 text-xl font-bold text-white">
              {notifications.length}
            </p>
          </div>
        </div>

        {/* Onglets */}
        <div className="relative z-10 mt-6 flex flex-wrap gap-2 border-t border-white/10 pt-4">
          <button
            type="button"
            onClick={() => setActiveTab('transactions')}
            className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold transition ${
              activeTab === 'transactions'
                ? 'bg-[#dfc084] text-[#0c0f16]'
                : 'border border-white/15 bg-white/[0.05] text-[#c4cddb] hover:text-white'
            }`}
          >
            <Wallet className="h-3.5 w-3.5" />
            {labels.tabTransactions}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('notifications')}
            className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold transition ${
              activeTab === 'notifications'
                ? 'bg-[#dfc084] text-[#0c0f16]'
                : 'border border-white/15 bg-white/[0.05] text-[#c4cddb] hover:text-white'
            }`}
          >
            <Bell className="h-3.5 w-3.5" />
            {labels.tabNotifications}
          </button>
        </div>

        {!canRefund ? (
          <p className="relative z-10 mt-4 rounded-xl border border-white/12 bg-white/[0.06] px-4 py-2.5 text-xs text-[#c4cddb]">
            {labels.readOnlyRefundNotice}
          </p>
        ) : null}

        {feedback ? (
          <div
            role="status"
            className={`mt-4 rounded-xl px-4 py-2.5 text-xs font-medium ${
              feedback.kind === 'success'
                ? 'border border-[#b9e2d3] bg-[#e6f4ef] text-[#176b54]'
                : 'border border-red-200 bg-red-50 text-red-700'
            }`}
          >
            {feedback.text}
          </div>
        ) : null}
      </section>

      {activeTab === 'transactions' ? (
        <section className="rounded-3xl border border-[#e7dfd1] bg-white p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e7dfd1] pb-4">
            <div className="flex flex-wrap gap-2">
              {(
                [
                  'all',
                  'succeeded',
                  'pending',
                  'failed',
                  'cancelled',
                  'refunded',
                ] as const
              ).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setStatusFilter(s)}
                  className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                    statusFilter === s
                      ? 'bg-[#14181f] text-white'
                      : 'border border-[#e7dfd1] bg-[#faf7f2] text-[#5a6270]'
                  }`}
                >
                  {s === 'all'
                    ? labels.filterAllStatuses
                    : labels.statusLabels[s]}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap gap-2">
              {(
                [
                  'all',
                  'wave',
                  'orange_money',
                  'moov_money',
                  'card',
                  'cash_on_site',
                ] as const
              ).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setProviderFilter(p)}
                  className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                    providerFilter === p
                      ? 'bg-[#8b6429] text-white'
                      : 'border border-[#e7dfd1] bg-[#faf7f2] text-[#5a6270]'
                  }`}
                >
                  {p === 'all'
                    ? labels.filterAllProviders
                    : labels.providerLabels[p]}
                </button>
              ))}
            </div>
          </div>

          {filteredTransactions.length === 0 ? (
            <p className="mt-6 rounded-2xl border border-dashed border-[#e7dfd1] bg-[#faf7f2] p-6 text-sm text-[#5a6270]">
              {labels.emptyTransactions}
            </p>
          ) : (
            <div className="mt-6 space-y-3">
              {filteredTransactions.map((tx) => {
                const isConfirming = confirmRefundId === tx.id;
                const canTriggerRefund =
                  canRefund &&
                  tx.status === 'succeeded' &&
                  tx.provider !== 'cash_on_site';

                return (
                  <article
                    key={tx.id}
                    className="rounded-2xl border border-[#e7dfd1] bg-[#faf7f2] p-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-full bg-white px-2.5 py-0.5 text-xs font-semibold text-[#14181f] ring-1 ring-[#e7dfd1]">
                            {labels.providerLabels[tx.provider]}
                          </span>
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${getPaymentBadgeClasses(
                              tx.status
                            )}`}
                          >
                            {labels.statusLabels[tx.status]}
                          </span>
                          {tx.orderNumber ? (
                            <span className="font-mono text-xs text-[#8b6429]">
                              {labels.orderPrefix} {tx.orderNumber}
                            </span>
                          ) : null}
                          {tx.reservationCode ? (
                            <span className="font-mono text-xs text-[#8b6429]">
                              {labels.reservationPrefix} {tx.reservationCode}
                            </span>
                          ) : null}
                        </div>

                        <p className="text-xs text-[#5a6270]">
                          {tx.providerReference
                            ? `${labels.refPrefix} ${tx.providerReference} · `
                            : ''}
                          {formatDateTimeFr(tx.createdAt)}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-3">
                        <div className="text-right">
                          <p className="text-sm font-semibold text-[#14181f]">
                            {formatMoney(tx.amountMinor, tx.currency)}
                          </p>
                          <p className="text-[11px] text-[#5a6270]">
                            {labels.feePrefix}{' '}
                            {formatMoney(tx.platformFeeMinor, tx.currency)}
                          </p>
                        </div>

                        {canTriggerRefund ? (
                          <button
                            type="button"
                            disabled={busyId === tx.id}
                            onClick={() =>
                              setConfirmRefundId(isConfirming ? null : tx.id)
                            }
                            className="inline-flex items-center gap-1.5 rounded-xl border border-[#e7dfd1] bg-white px-3 py-1.5 text-xs font-medium text-[#14181f] hover:border-red-300 hover:text-red-700"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            {labels.refundButton}
                          </button>
                        ) : null}
                      </div>
                    </div>

                    {isConfirming ? (
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 p-2.5 text-xs text-red-700">
                        <span>{labels.confirmRefundPrompt}</span>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            disabled={busyId === tx.id}
                            onClick={() => void handleRefund(tx.id)}
                            className="rounded-lg bg-red-700 px-3 py-1 font-medium text-white"
                          >
                            {labels.confirmYes}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmRefundId(null)}
                            className="rounded-lg bg-white px-3 py-1 font-medium text-[#5a6270]"
                          >
                            {labels.confirmNo}
                          </button>
                        </div>
                      </div>
                    ) : null}
                  </article>
                );
              })}
            </div>
          )}
        </section>
      ) : (
        <section className="rounded-3xl border border-[#e7dfd1] bg-white p-6 shadow-sm">
          <div className="flex flex-wrap gap-2 border-b border-[#e7dfd1] pb-4">
            {(['all', 'whatsapp', 'sms', 'email'] as const).map((channel) => (
              <button
                key={channel}
                type="button"
                onClick={() => setChannelFilter(channel)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                  channelFilter === channel
                    ? 'bg-[#14181f] text-white'
                    : 'border border-[#e7dfd1] bg-[#faf7f2] text-[#5a6270]'
                }`}
              >
                {channel === 'all'
                  ? labels.filterAllChannels
                  : labels.channelLabels[channel]}
              </button>
            ))}
          </div>

          {filteredNotifications.length === 0 ? (
            <p className="mt-6 rounded-2xl border border-dashed border-[#e7dfd1] bg-[#faf7f2] p-6 text-sm text-[#5a6270]">
              {labels.emptyNotifications}
            </p>
          ) : (
            <div className="mt-6 space-y-3">
              {filteredNotifications.map((notif) => (
                <article
                  key={notif.id}
                  className="rounded-2xl border border-[#e7dfd1] bg-[#faf7f2] p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-0.5 text-xs font-semibold text-[#14181f] ring-1 ring-[#e7dfd1]">
                        <MessageSquare className="h-3 w-3 text-[#8b6429]" />
                        {labels.channelLabels[notif.channel]}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${getNotificationBadgeClasses(
                          notif.status
                        )}`}
                      >
                        {labels.notificationStatusLabels[notif.status]}
                      </span>
                      <span className="text-xs text-[#5a6270]">
                        {labels.recipientPrefix}{' '}
                        <strong className="text-[#14181f]">
                          {notif.recipientMasked}
                        </strong>
                      </span>
                    </div>
                    <span className="text-xs text-[#5a6270]">
                      {formatDateTimeFr(notif.createdAt)}
                    </span>
                  </div>

                  <p className="mt-2.5 rounded-xl border border-[#e7dfd1] bg-white p-3 text-xs leading-relaxed text-[#14181f]">
                    {notif.messagePreview}
                  </p>
                </article>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}

