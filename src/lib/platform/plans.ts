import type {
  CurrencyCode,
  SubscriptionBillingCycle,
  SubscriptionPlan,
} from '@/db/schema/enums';

export interface SaaSPlanDefinition {
  id: SubscriptionPlan;
  monthlyPriceMinor: number;
  annualPriceMinor: number;
  currency: CurrencyCode;
  whiteLabelEnabled: boolean;
  publicApiEnabled: boolean;
  multiEstablishmentEnabled: boolean;
  maxEstablishments: number;
  maxApiKeys: number;
  tourLimit: number | null;
  space3dLimit: number | null;
}

export const SAAS_PLAN_ORDER: readonly SubscriptionPlan[] = [
  'essentiel',
  'pro',
  'premium_3d',
  'groupe',
] as const;

export type PublicOfferId = 'monthly' | 'quarterly' | 'annual' | 'lifetime';

export interface PublicPricingOffer {
  id: PublicOfferId;
  priceMinor: number;
  currency: CurrencyCode;
  highlighted: boolean;
}

export const PUBLIC_PRICING_OFFERS: readonly PublicPricingOffer[] = [
  {
    id: 'monthly',
    priceMinor: 29900,
    currency: 'XOF',
    highlighted: false,
  },
  {
    id: 'quarterly',
    priceMinor: 84900,
    currency: 'XOF',
    highlighted: false,
  },
  {
    id: 'annual',
    priceMinor: 299999,
    currency: 'XOF',
    highlighted: true,
  },
  {
    id: 'lifetime',
    priceMinor: 499999,
    currency: 'XOF',
    highlighted: false,
  },
] as const;

export const SAAS_PLANS: Record<SubscriptionPlan, SaaSPlanDefinition> = {
  essentiel: {
    id: 'essentiel',
    monthlyPriceMinor: 25000,
    annualPriceMinor: 250000,
    currency: 'XOF',
    whiteLabelEnabled: false,
    publicApiEnabled: false,
    multiEstablishmentEnabled: false,
    maxEstablishments: 1,
    maxApiKeys: 0,
    tourLimit: 1,
    space3dLimit: 0,
  },
  pro: {
    id: 'pro',
    monthlyPriceMinor: 29900,
    annualPriceMinor: 299999,
    currency: 'XOF',
    whiteLabelEnabled: false,
    publicApiEnabled: false,
    multiEstablishmentEnabled: false,
    maxEstablishments: 1,
    maxApiKeys: 0,
    tourLimit: 5,
    space3dLimit: 0,
  },
  premium_3d: {
    id: 'premium_3d',
    monthlyPriceMinor: 29900,
    annualPriceMinor: 299999,
    currency: 'XOF',
    whiteLabelEnabled: true,
    publicApiEnabled: true,
    multiEstablishmentEnabled: false,
    maxEstablishments: 1,
    maxApiKeys: 5,
    tourLimit: null,
    space3dLimit: 10,
  },
  groupe: {
    id: 'groupe',
    monthlyPriceMinor: 49900,
    annualPriceMinor: 499999,
    currency: 'XOF',
    whiteLabelEnabled: true,
    publicApiEnabled: true,
    multiEstablishmentEnabled: true,
    maxEstablishments: 25,
    maxApiKeys: 25,
    tourLimit: null,
    space3dLimit: null,
  },
};

export function getPlanEntitlements(
  plan: SubscriptionPlan
): SaaSPlanDefinition {
  return SAAS_PLANS[plan];
}

export function computePlanChargeMinor(
  plan: SubscriptionPlan,
  billingCycle: SubscriptionBillingCycle
): number {
  const def = getPlanEntitlements(plan);
  return billingCycle === 'annual'
    ? def.annualPriceMinor
    : def.monthlyPriceMinor;
}
