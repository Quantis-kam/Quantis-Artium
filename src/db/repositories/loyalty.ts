import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { withEstablishmentContext } from '@/db/context';
import {
  auditLogs,
  loyaltyAccounts,
  loyaltyTransactions,
  orders,
  reservations,
  users,
} from '@/db/schema';
import type { LoyaltyTier, LoyaltyTxType } from '@/db/schema/enums';
import { AppError } from '@/lib/errors';
import type {
  CreateLoyaltyAccountInput,
  CreateLoyaltyTransactionInput,
} from '@/lib/growth/schemas';

export interface LoyaltyAccountView {
  id: string;
  establishmentId: string;
  customerUserId: string | null;
  customerPhone: string;
  customerName: string;
  pointsBalance: number;
  lifetimePoints: number;
  tier: LoyaltyTier;
  visitsCount: number;
  lastActivityAt: Date | null;
  createdAt: Date;
}

export interface LoyaltyTransactionView {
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
  createdAt: Date;
}

export interface LoyaltySummaryCounts {
  accountsCount: number;
  totalActivePoints: number;
  vipGoldPlusCount: number;
}

export function computeLoyaltyTier(lifetimePoints: number): LoyaltyTier {
  if (lifetimePoints >= 4000) return 'platine';
  if (lifetimePoints >= 1500) return 'or';
  if (lifetimePoints >= 500) return 'argent';
  return 'bronze';
}

function normalizePhone(phone: string): string {
  return phone.trim().replace(/\s+/g, ' ');
}

function getPgErrorCode(error: unknown): string | undefined {
  if (!error || typeof error !== 'object') {
    return undefined;
  }
  const record = error as { code?: unknown; cause?: { code?: unknown } };
  if (typeof record.code === 'string') {
    return record.code;
  }
  if (record.cause && typeof record.cause.code === 'string') {
    return record.cause.code;
  }
  return undefined;
}

export async function countEstablishmentLoyaltySummary(
  establishmentId: string
): Promise<LoyaltySummaryCounts> {
  return withEstablishmentContext(establishmentId, async (tx) => {
    const rows = await tx
      .select({
        pointsBalance: loyaltyAccounts.pointsBalance,
        tier: loyaltyAccounts.tier,
      })
      .from(loyaltyAccounts)
      .where(eq(loyaltyAccounts.establishmentId, establishmentId));

    let totalActivePoints = 0;
    let vipGoldPlusCount = 0;
    for (const row of rows) {
      totalActivePoints += row.pointsBalance;
      if (row.tier === 'or' || row.tier === 'platine') {
        vipGoldPlusCount += 1;
      }
    }

    return {
      accountsCount: rows.length,
      totalActivePoints,
      vipGoldPlusCount,
    };
  });
}

export async function listEstablishmentLoyalty(
  establishmentId: string,
  searchQuery?: string
): Promise<{
  accounts: LoyaltyAccountView[];
  recentTransactions: LoyaltyTransactionView[];
  summary: LoyaltySummaryCounts;
}> {
  return withEstablishmentContext(establishmentId, async (tx) => {
    const [accountRows, txRows] = await Promise.all([
      tx
        .select()
        .from(loyaltyAccounts)
        .where(eq(loyaltyAccounts.establishmentId, establishmentId))
        .orderBy(
          desc(loyaltyAccounts.lifetimePoints),
          desc(loyaltyAccounts.createdAt)
        ),
      tx
        .select({
          transaction: loyaltyTransactions,
          customerName: loyaltyAccounts.customerName,
          customerPhone: loyaltyAccounts.customerPhone,
          actorName: users.fullName,
        })
        .from(loyaltyTransactions)
        .innerJoin(
          loyaltyAccounts,
          and(
            eq(loyaltyAccounts.id, loyaltyTransactions.accountId),
            eq(
              loyaltyAccounts.establishmentId,
              loyaltyTransactions.establishmentId
            )
          )
        )
        .leftJoin(users, eq(users.id, loyaltyTransactions.actorUserId))
        .where(eq(loyaltyTransactions.establishmentId, establishmentId))
        .orderBy(desc(loyaltyTransactions.createdAt))
        .limit(30),
    ]);

    let totalActivePoints = 0;
    let vipGoldPlusCount = 0;
    for (const acc of accountRows) {
      totalActivePoints += acc.pointsBalance;
      if (acc.tier === 'or' || acc.tier === 'platine') {
        vipGoldPlusCount += 1;
      }
    }

    const q = searchQuery?.trim().toLowerCase() ?? '';
    const filteredAccounts = q
      ? accountRows.filter(
          (a) =>
            a.customerName.toLowerCase().includes(q) ||
            a.customerPhone.toLowerCase().includes(q)
        )
      : accountRows;

    const recentTransactions: LoyaltyTransactionView[] = txRows.map(
      ({ transaction, customerName, customerPhone, actorName }) => ({
        ...transaction,
        customerName,
        customerPhone,
        actorName: actorName ?? null,
      })
    );

    return {
      accounts: filteredAccounts,
      recentTransactions,
      summary: {
        accountsCount: accountRows.length,
        totalActivePoints,
        vipGoldPlusCount,
      },
    };
  });
}

export async function createLoyaltyAccount(
  establishmentId: string,
  actorUserId: string,
  input: CreateLoyaltyAccountInput
): Promise<LoyaltyAccountView> {
  const cleanPhone = normalizePhone(input.customerPhone);
  const initialPoints = input.initialPoints ?? 0;
  const initialTier = computeLoyaltyTier(initialPoints);

  try {
    return await withEstablishmentContext(
      establishmentId,
      async (tx) => {
        const [created] = await tx
          .insert(loyaltyAccounts)
          .values({
            establishmentId,
            customerPhone: cleanPhone,
            customerName: input.customerName,
            pointsBalance: initialPoints,
            lifetimePoints: initialPoints,
            tier: initialTier,
            visitsCount: initialPoints > 0 ? 1 : 0,
            lastActivityAt: initialPoints > 0 ? new Date() : null,
          })
          .returning();

        if (!created) {
          throw new AppError(
            500,
            'INTERNAL_ERROR',
            'Impossible de créer le compte fidélité.'
          );
        }

        if (initialPoints > 0) {
          await tx.insert(loyaltyTransactions).values({
            establishmentId,
            accountId: created.id,
            actorUserId,
            txType: 'bonus',
            pointsDelta: initialPoints,
            balanceAfter: initialPoints,
            reason: input.initialReason?.trim() || 'Bonus de bienvenue',
          });
        }

        await tx.insert(auditLogs).values({
          establishmentId,
          actorUserId,
          action: 'loyalty_account.created',
          targetType: 'loyalty_account',
          targetId: created.id,
          metadataJson: { tier: created.tier, initialPoints },
        });

        return created;
      },
      { userId: actorUserId }
    );
  } catch (error) {
    if (getPgErrorCode(error) === '23505') {
      throw new AppError(
        409,
        'CONFLICT',
        'Un compte fidélité existe déjà pour ce numéro de téléphone.'
      );
    }
    throw error;
  }
}

export async function recordLoyaltyTransaction(
  establishmentId: string,
  actorUserId: string,
  accountId: string,
  input: CreateLoyaltyTransactionInput
): Promise<{
  account: LoyaltyAccountView;
  transaction: LoyaltyTransactionView;
}> {
  return withEstablishmentContext(
    establishmentId,
    async (tx) => {
      // Verrou pessimiste empêchant la double dépense concurrente des points
      await tx.execute(
        sql`SELECT id FROM public.loyalty_accounts WHERE id = ${accountId} AND establishment_id = ${establishmentId} FOR UPDATE`
      );

      const accountRows = await tx
        .select()
        .from(loyaltyAccounts)
        .where(
          and(
            eq(loyaltyAccounts.id, accountId),
            eq(loyaltyAccounts.establishmentId, establishmentId)
          )
        )
        .limit(1);

      const account = accountRows[0];
      if (!account) {
        throw new AppError(404, 'NOT_FOUND', 'Compte fidélité introuvable.');
      }

      if (input.orderId) {
        const ord = await tx
          .select({ id: orders.id })
          .from(orders)
          .where(
            and(
              eq(orders.id, input.orderId),
              eq(orders.establishmentId, establishmentId)
            )
          )
          .limit(1);
        if (ord.length === 0) {
          throw new AppError(
            404,
            'NOT_FOUND',
            'Commande introuvable dans cet établissement.'
          );
        }
      }

      if (input.reservationId) {
        const rsv = await tx
          .select({ id: reservations.id })
          .from(reservations)
          .where(
            and(
              eq(reservations.id, input.reservationId),
              eq(reservations.establishmentId, establishmentId)
            )
          )
          .limit(1);
        if (rsv.length === 0) {
          throw new AppError(
            404,
            'NOT_FOUND',
            'Réservation introuvable dans cet établissement.'
          );
        }
      }

      let pointsDelta: number;
      if (input.txType === 'earn' || input.txType === 'bonus') {
        pointsDelta = Math.abs(input.points);
      } else if (input.txType === 'redeem') {
        pointsDelta = -Math.abs(input.points);
      } else {
        pointsDelta = input.points;
      }

      const nextBalance = account.pointsBalance + pointsDelta;
      if (nextBalance < 0) {
        throw new AppError(
          409,
          'CONFLICT',
          'Solde de points insuffisant pour appliquer cet échange.'
        );
      }

      const nextLifetime =
        pointsDelta > 0
          ? account.lifetimePoints + pointsDelta
          : account.lifetimePoints;
      const nextTier = computeLoyaltyTier(nextLifetime);
      const shouldIncrementVisit =
        input.incrementVisit ?? input.txType === 'earn';
      const now = new Date();

      const [updatedAccount] = await tx
        .update(loyaltyAccounts)
        .set({
          pointsBalance: nextBalance,
          lifetimePoints: nextLifetime,
          tier: nextTier,
          visitsCount: shouldIncrementVisit
            ? account.visitsCount + 1
            : account.visitsCount,
          lastActivityAt: now,
          updatedAt: now,
        })
        .where(
          and(
            eq(loyaltyAccounts.id, accountId),
            eq(loyaltyAccounts.establishmentId, establishmentId)
          )
        )
        .returning();

      const [createdTx] = await tx
        .insert(loyaltyTransactions)
        .values({
          establishmentId,
          accountId,
          orderId: input.orderId ?? null,
          reservationId: input.reservationId ?? null,
          actorUserId,
          txType: input.txType,
          pointsDelta,
          balanceAfter: nextBalance,
          reason: input.reason,
        })
        .returning();

      if (!updatedAccount || !createdTx) {
        throw new AppError(
          500,
          'INTERNAL_ERROR',
          'Impossible d’enregistrer l’opération fidélité.'
        );
      }

      await tx.insert(auditLogs).values({
        establishmentId,
        actorUserId,
        action: 'loyalty.transaction_recorded',
        targetType: 'loyalty_account',
        targetId: accountId,
        metadataJson: {
          txType: input.txType,
          pointsDelta,
          balanceAfter: nextBalance,
          tier: nextTier,
        },
      });

      const actorRows = await tx
        .select({ fullName: users.fullName })
        .from(users)
        .where(inArray(users.id, [actorUserId]))
        .limit(1);

      return {
        account: updatedAccount,
        transaction: {
          ...createdTx,
          customerName: updatedAccount.customerName,
          customerPhone: updatedAccount.customerPhone,
          actorName: actorRows[0]?.fullName ?? null,
        },
      };
    },
    { userId: actorUserId }
  );
}

