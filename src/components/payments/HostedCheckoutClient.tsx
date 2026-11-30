'use client';

import {
  ArrowLeft,
  CheckCircle2,
  CreditCard,
  ShieldCheck,
  Smartphone,
  XCircle,
} from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import type {
  CurrencyCode,
  PaymentProvider,
  PaymentStatus,
} from '@/db/schema/enums';
import type { Dictionary } from '@/i18n';
import { formatMoney } from '@/lib/money';

export interface SerializedPublicPaymentSummary {
  id: string;
  establishmentId: string;
  establishmentSlug: string;
  establishmentName: string;
  targetType: 'order' | 'reservation';
  targetCode: string;
  returnPath: string;
  provider: PaymentProvider;
  status: PaymentStatus;
  amountMinor: number;
  currency: CurrencyCode;
  providerReference: string;
  paidAt: string | null;
  createdAt: string;
}

interface HostedCheckoutClientProps {
  initialPayment: SerializedPublicPaymentSummary;
  checkoutToken: string;
  labels: Dictionary['paymentsCheckout'];
}

function getStatusBadgeClasses(status: PaymentStatus): string {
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

export function HostedCheckoutClient({
  initialPayment,
  checkoutToken,
  labels,
}: HostedCheckoutClientProps) {
  const [payment, setPayment] =
    useState<SerializedPublicPaymentSummary>(initialPayment);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function handleSimulateOutcome(
    outcome: 'succeeded' | 'failed' | 'cancelled'
  ) {
    setErrorMessage(null);
    setSubmitting(true);
    try {
      const response = await fetch(
        `/api/public/payments/${encodeURIComponent(payment.id)}/sandbox-complete`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            establishmentId: payment.establishmentId,
            token: checkoutToken,
            outcome,
          }),
        }
      );

      const data = (await response.json()) as {
        transaction?: {
          status: PaymentStatus;
          paidAt: string | null;
        };
        error?: { message?: string };
      };

      if (!response.ok || !data.transaction) {
        setErrorMessage(data.error?.message ?? labels.genericError);
        return;
      }

      setPayment((prev) => ({
        ...prev,
        status: data.transaction!.status,
        paidAt: data.transaction!.paidAt,
      }));
    } catch {
      setErrorMessage(labels.genericError);
    } finally {
      setSubmitting(false);
    }
  }

  const isActionable =
    payment.status === 'pending' ||
    payment.status === 'processing' ||
    payment.status === 'failed';

  return (
    <div className="qa-obsidian-stage flex min-h-screen items-center justify-center px-5 py-12 text-[#12161f]">
      <div className="w-full max-w-lg">
        <div className="overflow-hidden rounded-[2rem] border border-[#dfc084]/35 bg-[#fffdf9] shadow-2xl">
          {/* En-tête Terminal Sécurisé */}
          <div className="qa-obsidian-stage border-b border-[#dfc084]/25 p-7 text-white">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#dfc084]/35 bg-[#dfc084]/15 px-3 py-1 text-xs font-semibold text-[#ead098]">
                {payment.provider === 'card' ? (
                  <CreditCard className="h-3.5 w-3.5" />
                ) : (
                  <Smartphone className="h-3.5 w-3.5" />
                )}
                {labels.badge}
              </span>

              <span
                className={`rounded-full px-3 py-1 text-xs font-semibold ${getStatusBadgeClasses(
                  payment.status
                )}`}
              >
                {labels.statusLabels[payment.status]}
              </span>
            </div>

            <p className="mt-4 text-xs font-semibold tracking-wider text-[#dfc084] uppercase">
              {payment.establishmentName}
            </p>
            <h1 className="font-display mt-1 text-2xl font-bold text-white">
              {labels.title}
            </h1>
            <p className="qa-tabular font-display mt-3 text-4xl font-bold text-[#ead098]">
              {formatMoney(payment.amountMinor, payment.currency)}
            </p>
          </div>

          <div className="p-7">
            <div className="space-y-2.5 rounded-2xl border border-[#e5dccb] bg-[#f7f3ec] p-4 text-xs text-[#565e6d]">
              <div className="flex items-center justify-between gap-2">
                <span>
                  {payment.targetType === 'order'
                    ? labels.targetOrderLabel
                    : labels.targetReservationLabel}
                </span>
                <span className="font-mono font-semibold text-[#12161f]">
                  {payment.targetCode}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span>{labels.providerLabel}</span>
                <span className="font-semibold text-[#12161f]">
                  {labels.providerLabels[payment.provider]}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span>{labels.referenceLabel}</span>
                <span className="font-mono text-[11px] text-[#12161f]">
                  {payment.providerReference}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 border-t border-[#e5dccb] pt-2.5">
                <span className="font-medium text-[#12161f]">
                  {labels.amountLabel}
                </span>
                <span className="qa-tabular text-base font-bold text-[#12161f]">
                  {formatMoney(payment.amountMinor, payment.currency)}
                </span>
              </div>
            </div>

          <div className="mt-4 flex items-start gap-2.5 rounded-2xl border border-[#b9e2d3] bg-[#e6f4ef] p-3.5 text-xs leading-relaxed text-[#176b54]">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
            <p>{labels.securityNotice}</p>
          </div>

          {payment.status === 'succeeded' ? (
            <div className="mt-6 space-y-2 rounded-2xl border border-[#b9e2d3] bg-[#e6f4ef] p-4 text-[#176b54]">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <CheckCircle2 className="h-4 w-4" />
                {labels.successTitle}
              </div>
              <p className="text-xs">{labels.successSubtitle}</p>
            </div>
          ) : null}

          {payment.status === 'failed' ? (
            <div className="mt-4 flex items-center gap-2 rounded-2xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">
              <XCircle className="h-4 w-4 shrink-0" />
              <span>{labels.failedNotice}</span>
            </div>
          ) : null}

          {payment.status === 'cancelled' ? (
            <div className="mt-4 rounded-2xl border border-[#e7dfd1] bg-[#faf7f2] p-3 text-xs text-[#5a6270]">
              {labels.cancelledNotice}
            </div>
          ) : null}

          {errorMessage ? (
            <p
              role="alert"
              className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
            >
              {errorMessage}
            </p>
          ) : null}

          {isActionable ? (
            <div className="mt-6 space-y-3 border-t border-[#efe8da] pt-5">
              <p className="text-xs text-[#5a6270]">{labels.sandboxNotice}</p>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleSimulateOutcome('succeeded')}
                className="qa-gold-btn w-full rounded-xl px-4 py-3 text-xs font-semibold disabled:opacity-50"
              >
                {submitting ? labels.processing : labels.simulateSuccessButton}
              </button>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleSimulateOutcome('failed')}
                  className="rounded-xl border border-[#e5dccb] bg-[#f7f3ec] px-3 py-2 text-xs font-medium text-[#12161f] hover:border-red-300"
                >
                  {labels.simulateFailureButton}
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleSimulateOutcome('cancelled')}
                  className="rounded-xl border border-[#e5dccb] bg-white px-3 py-2 text-xs font-medium text-[#565e6d] hover:text-[#12161f]"
                >
                  {labels.simulateCancelButton}
                </button>
              </div>
            </div>
          ) : null}

          <div className="mt-6 border-t border-[#efe8da] pt-4">
            <Link
              href={payment.returnPath}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#8b6429] hover:text-[#12161f]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              {labels.returnButton}
            </Link>
          </div>
          </div>
        </div>
      </div>
    </div>
  );
}

