import type {
  CashRegisterSessionView,
  InventoryItemView,
  InventoryMovementView,
  StaffShiftView,
} from '@/db/repositories/operations';
import type {
  CashSessionStatus,
  CurrencyCode,
  InventoryMovementType,
  InventoryUnit,
  MemberRole,
  ShiftStation,
  ShiftStatus,
} from '@/db/schema/enums';

export interface SerializedInventoryItem {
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
  createdAt: string;
  updatedAt: string;
}

export interface SerializedInventoryMovement {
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
  createdAt: string;
}

export interface SerializedCashRegisterSession {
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
  openedAt: string;
  closedAt: string | null;
}

export interface SerializedStaffShift {
  id: string;
  establishmentId: string;
  staffUserId: string;
  staffName: string;
  staffEmail: string;
  staffRole: MemberRole;
  station: ShiftStation;
  roleLabel: string;
  startsAt: string;
  endsAt: string;
  status: ShiftStatus;
  notes: string | null;
  createdAt: string;
}

export function serializeInventoryItem(
  item: InventoryItemView
): SerializedInventoryItem {
  return {
    ...item,
    createdAt: item.createdAt.toISOString(),
    updatedAt: item.updatedAt.toISOString(),
  };
}

export function serializeInventoryMovement(
  m: InventoryMovementView
): SerializedInventoryMovement {
  return {
    ...m,
    createdAt: m.createdAt.toISOString(),
  };
}

export function serializeCashSession(
  s: CashRegisterSessionView
): SerializedCashRegisterSession {
  return {
    ...s,
    openedAt: s.openedAt.toISOString(),
    closedAt: s.closedAt ? s.closedAt.toISOString() : null,
  };
}

export function serializeStaffShift(
  shift: StaffShiftView
): SerializedStaffShift {
  return {
    ...shift,
    startsAt: shift.startsAt.toISOString(),
    endsAt: shift.endsAt.toISOString(),
    createdAt: shift.createdAt.toISOString(),
  };
}

