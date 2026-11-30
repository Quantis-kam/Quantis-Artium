'use client';

import {
  Check,
  Copy,
  KeyRound,
  Palette,
  ShieldAlert,
  Sparkles,
  Trash2,
} from 'lucide-react';
import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import type {
  SubscriptionBillingCycle,
  SubscriptionPlan,
} from '@/db/schema/enums';
import type { Dictionary } from '@/i18n';
import { formatMoney } from '@/lib/money';
import { SAAS_PLAN_ORDER, SAAS_PLANS } from '@/lib/platform/plans';
import { API_KEY_SCOPES, type ApiKeyScope } from '@/lib/platform/schemas';
import type { SerializedPlatformOverview } from '@/lib/platform/serialize';

interface PlatformSettingsClientProps {
  establishmentId: string;
  initialOverview: SerializedPlatformOverview;
  canEditBranding: boolean;
  canManageBilling: boolean;
  canManageApiKeys: boolean;
  labels: Dictionary['platformWorkspace'];
}

function formatDateFr(iso: string): string {
  return new Intl.DateTimeFormat('fr-FR', {
    dateStyle: 'medium',
  }).format(new Date(iso));
}

export function PlatformSettingsClient({
  establishmentId,
  initialOverview,
  canEditBranding,
  canManageBilling,
  canManageApiKeys,
  labels,
}: PlatformSettingsClientProps) {
  const [overview, setOverview] =
    useState<SerializedPlatformOverview>(initialOverview);
  const [feedback, setFeedback] = useState<{
    kind: 'success' | 'error';
    message: string;
  } | null>(null);

  // État formulaire abonnement
  const [selectedCycle, setSelectedCycle] = useState<SubscriptionBillingCycle>(
    initialOverview.subscription.billingCycle
  );
  const [billingEmail, setBillingEmail] = useState(
    initialOverview.subscription.billingEmail ?? ''
  );
  const [updatingPlan, setUpdatingPlan] = useState<SubscriptionPlan | null>(
    null
  );

  // État formulaire marque blanche
  const [primaryColor, setPrimaryColor] = useState(
    initialOverview.branding.primaryColor
  );
  const [accentColor, setAccentColor] = useState(
    initialOverview.branding.accentColor
  );
  const [tagline, setTagline] = useState(initialOverview.branding.tagline);
  const [supportEmail, setSupportEmail] = useState(
    initialOverview.branding.supportEmail ?? ''
  );
  const [customDomain, setCustomDomain] = useState(
    initialOverview.branding.customDomain ?? ''
  );
  const [hideQuantisBranding, setHideQuantisBranding] = useState(
    initialOverview.branding.hideQuantisBranding
  );
  const [savingBranding, setSavingBranding] = useState(false);

  // État formulaire clés API
  const [keyName, setKeyName] = useState('');
  const [selectedScopes, setSelectedScopes] = useState<ApiKeyScope[]>([
    'catalog:read',
    'spatial:read',
  ]);
  const [expiryOption, setExpiryOption] = useState<'never' | '30' | '90' | '365'>(
    'never'
  );
  const [creatingKey, setCreatingKey] = useState(false);
  const [revokingKeyId, setRevokingKeyId] = useState<string | null>(null);
  const [revealedSecret, setRevealedSecret] = useState<string | null>(null);
  const [copiedSecret, setCopiedSecret] = useState(false);

  const sub = overview.subscription;

  async function handlePlanChange(plan: SubscriptionPlan) {
    if (!canManageBilling || updatingPlan) return;
    setFeedback(null);
    setUpdatingPlan(plan);
    try {
      const response = await fetch(
        `/api/establishments/${establishmentId}/platform`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'change_subscription',
            payload: {
              plan,
              billingCycle: selectedCycle,
              billingEmail: billingEmail.trim() || null,
            },
          }),
        }
      );
      const data = (await response.json()) as {
        overview?: SerializedPlatformOverview;
        error?: { message?: string };
      };
      if (!response.ok || !data.overview) {
        setFeedback({
          kind: 'error',
          message: data.error?.message ?? labels.errorGeneric,
        });
        return;
      }
      setOverview(data.overview);
      setCustomDomain(data.overview.branding.customDomain ?? '');
      setHideQuantisBranding(data.overview.branding.hideQuantisBranding);
      setFeedback({
        kind: 'success',
        message: labels.planUpdatedNotice,
      });
    } catch {
      setFeedback({ kind: 'error', message: labels.errorGeneric });
    } finally {
      setUpdatingPlan(null);
    }
  }

  async function handleSaveBranding(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canEditBranding || savingBranding) return;
    setFeedback(null);
    setSavingBranding(true);
    try {
      const response = await fetch(
        `/api/establishments/${establishmentId}/platform`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'update_branding',
            payload: {
              primaryColor,
              accentColor,
              tagline,
              supportEmail: supportEmail.trim() || null,
              customDomain: sub.whiteLabelEnabled
                ? customDomain.trim() || null
                : null,
              hideQuantisBranding: sub.whiteLabelEnabled
                ? hideQuantisBranding
                : false,
            },
          }),
        }
      );
      const data = (await response.json()) as {
        overview?: SerializedPlatformOverview;
        error?: { message?: string };
      };
      if (!response.ok || !data.overview) {
        setFeedback({
          kind: 'error',
          message: data.error?.message ?? labels.errorGeneric,
        });
        return;
      }
      setOverview(data.overview);
      setFeedback({
        kind: 'success',
        message: labels.brandingSavedNotice,
      });
    } catch {
      setFeedback({ kind: 'error', message: labels.errorGeneric });
    } finally {
      setSavingBranding(false);
    }
  }

  function toggleScope(scope: ApiKeyScope) {
    setSelectedScopes((prev) => {
      if (prev.includes(scope)) {
        return prev.length > 1 ? prev.filter((s) => s !== scope) : prev;
      }
      return [...prev, scope];
    });
  }

  async function handleCreateApiKey(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canManageApiKeys || !sub.publicApiEnabled || creatingKey) return;
    setFeedback(null);
    setCreatingKey(true);
    try {
      const expiresInDays =
        expiryOption === 'never' ? null : Number.parseInt(expiryOption, 10);
      const response = await fetch(
        `/api/establishments/${establishmentId}/api-keys`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: keyName.trim(),
            scopes: selectedScopes,
            expiresInDays,
          }),
        }
      );
      const data = (await response.json()) as {
        apiKey?: SerializedPlatformOverview['apiKeys'][number];
        plainTextKey?: string;
        error?: { message?: string };
      };
      if (!response.ok || !data.apiKey || !data.plainTextKey) {
        setFeedback({
          kind: 'error',
          message: data.error?.message ?? labels.errorGeneric,
        });
        return;
      }

      setOverview((prev) => ({
        ...prev,
        apiKeys: [data.apiKey!, ...prev.apiKeys],
        activeApiKeysCount: prev.activeApiKeysCount + 1,
      }));
      setRevealedSecret(data.plainTextKey);
      setCopiedSecret(false);
      setKeyName('');
    } catch {
      setFeedback({ kind: 'error', message: labels.errorGeneric });
    } finally {
      setCreatingKey(false);
    }
  }

  async function handleRevokeApiKey(keyId: string) {
    if (!canManageApiKeys || revokingKeyId) return;
    setFeedback(null);
    setRevokingKeyId(keyId);
    try {
      const response = await fetch(
        `/api/establishments/${establishmentId}/api-keys/${keyId}`,
        { method: 'DELETE' }
      );
      const data = (await response.json()) as {
        apiKey?: SerializedPlatformOverview['apiKeys'][number];
        error?: { message?: string };
      };
      if (!response.ok || !data.apiKey) {
        setFeedback({
          kind: 'error',
          message: data.error?.message ?? labels.errorGeneric,
        });
        return;
      }
      setOverview((prev) => {
        const nextKeys = prev.apiKeys.map((k) =>
          k.id === keyId ? data.apiKey! : k
        );
        return {
          ...prev,
          apiKeys: nextKeys,
          activeApiKeysCount: nextKeys.filter((k) => k.isActive).length,
        };
      });
      setFeedback({
        kind: 'success',
        message: labels.confirmRevokeNotice,
      });
    } catch {
      setFeedback({ kind: 'error', message: labels.errorGeneric });
    } finally {
      setRevokingKeyId(null);
    }
  }

  async function handleCopySecret() {
    if (!revealedSecret) return;
    try {
      await navigator.clipboard.writeText(revealedSecret);
      setCopiedSecret(true);
    } catch {
      setCopiedSecret(false);
    }
  }

  return (
    <div className="space-y-8">
      {/* En-tête */}
      <section className="qa-obsidian-stage rounded-[2rem] p-6 text-white shadow-xl sm:p-8">
        <div className="relative z-10 flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-2">
            <Link
              href="/espace"
              className="inline-flex text-xs font-semibold text-[#dfc084] transition hover:text-white"
            >
              {labels.backToWorkspace}
            </Link>
            <h1 className="font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
              {overview.establishmentName} — {labels.pageTitle}
            </h1>
            <p className="max-w-3xl text-sm text-[#c4cddb]">
              {labels.pageSubtitle}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full border border-[#dfc084]/35 bg-[#dfc084]/15 px-3 py-1 text-xs font-semibold text-[#ead098]">
              {labels.cardPlanPrefix} {labels.planTitles[sub.plan]}
            </span>
            <span className="rounded-full border border-emerald-400/30 bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-300">
              {labels.statusLabels[sub.status]}
            </span>
          </div>
        </div>
      </section>

      {feedback ? (
        <div
          role="alert"
          className={`rounded-2xl border px-4 py-3 text-sm ${
            feedback.kind === 'error'
              ? 'border-[#e7b4b4] bg-[#fdf2f2] text-[#8f2929]'
              : 'border-[#b9e1d2] bg-[#edf8f4] text-[#176b54]'
          }`}
        >
          {feedback.message}
        </div>
      ) : null}

      {/* 1. Abonnement SaaS libre-service */}
      <section className="rounded-2xl border border-[#e7dfd1] bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#efe8dc] pb-5">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-[#b88a44]" />
              <h2 className="text-lg font-semibold text-[#14181f]">
                {labels.subscriptionSectionTitle}
              </h2>
            </div>
            <p className="text-sm text-[#5a6270]">
              {labels.subscriptionSectionDesc}
            </p>
            <p className="text-xs text-[#6f7785]">
              {labels.currentPeriodPrefix}{' '}
              <span className="font-medium text-[#14181f]">
                {formatDateFr(sub.currentPeriodEnd)}
              </span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <span className="text-xs font-medium text-[#5a6270]">
              {labels.billingCycleLabel}
            </span>
            <div className="inline-flex rounded-xl border border-[#e7dfd1] bg-[#faf7f2] p-1">
              <button
                type="button"
                onClick={() => setSelectedCycle('monthly')}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  selectedCycle === 'monthly'
                    ? 'bg-[#14181f] text-white'
                    : 'text-[#5a6270] hover:text-[#14181f]'
                }`}
              >
                {labels.cycleMonthly}
              </button>
              <button
                type="button"
                onClick={() => setSelectedCycle('annual')}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  selectedCycle === 'annual'
                    ? 'bg-[#14181f] text-white'
                    : 'text-[#5a6270] hover:text-[#14181f]'
                }`}
              >
                {labels.cycleAnnual}
              </button>
            </div>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
          <label className="flex w-full max-w-md flex-col gap-1 text-xs font-medium text-[#3b424f]">
            {labels.billingEmailLabel}
            <input
              type="email"
              value={billingEmail}
              onChange={(e) => setBillingEmail(e.target.value)}
              disabled={!canManageBilling}
              placeholder={labels.billingEmailPlaceholder}
              className="rounded-xl border border-[#ddd3c2] bg-white px-3 py-2 text-sm text-[#14181f] outline-none focus:border-[#b88a44] disabled:bg-[#f6f3ed]"
            />
          </label>
          {!canManageBilling ? (
            <p className="rounded-xl border border-[#eadcc4] bg-[#fbf7ee] px-3 py-2 text-xs text-[#8b6429]">
              {labels.billingOwnerOnlyNotice}
            </p>
          ) : null}
        </div>

        <div className="mt-6 grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          {SAAS_PLAN_ORDER.map((planId) => {
            const def = SAAS_PLANS[planId];
            const isCurrent = sub.plan === planId;
            const displayedPrice =
              selectedCycle === 'annual'
                ? def.annualPriceMinor
                : def.monthlyPriceMinor;
            const priceSuffix =
              selectedCycle === 'annual'
                ? labels.perYearSuffix
                : labels.perMonthSuffix;

            return (
              <div
                key={planId}
                className={`flex flex-col justify-between rounded-2xl border p-5 transition ${
                  isCurrent
                    ? 'border-[#b88a44] bg-[#fcf9f3] shadow-sm'
                    : 'border-[#e7dfd1] bg-white'
                }`}
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-base font-semibold text-[#14181f]">
                      {labels.planTitles[planId]}
                    </h3>
                    {isCurrent ? (
                      <span className="rounded-full bg-[#14181f] px-2.5 py-0.5 text-[11px] font-medium text-[#d9b26f]">
                        {labels.currentPlanBadge}
                      </span>
                    ) : null}
                  </div>
                  <p className="text-xs leading-relaxed text-[#5a6270]">
                    {labels.planDescriptions[planId]}
                  </p>
                  <div className="pt-1">
                    <span className="text-xl font-bold text-[#14181f]">
                      {formatMoney(displayedPrice, def.currency)}
                    </span>{' '}
                    <span className="text-xs text-[#6f7785]">
                      {priceSuffix}
                    </span>
                  </div>
                  <ul className="space-y-1.5 border-t border-[#efe8dc] pt-3 text-xs text-[#3b424f]">
                    <li className="flex items-center gap-1.5">
                      <Check className="h-3.5 w-3.5 shrink-0 text-[#176b54]" />
                      {def.tourLimit === null
                        ? labels.featureToursUnlimited
                        : `${labels.featureToursLimitPrefix} ${def.tourLimit} ${labels.featureToursLimitSuffix}`}
                    </li>
                    <li className="flex items-center gap-1.5">
                      <Check
                        className={`h-3.5 w-3.5 shrink-0 ${
                          def.space3dLimit === 0
                            ? 'text-[#b5bac3]'
                            : 'text-[#176b54]'
                        }`}
                      />
                      {def.space3dLimit === null
                        ? labels.featureSpacesUnlimited
                        : def.space3dLimit === 0
                          ? labels.featureNoSpaces
                          : `${labels.featureSpacesPrefix} ${def.space3dLimit} ${labels.featureSpacesSuffix}`}
                    </li>
                    <li className="flex items-center gap-1.5">
                      <Check
                        className={`h-3.5 w-3.5 shrink-0 ${
                          def.whiteLabelEnabled
                            ? 'text-[#176b54]'
                            : 'text-[#b5bac3]'
                        }`}
                      />
                      {def.whiteLabelEnabled
                        ? labels.featureWhiteLabelIncluded
                        : labels.featureWhiteLabelNotIncluded}
                    </li>
                    <li className="flex items-center gap-1.5">
                      <Check
                        className={`h-3.5 w-3.5 shrink-0 ${
                          def.publicApiEnabled
                            ? 'text-[#176b54]'
                            : 'text-[#b5bac3]'
                        }`}
                      />
                      {def.publicApiEnabled
                        ? `${labels.featureApiIncludedPrefix} ${def.maxApiKeys} ${labels.featureKeysSuffix}`
                        : labels.featureApiNotIncluded}
                    </li>
                    <li className="flex items-center gap-1.5">
                      <Check
                        className={`h-3.5 w-3.5 shrink-0 ${
                          def.multiEstablishmentEnabled
                            ? 'text-[#176b54]'
                            : 'text-[#b5bac3]'
                        }`}
                      />
                      {def.multiEstablishmentEnabled
                        ? labels.featureMultiEstablishmentIncluded
                        : labels.featureMultiEstablishmentNotIncluded}
                    </li>
                  </ul>
                </div>

                <button
                  type="button"
                  disabled={!canManageBilling || updatingPlan !== null}
                  onClick={() => handlePlanChange(planId)}
                  className={`mt-5 w-full rounded-xl px-3 py-2 text-xs font-medium transition disabled:cursor-not-allowed disabled:opacity-50 ${
                    isCurrent
                      ? 'border border-[#b88a44] bg-white text-[#8b6429] hover:bg-[#f5ebd8]'
                      : 'bg-[#14181f] text-white hover:bg-[#232a36]'
                  }`}
                >
                  {updatingPlan === planId
                    ? labels.updatingPlanButton
                    : isCurrent
                      ? labels.refreshBillingButton
                      : labels.selectPlanButton}
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* 2. Marque blanche & identité */}
      <section className="rounded-2xl border border-[#e7dfd1] bg-white p-6 shadow-sm">
        <div className="mb-5 flex flex-wrap items-start justify-between gap-4 border-b border-[#efe8dc] pb-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Palette className="h-4 w-4 text-[#b88a44]" />
              <h2 className="text-lg font-semibold text-[#14181f]">
                {labels.brandingSectionTitle}
              </h2>
            </div>
            <p className="text-sm text-[#5a6270]">
              {labels.brandingSectionDesc}
            </p>
          </div>
          {!sub.whiteLabelEnabled ? (
            <span className="rounded-xl border border-[#eadcc4] bg-[#fbf7ee] px-3 py-1.5 text-xs text-[#8b6429]">
              {labels.brandingTierLockedNotice}
            </span>
          ) : null}
        </div>

        <div className="grid gap-6 lg:grid-cols-3">
          <form
            onSubmit={handleSaveBranding}
            className="space-y-4 lg:col-span-2"
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="flex flex-col gap-1.5 text-xs font-medium text-[#3b424f]">
                {labels.primaryColorLabel}
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={primaryColor}
                    onChange={(e) => setPrimaryColor(e.target.value)}
                    disabled={!canEditBranding}
                    className="h-10 w-12 cursor-pointer rounded-lg border border-[#ddd3c2] bg-white p-1"
                  />
                  <input
                    type="text"
                    value={primaryColor}
                    onChange={(e) => setPrimaryColor(e.target.value)}
                    disabled={!canEditBranding}
                    maxLength={7}
                    className="flex-1 rounded-xl border border-[#ddd3c2] px-3 py-2 font-mono text-sm text-[#14181f] outline-none focus:border-[#b88a44]"
                  />
                </div>
              </label>

              <label className="flex flex-col gap-1.5 text-xs font-medium text-[#3b424f]">
                {labels.accentColorLabel}
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={accentColor}
                    onChange={(e) => setAccentColor(e.target.value)}
                    disabled={!canEditBranding}
                    className="h-10 w-12 cursor-pointer rounded-lg border border-[#ddd3c2] bg-white p-1"
                  />
                  <input
                    type="text"
                    value={accentColor}
                    onChange={(e) => setAccentColor(e.target.value)}
                    disabled={!canEditBranding}
                    maxLength={7}
                    className="flex-1 rounded-xl border border-[#ddd3c2] px-3 py-2 font-mono text-sm text-[#14181f] outline-none focus:border-[#b88a44]"
                  />
                </div>
              </label>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <label className="flex flex-col gap-1.5 text-xs font-medium text-[#3b424f]">
                {labels.taglineLabel}
                <input
                  type="text"
                  value={tagline}
                  onChange={(e) => setTagline(e.target.value)}
                  disabled={!canEditBranding}
                  maxLength={160}
                  placeholder={labels.taglinePlaceholder}
                  className="rounded-xl border border-[#ddd3c2] px-3 py-2 text-sm text-[#14181f] outline-none focus:border-[#b88a44]"
                />
              </label>

              <label className="flex flex-col gap-1.5 text-xs font-medium text-[#3b424f]">
                {labels.supportEmailLabel}
                <input
                  type="email"
                  value={supportEmail}
                  onChange={(e) => setSupportEmail(e.target.value)}
                  disabled={!canEditBranding}
                  placeholder={labels.supportEmailPlaceholder}
                  className="rounded-xl border border-[#ddd3c2] px-3 py-2 text-sm text-[#14181f] outline-none focus:border-[#b88a44]"
                />
              </label>
            </div>

            <label className="flex flex-col gap-1.5 text-xs font-medium text-[#3b424f]">
              {labels.customDomainLabel}
              <input
                type="text"
                value={customDomain}
                onChange={(e) => setCustomDomain(e.target.value)}
                disabled={!canEditBranding || !sub.whiteLabelEnabled}
                placeholder={labels.customDomainPlaceholder}
                className="rounded-xl border border-[#ddd3c2] px-3 py-2 font-mono text-sm text-[#14181f] outline-none focus:border-[#b88a44] disabled:bg-[#f6f3ed]"
              />
            </label>

            <label className="flex items-center gap-2.5 text-sm text-[#3b424f]">
              <input
                type="checkbox"
                checked={hideQuantisBranding}
                onChange={(e) => setHideQuantisBranding(e.target.checked)}
                disabled={!canEditBranding || !sub.whiteLabelEnabled}
                className="h-4 w-4 rounded border-[#ddd3c2] accent-[#14181f]"
              />
              <span>{labels.hideBrandingLabel}</span>
            </label>

            <button
              type="submit"
              disabled={!canEditBranding || savingBranding}
              className="rounded-xl bg-[#14181f] px-4 py-2 text-xs font-medium text-white transition hover:bg-[#232a36] disabled:opacity-50"
            >
              {savingBranding
                ? labels.savingBrandingButton
                : labels.saveBrandingButton}
            </button>
          </form>

          {/* Aperçu visuel marque blanche */}
          <div className="space-y-2 rounded-2xl border border-[#e7dfd1] bg-[#faf7f2] p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-[#5a6270]">
              {labels.previewTitle}
            </p>
            <div
              className="space-y-3 rounded-xl p-5 text-white shadow-sm"
              style={{ backgroundColor: primaryColor }}
            >
              {customDomain ? (
                <p className="font-mono text-[11px] opacity-80">
                  https://{customDomain}
                </p>
              ) : null}
              <p className="text-base font-semibold">
                {overview.establishmentName}
              </p>
              <p className="text-xs opacity-85">
                {tagline || labels.taglinePlaceholder}
              </p>
              <span
                className="inline-block rounded-lg px-3 py-1 text-xs font-semibold text-[#14181f]"
                style={{ backgroundColor: accentColor }}
              >
                {hideQuantisBranding && sub.whiteLabelEnabled
                  ? labels.previewWhiteLabelClean
                  : labels.previewPoweredBy}
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* 3. API publique développeurs (v1) */}
      <section className="rounded-2xl border border-[#e7dfd1] bg-white p-6 shadow-sm">
        <div className="mb-5 flex flex-wrap items-start justify-between gap-4 border-b border-[#efe8dc] pb-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-[#b88a44]" />
              <h2 className="text-lg font-semibold text-[#14181f]">
                {labels.apiSectionTitle}
              </h2>
            </div>
            <p className="text-sm text-[#5a6270]">{labels.apiSectionDesc}</p>
          </div>
          <span className="rounded-full bg-[#eef2f7] px-3 py-1 text-xs font-medium text-[#2c3c54]">
            {overview.activeApiKeysCount} / {sub.maxApiKeys}{' '}
            {labels.featureKeysSuffix}
          </span>
        </div>

        {!sub.publicApiEnabled ? (
          <div className="mb-6 flex items-center gap-2.5 rounded-xl border border-[#eadcc4] bg-[#fbf7ee] px-4 py-3 text-xs text-[#8b6429]">
            <ShieldAlert className="h-4 w-4 shrink-0" />
            <span>{labels.apiLockedNotice}</span>
          </div>
        ) : null}

        {!canManageApiKeys ? (
          <div className="mb-6 rounded-xl border border-[#e7dfd1] bg-[#faf7f2] px-4 py-3 text-xs text-[#5a6270]">
            {labels.apiManagerReadOnlyNotice}
          </div>
        ) : null}

        {revealedSecret ? (
          <div className="mb-6 space-y-3 rounded-2xl border border-[#b9e1d2] bg-[#edf8f4] p-4">
            <div className="space-y-1">
              <p className="text-sm font-semibold text-[#176b54]">
                {labels.oneTimeSecretTitle}
              </p>
              <p className="text-xs text-[#255f4d]">
                {labels.oneTimeSecretWarning}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <code className="flex-1 break-all rounded-xl border border-[#b9e1d2] bg-white px-3 py-2 font-mono text-xs text-[#14181f]">
                {revealedSecret}
              </code>
              <button
                type="button"
                onClick={handleCopySecret}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#176b54] px-3 py-2 text-xs font-medium text-white hover:bg-[#125442]"
              >
                <Copy className="h-3.5 w-3.5" />
                {copiedSecret
                  ? labels.copiedSecretButton
                  : labels.copySecretButton}
              </button>
              <button
                type="button"
                onClick={() => setRevealedSecret(null)}
                className="rounded-xl border border-[#b9e1d2] bg-white px-3 py-2 text-xs font-medium text-[#176b54]"
              >
                {labels.dismissSecretButton}
              </button>
            </div>
          </div>
        ) : null}

        {canManageApiKeys && sub.publicApiEnabled ? (
          <form
            onSubmit={handleCreateApiKey}
            className="mb-6 grid gap-4 rounded-2xl border border-[#efe8dc] bg-[#faf7f2] p-4 md:grid-cols-3"
          >
            <label className="flex flex-col gap-1.5 text-xs font-medium text-[#3b424f]">
              {labels.apiKeyNameLabel}
              <input
                type="text"
                required
                minLength={2}
                maxLength={80}
                value={keyName}
                onChange={(e) => setKeyName(e.target.value)}
                placeholder={labels.apiKeyNamePlaceholder}
                className="rounded-xl border border-[#ddd3c2] bg-white px-3 py-2 text-sm text-[#14181f] outline-none focus:border-[#b88a44]"
              />
            </label>

            <div className="flex flex-col gap-1.5 text-xs font-medium text-[#3b424f]">
              <span>{labels.apiScopesLabel}</span>
              <div className="space-y-1.5 rounded-xl border border-[#ddd3c2] bg-white p-2.5">
                {API_KEY_SCOPES.map((scope) => (
                  <label
                    key={scope}
                    className="flex items-center gap-2 text-xs font-normal text-[#3b424f]"
                  >
                    <input
                      type="checkbox"
                      checked={selectedScopes.includes(scope)}
                      onChange={() => toggleScope(scope)}
                      className="h-3.5 w-3.5 accent-[#14181f]"
                    />
                    <span className="font-mono text-[11px] font-semibold text-[#14181f]">
                      {scope}
                    </span>
                    <span className="text-[#5a6270]">
                      — {labels.scopeLabels[scope]}
                    </span>
                  </label>
                ))}
              </div>
            </div>

            <div className="flex flex-col justify-between gap-3">
              <label className="flex flex-col gap-1.5 text-xs font-medium text-[#3b424f]">
                {labels.apiExpiryLabel}
                <select
                  value={expiryOption}
                  onChange={(e) =>
                    setExpiryOption(
                      e.target.value as 'never' | '30' | '90' | '365'
                    )
                  }
                  className="rounded-xl border border-[#ddd3c2] bg-white px-3 py-2 text-sm text-[#14181f] outline-none focus:border-[#b88a44]"
                >
                  <option value="never">{labels.apiExpiryOptions.never}</option>
                  <option value="30">{labels.apiExpiryOptions.d30}</option>
                  <option value="90">{labels.apiExpiryOptions.d90}</option>
                  <option value="365">{labels.apiExpiryOptions.d365}</option>
                </select>
              </label>

              <button
                type="submit"
                disabled={creatingKey || keyName.trim().length < 2}
                className="rounded-xl bg-[#14181f] px-4 py-2 text-xs font-medium text-white transition hover:bg-[#232a36] disabled:opacity-50"
              >
                {creatingKey
                  ? labels.creatingApiKeyButton
                  : labels.createApiKeyButton}
              </button>
            </div>
          </form>
        ) : null}

        {/* Liste des clés */}
        <div className="space-y-3">
          <h3 className="text-sm font-semibold text-[#14181f]">
            {labels.apiKeysListTitle}
          </h3>
          {overview.apiKeys.length === 0 ? (
            <p className="rounded-xl border border-[#efe8dc] bg-[#faf7f2] px-4 py-3 text-sm text-[#5a6270]">
              {labels.apiKeysEmpty}
            </p>
          ) : (
            <div className="divide-y divide-[#efe8dc] rounded-2xl border border-[#e7dfd1]">
              {overview.apiKeys.map((apiKey) => (
                <div
                  key={apiKey.id}
                  className="flex flex-wrap items-center justify-between gap-4 p-4"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-[#14181f]">
                        {apiKey.name}
                      </span>
                      <code className="rounded-md bg-[#f4efe6] px-2 py-0.5 font-mono text-xs text-[#3b424f]">
                        {apiKey.keyPrefix}••••••••
                      </code>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                          apiKey.isActive
                            ? 'bg-[#e6f4ef] text-[#176b54]'
                            : 'bg-[#f4e4e4] text-[#8f2929]'
                        }`}
                      >
                        {apiKey.isActive
                          ? labels.keyStatusActive
                          : labels.keyStatusRevoked}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-xs text-[#5a6270]">
                      <span>
                        {labels.keyCreatedPrefix}{' '}
                        {formatDateFr(apiKey.createdAt)}
                      </span>
                      <span>
                        {labels.keyLastUsedPrefix}{' '}
                        {apiKey.lastUsedAt
                          ? formatDateFr(apiKey.lastUsedAt)
                          : labels.keyNeverUsed}
                      </span>
                      {apiKey.expiresAt ? (
                        <span>
                          {labels.keyExpiresPrefix}{' '}
                          {formatDateFr(apiKey.expiresAt)}
                        </span>
                      ) : null}
                      <span className="font-mono text-[11px] text-[#3b424f]">
                        {apiKey.scopes.join(', ')}
                      </span>
                    </div>
                  </div>

                  {canManageApiKeys && apiKey.isActive ? (
                    <button
                      type="button"
                      disabled={revokingKeyId === apiKey.id}
                      onClick={() => handleRevokeApiKey(apiKey.id)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[#e7b4b4] bg-[#fdf2f2] px-3 py-1.5 text-xs font-medium text-[#8f2929] transition hover:bg-[#fae2e2] disabled:opacity-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      {revokingKeyId === apiKey.id
                        ? labels.revokingKeyButton
                        : labels.revokeKeyButton}
                    </button>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Exemples curl */}
        <div className="mt-6 space-y-3 rounded-2xl border border-[#e7dfd1] bg-[#14181f] p-5 text-[#f4efe6]">
          <p className="text-sm font-semibold text-[#d9b26f]">
            {labels.curlDocsTitle}
          </p>
          <p className="text-xs text-[#c7cdd6]">{labels.curlDocsSubtitle}</p>
          <div className="space-y-2 text-xs">
            <p className="text-[#d9b26f]">{labels.curlEndpointProfileLabel}</p>
            <pre className="overflow-x-auto rounded-xl bg-[#0e1116] p-3 font-mono text-[11px] text-[#e6f4ef]">
              <code>{`curl -H "Authorization: Bearer qa_live_VOTRE_CLE" /api/v1/establishment`}</code>
            </pre>
            <p className="pt-1 text-[#d9b26f]">
              {labels.curlEndpointCatalogLabel}
            </p>
            <pre className="overflow-x-auto rounded-xl bg-[#0e1116] p-3 font-mono text-[11px] text-[#e6f4ef]">
              <code>{`curl -H "Authorization: Bearer qa_live_VOTRE_CLE" /api/v1/catalog`}</code>
            </pre>
          </div>
        </div>
      </section>
    </div>
  );
}

