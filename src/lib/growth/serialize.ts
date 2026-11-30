import type {
  LoyaltyAccountView,
  LoyaltyTransactionView,
} from '@/db/repositories/loyalty';
import type { LoyaltyTier, LoyaltyTxType } from '@/db/schema/enums';

export interface SerializedLoyaltyAccount {
  id: string;
  establishmentId: string;
  customerUserId: string | null;
  customerPhone: string;
  customerName: string;
  pointsBalance: number;
  lifetimePoints: number;
  tier: LoyaltyTier;
  visitsCount: number;
  lastActivityAt: string | null;
  createdAt: string;
}

export interface SerializedLoyaltyTransaction {
  id: string;
  establishmentId: string;
  accountId: string;
  customerName: string;
  customerPhone: string;
  orderId: string | null;
  reservationId: string | null;
  actorUserId: string | null;
  actorName: string | null;
  txType: LoyaltyTxType;
  pointsDelta: number;
  balanceAfter: number;
  reason: string;
  createdAt: string;
}

export function serializeLoyaltyAccount(
  acc: LoyaltyAccountView
): SerializedLoyaltyAccount {
  return {
    ...acc,
    lastActivityAt: acc.lastActivityAt
      ? acc.lastActivityAt.toISOString()
      : null,
    createdAt: acc.createdAt.toISOString(),
  };
}

export function serializeLoyaltyTransaction(
  tx: LoyaltyTransactionView
): SerializedLoyaltyTransaction {
  return {
    ...tx,
    createdAt: tx.createdAt.toISOString(),
  };
}

