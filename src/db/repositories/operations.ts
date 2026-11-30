import {
  and,
  asc,
  desc,
  eq,
  gt,
  gte,
  inArray,
  lt,
  lte,
  ne,
  sql,
} from 'drizzle-orm';
import { withEstablishmentContext } from '@/db/context';
import {
  auditLogs,
  cashRegisterSessions,
  establishmentMembers,
  inventoryItems,
  inventoryMovements,
  menuItems,
  orders,
  paymentTransactions,
  staffShifts,
  users,
} from '@/db/schema';
import type {
  CashSessionStatus,
  CurrencyCode,
  InventoryMovementType,
  InventoryUnit,
  MemberRole,
  ShiftStation,
  ShiftStatus,
} from '@/db/schema/enums';
import { AppError } from '@/lib/errors';
import type {
  CloseCashSessionInput,
  CreateInventoryItemInput,
  CreateInventoryMovementInput,
  CreateStaffShiftInput,
  OpenCashSessionInput,
  UpdateInventoryItemInput,
  UpdateStaffShiftInput,
} from '@/lib/operations/schemas';

export interface InventoryItemView {
  id: string;
  establishmentId: string;
  menuItemId: string | null;
  menuItemName: string | null;
  sku: string;
  name: string;
  category: string;
  unit: InventoryUnit;
  currentQty: number;
  reorderThreshold: number;
  isLowStock: boolean;
  unitCostMinor: number;
  currency: CurrencyCode;
  supplierName: string | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface InventoryMovementView {
  id: string;
  establishmentId: string;
  itemId: string;
  itemName: string;
  itemUnit: InventoryUnit;
  actorUserId: string | null;
  actorName: string | null;
  movementType: InventoryMovementType;
  deltaQty: number;
  balanceAfter: number;
  unitCostMinor: number | null;
  notes: string | null;
  createdAt: Date;
}

export interface CashRegisterSessionView {
  id: string;
  establishmentId: string;
  openedByUserId: string | null;
  openedByName: string | null;
  closedByUserId: string | null;
  closedByName: string | null;
  registerName: string;
  status: CashSessionStatus;
  openingFloatMinor: number;
  expectedCashMinor: number;
  countedCashMinor: number | null;
  varianceMinor: number;
  mobileAndCardMinor: number;
  currency: CurrencyCode;
  notes: string | null;
  openedAt: Date;
  closedAt: Date | null;
}

export interface CashLiveTotals {
  cashSalesMinor: number;
  mobileAndCardMinor: number;
  expectedCashMinor: number;
  ordersCount: number;
}

export interface StaffShiftView {
  id: string;
  establishmentId: string;
  staffUserId: string;
  staffName: string;
  staffEmail: string;
  staffRole: MemberRole;
  station: ShiftStation;
  roleLabel: string;
  startsAt: Date;
  endsAt: Date;
  status: ShiftStatus;
  notes: string | null;
  createdAt: Date;
}

export interface StaffMemberOption {
  userId: string;
  fullName: string;
  email: string;
  role: MemberRole;
}

export interface OperationsSummaryCounts {
  totalItemsCount: number;
  lowStockCount: number;
  openRegisterName: string | null;
  upcomingShiftsCount: number;
}

type DbTransaction = Parameters<Parameters<typeof withEstablishmentContext>[1]>[0];

function roundQty(value: number): number {
  return Math.round(value * 1000) / 1000;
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

async function assertMenuItemBelongsToEstablishment(
  tx: DbTransaction,
  establishmentId: string,
  menuItemId: string
): Promise<void> {
  const rows = await tx
    .select({ id: menuItems.id })
    .from(menuItems)
    .where(
      and(
        eq(menuItems.id, menuItemId),
        eq(menuItems.establishmentId, establishmentId)
      )
    )
    .limit(1);

  if (rows.length === 0) {
    throw new AppError(
      404,
      'NOT_FOUND',
      'Article du menu introuvable dans cet établissement.'
    );
  }
}

async function computeCashRegisterTotals(
  tx: DbTransaction,
  establishmentId: string,
  openedAt: Date,
  asOf: Date,
  openingFloatMinor: number
): Promise<CashLiveTotals> {
  const [paidTxs, activeOrders] = await Promise.all([
    tx
      .select({
        orderId: paymentTransactions.orderId,
        provider: paymentTransactions.provider,
        amountMinor: paymentTransactions.amountMinor,
      })
      .from(paymentTransactions)
      .where(
        and(
          eq(paymentTransactions.establishmentId, establishmentId),
          eq(paymentTransactions.status, 'succeeded'),
          gte(paymentTransactions.paidAt, openedAt),
          lte(paymentTransactions.paidAt, asOf)
        )
      ),
    tx
      .select({
        id: orders.id,
        totalMinor: orders.totalMinor,
      })
      .from(orders)
      .where(
        and(
          eq(orders.establishmentId, establishmentId),
          inArray(orders.status, ['confirmed', 'preparing', 'ready', 'served']),
          gte(orders.createdAt, openedAt),
          lte(orders.createdAt, asOf)
        )
      ),
  ]);

  let mobileAndCardMinor = 0;
  let cashTxMinor = 0;
  const nonCashOrderIds = new Set<string>();
  const cashTxOrderIds = new Set<string>();

  for (const ptx of paidTxs) {
    if (ptx.provider === 'cash_on_site') {
      cashTxMinor += ptx.amountMinor;
      if (ptx.orderId) cashTxOrderIds.add(ptx.orderId);
    } else {
      mobileAndCardMinor += ptx.amountMinor;
      if (ptx.orderId) nonCashOrderIds.add(ptx.orderId);
    }
  }

  let cashOrderFallbackMinor = 0;
  for (const order of activeOrders) {
    if (!nonCashOrderIds.has(order.id) && !cashTxOrderIds.has(order.id)) {
      cashOrderFallbackMinor += order.totalMinor;
    }
  }

  const cashSalesMinor = cashTxMinor + cashOrderFallbackMinor;
  return {
    cashSalesMinor,
    mobileAndCardMinor,
    expectedCashMinor: openingFloatMinor + cashSalesMinor,
    ordersCount: activeOrders.length,
  };
}

export async function countEstablishmentOperationsSummary(
  establishmentId: string
): Promise<OperationsSummaryCounts> {
  return withEstablishmentContext(establishmentId, async (tx) => {
    const now = new Date();
    const [items, openCash, upcomingShifts] = await Promise.all([
      tx
        .select({
          currentQty: inventoryItems.currentQty,
          reorderThreshold: inventoryItems.reorderThreshold,
          isActive: inventoryItems.isActive,
        })
        .from(inventoryItems)
        .where(eq(inventoryItems.establishmentId, establishmentId)),
      tx
        .select({ registerName: cashRegisterSessions.registerName })
        .from(cashRegisterSessions)
        .where(
          and(
            eq(cashRegisterSessions.establishmentId, establishmentId),
            eq(cashRegisterSessions.status, 'open')
          )
        )
        .limit(1),
      tx
        .select({ id: staffShifts.id })
        .from(staffShifts)
        .where(
          and(
            eq(staffShifts.establishmentId, establishmentId),
            gt(staffShifts.endsAt, now),
            ne(staffShifts.status, 'absent')
          )
        ),
    ]);

    const activeItems = items.filter((item) => item.isActive);
    const lowStockCount = activeItems.filter(
      (item) => item.currentQty <= item.reorderThreshold
    ).length;

    return {
      totalItemsCount: items.length,
      lowStockCount,
      openRegisterName: openCash[0]?.registerName ?? null,
      upcomingShiftsCount: upcomingShifts.length,
    };
  });
}

export async function listEstablishmentInventory(
  establishmentId: string
): Promise<{
  items: InventoryItemView[];
  recentMovements: InventoryMovementView[];
  lowStockCount: number;
}> {
  return withEstablishmentContext(establishmentId, async (tx) => {
    const [itemRows, movementRows] = await Promise.all([
      tx
        .select({
          item: inventoryItems,
          menuItemName: menuItems.name,
        })
        .from(inventoryItems)
        .leftJoin(
          menuItems,
          and(
            eq(menuItems.id, inventoryItems.menuItemId),
            eq(menuItems.establishmentId, inventoryItems.establishmentId)
          )
        )
        .where(eq(inventoryItems.establishmentId, establishmentId))
        .orderBy(asc(inventoryItems.name)),
      tx
        .select({
          movement: inventoryMovements,
          itemName: inventoryItems.name,
          itemUnit: inventoryItems.unit,
          actorName: users.fullName,
        })
        .from(inventoryMovements)
        .innerJoin(
          inventoryItems,
          and(
            eq(inventoryItems.id, inventoryMovements.itemId),
            eq(inventoryItems.establishmentId, inventoryMovements.establishmentId)
          )
        )
        .leftJoin(users, eq(users.id, inventoryMovements.actorUserId))
        .where(eq(inventoryMovements.establishmentId, establishmentId))
        .orderBy(desc(inventoryMovements.createdAt))
        .limit(30),
    ]);

    const items: InventoryItemView[] = itemRows.map(({ item, menuItemName }) => ({
      ...item,
      menuItemName: menuItemName ?? null,
      isLowStock: item.isActive && item.currentQty <= item.reorderThreshold,
    }));

    const recentMovements: InventoryMovementView[] = movementRows.map(
      ({ movement, itemName, itemUnit, actorName }) => ({
        ...movement,
        itemName,
        itemUnit,
        actorName: actorName ?? null,
      })
    );

    return {
      items,
      recentMovements,
      lowStockCount: items.filter((i) => i.isLowStock).length,
    };
  });
}

export async function createInventoryItem(
  establishmentId: string,
  actorUserId: string,
  input: CreateInventoryItemInput
): Promise<InventoryItemView> {
  try {
    return await withEstablishmentContext(
      establishmentId,
      async (tx) => {
        if (input.menuItemId) {
          await assertMenuItemBelongsToEstablishment(
            tx,
            establishmentId,
            input.menuItemId
          );
        }

        const initialQty = roundQty(input.currentQty);
        const [created] = await tx
          .insert(inventoryItems)
          .values({
            establishmentId,
            menuItemId: input.menuItemId ?? null,
            sku: input.sku,
            name: input.name,
            category: input.category,
            unit: input.unit,
            currentQty: initialQty,
            reorderThreshold: roundQty(input.reorderThreshold),
            unitCostMinor: input.unitCostMinor,
            currency: input.currency,
            supplierName: input.supplierName ?? null,
            isActive: true,
          })
          .returning();

        if (!created) {
          throw new AppError(
            500,
            'INTERNAL_ERROR',
            'Impossible de créer l’article de stock.'
          );
        }

        if (initialQty > 0) {
          await tx.insert(inventoryMovements).values({
            establishmentId,
            itemId: created.id,
            actorUserId,
            movementType: 'restock',
            deltaQty: initialQty,
            balanceAfter: initialQty,
            unitCostMinor: created.unitCostMinor,
            notes: 'Stock initial',
          });
        }

        await tx.insert(auditLogs).values({
          establishmentId,
          actorUserId,
          action: 'inventory_item.created',
          targetType: 'inventory_item',
          targetId: created.id,
          metadataJson: { sku: created.sku, initialQty },
        });

        let menuItemName: string | null = null;
        if (created.menuItemId) {
          const [m] = await tx
            .select({ name: menuItems.name })
            .from(menuItems)
            .where(eq(menuItems.id, created.menuItemId))
            .limit(1);
          menuItemName = m?.name ?? null;
        }

        return {
          ...created,
          menuItemName,
          isLowStock: created.isActive && created.currentQty <= created.reorderThreshold,
        };
      },
      { userId: actorUserId }
    );
  } catch (error) {
    if (getPgErrorCode(error) === '23505') {
      throw new AppError(
        409,
        'CONFLICT',
        'Ce code SKU existe déjà dans votre inventaire.'
      );
    }
    throw error;
  }
}

export async function updateInventoryItem(
  establishmentId: string,
  actorUserId: string,
  itemId: string,
  input: UpdateInventoryItemInput
): Promise<InventoryItemView> {
  try {
    return await withEstablishmentContext(
      establishmentId,
      async (tx) => {
        const existingRows = await tx
          .select()
          .from(inventoryItems)
          .where(
            and(
              eq(inventoryItems.id, itemId),
              eq(inventoryItems.establishmentId, establishmentId)
            )
          )
          .limit(1);

        const existing = existingRows[0];
        if (!existing) {
          throw new AppError(404, 'NOT_FOUND', 'Article de stock introuvable.');
        }

        if (input.menuItemId) {
          await assertMenuItemBelongsToEstablishment(
            tx,
            establishmentId,
            input.menuItemId
          );
        }

        const [updated] = await tx
          .update(inventoryItems)
          .set({
            sku: input.sku ?? existing.sku,
            name: input.name ?? existing.name,
            category: input.category ?? existing.category,
            unit: input.unit ?? existing.unit,
            reorderThreshold:
              input.reorderThreshold !== undefined
                ? roundQty(input.reorderThreshold)
                : existing.reorderThreshold,
            unitCostMinor: input.unitCostMinor ?? existing.unitCostMinor,
            currency: input.currency ?? existing.currency,
            menuItemId:
              input.menuItemId !== undefined
                ? input.menuItemId
                : existing.menuItemId,
            supplierName:
              input.supplierName !== undefined
                ? input.supplierName
                : existing.supplierName,
            isActive: input.isActive ?? existing.isActive,
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(inventoryItems.id, itemId),
              eq(inventoryItems.establishmentId, establishmentId)
            )
          )
          .returning();

        if (!updated) {
          throw new AppError(404, 'NOT_FOUND', 'Article de stock introuvable.');
        }

        await tx.insert(auditLogs).values({
          establishmentId,
          actorUserId,
          action: 'inventory_item.updated',
          targetType: 'inventory_item',
          targetId: updated.id,
          metadataJson: { sku: updated.sku },
        });

        let menuItemName: string | null = null;
        if (updated.menuItemId) {
          const [m] = await tx
            .select({ name: menuItems.name })
            .from(menuItems)
            .where(eq(menuItems.id, updated.menuItemId))
            .limit(1);
          menuItemName = m?.name ?? null;
        }

        return {
          ...updated,
          menuItemName,
          isLowStock:
            updated.isActive && updated.currentQty <= updated.reorderThreshold,
        };
      },
      { userId: actorUserId }
    );
  } catch (error) {
    if (getPgErrorCode(error) === '23505') {
      throw new AppError(
        409,
        'CONFLICT',
        'Ce code SKU existe déjà dans votre inventaire.'
      );
    }
    throw error;
  }
}

export async function recordInventoryMovement(
  establishmentId: string,
  actorUserId: string,
  itemId: string,
  input: CreateInventoryMovementInput
): Promise<{ item: InventoryItemView; movement: InventoryMovementView }> {
  return withEstablishmentContext(
    establishmentId,
    async (tx) => {
      // Verrou pessimiste pour prévenir les courses concurrentes sur la quantité
      await tx.execute(
        sql`SELECT id FROM public.inventory_items WHERE id = ${itemId} AND establishment_id = ${establishmentId} FOR UPDATE`
      );

      const rows = await tx
        .select()
        .from(inventoryItems)
        .where(
          and(
            eq(inventoryItems.id, itemId),
            eq(inventoryItems.establishmentId, establishmentId)
          )
        )
        .limit(1);

      const item = rows[0];
      if (!item) {
        throw new AppError(404, 'NOT_FOUND', 'Article de stock introuvable.');
      }

      let deltaQty: number;
      if (input.movementType === 'restock') {
        deltaQty = roundQty(Math.abs(input.quantity));
      } else if (
        input.movementType === 'sale_deduction' ||
        input.movementType === 'waste'
      ) {
        deltaQty = roundQty(-Math.abs(input.quantity));
      } else {
        deltaQty = roundQty(input.quantity);
      }

      const nextQty = roundQty(item.currentQty + deltaQty);
      if (nextQty < 0) {
        throw new AppError(
          409,
          'CONFLICT',
          'Stock insuffisant : ce mouvement rendrait la quantité disponible négative.'
        );
      }

      const [updatedItem] = await tx
        .update(inventoryItems)
        .set({
          currentQty: nextQty,
          unitCostMinor: input.unitCostMinor ?? item.unitCostMinor,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(inventoryItems.id, itemId),
            eq(inventoryItems.establishmentId, establishmentId)
          )
        )
        .returning();

      const [movement] = await tx
        .insert(inventoryMovements)
        .values({
          establishmentId,
          itemId,
          actorUserId,
          movementType: input.movementType,
          deltaQty,
          balanceAfter: nextQty,
          unitCostMinor: input.unitCostMinor ?? item.unitCostMinor,
          notes: input.notes ?? null,
        })
        .returning();

      if (!updatedItem || !movement) {
        throw new AppError(
          500,
          'INTERNAL_ERROR',
          'Impossible d’enregistrer le mouvement de stock.'
        );
      }

      await tx.insert(auditLogs).values({
        establishmentId,
        actorUserId,
        action: 'inventory.movement_recorded',
        targetType: 'inventory_item',
        targetId: itemId,
        metadataJson: {
          movementType: input.movementType,
          deltaQty,
          balanceAfter: nextQty,
        },
      });

      const [actorRow] = await tx
        .select({ fullName: users.fullName })
        .from(users)
        .where(eq(users.id, actorUserId))
        .limit(1);

      return {
        item: {
          ...updatedItem,
          menuItemName: null,
          isLowStock:
            updatedItem.isActive &&
            updatedItem.currentQty <= updatedItem.reorderThreshold,
        },
        movement: {
          ...movement,
          itemName: updatedItem.name,
          itemUnit: updatedItem.unit,
          actorName: actorRow?.fullName ?? null,
        },
      };
    },
    { userId: actorUserId }
  );
}

export async function listEstablishmentCashRegister(
  establishmentId: string
): Promise<{
  activeSession: CashRegisterSessionView | null;
  liveTotals: CashLiveTotals | null;
  recentSessions: CashRegisterSessionView[];
}> {
  return withEstablishmentContext(establishmentId, async (tx) => {
    const rows = await tx
      .select()
      .from(cashRegisterSessions)
      .where(eq(cashRegisterSessions.establishmentId, establishmentId))
      .orderBy(desc(cashRegisterSessions.openedAt))
      .limit(20);

    const userIds = Array.from(
      new Set(
        rows
          .flatMap((r) => [r.openedByUserId, r.closedByUserId])
          .filter((id): id is string => Boolean(id))
      )
    );
    const userNames = new Map<string, string>();
    if (userIds.length > 0) {
      const userRows = await tx
        .select({ id: users.id, fullName: users.fullName })
        .from(users)
        .where(inArray(users.id, userIds));
      for (const u of userRows) {
        userNames.set(u.id, u.fullName);
      }
    }

    const mapped: CashRegisterSessionView[] = rows.map((row) => ({
      ...row,
      openedByName: row.openedByUserId
        ? (userNames.get(row.openedByUserId) ?? null)
        : null,
      closedByName: row.closedByUserId
        ? (userNames.get(row.closedByUserId) ?? null)
        : null,
    }));

    const activeSession = mapped.find((s) => s.status === 'open') ?? null;
    const liveTotals = activeSession
      ? await computeCashRegisterTotals(
          tx,
          establishmentId,
          activeSession.openedAt,
          new Date(),
          activeSession.openingFloatMinor
        )
      : null;

    return {
      activeSession,
      liveTotals,
      recentSessions: mapped.filter((s) => s.status === 'closed'),
    };
  });
}

export async function openCashRegisterSession(
  establishmentId: string,
  actorUserId: string,
  input: OpenCashSessionInput
): Promise<CashRegisterSessionView> {
  try {
    return await withEstablishmentContext(
      establishmentId,
      async (tx) => {
        const [created] = await tx
          .insert(cashRegisterSessions)
          .values({
            establishmentId,
            openedByUserId: actorUserId,
            registerName: input.registerName,
            status: 'open',
            openingFloatMinor: input.openingFloatMinor,
            expectedCashMinor: input.openingFloatMinor,
            currency: input.currency,
            notes: input.notes ?? null,
          })
          .returning();

        if (!created) {
          throw new AppError(
            500,
            'INTERNAL_ERROR',
            'Impossible d’ouvrir la session de caisse.'
          );
        }

        await tx.insert(auditLogs).values({
          establishmentId,
          actorUserId,
          action: 'cash_register.opened',
          targetType: 'cash_register_session',
          targetId: created.id,
          metadataJson: {
            registerName: created.registerName,
            openingFloatMinor: created.openingFloatMinor,
          },
        });

        const [actor] = await tx
          .select({ fullName: users.fullName })
          .from(users)
          .where(eq(users.id, actorUserId))
          .limit(1);

        return {
          ...created,
          openedByName: actor?.fullName ?? null,
          closedByName: null,
        };
      },
      { userId: actorUserId }
    );
  } catch (error) {
    if (getPgErrorCode(error) === '23505') {
      throw new AppError(
        409,
        'CONFLICT',
        'Une session de caisse est déjà ouverte. Clôturez-la avant d’en ouvrir une nouvelle.'
      );
    }
    throw error;
  }
}

export async function closeCashRegisterSession(
  establishmentId: string,
  actorUserId: string,
  sessionId: string,
  input: CloseCashSessionInput
): Promise<CashRegisterSessionView> {
  return withEstablishmentContext(
    establishmentId,
    async (tx) => {
      await tx.execute(
        sql`SELECT id FROM public.cash_register_sessions WHERE id = ${sessionId} AND establishment_id = ${establishmentId} FOR UPDATE`
      );

      const rows = await tx
        .select()
        .from(cashRegisterSessions)
        .where(
          and(
            eq(cashRegisterSessions.id, sessionId),
            eq(cashRegisterSessions.establishmentId, establishmentId)
          )
        )
        .limit(1);

      const existing = rows[0];
      if (!existing) {
        throw new AppError(404, 'NOT_FOUND', 'Session de caisse introuvable.');
      }
      if (existing.status === 'closed') {
        throw new AppError(
          409,
          'CONFLICT',
          'Cette session de caisse est déjà clôturée.'
        );
      }

      const closedAt = new Date();
      const totals = await computeCashRegisterTotals(
        tx,
        establishmentId,
        existing.openedAt,
        closedAt,
        existing.openingFloatMinor
      );
      const varianceMinor = input.countedCashMinor - totals.expectedCashMinor;

      const [updated] = await tx
        .update(cashRegisterSessions)
        .set({
          closedByUserId: actorUserId,
          status: 'closed',
          expectedCashMinor: totals.expectedCashMinor,
          countedCashMinor: input.countedCashMinor,
          varianceMinor,
          mobileAndCardMinor: totals.mobileAndCardMinor,
          notes: input.notes !== undefined ? input.notes : existing.notes,
          closedAt,
          updatedAt: closedAt,
        })
        .where(
          and(
            eq(cashRegisterSessions.id, sessionId),
            eq(cashRegisterSessions.establishmentId, establishmentId)
          )
        )
        .returning();

      if (!updated) {
        throw new AppError(404, 'NOT_FOUND', 'Session de caisse introuvable.');
      }

      await tx.insert(auditLogs).values({
        establishmentId,
        actorUserId,
        action: 'cash_register.closed',
        targetType: 'cash_register_session',
        targetId: updated.id,
        metadataJson: {
          expectedCashMinor: updated.expectedCashMinor,
          countedCashMinor: updated.countedCashMinor,
          varianceMinor: updated.varianceMinor,
          mobileAndCardMinor: updated.mobileAndCardMinor,
        },
      });

      const userIds = Array.from(
        new Set(
          [updated.openedByUserId, updated.closedByUserId].filter(
            (id): id is string => Boolean(id)
          )
        )
      );
      const nameMap = new Map<string, string>();
      if (userIds.length > 0) {
        const userRows = await tx
          .select({ id: users.id, fullName: users.fullName })
          .from(users)
          .where(inArray(users.id, userIds));
        for (const u of userRows) nameMap.set(u.id, u.fullName);
      }

      return {
        ...updated,
        openedByName: updated.openedByUserId
          ? (nameMap.get(updated.openedByUserId) ?? null)
          : null,
        closedByName: updated.closedByUserId
          ? (nameMap.get(updated.closedByUserId) ?? null)
          : null,
      };
    },
    { userId: actorUserId }
  );
}

export async function listEstablishmentStaffShifts(
  establishmentId: string
): Promise<{
  shifts: StaffShiftView[];
  staffOptions: StaffMemberOption[];
}> {
  return withEstablishmentContext(establishmentId, async (tx) => {
    const [shiftRows, memberRows] = await Promise.all([
      tx
        .select({
          shift: staffShifts,
          staffName: users.fullName,
          staffEmail: users.email,
          staffRole: establishmentMembers.role,
        })
        .from(staffShifts)
        .innerJoin(users, eq(users.id, staffShifts.staffUserId))
        .innerJoin(
          establishmentMembers,
          and(
            eq(
              establishmentMembers.establishmentId,
              staffShifts.establishmentId
            ),
            eq(establishmentMembers.userId, staffShifts.staffUserId)
          )
        )
        .where(eq(staffShifts.establishmentId, establishmentId))
        .orderBy(asc(staffShifts.startsAt)),
      tx
        .select({
          userId: establishmentMembers.userId,
          role: establishmentMembers.role,
          fullName: users.fullName,
          email: users.email,
        })
        .from(establishmentMembers)
        .innerJoin(users, eq(users.id, establishmentMembers.userId))
        .where(
          and(
            eq(establishmentMembers.establishmentId, establishmentId),
            eq(establishmentMembers.isActive, true),
            ne(establishmentMembers.role, 'client')
          )
        )
        .orderBy(asc(users.fullName)),
    ]);

    return {
      shifts: shiftRows.map(({ shift, staffName, staffEmail, staffRole }) => ({
        ...shift,
        staffName,
        staffEmail,
        staffRole,
      })),
      staffOptions: memberRows,
    };
  });
}

async function assertNoOverlappingShift(
  tx: DbTransaction,
  establishmentId: string,
  staffUserId: string,
  startsAt: Date,
  endsAt: Date,
  excludeShiftId?: string
): Promise<void> {
  const conflicts = await tx
    .select({ id: staffShifts.id })
    .from(staffShifts)
    .where(
      and(
        eq(staffShifts.establishmentId, establishmentId),
        eq(staffShifts.staffUserId, staffUserId),
        ne(staffShifts.status, 'absent'),
        lt(staffShifts.startsAt, endsAt),
        gt(staffShifts.endsAt, startsAt),
        ...(excludeShiftId ? [ne(staffShifts.id, excludeShiftId)] : [])
      )
    )
    .limit(1);

  if (conflicts.length > 0) {
    throw new AppError(
      409,
      'CONFLICT',
      'Ce collaborateur possède déjà un créneau qui chevauche cet horaire.'
    );
  }
}

export async function createStaffShift(
  establishmentId: string,
  actorUserId: string,
  input: CreateStaffShiftInput
): Promise<StaffShiftView> {
  return withEstablishmentContext(
    establishmentId,
    async (tx) => {
      const memberRows = await tx
        .select({
          userId: establishmentMembers.userId,
          role: establishmentMembers.role,
          fullName: users.fullName,
          email: users.email,
        })
        .from(establishmentMembers)
        .innerJoin(users, eq(users.id, establishmentMembers.userId))
        .where(
          and(
            eq(establishmentMembers.establishmentId, establishmentId),
            eq(establishmentMembers.userId, input.staffUserId),
            eq(establishmentMembers.isActive, true),
            ne(establishmentMembers.role, 'client')
          )
        )
        .limit(1);

      const member = memberRows[0];
      if (!member) {
        throw new AppError(
          404,
          'NOT_FOUND',
          'Membre d’équipe introuvable dans cet établissement.'
        );
      }

      const startsAt = new Date(input.startsAt);
      const endsAt = new Date(input.endsAt);
      await assertNoOverlappingShift(
        tx,
        establishmentId,
        input.staffUserId,
        startsAt,
        endsAt
      );

      const [created] = await tx
        .insert(staffShifts)
        .values({
          establishmentId,
          staffUserId: input.staffUserId,
          station: input.station,
          roleLabel: input.roleLabel,
          startsAt,
          endsAt,
          status: 'scheduled',
          notes: input.notes ?? null,
        })
        .returning();

      if (!created) {
        throw new AppError(
          500,
          'INTERNAL_ERROR',
          'Impossible de créer ce créneau de planning.'
        );
      }

      await tx.insert(auditLogs).values({
        establishmentId,
        actorUserId,
        action: 'staff_shift.created',
        targetType: 'staff_shift',
        targetId: created.id,
        metadataJson: {
          staffUserId: created.staffUserId,
          station: created.station,
          startsAt: created.startsAt.toISOString(),
        },
      });

      return {
        ...created,
        staffName: member.fullName,
        staffEmail: member.email,
        staffRole: member.role,
      };
    },
    { userId: actorUserId }
  );
}

export async function updateStaffShift(
  establishmentId: string,
  actorUserId: string,
  shiftId: string,
  input: UpdateStaffShiftInput
): Promise<StaffShiftView> {
  return withEstablishmentContext(
    establishmentId,
    async (tx) => {
      const existingRows = await tx
        .select({
          shift: staffShifts,
          staffName: users.fullName,
          staffEmail: users.email,
          staffRole: establishmentMembers.role,
        })
        .from(staffShifts)
        .innerJoin(users, eq(users.id, staffShifts.staffUserId))
        .innerJoin(
          establishmentMembers,
          and(
            eq(
              establishmentMembers.establishmentId,
              staffShifts.establishmentId
            ),
            eq(establishmentMembers.userId, staffShifts.staffUserId)
          )
        )
        .where(
          and(
            eq(staffShifts.id, shiftId),
            eq(staffShifts.establishmentId, establishmentId)
          )
        )
        .limit(1);

      const row = existingRows[0];
      if (!row) {
        throw new AppError(404, 'NOT_FOUND', 'Créneau de planning introuvable.');
      }

      const nextStartsAt = input.startsAt
        ? new Date(input.startsAt)
        : row.shift.startsAt;
      const nextEndsAt = input.endsAt
        ? new Date(input.endsAt)
        : row.shift.endsAt;

      if (nextEndsAt <= nextStartsAt) {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          "L'heure de fin doit être postérieure à l'heure de début."
        );
      }

      const nextStatus = input.status ?? row.shift.status;
      if (nextStatus !== 'absent') {
        await assertNoOverlappingShift(
          tx,
          establishmentId,
          row.shift.staffUserId,
          nextStartsAt,
          nextEndsAt,
          shiftId
        );
      }

      const [updated] = await tx
        .update(staffShifts)
        .set({
          station: input.station ?? row.shift.station,
          roleLabel: input.roleLabel ?? row.shift.roleLabel,
          startsAt: nextStartsAt,
          endsAt: nextEndsAt,
          status: nextStatus,
          notes:
            input.notes !== undefined ? input.notes : row.shift.notes,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(staffShifts.id, shiftId),
            eq(staffShifts.establishmentId, establishmentId)
          )
        )
        .returning();

      if (!updated) {
        throw new AppError(404, 'NOT_FOUND', 'Créneau de planning introuvable.');
      }

      await tx.insert(auditLogs).values({
        establishmentId,
        actorUserId,
        action: 'staff_shift.updated',
        targetType: 'staff_shift',
        targetId: updated.id,
        metadataJson: { status: updated.status },
      });

      return {
        ...updated,
        staffName: row.staffName,
        staffEmail: row.staffEmail,
        staffRole: row.staffRole,
      };
    },
    { userId: actorUserId }
  );
}

export async function deleteStaffShift(
  establishmentId: string,
  actorUserId: string,
  shiftId: string
): Promise<void> {
  await withEstablishmentContext(
    establishmentId,
    async (tx) => {
      const [deleted] = await tx
        .delete(staffShifts)
        .where(
          and(
            eq(staffShifts.id, shiftId),
            eq(staffShifts.establishmentId, establishmentId)
          )
        )
        .returning({ id: staffShifts.id });

      if (!deleted) {
        throw new AppError(404, 'NOT_FOUND', 'Créneau de planning introuvable.');
      }

      await tx.insert(auditLogs).values({
        establishmentId,
        actorUserId,
        action: 'staff_shift.deleted',
        targetType: 'staff_shift',
        targetId: deleted.id,
        metadataJson: null,
      });
    },
    { userId: actorUserId }
  );
}

