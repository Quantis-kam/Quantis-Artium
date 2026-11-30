import { redirect } from 'next/navigation';
import { OperationsHubClient } from '@/components/operations/OperationsHubClient';
import { listEstablishmentMenu } from '@/db/repositories/menu';
import {
  listEstablishmentCashRegister,
  listEstablishmentInventory,
  listEstablishmentStaffShifts,
} from '@/db/repositories/operations';
import { getDictionary } from '@/i18n';
import { hasPermission } from '@/lib/auth/permissions';
import { formatDateToLocalInput } from '@/lib/date';
import { getServerSession } from '@/lib/auth/session';
import {
  serializeCashSession,
  serializeInventoryItem,
  serializeInventoryMovement,
  serializeStaffShift,
} from '@/lib/operations/serialize';

export const dynamic = 'force-dynamic';

export default async function WorkspaceOperationsHubPage() {
  const session = await getServerSession();
  if (!session) {
    redirect('/connexion');
  }

  const active = session.activeMembership;
  if (!active) {
    redirect('/espace');
  }

  const canReadInventory = hasPermission(active.role, 'inventory:read');
  const canManageInventory = hasPermission(active.role, 'inventory:manage');
  const canReadCashier = hasPermission(active.role, 'cashier:read');
  const canManageCashier = hasPermission(active.role, 'cashier:manage');
  const canReadSchedule = hasPermission(active.role, 'schedule:read');
  const canManageSchedule = hasPermission(active.role, 'schedule:manage');
  const canReadMenu = hasPermission(active.role, 'menu:read');

  if (!canReadInventory && !canReadCashier && !canReadSchedule) {
    redirect('/espace');
  }

  const dict = getDictionary('fr');
  const [inventoryData, cashData, shiftsData, menuData] = await Promise.all([
    canReadInventory
      ? listEstablishmentInventory(active.establishmentId)
      : Promise.resolve({ items: [], recentMovements: [], lowStockCount: 0 }),
    canReadCashier
      ? listEstablishmentCashRegister(active.establishmentId)
      : Promise.resolve({
          activeSession: null,
          liveTotals: null,
          recentSessions: [],
        }),
    canReadSchedule
      ? listEstablishmentStaffShifts(active.establishmentId)
      : Promise.resolve({ shifts: [], staffOptions: [] }),
    canReadMenu && canManageInventory
      ? listEstablishmentMenu(active.establishmentId)
      : Promise.resolve(null),
  ]);

  const defaultCurrency = menuData?.establishment.defaultCurrency ?? 'XOF';
  const defaultShiftStart = new Date(Date.now() + 24 * 3600_000);
  defaultShiftStart.setHours(9, 0, 0, 0);
  const defaultShiftEnd = new Date(defaultShiftStart.getTime() + 8 * 3600_000);

  return (
    <OperationsHubClient
      establishmentId={active.establishmentId}
      establishmentName={active.establishmentName}
      defaultCurrency={defaultCurrency}
      canReadInventory={canReadInventory}
      canManageInventory={canManageInventory}
      canReadCashier={canReadCashier}
      canManageCashier={canManageCashier}
      canReadSchedule={canReadSchedule}
      canManageSchedule={canManageSchedule}
      initialItems={inventoryData.items.map(serializeInventoryItem)}
      initialMovements={inventoryData.recentMovements.map(
        serializeInventoryMovement
      )}
      initialActiveCash={
        cashData.activeSession
          ? serializeCashSession(cashData.activeSession)
          : null
      }
      initialLiveTotals={cashData.liveTotals}
      initialCashHistory={cashData.recentSessions.map(serializeCashSession)}
      initialShifts={shiftsData.shifts.map(serializeStaffShift)}
      staffOptions={shiftsData.staffOptions}
      menuOptions={(menuData?.items ?? []).map((m) => ({
        id: m.id,
        name: m.name,
      }))}
      defaultShiftStartLocal={formatDateToLocalInput(defaultShiftStart)}
      defaultShiftEndLocal={formatDateToLocalInput(defaultShiftEnd)}
      labels={dict.operationsWorkspace}
      currencyLabels={dict.menuWorkspace.currencyOptions}
    />
  );
}

