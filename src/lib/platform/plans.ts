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

export const SAAS_PLANS: Record<SubscriptionPlan, SaaSPlanDefinition> = {
  essentiel: {
    id: 'essentiel',
    monthlyPriceMinor: 29000,
    annualPriceMinor: 290000,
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
    monthlyPriceMinor: 59000,
    annualPriceMinor: 590000,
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
    monthlyPriceMinor: 119000,
    annualPriceMinor: 1190000,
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
    monthlyPriceMinor: 249000,
    annualPriceMinor: 2490000,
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
