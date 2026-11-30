'use client';

import {
  ArrowLeft,
  Bike,
  CheckCircle2,
  Clock,
  ExternalLink,
  Loader2,
  MapPin,
  Navigation,
  Phone,
  Plus,
  Radio,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Truck,
} from 'lucide-react';
import Link from 'next/link';
import { type FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import type {
  CurrencyCode,
  DeliveryStatus,
  DeliveryVehicle,
} from '@/db/schema/enums';
import type { Dictionary } from '@/i18n';
import { DELIVERY_VEHICLES } from '@/lib/delivery/schemas';
import type { SerializedDeliveryRun } from '@/lib/delivery/serialize';
import { ACTIVE_DELIVERY_STATUSES } from '@/lib/delivery/state-machine';
import {
  formatMinorForInput,
  formatMoney,
  parseDisplayAmountToMinor,
} from '@/lib/money';

export interface SerializedDeliveryZone {
  id: string;
  establishmentId: string;
  name: string;
  description: string | null;
  feeMinor: number;
  minOrderMinor: number;
  currency: CurrencyCode;
  estimatedMinutes: number;
  centerLat: number | null;
  centerLng: number | null;
  radiusKm: number | null;
  isActive: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface SerializedDeliveryDriver {
  id: string;
  establishmentId: string;
  userId: string | null;
  fullName: string;
  phone: string;
  vehicleType: DeliveryVehicle;
  vehiclePlate: string | null;
  isActive: boolean;
  isAvailable: boolean;
  currentLat: number | null;
  currentLng: number | null;
  locationUpdatedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DeliveryStaffOption {
  userId: string;
  fullName: string;
}

interface DeliveryZonesAndDriversManagerProps {
  establishmentId: string;
  establishmentName: string;
  canManage: boolean;
  canUseCourier: boolean;
  initialZones: SerializedDeliveryZone[];
  initialDrivers: SerializedDeliveryDriver[];
  initialRuns: SerializedDeliveryRun[];
  staffOptions: DeliveryStaffOption[];
  labels: Dictionary['deliveryWorkspace'];
  currencyLabels: Dictionary['menuWorkspace']['currencyOptions'];
}

const ACTIVE_RUN_SET = new Set<DeliveryStatus>(ACTIVE_DELIVERY_STATUSES);

export function DeliveryZonesAndDriversManager({
  establishmentId,
  establishmentName,
  canManage,
  canUseCourier,
  initialZones,
  initialDrivers,
  initialRuns,
  staffOptions,
  labels,
  currencyLabels,
}: DeliveryZonesAndDriversManagerProps) {
  const [zones, setZones] = useState<SerializedDeliveryZone[]>(initialZones);
  const [drivers, setDrivers] =
    useState<SerializedDeliveryDriver[]>(initialDrivers);
  const [runs, setRuns] = useState<SerializedDeliveryRun[]>(initialRuns);
  const [activeTab, setActiveTab] = useState<'dispatch' | 'zones' | 'drivers'>(
    initialRuns.length > 0 ? 'dispatch' : 'zones'
  );
  const [runStatusFilter, setRunStatusFilter] = useState<'all' | DeliveryStatus>(
    'all'
  );
  const [selectedDriverByRun, setSelectedDriverByRun] = useState<
    Record<string, string>
  >({});
  const [streamConnected, setStreamConnected] = useState(false);
  const [refreshingRuns, setRefreshingRuns] = useState(false);
  const [feedbackSuccess, setFeedbackSuccess] = useState<string | null>(null);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);

  // Formulaire zone
  const [zoneName, setZoneName] = useState('');
  const [zoneDesc, setZoneDesc] = useState('');
  const [zoneFeeInput, setZoneFeeInput] = useState('1500');
  const [zoneMinInput, setZoneMinInput] = useState('5000');
  const [zoneCurrency, setZoneCurrency] = useState<CurrencyCode>('XOF');
  const [zoneEtaInput, setZoneEtaInput] = useState('35');
  const [zoneIsActive, setZoneIsActive] = useState(true);
  const [creatingZone, setCreatingZone] = useState(false);

  // Édition rapide d'une zone
  const [editingZoneId, setEditingZoneId] = useState<string | null>(null);
  const [editZoneName, setEditZoneName] = useState('');
  const [editZoneFee, setEditZoneFee] = useState('');
  const [editZoneMin, setEditZoneMin] = useState('');
  const [editZoneEta, setEditZoneEta] = useState('');
  const [editZoneCurrency, setEditZoneCurrency] = useState<CurrencyCode>('XOF');

  // Formulaire livreur
  const [driverName, setDriverName] = useState('');
  const [driverPhone, setDriverPhone] = useState('');
  const [driverVehicle, setDriverVehicle] = useState<DeliveryVehicle>('moto');
  const [driverPlate, setDriverPlate] = useState('');
  const [driverUserId, setDriverUserId] = useState('');
  const [driverAvailable, setDriverAvailable] = useState(true);
  const [creatingDriver, setCreatingDriver] = useState(false);

  const [busyId, setBusyId] = useState<string | null>(null);

  const fetchRuns = useCallback(async () => {
    setRefreshingRuns(true);
    try {
      const res = await fetch(
        `/api/establishments/${encodeURIComponent(establishmentId)}/deliveries`,
        { cache: 'no-store' }
      );
      if (!res.ok) return;
      const data = (await res.json()) as {
        deliveries?: SerializedDeliveryRun[];
      };
      if (data.deliveries) {
        setRuns(data.deliveries);
      }
    } catch {
      // Conserver état courant
    } finally {
      setRefreshingRuns(false);
    }
  }, [establishmentId]);

  useEffect(() => {
    const source = new EventSource(
      `/api/establishments/${encodeURIComponent(establishmentId)}/deliveries/stream`
    );
    source.addEventListener('ready', () => {
      setStreamConnected(true);
    });
    source.addEventListener('delivery', () => {
      void fetchRuns();
    });
    source.onerror = () => {
      setStreamConnected(false);
    };
    return () => {
      source.close();
    };
  }, [establishmentId, fetchRuns]);

  const stats = useMemo(
    () => ({
      activeZonesCount: zones.filter((z) => z.isActive).length,
      availableDriversCount: drivers.filter((d) => d.isActive && d.isAvailable)
        .length,
      activeDeliveriesCount: runs.filter((r) => ACTIVE_RUN_SET.has(r.status))
        .length,
    }),
    [zones, drivers, runs]
  );

  const filteredRuns = useMemo(() => {
    if (runStatusFilter === 'all') return runs;
    return runs.filter((r) => r.status === runStatusFilter);
  }, [runs, runStatusFilter]);

  async function handleDispatch(
    deliveryId: string,
    mode: 'auto' | 'manual',
    driverId?: string
  ) {
    setBusyId(deliveryId);
    clearFeedback();
    try {
      const res = await fetch(
        `/api/establishments/${encodeURIComponent(establishmentId)}/deliveries/${encodeURIComponent(deliveryId)}/dispatch`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(
            mode === 'auto' ? { mode: 'auto' } : { mode: 'manual', driverId }
          ),
        }
      );
      const data = (await res.json()) as {
        delivery?: SerializedDeliveryRun;
        error?: { message?: string };
      };
      if (!res.ok || !data.delivery) {
        setFeedbackError(data.error?.message ?? labels.genericError);
        return;
      }
      const updated = data.delivery;
      setRuns((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      setFeedbackSuccess(labels.savedMessage);
    } catch {
      setFeedbackError(labels.genericError);
    } finally {
      setBusyId(null);
    }
  }

  function clearFeedback() {
    setFeedbackSuccess(null);
    setFeedbackError(null);
  }

  async function handleCreateZone(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    clearFeedback();

    const feeMinor = parseDisplayAmountToMinor(zoneFeeInput, zoneCurrency);
    const minOrderMinor = parseDisplayAmountToMinor(zoneMinInput, zoneCurrency);
    const estimatedMinutes = Number.parseInt(zoneEtaInput, 10);

    if (
      feeMinor === null ||
      minOrderMinor === null ||
      !Number.isFinite(estimatedMinutes) ||
      estimatedMinutes < 5
    ) {
      setFeedbackError(labels.invalidPriceError);
      return;
    }

    setCreatingZone(true);
    try {
      const res = await fetch(
        `/api/establishments/${encodeURIComponent(establishmentId)}/delivery/zones`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: zoneName,
            description: zoneDesc.trim() || null,
            feeMinor,
            minOrderMinor,
            currency: zoneCurrency,
            estimatedMinutes,
            isActive: zoneIsActive,
          }),
        }
      );

      const data = (await res.json()) as {
        zone?: SerializedDeliveryZone;
        error?: { message?: string };
      };

      if (!res.ok || !data.zone) {
        setFeedbackError(data.error?.message ?? labels.genericError);
        return;
      }

      const created = data.zone;
      setZones((prev) => [...prev, created]);
      setZoneName('');
      setZoneDesc('');
      setFeedbackSuccess(labels.savedMessage);
    } catch {
      setFeedbackError(labels.genericError);
    } finally {
      setCreatingZone(false);
    }
  }

  function beginEditZone(zone: SerializedDeliveryZone) {
    clearFeedback();
    setEditingZoneId(zone.id);
    setEditZoneName(zone.name);
    setEditZoneFee(formatMinorForInput(zone.feeMinor, zone.currency));
    setEditZoneMin(formatMinorForInput(zone.minOrderMinor, zone.currency));
    setEditZoneEta(String(zone.estimatedMinutes));
    setEditZoneCurrency(zone.currency);
  }

  async function handleSaveZoneEdit(zone: SerializedDeliveryZone) {
    clearFeedback();
    const feeMinor = parseDisplayAmountToMinor(editZoneFee, editZoneCurrency);
    const minOrderMinor = parseDisplayAmountToMinor(
      editZoneMin,
      editZoneCurrency
    );
    const estimatedMinutes = Number.parseInt(editZoneEta, 10);

    if (
      feeMinor === null ||
      minOrderMinor === null ||
      !Number.isFinite(estimatedMinutes) ||
      estimatedMinutes < 5
    ) {
      setFeedbackError(labels.invalidPriceError);
      return;
    }

    await patchZone(zone.id, {
      name: editZoneName,
      feeMinor,
      minOrderMinor,
      currency: editZoneCurrency,
      estimatedMinutes,
    });
    setEditingZoneId(null);
  }

  async function patchZone(
    zoneId: string,
    payload: Record<string, unknown>
  ): Promise<void> {
    setBusyId(zoneId);
    clearFeedback();
    try {
      const res = await fetch(
        `/api/establishments/${encodeURIComponent(establishmentId)}/delivery/zones/${encodeURIComponent(zoneId)}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        }
      );
      const data = (await res.json()) as {
        zone?: SerializedDeliveryZone;
        error?: { message?: string };
      };
      if (!res.ok || !data.zone) {
        setFeedbackError(data.error?.message ?? labels.genericError);
        return;
      }
      const updated = data.zone;
      setZones((prev) => prev.map((z) => (z.id === updated.id ? updated : z)));
      setFeedbackSuccess(labels.savedMessage);
    } catch {
      setFeedbackError(labels.genericError);
    } finally {
      setBusyId(null);
    }
  }

  async function handleDeleteZone(zoneId: string) {
    if (!window.confirm(labels.confirmDeleteZone)) {
      return;
    }
    setBusyId(zoneId);
    clearFeedback();
    try {
      const res = await fetch(
        `/api/establishments/${encodeURIComponent(establishmentId)}/delivery/zones/${encodeURIComponent(zoneId)}`,
        { method: 'DELETE' }
      );
      const data = (await res.json()) as { error?: { message?: string } };
      if (!res.ok) {
        setFeedbackError(data.error?.message ?? labels.genericError);
        return;
      }
      setZones((prev) => prev.filter((z) => z.id !== zoneId));
      setFeedbackSuccess(labels.savedMessage);
    } catch {
      setFeedbackError(labels.genericError);
    } finally {
      setBusyId(null);
    }
  }

  async function handleCreateDriver(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    clearFeedback();
    setCreatingDriver(true);

    try {
      const res = await fetch(
        `/api/establishments/${encodeURIComponent(establishmentId)}/delivery/drivers`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            fullName: driverName,
            phone: driverPhone,
            vehicleType: driverVehicle,
            vehiclePlate: driverPlate.trim() || null,
            userId: driverUserId || null,
            isActive: true,
            isAvailable: driverAvailable,
          }),
        }
      );

      const data = (await res.json()) as {
        driver?: SerializedDeliveryDriver;
        error?: { message?: string };
      };

      if (!res.ok || !data.driver) {
        setFeedbackError(data.error?.message ?? labels.genericError);
        return;
      }

      const created = data.driver;
      setDrivers((prev) => [...prev, created]);
      setDriverName('');
      setDriverPhone('');
      setDriverPlate('');
      setDriverUserId('');
      setFeedbackSuccess(labels.savedMessage);
    } catch {
      setFeedbackError(labels.genericError);
    } finally {
      setCreatingDriver(false);
    }
  }

  async function patchDriver(
    driverId: string,
    payload: Record<string, unknown>
  ): Promise<void> {
    setBusyId(driverId);
    clearFeedback();
    try {
      const res = await fetch(
        `/api/establishments/${encodeURIComponent(establishmentId)}/delivery/drivers/${encodeURIComponent(driverId)}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        }
      );
      const data = (await res.json()) as {
        driver?: SerializedDeliveryDriver;
        error?: { message?: string };
      };
      if (!res.ok || !data.driver) {
        setFeedbackError(data.error?.message ?? labels.genericError);
        return;
      }
      const updated = data.driver;
      setDrivers((prev) =>
        prev.map((d) => (d.id === updated.id ? updated : d))
      );
      setFeedbackSuccess(labels.savedMessage);
    } catch {
      setFeedbackError(labels.genericError);
    } finally {
      setBusyId(null);
    }
  }

  async function handleDeleteDriver(driverId: string) {
    if (!window.confirm(labels.confirmDeleteDriver)) {
      return;
    }
    setBusyId(driverId);
    clearFeedback();
    try {
      const res = await fetch(
        `/api/establishments/${encodeURIComponent(establishmentId)}/delivery/drivers/${encodeURIComponent(driverId)}`,
        { method: 'DELETE' }
      );
      const data = (await res.json()) as { error?: { message?: string } };
      if (!res.ok) {
        setFeedbackError(data.error?.message ?? labels.genericError);
        return;
      }
      setDrivers((prev) => prev.filter((d) => d.id !== driverId));
      setFeedbackSuccess(labels.savedMessage);
    } catch {
      setFeedbackError(labels.genericError);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="qa-obsidian-stage rounded-[2rem] p-6 text-white shadow-xl sm:p-8">
        <div className="relative z-10">
          <Link
            href="/espace"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#dfc084] transition hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            {labels.backToWorkspace}
          </Link>

          <div className="mt-3 flex flex-wrap items-start justify-between gap-4">
            <div>
              <h1 className="font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
                {labels.pageTitle}
              </h1>
              <p className="mt-1 text-sm text-[#c4cddb]">
                {establishmentName} · {labels.pageSubtitle}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
                  streamConnected
                    ? 'border border-emerald-400/30 bg-emerald-500/15 text-emerald-300'
                    : 'border border-[#dfc084]/35 bg-[#dfc084]/15 text-[#ead098]'
                }`}
              >
                <Radio
                  className={`h-3 w-3 ${streamConnected ? 'animate-pulse' : ''}`}
                />
                {streamConnected ? labels.liveConnected : labels.liveReconnecting}
              </span>

              {canUseCourier ? (
                <Link
                  href="/espace/livreur"
                  className="qa-gold-btn inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold"
                >
                  <Bike className="h-3.5 w-3.5" />
                  {labels.openCourierAppButton}
                </Link>
              ) : null}
            </div>
          </div>

          {!canManage ? (
            <div className="mt-4 flex items-center gap-2 rounded-2xl border border-white/12 bg-white/[0.06] px-4 py-3 text-xs text-[#ead098]">
              <ShieldAlert className="h-4 w-4 shrink-0" />
              <span>{labels.readOnlyNotice}</span>
            </div>
          ) : null}

          <div className="mt-6 grid gap-3 sm:grid-cols-3">
            <div className="rounded-2xl border border-white/10 bg-white/[0.06] p-4">
              <p className="text-xs text-[#9ca7b8]">{labels.statsZones}</p>
              <p className="font-display mt-1 text-2xl font-bold text-emerald-300">
                {stats.activeZonesCount}
              </p>
            </div>
            <div className="rounded-2xl border border-white/10 bg-white/[0.06] p-4">
              <p className="text-xs text-[#9ca7b8]">{labels.statsDrivers}</p>
              <p className="font-display mt-1 text-2xl font-bold text-[#dfc084]">
                {stats.availableDriversCount}
              </p>
            </div>
            <div className="rounded-2xl border border-white/10 bg-white/[0.06] p-4">
              <p className="text-xs text-[#9ca7b8]">{labels.statsActiveRuns}</p>
              <p className="font-display mt-1 text-2xl font-bold text-white">
                {stats.activeDeliveriesCount}
              </p>
            </div>
          </div>
        </div>
      </div>

      {feedbackSuccess ? (
        <div className="flex items-center gap-2 rounded-2xl border border-[#b5dfd1] bg-[#e6f4ef] px-4 py-3 text-xs font-medium text-[#176b54]">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{feedbackSuccess}</span>
        </div>
      ) : null}

      {feedbackError ? (
        <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
          {feedbackError}
        </div>
      ) : null}

      {/* Onglets */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('dispatch')}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition ${
              activeTab === 'dispatch'
                ? 'bg-[#14181f] text-white'
                : 'border border-[#e7dfd1] bg-white text-[#5a6270] hover:text-[#14181f]'
            }`}
          >
            <Truck className="h-3.5 w-3.5 text-[#d9b26f]" />
            {labels.tabDispatch} ({runs.length})
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('zones')}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition ${
              activeTab === 'zones'
                ? 'bg-[#14181f] text-white'
                : 'border border-[#e7dfd1] bg-white text-[#5a6270] hover:text-[#14181f]'
            }`}
          >
            <MapPin className="h-3.5 w-3.5 text-[#d9b26f]" />
            {labels.tabZones} ({zones.length})
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('drivers')}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition ${
              activeTab === 'drivers'
                ? 'bg-[#14181f] text-white'
                : 'border border-[#e7dfd1] bg-white text-[#5a6270] hover:text-[#14181f]'
            }`}
          >
            <Bike className="h-3.5 w-3.5 text-[#d9b26f]" />
            {labels.tabDrivers} ({drivers.length})
          </button>
        </div>

        {activeTab === 'dispatch' ? (
          <button
            type="button"
            onClick={() => void fetchRuns()}
            disabled={refreshingRuns}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#e7dfd1] bg-white px-3.5 py-2 text-xs font-medium text-[#14181f] hover:border-[#b88a44]"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${refreshingRuns ? 'animate-spin' : ''}`}
            />
            {labels.refreshButton}
          </button>
        ) : null}
      </div>

      {activeTab === 'dispatch' ? (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {(
              [
                ['all', labels.filterAllStatuses],
                ['pending_dispatch', labels.statusLabels.pending_dispatch],
                ['assigned', labels.statusLabels.assigned],
                ['accepted', labels.statusLabels.accepted],
                ['picked_up', labels.statusLabels.picked_up],
                ['en_route', labels.statusLabels.en_route],
                ['delivered', labels.statusLabels.delivered],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setRunStatusFilter(key)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                  runStatusFilter === key
                    ? 'bg-[#8b6429] text-white'
                    : 'border border-[#e7dfd1] bg-white text-[#5a6270] hover:text-[#14181f]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {filteredRuns.length === 0 ? (
            <div className="rounded-3xl border border-[#e7dfd1] bg-white p-8 text-center text-sm text-[#5a6270]">
              {labels.emptyRuns}
            </div>
          ) : (
            <div className="space-y-4">
              {filteredRuns.map((run) => {
                const isBusy = busyId === run.id;
                const canDispatch =
                  canManage &&
                  (run.status === 'pending_dispatch' ||
                    run.status === 'assigned');
                const chosenDriverId =
                  selectedDriverByRun[run.id] ?? run.driverId ?? '';

                return (
                  <article
                    key={run.id}
                    className="space-y-3 rounded-3xl border border-[#e7dfd1] bg-white p-5 shadow-sm"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-bold text-[#8b6429]">
                            {run.orderNumber}
                          </span>
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                              run.status === 'delivered'
                                ? 'bg-[#e6f4ef] text-[#176b54]'
                                : run.status === 'pending_dispatch'
                                  ? 'bg-[#f5ebd8] text-[#8b6429]'
                                  : 'bg-[#14181f] text-[#d9b26f]'
                            }`}
                          >
                            {labels.statusLabels[run.status]}
                          </span>
                        </div>

                        <p className="mt-1 text-base font-semibold text-[#14181f]">
                          {run.customerName} · {run.customerPhone}
                        </p>
                        <p className="text-xs text-[#5a6270]">
                          {run.zoneName} · {run.deliveryAddress}
                        </p>
                      </div>

                      <div className="text-right">
                        <p className="text-sm font-semibold text-[#14181f]">
                          {formatMoney(run.orderTotalMinor, run.currency)}
                        </p>
                        <p className="text-xs text-[#5a6270]">
                          {labels.driverPrefix}{' '}
                          <strong className="text-[#14181f]">
                            {run.driverName ?? labels.unassignedLabel}
                          </strong>
                        </p>
                      </div>
                    </div>

                    {run.driverLat !== null && run.driverLng !== null ? (
                      <p className="inline-flex items-center gap-1.5 rounded-xl bg-[#faf7f2] px-3 py-1.5 font-mono text-[11px] text-[#5a6270]">
                        <Navigation className="h-3 w-3 text-[#176b54]" />
                        {labels.gpsPositionPrefix} {run.driverLat.toFixed(5)},{' '}
                        {run.driverLng.toFixed(5)}
                      </p>
                    ) : null}

                    {run.status === 'delivered' ? (
                      <div className="flex flex-wrap items-center gap-2 border-t border-[#efe8da] pt-3 text-xs">
                        {run.proofVerifiedOtp ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#e6f4ef] px-3 py-1 font-medium text-[#176b54]">
                            <ShieldCheck className="h-3.5 w-3.5" />
                            {labels.otpVerifiedBadge}
                          </span>
                        ) : null}
                        {run.hasProofPhoto ? (
                          <a
                            href={`/api/establishments/${encodeURIComponent(establishmentId)}/deliveries/${encodeURIComponent(run.id)}/proof`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 rounded-full border border-[#e7dfd1] bg-[#faf7f2] px-3 py-1 font-medium text-[#14181f] hover:border-[#b88a44]"
                          >
                            <ExternalLink className="h-3.5 w-3.5 text-[#8b6429]" />
                            {labels.proofPhotoLabel}
                          </a>
                        ) : null}
                      </div>
                    ) : null}

                    {canDispatch ? (
                      <div className="flex flex-wrap items-center gap-2 border-t border-[#efe8da] pt-3">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleDispatch(run.id, 'auto')}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-[#14181f] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#232a36] disabled:opacity-60"
                        >
                          <Sparkles className="h-3.5 w-3.5 text-[#d9b26f]" />
                          {labels.autoDispatchButton}
                        </button>

                        <select
                          value={chosenDriverId}
                          onChange={(e) =>
                            setSelectedDriverByRun((prev) => ({
                              ...prev,
                              [run.id]: e.target.value,
                            }))
                          }
                          className="rounded-xl border border-[#e7dfd1] bg-[#faf7f2] px-3 py-2 text-xs text-[#14181f]"
                        >
                          <option value="">
                            {labels.manualAssignSelectPlaceholder}
                          </option>
                          {drivers
                            .filter((d) => d.isActive)
                            .map((d) => (
                              <option key={d.id} value={d.id}>
                                {d.fullName} ({labels.vehicleLabels[d.vehicleType]})
                              </option>
                            ))}
                        </select>

                        <button
                          type="button"
                          disabled={isBusy || !chosenDriverId}
                          onClick={() =>
                            void handleDispatch(
                              run.id,
                              'manual',
                              chosenDriverId
                            )
                          }
                          className="rounded-xl border border-[#e7dfd1] bg-white px-3.5 py-2 text-xs font-semibold text-[#14181f] hover:border-[#b88a44] disabled:opacity-50"
                        >
                          {run.driverId
                            ? labels.reassignButton
                            : labels.manualAssignButton}
                        </button>
                      </div>
                    ) : null}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      ) : activeTab === 'zones' ? (
        <div className="grid gap-6 lg:grid-cols-3">
          {canManage ? (
            <form
              onSubmit={handleCreateZone}
              className="space-y-4 self-start rounded-3xl border border-[#e7dfd1] bg-white p-6 shadow-sm"
            >
              <h2 className="text-base font-semibold text-[#14181f]">
                {labels.newZoneHeading}
              </h2>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#5a6270]">
                  {labels.zoneNameLabel}
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={80}
                  value={zoneName}
                  onChange={(e) => setZoneName(e.target.value)}
                  placeholder={labels.zoneNamePlaceholder}
                  className="w-full rounded-xl border border-[#e7dfd1] bg-[#faf7f2] px-3.5 py-2 text-sm text-[#14181f] focus:border-[#b88a44] focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#5a6270]">
                  {labels.zoneDescLabel}
                </label>
                <textarea
                  rows={2}
                  maxLength={240}
                  value={zoneDesc}
                  onChange={(e) => setZoneDesc(e.target.value)}
                  placeholder={labels.zoneDescPlaceholder}
                  className="w-full rounded-xl border border-[#e7dfd1] bg-[#faf7f2] px-3.5 py-2 text-sm text-[#14181f] focus:border-[#b88a44] focus:bg-white focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#5a6270]">
                    {labels.zoneFeeLabel}
                  </label>
                  <input
                    type="text"
                    required
                    value={zoneFeeInput}
                    onChange={(e) => setZoneFeeInput(e.target.value)}
                    className="w-full rounded-xl border border-[#e7dfd1] bg-[#faf7f2] px-3 py-2 text-sm text-[#14181f] focus:border-[#b88a44] focus:bg-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#5a6270]">
                    {labels.zoneMinOrderLabel}
                  </label>
                  <input
                    type="text"
                    required
                    value={zoneMinInput}
                    onChange={(e) => setZoneMinInput(e.target.value)}
                    className="w-full rounded-xl border border-[#e7dfd1] bg-[#faf7f2] px-3 py-2 text-sm text-[#14181f] focus:border-[#b88a44] focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#5a6270]">
                    {labels.zoneCurrencyLabel}
                  </label>
                  <select
                    value={zoneCurrency}
                    onChange={(e) =>
                      setZoneCurrency(e.target.value as CurrencyCode)
                    }
                    className="w-full rounded-xl border border-[#e7dfd1] bg-[#faf7f2] px-3 py-2 text-sm text-[#14181f] focus:border-[#b88a44] focus:bg-white focus:outline-none"
                  >
                    {(['XOF', 'XAF', 'EUR'] as const).map((code) => (
                      <option key={code} value={code}>
                        {currencyLabels[code]}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-[#5a6270]">
                    {labels.zoneEtaLabel}
                  </label>
                  <input
                    type="number"
                    min={5}
                    max={240}
                    required
                    value={zoneEtaInput}
                    onChange={(e) => setZoneEtaInput(e.target.value)}
                    className="w-full rounded-xl border border-[#e7dfd1] bg-[#faf7f2] px-3 py-2 text-sm text-[#14181f] focus:border-[#b88a44] focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs text-[#14181f]">
                <input
                  type="checkbox"
                  checked={zoneIsActive}
                  onChange={(e) => setZoneIsActive(e.target.checked)}
                  className="h-4 w-4 rounded border-[#e7dfd1] accent-[#14181f]"
                />
                {labels.zoneActiveLabel}
              </label>

              <button
                type="submit"
                disabled={creatingZone}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#14181f] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#232a36] disabled:opacity-60"
              >
                {creatingZone ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[#d9b26f]" />
                ) : (
                  <Plus className="h-3.5 w-3.5 text-[#d9b26f]" />
                )}
                {creatingZone ? labels.creatingZone : labels.createZoneButton}
              </button>
            </form>
          ) : null}

          <div
            className={`space-y-4 ${canManage ? 'lg:col-span-2' : 'lg:col-span-3'}`}
          >
            {zones.length === 0 ? (
              <div className="rounded-3xl border border-[#e7dfd1] bg-white p-8 text-center text-sm text-[#5a6270]">
                {labels.emptyZones}
              </div>
            ) : (
              zones.map((zone) => {
                const isEditing = editingZoneId === zone.id;
                const isBusy = busyId === zone.id;

                return (
                  <div
                    key={zone.id}
                    className="rounded-3xl border border-[#e7dfd1] bg-white p-5 shadow-sm"
                  >
                    {isEditing && canManage ? (
                      <div className="space-y-3">
                        <input
                          type="text"
                          value={editZoneName}
                          onChange={(e) => setEditZoneName(e.target.value)}
                          className="w-full rounded-xl border border-[#e7dfd1] bg-[#faf7f2] px-3 py-2 text-sm font-medium text-[#14181f]"
                        />
                        <div className="grid grid-cols-3 gap-2.5">
                          <input
                            type="text"
                            value={editZoneFee}
                            onChange={(e) => setEditZoneFee(e.target.value)}
                            className="rounded-xl border border-[#e7dfd1] bg-[#faf7f2] px-3 py-2 text-xs"
                          />
                          <input
                            type="text"
                            value={editZoneMin}
                            onChange={(e) => setEditZoneMin(e.target.value)}
                            className="rounded-xl border border-[#e7dfd1] bg-[#faf7f2] px-3 py-2 text-xs"
                          />
                          <input
                            type="number"
                            value={editZoneEta}
                            onChange={(e) => setEditZoneEta(e.target.value)}
                            className="rounded-xl border border-[#e7dfd1] bg-[#faf7f2] px-3 py-2 text-xs"
                          />
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleSaveZoneEdit(zone)}
                            className="rounded-xl bg-[#14181f] px-3.5 py-2 text-xs font-semibold text-white"
                          >
                            {labels.saveButton}
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingZoneId(null)}
                            className="rounded-xl border border-[#e7dfd1] bg-white px-3.5 py-2 text-xs font-medium text-[#5a6270]"
                          >
                            {labels.cancelButton}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-start justify-between gap-4">
                        <div className="space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-base font-semibold text-[#14181f]">
                              {zone.name}
                            </h3>
                            <span
                              className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                                zone.isActive
                                  ? 'bg-[#e6f4ef] text-[#176b54]'
                                  : 'bg-[#ece6db] text-[#5a6270]'
                              }`}
                            >
                              {zone.isActive
                                ? labels.activeBadge
                                : labels.inactiveBadge}
                            </span>
                          </div>
                          {zone.description ? (
                            <p className="text-xs text-[#5a6270]">
                              {zone.description}
                            </p>
                          ) : null}
                          <div className="flex flex-wrap gap-3 pt-1 text-xs text-[#14181f]">
                            <span>
                              <span className="text-[#5a6270]">
                                {labels.zoneFeeLabel} :
                              </span>{' '}
                              <strong>
                                {formatMoney(zone.feeMinor, zone.currency)}
                              </strong>
                            </span>
                            <span>
                              <span className="text-[#5a6270]">
                                {labels.zoneMinOrderLabel} :
                              </span>{' '}
                              <strong>
                                {formatMoney(zone.minOrderMinor, zone.currency)}
                              </strong>
                            </span>
                            <span className="inline-flex items-center gap-1 text-[#5a6270]">
                              <Clock className="h-3.5 w-3.5 text-[#8b6429]" />
                              {zone.estimatedMinutes} min
                            </span>
                          </div>
                        </div>

                        {canManage ? (
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => beginEditZone(zone)}
                              className="rounded-xl border border-[#e7dfd1] bg-[#faf7f2] px-3 py-1.5 text-xs font-medium text-[#14181f] hover:border-[#b88a44]"
                            >
                              {labels.editButton}
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                void patchZone(zone.id, {
                                  isActive: !zone.isActive,
                                })
                              }
                              className="rounded-xl border border-[#e7dfd1] bg-white px-3 py-1.5 text-xs font-medium text-[#5a6270] hover:text-[#14181f]"
                            >
                              {labels.toggleActiveButton}
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleDeleteZone(zone.id)}
                              aria-label={labels.deleteButton}
                              className="rounded-xl border border-[#e7dfd1] bg-white p-1.5 text-red-600 hover:bg-red-50"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ) : null}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-3">
          {canManage ? (
            <form
              onSubmit={handleCreateDriver}
              className="space-y-4 self-start rounded-3xl border border-[#e7dfd1] bg-white p-6 shadow-sm"
            >
              <h2 className="text-base font-semibold text-[#14181f]">
                {labels.newDriverHeading}
              </h2>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#5a6270]">
                  {labels.driverNameLabel}
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={80}
                  value={driverName}
                  onChange={(e) => setDriverName(e.target.value)}
                  placeholder={labels.driverNamePlaceholder}
                  className="w-full rounded-xl border border-[#e7dfd1] bg-[#faf7f2] px-3.5 py-2 text-sm text-[#14181f] focus:border-[#b88a44] focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#5a6270]">
                  {labels.driverPhoneLabel}
                </label>
                <input
                  type="tel"
                  required
                  minLength={6}
                  maxLength={25}
                  value={driverPhone}
                  onChange={(e) => setDriverPhone(e.target.value)}
                  placeholder={labels.driverPhonePlaceholder}
                  className="w-full rounded-xl border border-[#e7dfd1] bg-[#faf7f2] px-3.5 py-2 text-sm text-[#14181f] focus:border-[#b88a44] focus:bg-white focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#5a6270]">
                    {labels.driverVehicleLabel}
                  </label>
                  <select
                    value={driverVehicle}
                    onChange={(e) =>
                      setDriverVehicle(e.target.value as DeliveryVehicle)
                    }
                    className="w-full rounded-xl border border-[#e7dfd1] bg-[#faf7f2] px-3 py-2 text-sm text-[#14181f]"
                  >
                    {DELIVERY_VEHICLES.map((v) => (
                      <option key={v} value={v}>
                        {labels.vehicleLabels[v]}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-[#5a6270]">
                    {labels.driverPlateLabel}
                  </label>
                  <input
                    type="text"
                    maxLength={30}
                    value={driverPlate}
                    onChange={(e) => setDriverPlate(e.target.value)}
                    placeholder={labels.driverPlatePlaceholder}
                    className="w-full rounded-xl border border-[#e7dfd1] bg-[#faf7f2] px-3 py-2 text-sm text-[#14181f]"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#5a6270]">
                  {labels.driverMemberLabel}
                </label>
                <select
                  value={driverUserId}
                  onChange={(e) => setDriverUserId(e.target.value)}
                  className="w-full rounded-xl border border-[#e7dfd1] bg-[#faf7f2] px-3 py-2 text-sm text-[#14181f]"
                >
                  <option value="">{labels.driverNoMemberOption}</option>
                  {staffOptions.map((member) => (
                    <option key={member.userId} value={member.userId}>
                      {member.fullName}
                    </option>
                  ))}
                </select>
              </div>

              <label className="flex items-center gap-2 text-xs text-[#14181f]">
                <input
                  type="checkbox"
                  checked={driverAvailable}
                  onChange={(e) => setDriverAvailable(e.target.checked)}
                  className="h-4 w-4 rounded border-[#e7dfd1] accent-[#14181f]"
                />
                {labels.driverAvailableLabel}
              </label>

              <button
                type="submit"
                disabled={creatingDriver}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#14181f] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#232a36] disabled:opacity-60"
              >
                {creatingDriver ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[#d9b26f]" />
                ) : (
                  <Plus className="h-3.5 w-3.5 text-[#d9b26f]" />
                )}
                {creatingDriver
                  ? labels.creatingDriver
                  : labels.createDriverButton}
              </button>
            </form>
          ) : null}

          <div
            className={`space-y-4 ${canManage ? 'lg:col-span-2' : 'lg:col-span-3'}`}
          >
            {drivers.length === 0 ? (
              <div className="rounded-3xl border border-[#e7dfd1] bg-white p-8 text-center text-sm text-[#5a6270]">
                {labels.emptyDrivers}
              </div>
            ) : (
              drivers.map((driver) => {
                const isBusy = busyId === driver.id;
                return (
                  <div
                    key={driver.id}
                    className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-[#e7dfd1] bg-white p-5 shadow-sm"
                  >
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#faf7f2] text-[#8b6429]">
                          <Truck className="h-4 w-4" />
                        </span>
                        <h3 className="text-base font-semibold text-[#14181f]">
                          {driver.fullName}
                        </h3>
                        <span className="rounded-full border border-[#e7dfd1] bg-[#faf7f2] px-2.5 py-0.5 text-[11px] font-medium text-[#8b6429]">
                          {labels.vehicleLabels[driver.vehicleType]}
                          {driver.vehiclePlate
                            ? ` · ${driver.vehiclePlate}`
                            : ''}
                        </span>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                            driver.isAvailable && driver.isActive
                              ? 'bg-[#e6f4ef] text-[#176b54]'
                              : 'bg-[#ece6db] text-[#5a6270]'
                          }`}
                        >
                          {driver.isAvailable && driver.isActive
                            ? labels.availableBadge
                            : labels.busyBadge}
                        </span>
                      </div>

                      <p className="inline-flex items-center gap-1.5 text-xs text-[#5a6270]">
                        <Phone className="h-3.5 w-3.5 text-[#8b6429]" />
                        {driver.phone}
                      </p>
                    </div>

                    {canManage ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            void patchDriver(driver.id, {
                              isAvailable: !driver.isAvailable,
                            })
                          }
                          className="rounded-xl border border-[#e7dfd1] bg-[#faf7f2] px-3 py-1.5 text-xs font-medium text-[#14181f] hover:border-[#b88a44]"
                        >
                          {labels.toggleAvailableButton}
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleDeleteDriver(driver.id)}
                          aria-label={labels.deleteButton}
                          className="rounded-xl border border-[#e7dfd1] bg-white p-1.5 text-red-600 hover:bg-red-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ) : null}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}

