import type { ApiKeyView, PlatformOverviewView, SubscriptionView } from '@/db/repositories/platform';
import type {
  CurrencyCode,
  SubscriptionBillingCycle,
  SubscriptionPlan,
  SubscriptionStatus,
} from '@/db/schema/enums';
import type { EstablishmentBranding } from '@/db/schema/establishments';

export interface SerializedApiKey {
  id: string;
  establishmentId: string;
  createdByUserId: string | null;
  name: string;
  keyPrefix: string;
  scopes: string[];
  isActive: boolean;
  lastUsedAt: string | null;
  expiresAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}

export interface SerializedSubscription {
  id: string;
  establishmentId: string;
  plan: SubscriptionPlan;
  billingCycle: SubscriptionBillingCycle;
  status: SubscriptionStatus;
  monthlyPriceMinor: number;
  annualPriceMinor: number;
  effectivePeriodPriceMinor: number;
  currency: CurrencyCode;
  billingEmail: string | null;
  whiteLabelEnabled: boolean;
  publicApiEnabled: boolean;
  maxApiKeys: number;
  currentPeriodStart: string;
  currentPeriodEnd: string;
  cancelAtPeriodEnd: boolean;
}

export interface SerializedPlatformOverview {
  establishmentId: string;
  establishmentSlug: string;
  establishmentName: string;
  branding: Required<
    Pick<EstablishmentBranding, 'primaryColor' | 'accentColor' | 'tagline' | 'hideQuantisBranding'>
  > & {
    customDomain: string | null;
    supportEmail: string | null;
  };
  subscription: SerializedSubscription;
  apiKeys: SerializedApiKey[];
  activeApiKeysCount: number;
}

export function serializeApiKey(key: ApiKeyView): SerializedApiKey {
  return {
    id: key.id,
    establishmentId: key.establishmentId,
    createdByUserId: key.createdByUserId,
    name: key.name,
    keyPrefix: key.keyPrefix,
    scopes: [...key.scopesJson],
    isActive: key.isActive,
    lastUsedAt: key.lastUsedAt ? key.lastUsedAt.toISOString() : null,
    expiresAt: key.expiresAt ? key.expiresAt.toISOString() : null,
    revokedAt: key.revokedAt ? key.revokedAt.toISOString() : null,
    createdAt: key.createdAt.toISOString(),
  };
}

export function serializeSubscription(
  sub: SubscriptionView
): SerializedSubscription {
  return {
    id: sub.id,
    establishmentId: sub.establishmentId,
    plan: sub.plan,
    billingCycle: sub.billingCycle,
    status: sub.status,
    monthlyPriceMinor: sub.monthlyPriceMinor,
    annualPriceMinor: sub.annualPriceMinor,
    effectivePeriodPriceMinor: sub.effectivePeriodPriceMinor,
    currency: sub.currency,
    billingEmail: sub.billingEmail,
    whiteLabelEnabled: sub.whiteLabelEnabled,
    publicApiEnabled: sub.publicApiEnabled,
    maxApiKeys: sub.maxApiKeys,
    currentPeriodStart: sub.currentPeriodStart.toISOString(),
    currentPeriodEnd: sub.currentPeriodEnd.toISOString(),
    cancelAtPeriodEnd: sub.cancelAtPeriodEnd,
  };
}

export function serializePlatformOverview(
  overview: PlatformOverviewView
): SerializedPlatformOverview {
  return {
    establishmentId: overview.establishmentId,
    establishmentSlug: overview.establishmentSlug,
    establishmentName: overview.establishmentName,
    branding: overview.branding,
    subscription: serializeSubscription(overview.subscription),
    apiKeys: overview.apiKeys.map(serializeApiKey),
    activeApiKeysCount: overview.activeApiKeysCount,
  };
}

