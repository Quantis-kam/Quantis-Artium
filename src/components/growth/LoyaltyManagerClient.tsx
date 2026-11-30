'use client';

import { ArrowLeft, Award, Check, Plus, Search } from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState, type FormEvent } from 'react';
import type { LoyaltySummaryCounts } from '@/db/repositories/loyalty';
import type { LoyaltyTier, LoyaltyTxType } from '@/db/schema/enums';
import type { Dictionary } from '@/i18n';
import { LOYALTY_TX_TYPES } from '@/lib/growth/schemas';
import type {
  SerializedLoyaltyAccount,
  SerializedLoyaltyTransaction,
} from '@/lib/growth/serialize';

interface LoyaltyManagerClientProps {
  establishmentId: string;
  establishmentName: string;
  canManage: boolean;
  initialAccounts: SerializedLoyaltyAccount[];
  initialTransactions: SerializedLoyaltyTransaction[];
  initialSummary: LoyaltySummaryCounts;
  labels: Dictionary['loyaltyWorkspace'];
}

function getTierBadgeClasses(tier: LoyaltyTier): string {
  switch (tier) {
    case 'platine':
      return 'bg-[#14181f] text-[#f5d799]';
    case 'or':
      return 'bg-amber-100 text-amber-900';
    case 'argent':
      return 'bg-slate-200 text-slate-800';
    case 'bronze':
      return 'bg-[#f5ebd8] text-[#8b6429]';
  }
}

export function LoyaltyManagerClient({
  establishmentId,
  establishmentName,
  canManage,
  initialAccounts,
  initialTransactions,
  initialSummary,
  labels,
}: LoyaltyManagerClientProps) {
  const [accounts, setAccounts] =
    useState<SerializedLoyaltyAccount[]>(initialAccounts);
  const [transactions, setTransactions] =
    useState<SerializedLoyaltyTransaction[]>(initialTransactions);
  const [summary, setSummary] = useState<LoyaltySummaryCounts>(initialSummary);
  const [searchQuery, setSearchQuery] = useState('');

  // Formulaire inscription
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [initialPoints, setInitialPoints] = useState('100');
  const [enrolling, setEnrolling] = useState(false);

  // Formulaire transaction par compte
  const [txDrafts, setTxDrafts] = useState<
    Record<string, { type: LoyaltyTxType; points: string; reason: string }>
  >({});
  const [submittingAccountId, setSubmittingAccountId] = useState<string | null>(
    null
  );

  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const filteredAccounts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return accounts;
    return accounts.filter(
      (a) =>
        a.customerName.toLowerCase().includes(q) ||
        a.customerPhone.toLowerCase().includes(q)
    );
  }, [accounts, searchQuery]);

  function recomputeSummary(list: SerializedLoyaltyAccount[]) {
    setSummary({
      accountsCount: list.length,
      totalActivePoints: list.reduce((sum, a) => sum + a.pointsBalance, 0),
      vipGoldPlusCount: list.filter(
        (a) => a.tier === 'or' || a.tier === 'platine'
      ).length,
    });
  }

  async function handleEnroll(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!canManage) return;
    setErrorMessage(null);
    setStatusMessage(null);
    setEnrolling(true);
    try {
      const res = await fetch(
        `/api/establishments/${encodeURIComponent(establishmentId)}/loyalty`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            customerName,
            customerPhone,
            initialPoints: Number.parseInt(initialPoints, 10) || 0,
          }),
        }
      );
      const data = (await res.json()) as {
        account?: SerializedLoyaltyAccount;
        error?: { message?: string };
      };
      if (!res.ok || !data.account) {
        setErrorMessage(data.error?.message ?? labels.genericError);
        return;
      }
      const next = [data.account, ...accounts].sort(
        (a, b) => b.lifetimePoints - a.lifetimePoints
      );
      setAccounts(next);
      recomputeSummary(next);
      setCustomerName('');
      setCustomerPhone('');
      setInitialPoints('100');
      setStatusMessage(labels.accountCreatedSuccess);
    } catch {
      setErrorMessage(labels.genericError);
    } finally {
      setEnrolling(false);
    }
  }

  async function handleRecordTx(accountId: string) {
    if (!canManage) return;
    const draft = txDrafts[accountId] ?? {
      type: 'earn',
      points: '100',
      reason: '',
    };
    setErrorMessage(null);
    setStatusMessage(null);
    setSubmittingAccountId(accountId);
    try {
      const res = await fetch(
        `/api/establishments/${encodeURIComponent(establishmentId)}/loyalty/${encodeURIComponent(accountId)}/transactions`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            txType: draft.type,
            points: Number.parseInt(draft.points, 10) || 0,
            reason: draft.reason.trim() || labels.txTypeLabels[draft.type],
          }),
        }
      );
      const data = (await res.json()) as {
        account?: SerializedLoyaltyAccount;
        transaction?: SerializedLoyaltyTransaction;
        error?: { message?: string };
      };
      if (!res.ok || !data.account || !data.transaction) {
        setErrorMessage(data.error?.message ?? labels.genericError);
        return;
      }
      const nextAccounts = accounts
        .map((a) => (a.id === accountId ? data.account! : a))
        .sort((a, b) => b.lifetimePoints - a.lifetimePoints);
      setAccounts(nextAccounts);
      recomputeSummary(nextAccounts);
      setTransactions((prev) => [data.transaction!, ...prev].slice(0, 30));
      setTxDrafts((prev) => ({
        ...prev,
        [accountId]: { ...draft, reason: '' },
      }));
      setStatusMessage(labels.txRecordedSuccess);
    } catch {
      setErrorMessage(labels.genericError);
    } finally {
      setSubmittingAccountId(null);
    }
  }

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

          <div className="flex flex-wrap gap-2">
            <span className="rounded-full border border-emerald-400/30 bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-300">
              {summary.accountsCount}{' '}
              {summary.accountsCount <= 1
                ? labels.membersCountSingular
                : labels.membersCountPlural}
            </span>
            <span className="rounded-full border border-[#dfc084]/35 bg-[#dfc084]/15 px-3 py-1 text-xs font-semibold text-[#ead098]">
              {summary.vipGoldPlusCount} {labels.vipBadgeSuffix}
            </span>
            <span className="rounded-full border border-white/15 bg-white/[0.08] px-3 py-1 text-xs font-semibold text-white">
              {new Intl.NumberFormat('fr-FR').format(summary.totalActivePoints)}{' '}
              {labels.pointsUnit}
            </span>
          </div>
        </div>
      </section>

      {!canManage ? (
        <div className="rounded-2xl border border-[#e7dfd1] bg-white px-4 py-3 text-xs text-[#5a6270]">
          {labels.readOnlyNotice}
        </div>
      ) : null}

      {statusMessage ? (
        <div className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800">
          <Check className="h-4 w-4 shrink-0" />
          {statusMessage}
        </div>
      ) : null}

      {errorMessage ? (
        <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-700">
          {errorMessage}
        </div>
      ) : null}

      {canManage ? (
        <section className="rounded-3xl border border-[#e7dfd1] bg-white p-6 shadow-sm">
          <h2 className="text-base font-semibold text-[#14181f]">
            {labels.enrollTitle}
          </h2>
          <form
            onSubmit={handleEnroll}
            className="mt-4 grid gap-4 md:grid-cols-4"
          >
            <div>
              <label className="block text-[11px] font-medium text-[#5a6270]">
                {labels.nameLabel}
              </label>
              <input
                type="text"
                required
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder={labels.namePlaceholder}
                className="mt-1 w-full rounded-xl border border-[#e7dfd1] bg-[#faf7f2] px-3 py-2 text-xs"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-[#5a6270]">
                {labels.phoneLabel}
              </label>
              <input
                type="text"
                required
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder={labels.phonePlaceholder}
                className="mt-1 w-full rounded-xl border border-[#e7dfd1] bg-[#faf7f2] px-3 py-2 text-xs"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-[#5a6270]">
                {labels.initialPointsLabel}
              </label>
              <input
                type="number"
                min={0}
                value={initialPoints}
                onChange={(e) => setInitialPoints(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[#e7dfd1] bg-[#faf7f2] px-3 py-2 text-xs"
              />
            </div>

            <div className="flex items-end">
              <button
                type="submit"
                disabled={enrolling}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#14181f] px-4 py-2 text-xs font-semibold text-white hover:bg-[#232a36]"
              >
                <Plus className="h-3.5 w-3.5 text-[#d9b26f]" />
                {enrolling ? labels.enrolling : labels.enrollButton}
              </button>
            </div>
          </form>
        </section>
      ) : null}

      <section className="space-y-4 rounded-3xl border border-[#e7dfd1] bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h2 className="text-base font-semibold text-[#14181f]">
            {labels.membersTitle} ({filteredAccounts.length})
          </h2>

          <div className="relative w-full max-w-xs">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#8b6429]" />
            <input
              type="search"
              aria-label={labels.searchLabel}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={labels.searchPlaceholder}
              className="w-full rounded-xl border border-[#e7dfd1] bg-[#faf7f2] py-2 pr-3 pl-8 text-xs"
            />
          </div>
        </div>

        {filteredAccounts.length === 0 ? (
          <p className="text-xs text-[#5a6270]">{labels.emptyMembers}</p>
        ) : (
          <div className="space-y-3">
            {filteredAccounts.map((acc) => {
              const draft = txDrafts[acc.id] ?? {
                type: 'earn',
                points: '100',
                reason: '',
              };

              return (
                <div
                  key={acc.id}
                  className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#efe8da] bg-[#fcfaf6] p-4"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Award className="h-4 w-4 text-[#8b6429]" />
                      <span className="text-sm font-semibold text-[#14181f]">
                        {acc.customerName}
                      </span>
                      <span className="text-xs text-[#5a6270]">
                        {acc.customerPhone}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${getTierBadgeClasses(acc.tier)}`}
                      >
                        {labels.tierLabels[acc.tier]}
                      </span>
                    </div>
                    <p className="text-xs text-[#5a6270]">
                      <strong className="text-[#176b54]">
                        {acc.pointsBalance} {labels.pointsUnit}
                      </strong>{' '}
                      · {labels.lifetimePrefix} {acc.lifetimePoints} ·{' '}
                      {labels.visitsPrefix} {acc.visitsCount}
                    </p>
                  </div>

                  {canManage ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        aria-label={labels.txTypeLabel}
                        value={draft.type}
                        onChange={(e) =>
                          setTxDrafts((prev) => ({
                            ...prev,
                            [acc.id]: {
                              ...draft,
                              type: e.target.value as LoyaltyTxType,
                            },
                          }))
                        }
                        className="rounded-xl border border-[#e7dfd1] bg-white px-2.5 py-1.5 text-xs"
                      >
                        {LOYALTY_TX_TYPES.map((t) => (
                          <option key={t} value={t}>
                            {labels.txTypeLabels[t]}
                          </option>
                        ))}
                      </select>

                      <input
                        type="number"
                        aria-label={labels.txPointsLabel}
                        value={draft.points}
                        onChange={(e) =>
                          setTxDrafts((prev) => ({
                            ...prev,
                            [acc.id]: { ...draft, points: e.target.value },
                          }))
                        }
                        className="w-20 rounded-xl border border-[#e7dfd1] bg-white px-2.5 py-1.5 text-xs"
                      />

                      <input
                        type="text"
                        value={draft.reason}
                        placeholder={labels.txReasonPlaceholder}
                        onChange={(e) =>
                          setTxDrafts((prev) => ({
                            ...prev,
                            [acc.id]: { ...draft, reason: e.target.value },
                          }))
                        }
                        className="w-44 rounded-xl border border-[#e7dfd1] bg-white px-2.5 py-1.5 text-xs"
                      />

                      <button
                        type="button"
                        disabled={submittingAccountId === acc.id}
                        onClick={() => void handleRecordTx(acc.id)}
                        className="rounded-xl bg-[#14181f] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#232a36]"
                      >
                        {submittingAccountId === acc.id
                          ? labels.applyingTx
                          : labels.applyTxButton}
                      </button>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section className="rounded-3xl border border-[#e7dfd1] bg-white p-6 shadow-sm">
        <h3 className="text-sm font-semibold text-[#14181f]">
          {labels.historyTitle}
        </h3>
        {transactions.length === 0 ? (
          <p className="mt-2 text-xs text-[#5a6270]">{labels.emptyHistory}</p>
        ) : (
          <div className="mt-3 space-y-2">
            {transactions.map((tx) => (
              <div
                key={tx.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#efe8da] px-3.5 py-2 text-xs"
              >
                <div>
                  <span className="font-semibold text-[#14181f]">
                    {tx.customerName}
                  </span>{' '}
                  <span className="text-[#5a6270]">· {tx.reason}</span>
                </div>
                <span
                  className={`font-semibold ${
                    tx.pointsDelta > 0 ? 'text-[#176b54]' : 'text-amber-800'
                  }`}
                >
                  {tx.pointsDelta > 0 ? `+${tx.pointsDelta}` : tx.pointsDelta}{' '}
                  pts ({tx.balanceAfter})
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

