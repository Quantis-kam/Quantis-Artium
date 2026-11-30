'use client';

import {
  AlertTriangle,
  ArrowLeft,
  CalendarClock,
  Check,
  Coins,
  Package,
  Plus,
  Trash2,
} from 'lucide-react';
import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import type { CashLiveTotals, StaffMemberOption } from '@/db/repositories/operations';
import type {
  CurrencyCode,
  InventoryMovementType,
  InventoryUnit,
  ShiftStation,
  ShiftStatus,
} from '@/db/schema/enums';
import type { Dictionary } from '@/i18n';
import { formatDateRangeFr } from '@/lib/date';
import { formatMoney } from '@/lib/money';
import {
  INVENTORY_MOVEMENT_TYPES,
  INVENTORY_UNITS,
  SHIFT_STATIONS,
  SHIFT_STATUSES,
} from '@/lib/operations/schemas';
import type {
  SerializedCashRegisterSession,
  SerializedInventoryItem,
  SerializedInventoryMovement,
  SerializedStaffShift,
} from '@/lib/operations/serialize';

interface MenuLinkOption {
  id: string;
  name: string;
}

interface OperationsHubClientProps {
  establishmentId: string;
  establishmentName: string;
  defaultCurrency: CurrencyCode;
  canReadInventory: boolean;
  canManageInventory: boolean;
  canReadCashier: boolean;
  canManageCashier: boolean;
  canReadSchedule: boolean;
  canManageSchedule: boolean;
  initialItems: SerializedInventoryItem[];
  initialMovements: SerializedInventoryMovement[];
  initialActiveCash: SerializedCashRegisterSession | null;
  initialLiveTotals: CashLiveTotals | null;
  initialCashHistory: SerializedCashRegisterSession[];
  initialShifts: SerializedStaffShift[];
  staffOptions: StaffMemberOption[];
  menuOptions: MenuLinkOption[];
  defaultShiftStartLocal: string;
  defaultShiftEndLocal: string;
  labels: Dictionary['operationsWorkspace'];
  currencyLabels: Dictionary['menuWorkspace']['currencyOptions'];
}

type ActiveTab = 'inventory' | 'cashier' | 'schedule';

export function OperationsHubClient({
  establishmentId,
  establishmentName,
  defaultCurrency,
  canReadInventory,
  canManageInventory,
  canReadCashier,
  canManageCashier,
  canReadSchedule,
  canManageSchedule,
  initialItems,
  initialMovements,
  initialActiveCash,
  initialLiveTotals,
  initialCashHistory,
  initialShifts,
  staffOptions,
  menuOptions,
  defaultShiftStartLocal,
  defaultShiftEndLocal,
  labels,
  currencyLabels,
}: OperationsHubClientProps) {
  const initialTab: ActiveTab = canReadInventory
    ? 'inventory'
    : canReadCashier
      ? 'cashier'
      : 'schedule';
  const [activeTab, setActiveTab] = useState<ActiveTab>(initialTab);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Stocks
  const [items, setItems] = useState<SerializedInventoryItem[]>(initialItems);
  const [movements, setMovements] =
    useState<SerializedInventoryMovement[]>(initialMovements);
  const [sku, setSku] = useState('');
  const [itemName, setItemName] = useState('');
  const [category, setCategory] = useState('cuisine');
  const [unit, setUnit] = useState<InventoryUnit>('unit');
  const [initialQty, setInitialQty] = useState('10');
  const [reorderThreshold, setReorderThreshold] = useState('3');
  const [unitCostMinor, setUnitCostMinor] = useState('0');
  const [currency, setCurrency] = useState<CurrencyCode>(defaultCurrency);
  const [supplierName, setSupplierName] = useState('');
  const [menuItemId, setMenuItemId] = useState('');
  const [creatingItem, setCreatingItem] = useState(false);

  const [movementInputs, setMovementInputs] = useState<
    Record<
      string,
      { type: InventoryMovementType; qty: string; notes: string }
    >
  >({});
  const [recordingItemId, setRecordingItemId] = useState<string | null>(null);

  // Caisse
  const [activeCash, setActiveCash] =
    useState<SerializedCashRegisterSession | null>(initialActiveCash);
  const [liveTotals, setLiveTotals] = useState<CashLiveTotals | null>(
    initialLiveTotals
  );
  const [cashHistory, setCashHistory] =
    useState<SerializedCashRegisterSession[]>(initialCashHistory);
  const [registerName, setRegisterName] = useState(labels.registerNamePlaceholder);
  const [openingFloatMinor, setOpeningFloatMinor] = useState('50000');
  const [openingCash, setOpeningCash] = useState(false);
  const [countedCashMinor, setCountedCashMinor] = useState(
    String(initialLiveTotals?.expectedCashMinor ?? initialActiveCash?.openingFloatMinor ?? 0)
  );
  const [closeNotes, setCloseNotes] = useState('');
  const [closingCash, setClosingCash] = useState(false);

  // Planning
  const [shifts, setShifts] = useState<SerializedStaffShift[]>(initialShifts);
  const [shiftStaffId, setShiftStaffId] = useState(
    staffOptions[0]?.userId ?? ''
  );
  const [shiftStation, setShiftStation] = useState<ShiftStation>('salle');
  const [shiftRoleLabel, setShiftRoleLabel] = useState('');
  const [shiftStartsLocal, setShiftStartsLocal] = useState(
    defaultShiftStartLocal
  );
  const [shiftEndsLocal, setShiftEndsLocal] = useState(defaultShiftEndLocal);
  const [shiftNotes, setShiftNotes] = useState('');
  const [creatingShift, setCreatingShift] = useState(false);

  const lowStockCount = items.filter((i) => i.isLowStock).length;
  const isAnyReadOnly =
    (activeTab === 'inventory' && !canManageInventory) ||
    (activeTab === 'cashier' && !canManageCashier) ||
    (activeTab === 'schedule' && !canManageSchedule);

  async function handleCreateItem(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!canManageInventory) return;
    setErrorMessage(null);
    setStatusMessage(null);
    setCreatingItem(true);
    try {
      const res = await fetch(
        `/api/establishments/${encodeURIComponent(establishmentId)}/inventory`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            sku,
            name: itemName,
            category,
            unit,
            currentQty: Number.parseFloat(initialQty) || 0,
            reorderThreshold: Number.parseFloat(reorderThreshold) || 0,
            unitCostMinor: Number.parseInt(unitCostMinor, 10) || 0,
            currency,
            supplierName: supplierName.trim() || null,
            menuItemId: menuItemId || null,
          }),
        }
      );
      const data = (await res.json()) as {
        item?: SerializedInventoryItem;
        error?: { message?: string };
      };
      if (!res.ok || !data.item) {
        setErrorMessage(data.error?.message ?? labels.genericError);
        return;
      }
      setItems((prev) =>
        [...prev, data.item!].sort((a, b) => a.name.localeCompare(b.name, 'fr'))
      );
      setSku('');
      setItemName('');
      setSupplierName('');
      setMenuItemId('');
      setStatusMessage(labels.itemCreatedSuccess);
    } catch {
      setErrorMessage(labels.genericError);
    } finally {
      setCreatingItem(false);
    }
  }

  async function handleRecordMovement(itemId: string) {
    if (!canManageInventory) return;
    const draft = movementInputs[itemId] ?? {
      type: 'restock',
      qty: '1',
      notes: '',
    };
    setErrorMessage(null);
    setStatusMessage(null);
    setRecordingItemId(itemId);
    try {
      const res = await fetch(
        `/api/establishments/${encodeURIComponent(establishmentId)}/inventory/${encodeURIComponent(itemId)}/movements`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            movementType: draft.type,
            quantity: Number.parseFloat(draft.qty) || 0,
            notes: draft.notes.trim() || null,
          }),
        }
      );
      const data = (await res.json()) as {
        item?: SerializedInventoryItem;
        movement?: SerializedInventoryMovement;
        error?: { message?: string };
      };
      if (!res.ok || !data.item || !data.movement) {
        setErrorMessage(data.error?.message ?? labels.genericError);
        return;
      }
      setItems((prev) =>
        prev.map((it) =>
          it.id === itemId
            ? { ...data.item!, menuItemName: it.menuItemName }
            : it
        )
      );
      setMovements((prev) => [data.movement!, ...prev].slice(0, 30));
      setMovementInputs((prev) => ({
        ...prev,
        [itemId]: { ...draft, qty: '1', notes: '' },
      }));
      setStatusMessage(labels.movementRecordedSuccess);
    } catch {
      setErrorMessage(labels.genericError);
    } finally {
      setRecordingItemId(null);
    }
  }

  async function handleOpenCash(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!canManageCashier) return;
    setErrorMessage(null);
    setStatusMessage(null);
    setOpeningCash(true);
    try {
      const floatMinor = Number.parseInt(openingFloatMinor, 10) || 0;
      const res = await fetch(
        `/api/establishments/${encodeURIComponent(establishmentId)}/cashier`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            registerName,
            openingFloatMinor: floatMinor,
            currency: defaultCurrency,
          }),
        }
      );
      const data = (await res.json()) as {
        session?: SerializedCashRegisterSession;
        error?: { message?: string };
      };
      if (!res.ok || !data.session) {
        setErrorMessage(data.error?.message ?? labels.genericError);
        return;
      }
      setActiveCash(data.session);
      setLiveTotals({
        cashSalesMinor: 0,
        mobileAndCardMinor: 0,
        expectedCashMinor: data.session.openingFloatMinor,
        ordersCount: 0,
      });
      setCountedCashMinor(String(data.session.openingFloatMinor));
      setStatusMessage(labels.cashOpenedSuccess);
    } catch {
      setErrorMessage(labels.genericError);
    } finally {
      setOpeningCash(false);
    }
  }

  async function handleCloseCash(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!canManageCashier || !activeCash) return;
    setErrorMessage(null);
    setStatusMessage(null);
    setClosingCash(true);
    try {
      const res = await fetch(
        `/api/establishments/${encodeURIComponent(establishmentId)}/cashier/${encodeURIComponent(activeCash.id)}/close`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            countedCashMinor: Number.parseInt(countedCashMinor, 10) || 0,
            notes: closeNotes.trim() || null,
          }),
        }
      );
      const data = (await res.json()) as {
        session?: SerializedCashRegisterSession;
        error?: { message?: string };
      };
      if (!res.ok || !data.session) {
        setErrorMessage(data.error?.message ?? labels.genericError);
        return;
      }
      setActiveCash(null);
      setLiveTotals(null);
      setCashHistory((prev) => [data.session!, ...prev]);
      setCloseNotes('');
      setStatusMessage(labels.cashClosedSuccess);
    } catch {
      setErrorMessage(labels.genericError);
    } finally {
      setClosingCash(false);
    }
  }

  async function handleCreateShift(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!canManageSchedule) return;
    setErrorMessage(null);
    setStatusMessage(null);
    setCreatingShift(true);
    try {
      const startsAt = new Date(shiftStartsLocal).toISOString();
      const endsAt = new Date(shiftEndsLocal).toISOString();
      const res = await fetch(
        `/api/establishments/${encodeURIComponent(establishmentId)}/shifts`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            staffUserId: shiftStaffId,
            station: shiftStation,
            roleLabel: shiftRoleLabel,
            startsAt,
            endsAt,
            notes: shiftNotes.trim() || null,
          }),
        }
      );
      const data = (await res.json()) as {
        shift?: SerializedStaffShift;
        error?: { message?: string };
      };
      if (!res.ok || !data.shift) {
        setErrorMessage(data.error?.message ?? labels.genericError);
        return;
      }
      setShifts((prev) =>
        [...prev, data.shift!].sort(
          (a, b) =>
            new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime()
        )
      );
      setShiftRoleLabel('');
      setShiftNotes('');
      setStatusMessage(labels.shiftCreatedSuccess);
    } catch {
      setErrorMessage(labels.genericError);
    } finally {
      setCreatingShift(false);
    }
  }

  async function handleShiftStatusChange(shiftId: string, status: ShiftStatus) {
    if (!canManageSchedule) return;
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const res = await fetch(
        `/api/establishments/${encodeURIComponent(establishmentId)}/shifts/${encodeURIComponent(shiftId)}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status }),
        }
      );
      const data = (await res.json()) as {
        shift?: SerializedStaffShift;
        error?: { message?: string };
      };
      if (!res.ok || !data.shift) {
        setErrorMessage(data.error?.message ?? labels.genericError);
        return;
      }
      setShifts((prev) => prev.map((s) => (s.id === shiftId ? data.shift! : s)));
      setStatusMessage(labels.shiftUpdatedSuccess);
    } catch {
      setErrorMessage(labels.genericError);
    }
  }

  async function handleDeleteShift(shiftId: string) {
    if (!canManageSchedule) return;
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const res = await fetch(
        `/api/establishments/${encodeURIComponent(establishmentId)}/shifts/${encodeURIComponent(shiftId)}`,
        { method: 'DELETE' }
      );
      if (!res.ok) {
        const data = (await res.json()) as { error?: { message?: string } };
        setErrorMessage(data.error?.message ?? labels.genericError);
        return;
      }
      setShifts((prev) => prev.filter((s) => s.id !== shiftId));
      setStatusMessage(labels.shiftDeletedSuccess);
    } catch {
      setErrorMessage(labels.genericError);
    }
  }

  return (
    <div className="space-y-6">
      <section className="qa-obsidian-stage rounded-[2rem] p-6 text-white shadow-xl sm:p-8">
        <div className="relative z-10 space-y-5">
          <div>
            <Link
              href="/espace"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#dfc084] transition hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              {labels.backToWorkspace}
            </Link>
            <h1 className="font-display mt-2 text-2xl font-bold tracking-tight text-white sm:text-3xl">
              {labels.pageTitle} — {establishmentName}
            </h1>
            <p className="mt-1.5 max-w-2xl text-sm text-[#c4cddb]">
              {labels.pageSubtitle}
            </p>
          </div>

          {/* Onglets */}
          <div className="flex flex-wrap gap-2">
            {canReadInventory ? (
              <button
                type="button"
                onClick={() => setActiveTab('inventory')}
                className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition ${
                  activeTab === 'inventory'
                    ? 'bg-[#dfc084] text-[#0c0f16] shadow-xs'
                    : 'border border-white/12 bg-white/[0.06] text-[#dce2ec] hover:border-[#dfc084]/40 hover:text-white'
                }`}
              >
                <Package className="h-3.5 w-3.5" />
                {labels.tabInventory} ({items.length})
              </button>
            ) : null}

            {canReadCashier ? (
              <button
                type="button"
                onClick={() => setActiveTab('cashier')}
                className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition ${
                  activeTab === 'cashier'
                    ? 'bg-[#dfc084] text-[#0c0f16] shadow-xs'
                    : 'border border-white/12 bg-white/[0.06] text-[#dce2ec] hover:border-[#dfc084]/40 hover:text-white'
                }`}
              >
                <Coins className="h-3.5 w-3.5" />
                {labels.tabCashier}
              </button>
            ) : null}

            {canReadSchedule ? (
              <button
                type="button"
                onClick={() => setActiveTab('schedule')}
                className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition ${
                  activeTab === 'schedule'
                    ? 'bg-[#dfc084] text-[#0c0f16] shadow-xs'
                    : 'border border-white/12 bg-white/[0.06] text-[#dce2ec] hover:border-[#dfc084]/40 hover:text-white'
                }`}
              >
                <CalendarClock className="h-3.5 w-3.5" />
                {labels.tabSchedule} ({shifts.length})
              </button>
            ) : null}
          </div>
        </div>
      </section>

      {isAnyReadOnly ? (
        <div className="rounded-2xl border border-[#e7dfd1] bg-white px-4 py-3 text-xs text-[#5a6270]">
          {labels.readOnlyNotice}
        </div>
      ) : null}

      {statusMessage ? (
        <div className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800">
          <Check className="h-4 w-4 shrink-0" />
          {statusMessage}
        </div>
      ) : null}

      {errorMessage ? (
        <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-700">
          {errorMessage}
        </div>
      ) : null}

      {/* ONGLET 1 : STOCKS & INVENTAIRE */}
      {activeTab === 'inventory' && canReadInventory ? (
        <div className="space-y-6">
          {lowStockCount > 0 ? (
            <div className="flex items-center gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700" />
              <div>
                <span className="font-semibold">{labels.lowStockAlertTitle} :</span>{' '}
                {lowStockCount} {labels.lowStockAlertSubtitle}
              </div>
            </div>
          ) : null}

          {canManageInventory ? (
            <section className="rounded-3xl border border-[#e7dfd1] bg-white p-6 shadow-sm">
              <h2 className="text-base font-semibold text-[#14181f]">
                {labels.newItemTitle}
              </h2>
              <form
                onSubmit={handleCreateItem}
                className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
              >
                <div>
                  <label className="block text-[11px] font-medium text-[#5a6270]">
                    {labels.skuLabel}
                  </label>
                  <input
                    type="text"
                    required
                    value={sku}
                    onChange={(e) => setSku(e.target.value)}
                    placeholder={labels.skuPlaceholder}
                    className="mt-1 w-full rounded-xl border border-[#e7dfd1] bg-[#faf7f2] px-3 py-2 text-xs"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-medium text-[#5a6270]">
                    {labels.itemNameLabel}
                  </label>
                  <input
                    type="text"
                    required
                    value={itemName}
                    onChange={(e) => setItemName(e.target.value)}
                    placeholder={labels.itemNamePlaceholder}
                    className="mt-1 w-full rounded-xl border border-[#e7dfd1] bg-[#faf7f2] px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#5a6270]">
                    {labels.categoryLabel}
                  </label>
                  <input
                    type="text"
                    required
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#e7dfd1] bg-[#faf7f2] px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#5a6270]">
                    {labels.unitLabel}
                  </label>
                  <select
                    value={unit}
                    onChange={(e) => setUnit(e.target.value as InventoryUnit)}
                    className="mt-1 w-full rounded-xl border border-[#e7dfd1] bg-[#faf7f2] px-3 py-2 text-xs"
                  >
                    {INVENTORY_UNITS.map((u) => (
                      <option key={u} value={u}>
                        {labels.unitLabels[u]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#5a6270]">
                    {labels.initialQtyLabel}
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.1"
                    value={initialQty}
                    onChange={(e) => setInitialQty(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#e7dfd1] bg-[#faf7f2] px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#5a6270]">
                    {labels.thresholdLabel}
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.1"
                    value={reorderThreshold}
                    onChange={(e) => setReorderThreshold(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#e7dfd1] bg-[#faf7f2] px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#5a6270]">
                    {labels.unitCostLabel} ({currencyLabels[currency]})
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={unitCostMinor}
                    onChange={(e) => setUnitCostMinor(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#e7dfd1] bg-[#faf7f2] px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#5a6270]">
                    {labels.supplierLabel}
                  </label>
                  <input
                    type="text"
                    value={supplierName}
                    onChange={(e) => setSupplierName(e.target.value)}
                    placeholder={labels.supplierPlaceholder}
                    className="mt-1 w-full rounded-xl border border-[#e7dfd1] bg-[#faf7f2] px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#5a6270]">
                    {labels.menuLinkLabel}
                  </label>
                  <select
                    value={menuItemId}
                    onChange={(e) => setMenuItemId(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#e7dfd1] bg-[#faf7f2] px-3 py-2 text-xs"
                  >
                    <option value="">{labels.noLinkOption}</option>
                    {menuOptions.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#5a6270]">
                    &nbsp;
                  </label>
                  <select
                    value={currency}
                    onChange={(e) =>
                      setCurrency(e.target.value as CurrencyCode)
                    }
                    className="mt-1 w-full rounded-xl border border-[#e7dfd1] bg-[#faf7f2] px-3 py-2 text-xs"
                  >
                    {(['XOF', 'XAF', 'EUR'] as const).map((c) => (
                      <option key={c} value={c}>
                        {currencyLabels[c]}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex items-end">
                  <button
                    type="submit"
                    disabled={creatingItem}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#14181f] px-4 py-2 text-xs font-semibold text-white hover:bg-[#232a36]"
                  >
                    <Plus className="h-3.5 w-3.5 text-[#d9b26f]" />
                    {creatingItem ? labels.creatingItem : labels.createItemButton}
                  </button>
                </div>
              </form>
            </section>
          ) : null}

          <section className="space-y-4 rounded-3xl border border-[#e7dfd1] bg-white p-6 shadow-sm">
            <h2 className="text-base font-semibold text-[#14181f]">
              {labels.stockTableTitle}
            </h2>
            {items.length === 0 ? (
              <p className="text-xs text-[#5a6270]">{labels.emptyInventory}</p>
            ) : (
              <div className="space-y-3">
                {items.map((item) => {
                  const draft = movementInputs[item.id] ?? {
                    type: 'restock',
                    qty: '1',
                    notes: '',
                  };

                  return (
                    <div
                      key={item.id}
                      className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#efe8da] bg-[#fcfaf6] p-4"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-[11px] font-semibold text-[#8b6429]">
                            {item.sku}
                          </span>
                          <span className="text-sm font-semibold text-[#14181f]">
                            {item.name}
                          </span>
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                              item.isLowStock
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-[#e6f4ef] text-[#176b54]'
                            }`}
                          >
                            {item.isLowStock
                              ? labels.lowStockBadge
                              : labels.inStockBadge}
                          </span>
                        </div>
                        <p className="text-xs text-[#5a6270]">
                          <span className="font-semibold text-[#14181f]">
                            {item.currentQty} {labels.unitLabels[item.unit]}
                          </span>{' '}
                          · {labels.thresholdPrefix} {item.reorderThreshold}{' '}
                          {labels.unitLabels[item.unit]}
                          {item.unitCostMinor > 0
                            ? ` · ${formatMoney(item.unitCostMinor, item.currency)}`
                            : ''}
                          {item.supplierName ? ` · ${item.supplierName}` : ''}
                          {item.menuItemName ? ` · ${item.menuItemName}` : ''}
                        </p>
                      </div>

                      {canManageInventory ? (
                        <div className="flex flex-wrap items-center gap-2">
                          <select
                            aria-label={labels.movementTypeLabel}
                            value={draft.type}
                            onChange={(e) =>
                              setMovementInputs((prev) => ({
                                ...prev,
                                [item.id]: {
                                  ...draft,
                                  type: e.target.value as InventoryMovementType,
                                },
                              }))
                            }
                            className="rounded-xl border border-[#e7dfd1] bg-white px-2.5 py-1.5 text-xs"
                          >
                            {INVENTORY_MOVEMENT_TYPES.map((mt) => (
                              <option key={mt} value={mt}>
                                {labels.movementLabels[mt]}
                              </option>
                            ))}
                          </select>

                          <input
                            type="number"
                            step="0.1"
                            aria-label={labels.movementQtyLabel}
                            value={draft.qty}
                            onChange={(e) =>
                              setMovementInputs((prev) => ({
                                ...prev,
                                [item.id]: { ...draft, qty: e.target.value },
                              }))
                            }
                            className="w-20 rounded-xl border border-[#e7dfd1] bg-white px-2.5 py-1.5 text-xs"
                          />

                          <input
                            type="text"
                            value={draft.notes}
                            placeholder={labels.movementNotesPlaceholder}
                            onChange={(e) =>
                              setMovementInputs((prev) => ({
                                ...prev,
                                [item.id]: { ...draft, notes: e.target.value },
                              }))
                            }
                            className="w-40 rounded-xl border border-[#e7dfd1] bg-white px-2.5 py-1.5 text-xs"
                          />

                          <button
                            type="button"
                            disabled={recordingItemId === item.id}
                            onClick={() => void handleRecordMovement(item.id)}
                            className="rounded-xl bg-[#14181f] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#232a36]"
                          >
                            {recordingItemId === item.id
                              ? labels.recordingMovement
                              : labels.recordMovementButton}
                          </button>
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section className="rounded-3xl border border-[#e7dfd1] bg-white p-6 shadow-sm">
            <h3 className="text-sm font-semibold text-[#14181f]">
              {labels.movementsHistoryTitle}
            </h3>
            {movements.length === 0 ? (
              <p className="mt-2 text-xs text-[#5a6270]">
                {labels.emptyMovements}
              </p>
            ) : (
              <div className="mt-3 space-y-2">
                {movements.slice(0, 12).map((m) => (
                  <div
                    key={m.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#efe8da] px-3.5 py-2 text-xs"
                  >
                    <div>
                      <span className="font-semibold text-[#14181f]">
                        {m.itemName}
                      </span>{' '}
                      <span className="text-[#5a6270]">
                        · {labels.movementLabels[m.movementType]}
                      </span>
                      {m.notes ? (
                        <span className="text-[#5a6270]"> · {m.notes}</span>
                      ) : null}
                    </div>
                    <span
                      className={`font-semibold ${
                        m.deltaQty > 0 ? 'text-[#176b54]' : 'text-amber-800'
                      }`}
                    >
                      {m.deltaQty > 0 ? `+${m.deltaQty}` : m.deltaQty}{' '}
                      {labels.unitLabels[m.itemUnit]} ({m.balanceAfter})
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      ) : null}

      {/* ONGLET 2 : CAISSE & CLÔTURES */}
      {activeTab === 'cashier' && canReadCashier ? (
        <div className="space-y-6">
          {activeCash && liveTotals ? (
            <section className="rounded-3xl border border-[#e7dfd1] bg-white p-6 shadow-sm space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="rounded-full bg-[#e6f4ef] px-2.5 py-0.5 text-xs font-medium text-[#176b54]">
                    {labels.cashOpenBadge}
                  </span>
                  <h2 className="mt-2 text-lg font-semibold text-[#14181f]">
                    {labels.cashOpenCardTitle} — {activeCash.registerName}
                  </h2>
                  <p className="text-xs text-[#5a6270]">
                    {labels.openedAtPrefix}{' '}
                    {new Date(activeCash.openedAt).toLocaleString('fr-FR')}
                  </p>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-2xl border border-[#efe8da] bg-[#faf7f2] p-4">
                  <p className="text-xs text-[#5a6270]">
                    {labels.openingFloatLabel}
                  </p>
                  <p className="mt-1 text-lg font-semibold text-[#14181f]">
                    {formatMoney(
                      activeCash.openingFloatMinor,
                      activeCash.currency
                    )}
                  </p>
                </div>
                <div className="rounded-2xl border border-[#efe8da] bg-[#faf7f2] p-4">
                  <p className="text-xs text-[#5a6270]">
                    {labels.cashSalesLabel}
                  </p>
                  <p className="mt-1 text-lg font-semibold text-[#176b54]">
                    {formatMoney(liveTotals.cashSalesMinor, activeCash.currency)}
                  </p>
                </div>
                <div className="rounded-2xl border border-[#efe8da] bg-[#faf7f2] p-4">
                  <p className="text-xs text-[#5a6270]">
                    {labels.mobileCardSalesLabel}
                  </p>
                  <p className="mt-1 text-lg font-semibold text-[#8b6429]">
                    {formatMoney(
                      liveTotals.mobileAndCardMinor,
                      activeCash.currency
                    )}
                  </p>
                </div>
                <div className="rounded-2xl border border-[#14181f]/15 bg-[#14181f] p-4 text-white">
                  <p className="text-xs text-slate-300">
                    {labels.expectedCashLabel}
                  </p>
                  <p className="mt-1 text-lg font-semibold text-[#d9b26f]">
                    {formatMoney(
                      liveTotals.expectedCashMinor,
                      activeCash.currency
                    )}
                  </p>
                </div>
              </div>

              {canManageCashier ? (
                <form
                  onSubmit={handleCloseCash}
                  className="grid gap-4 rounded-2xl border border-[#efe8da] bg-[#fcfaf6] p-4 md:grid-cols-3"
                >
                  <div>
                    <label className="block text-xs font-medium text-[#5a6270]">
                      {labels.countedCashLabel} ({activeCash.currency})
                    </label>
                    <input
                      type="number"
                      min={0}
                      required
                      value={countedCashMinor}
                      onChange={(e) => setCountedCashMinor(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-[#e7dfd1] bg-white px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#5a6270]">
                      {labels.closeNotesLabel}
                    </label>
                    <input
                      type="text"
                      value={closeNotes}
                      onChange={(e) => setCloseNotes(e.target.value)}
                      placeholder={labels.closeNotesPlaceholder}
                      className="mt-1 w-full rounded-xl border border-[#e7dfd1] bg-white px-3 py-2 text-sm"
                    />
                  </div>
                  <div className="flex items-end">
                    <button
                      type="submit"
                      disabled={closingCash}
                      className="w-full rounded-xl bg-[#14181f] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#232a36]"
                    >
                      {closingCash ? labels.closingCash : labels.closeCashButton}
                    </button>
                  </div>
                </form>
              ) : null}
            </section>
          ) : (
            <section className="rounded-3xl border border-[#e7dfd1] bg-white p-6 shadow-sm">
              <h2 className="text-base font-semibold text-[#14181f]">
                {labels.cashNoneOpenTitle}
              </h2>
              <p className="mt-1 text-xs text-[#5a6270]">
                {labels.cashNoneOpenSubtitle}
              </p>

              {canManageCashier ? (
                <form
                  onSubmit={handleOpenCash}
                  className="mt-4 grid gap-4 md:grid-cols-3"
                >
                  <div>
                    <label className="block text-xs font-medium text-[#5a6270]">
                      {labels.registerNameLabel}
                    </label>
                    <input
                      type="text"
                      required
                      value={registerName}
                      onChange={(e) => setRegisterName(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-[#e7dfd1] bg-[#faf7f2] px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#5a6270]">
                      {labels.openingFloatLabel} ({defaultCurrency})
                    </label>
                    <input
                      type="number"
                      min={0}
                      required
                      value={openingFloatMinor}
                      onChange={(e) => setOpeningFloatMinor(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-[#e7dfd1] bg-[#faf7f2] px-3 py-2 text-sm"
                    />
                  </div>
                  <div className="flex items-end">
                    <button
                      type="submit"
                      disabled={openingCash}
                      className="w-full rounded-xl bg-[#176b54] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#135946]"
                    >
                      {openingCash ? labels.openingCash : labels.openCashButton}
                    </button>
                  </div>
                </form>
              ) : null}
            </section>
          )}

          <section className="rounded-3xl border border-[#e7dfd1] bg-white p-6 shadow-sm">
            <h3 className="text-sm font-semibold text-[#14181f]">
              {labels.cashHistoryTitle}
            </h3>
            {cashHistory.length === 0 ? (
              <p className="mt-2 text-xs text-[#5a6270]">
                {labels.emptyCashHistory}
              </p>
            ) : (
              <div className="mt-3 space-y-2.5">
                {cashHistory.map((sess) => (
                  <div
                    key={sess.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#efe8da] px-4 py-3 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-[#14181f]">
                        {sess.registerName}
                      </p>
                      <p className="text-[#5a6270]">
                        {formatDateRangeFr(
                          sess.openedAt,
                          sess.closedAt ?? sess.openedAt
                        )}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-3">
                      <span>
                        {labels.expectedCashLabel} :{' '}
                        <strong>
                          {formatMoney(sess.expectedCashMinor, sess.currency)}
                        </strong>
                      </span>
                      <span>
                        {labels.mobileCardSalesLabel} :{' '}
                        <strong>
                          {formatMoney(sess.mobileAndCardMinor, sess.currency)}
                        </strong>
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 font-medium ${
                          sess.varianceMinor === 0
                            ? 'bg-[#e6f4ef] text-[#176b54]'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {sess.varianceMinor === 0
                          ? labels.noVarianceLabel
                          : `${labels.variancePrefix} ${formatMoney(sess.varianceMinor, sess.currency)}`}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      ) : null}

      {/* ONGLET 3 : PLANNING ÉQUIPE */}
      {activeTab === 'schedule' && canReadSchedule ? (
        <div className="space-y-6">
          {canManageSchedule ? (
            <section className="rounded-3xl border border-[#e7dfd1] bg-white p-6 shadow-sm">
              <h2 className="text-base font-semibold text-[#14181f]">
                {labels.shiftCreateTitle}
              </h2>
              <form
                onSubmit={handleCreateShift}
                className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
              >
                <div>
                  <label className="block text-[11px] font-medium text-[#5a6270]">
                    {labels.staffMemberLabel}
                  </label>
                  <select
                    required
                    value={shiftStaffId}
                    onChange={(e) => setShiftStaffId(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#e7dfd1] bg-[#faf7f2] px-3 py-2 text-xs"
                  >
                    {staffOptions.map((m) => (
                      <option key={m.userId} value={m.userId}>
                        {m.fullName}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-[#5a6270]">
                    {labels.stationLabel}
                  </label>
                  <select
                    value={shiftStation}
                    onChange={(e) =>
                      setShiftStation(e.target.value as ShiftStation)
                    }
                    className="mt-1 w-full rounded-xl border border-[#e7dfd1] bg-[#faf7f2] px-3 py-2 text-xs"
                  >
                    {SHIFT_STATIONS.map((st) => (
                      <option key={st} value={st}>
                        {labels.stationLabels[st]}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-[#5a6270]">
                    {labels.roleTitleLabel}
                  </label>
                  <input
                    type="text"
                    required
                    value={shiftRoleLabel}
                    onChange={(e) => setShiftRoleLabel(e.target.value)}
                    placeholder={labels.roleTitlePlaceholder}
                    className="mt-1 w-full rounded-xl border border-[#e7dfd1] bg-[#faf7f2] px-3 py-2 text-xs"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-[#5a6270]">
                    {labels.startsAtLabel}
                  </label>
                  <input
                    type="datetime-local"
                    required
                    value={shiftStartsLocal}
                    onChange={(e) => setShiftStartsLocal(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#e7dfd1] bg-[#faf7f2] px-3 py-2 text-xs"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-[#5a6270]">
                    {labels.endsAtLabel}
                  </label>
                  <input
                    type="datetime-local"
                    required
                    value={shiftEndsLocal}
                    onChange={(e) => setShiftEndsLocal(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#e7dfd1] bg-[#faf7f2] px-3 py-2 text-xs"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-[#5a6270]">
                    {labels.shiftNotesLabel}
                  </label>
                  <input
                    type="text"
                    value={shiftNotes}
                    onChange={(e) => setShiftNotes(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#e7dfd1] bg-[#faf7f2] px-3 py-2 text-xs"
                  />
                </div>

                <div className="sm:col-span-2 lg:col-span-3 flex justify-end">
                  <button
                    type="submit"
                    disabled={creatingShift}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#14181f] px-4 py-2 text-xs font-semibold text-white hover:bg-[#232a36]"
                  >
                    <Plus className="h-3.5 w-3.5 text-[#d9b26f]" />
                    {creatingShift
                      ? labels.creatingShift
                      : labels.createShiftButton}
                  </button>
                </div>
              </form>
            </section>
          ) : null}

          <section className="space-y-3 rounded-3xl border border-[#e7dfd1] bg-white p-6 shadow-sm">
            <h2 className="text-base font-semibold text-[#14181f]">
              {labels.shiftsListTitle}
            </h2>
            {shifts.length === 0 ? (
              <p className="text-xs text-[#5a6270]">{labels.emptyShifts}</p>
            ) : (
              <div className="space-y-3">
                {shifts.map((shift) => (
                  <div
                    key={shift.id}
                    className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#efe8da] bg-[#fcfaf6] p-4"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-[#14181f]">
                          {shift.staffName}
                        </span>
                        <span className="rounded-full bg-[#f5ebd8] px-2.5 py-0.5 text-[11px] font-medium text-[#8b6429]">
                          {labels.stationLabels[shift.station]}
                        </span>
                        <span className="text-xs text-[#5a6270]">
                          {shift.roleLabel}
                        </span>
                      </div>
                      <p className="text-xs text-[#5a6270]">
                        {formatDateRangeFr(shift.startsAt, shift.endsAt)}
                        {shift.notes ? ` · ${shift.notes}` : ''}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {canManageSchedule ? (
                        <>
                          <select
                            value={shift.status}
                            onChange={(e) =>
                              void handleShiftStatusChange(
                                shift.id,
                                e.target.value as ShiftStatus
                              )
                            }
                            className="rounded-xl border border-[#e7dfd1] bg-white px-2.5 py-1.5 text-xs"
                          >
                            {SHIFT_STATUSES.map((st) => (
                              <option key={st} value={st}>
                                {labels.shiftStatusLabels[st]}
                              </option>
                            ))}
                          </select>

                          <button
                            type="button"
                            onClick={() => void handleDeleteShift(shift.id)}
                            aria-label={labels.deleteShiftButton}
                            className="rounded-xl border border-red-200 px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </>
                      ) : (
                        <span className="rounded-full border border-[#e7dfd1] bg-white px-2.5 py-1 text-xs font-medium text-[#14181f]">
                          {labels.shiftStatusLabels[shift.status]}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      ) : null}
    </div>
  );
}

