import type { PaymentProvider } from '@/db/schema/enums';

export const ONLINE_PLATFORM_FEE_BPS = 200; // 2,00 % sur paiements agrégateur

export function computePlatformFeeMinor(
  amountMinor: number,
  provider: PaymentProvider
): number {
  if (amountMinor <= 0 || provider === 'cash_on_site') {
    return 0;
  }
  return Math.round((amountMinor * ONLINE_PLATFORM_FEE_BPS) / 10_000);
}

