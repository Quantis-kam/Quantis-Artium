'use client';

import {
  ArrowLeft,
  CalendarCheck2,
  Compass,
  ExternalLink,
  Mail,
  Pencil,
  Phone,
  Plus,
  Trash2,
  Users,
} from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState, type FormEvent } from 'react';
import type {
  CurrencyCode,
  ReservationStatus,
  ResourceKind,
  RoomCategory,
} from '@/db/schema/enums';
import type { Dictionary } from '@/i18n';
import {
  formatDateRangeFr,
  getReservationStatusBadgeClasses,
} from '@/lib/date';
import {
  formatMinorForInput,
  formatMoney,
  parseDisplayAmountToMinor,
} from '@/lib/money';
import { getPublicBookingPath } from '@/lib/qr';

export interface SerializedBookableResource {
  id: string;
  establishmentId: string;
  kind: ResourceKind;
  code: string;
  name: string;
  capacity: number;
  basePriceMinor: number;
  currency: CurrencyCode;
  sceneId: string | null;
  sceneTitle: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SerializedReservation {
  id: string;
  establishmentId: string;
  resourceId: string | null;
  resourceCode: string | null;
  resourceName: string | null;
  customerUserId: string | null;
  reservationCode: string;
  kind: ResourceKind;
  guestName: string;
  guestPhone: string;
  guestEmail: string | null;
  partySize: number;
  startsAt: string;
  endsAt: string;
  status: ReservationStatus;
  depositMinor: number;
  currency: CurrencyCode;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SceneSelectOption {
  id: string;
  title: string;
  roomCategory: RoomCategory;
}

interface ReservationsManagerProps {
  establishmentId: string;
  establishmentSlug: string;
  establishmentName: string;
  canManage: boolean;
  initialResources: SerializedBookableResource[];
  initialReservations: SerializedReservation[];
  scenes: SceneSelectOption[];
  defaultStartLocal: string;
  defaultEndLocal: string;
  labels: Dictionary['reservationsWorkspace'];
}

export function ReservationsManager({
  establishmentId,
  establishmentSlug,
  establishmentName,
  canManage,
  initialResources,
  initialReservations,
  scenes,
  defaultStartLocal,
  defaultEndLocal,
  labels,
}: ReservationsManagerProps) {
  const [activeTab, setActiveTab] = useState<'planning' | 'resources'>(
    'planning'
  );
  const [resources, setResources] =
    useState<SerializedBookableResource[]>(initialResources);
  const [reservations, setReservations] =
    useState<SerializedReservation[]>(initialReservations);
  const [statusFilter, setStatusFilter] = useState<'all' | ReservationStatus>(
    'all'
  );
  const [kindFilter, setKindFilter] = useState<'all' | ResourceKind>('all');
  const [feedback, setFeedback] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);
  const [confirmDeleteResId, setConfirmDeleteResId] = useState<string | null>(
    null
  );

  // Formulaire nouvelle réservation manuelle
  const [newKind, setNewKind] = useState<ResourceKind>('table');
  const [newResourceId, setNewResourceId] = useState<string>('');
  const [newGuestName, setNewGuestName] = useState('');
  const [newGuestPhone, setNewGuestPhone] = useState('');
  const [newGuestEmail, setNewGuestEmail] = useState('');
  const [newPartySize, setNewPartySize] = useState('2');
  const [newStartsAt, setNewStartsAt] = useState(defaultStartLocal);
  const [newEndsAt, setNewEndsAt] = useState(defaultEndLocal);
  const [newNotes, setNewNotes] = useState('');
  const [creatingBooking, setCreatingBooking] = useState(false);

  // Formulaire nouvelle ressource
  const [resKind, setResKind] = useState<ResourceKind>('table');
  const [resCode, setResCode] = useState('');
  const [resName, setResName] = useState('');
  const [resCapacity, setResCapacity] = useState('4');
  const [resPriceInput, setResPriceInput] = useState('0');
  const [resCurrency, setResCurrency] = useState<CurrencyCode>('XOF');
  const [resSceneId, setResSceneId] = useState('');
  const [resIsActive, setResIsActive] = useState(true);
  const [creatingResource, setCreatingResource] = useState(false);

  // Édition ressource
  const [editingResId, setEditingResId] = useState<string | null>(null);
  const [editResKind, setEditResKind] = useState<ResourceKind>('table');
  const [editResCode, setEditResCode] = useState('');
  const [editResName, setEditResName] = useState('');
  const [editResCapacity, setEditResCapacity] = useState('4');
  const [editResPriceInput, setEditResPriceInput] = useState('0');
  const [editResCurrency, setEditResCurrency] = useState<CurrencyCode>('XOF');
  const [editResSceneId, setEditResSceneId] = useState('');
  const [editResActive, setEditResActive] = useState(true);

  const pendingCount = useMemo(
    () => reservations.filter((r) => r.status === 'pending').length,
    [reservations]
  );
  const confirmedCount = useMemo(
    () => reservations.filter((r) => r.status === 'confirmed').length,
    [reservations]
  );
  const checkedInCount = useMemo(
    () => reservations.filter((r) => r.status === 'seated_or_checked_in').length,
    [reservations]
  );
  const activeResourcesCount = useMemo(
    () => resources.filter((r) => r.isActive).length,
    [resources]
  );

  const filteredReservations = useMemo(() => {
    return reservations.filter((r) => {
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (kindFilter !== 'all' && r.kind !== kindFilter) return false;
      return true;
    });
  }, [kindFilter, reservations, statusFilter]);

  const resourcesMatchingNewKind = useMemo(
    () => resources.filter((r) => r.kind === newKind),
    [newKind, resources]
  );

  async function handleCreateManualBooking(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback(null);
    setCreatingBooking(true);
    try {
      const response = await fetch(
        `/api/establishments/${establishmentId}/reservations`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            kind: newKind,
            resourceId: newResourceId || null,
            guestName: newGuestName,
            guestPhone: newGuestPhone,
            guestEmail: newGuestEmail.trim() || null,
            partySize: Number.parseInt(newPartySize, 10) || 2,
            startsAt: new Date(newStartsAt).toISOString(),
            endsAt: new Date(newEndsAt).toISOString(),
            notes: newNotes.trim() || null,
            status: 'confirmed',
          }),
        }
      );

      const data = (await response.json()) as {
        reservation?: SerializedReservation;
        error?: { message?: string };
      };

      if (!response.ok || !data.reservation) {
        setFeedback({
          kind: 'error',
          text: data.error?.message ?? labels.genericError,
        });
        return;
      }

      const created = data.reservation;
      setReservations((prev) =>
        [...prev, created].sort((a, b) =>
          a.startsAt.localeCompare(b.startsAt)
        )
      );
      setNewGuestName('');
      setNewGuestPhone('');
      setNewGuestEmail('');
      setNewNotes('');
      setFeedback({ kind: 'success', text: labels.savedMessage });
    } catch {
      setFeedback({ kind: 'error', text: labels.genericError });
    } finally {
      setCreatingBooking(false);
    }
  }

  async function handleUpdateReservation(
    reservationId: string,
    patch: { status?: ReservationStatus; resourceId?: string | null }
  ) {
    setFeedback(null);
    setBusyId(reservationId);
    try {
      const response = await fetch(
        `/api/establishments/${establishmentId}/reservations/${reservationId}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(patch),
        }
      );

      const data = (await response.json()) as {
        reservation?: SerializedReservation;
        error?: { message?: string };
      };
      if (!response.ok || !data.reservation) {
        setFeedback({
          kind: 'error',
          text: data.error?.message ?? labels.genericError,
        });
        return;
      }

      const updated = data.reservation;
      setReservations((prev) =>
        prev.map((r) => (r.id === reservationId ? updated : r))
      );
      setConfirmCancelId(null);
      setFeedback({ kind: 'success', text: labels.savedMessage });
    } catch {
      setFeedback({ kind: 'error', text: labels.genericError });
    } finally {
      setBusyId(null);
    }
  }

  async function handleCreateResource(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback(null);

    const parsedMinor = parseDisplayAmountToMinor(resPriceInput, resCurrency);
    if (parsedMinor === null) {
      setFeedback({ kind: 'error', text: labels.invalidPriceError });
      return;
    }

    setCreatingResource(true);
    try {
      const response = await fetch(
        `/api/establishments/${establishmentId}/resources`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            kind: resKind,
            code: resCode,
            name: resName,
            capacity: Number.parseInt(resCapacity, 10) || 2,
            basePriceMinor: parsedMinor,
            currency: resCurrency,
            sceneId: resSceneId || null,
            isActive: resIsActive,
          }),
        }
      );
      const data = (await response.json()) as {
        resource?: SerializedBookableResource;
        error?: { message?: string };
      };
      if (!response.ok || !data.resource) {
        setFeedback({
          kind: 'error',
          text: data.error?.message ?? labels.genericError,
        });
        return;
      }

      const created = data.resource;
      setResources((prev) => [...prev, created]);
      setResCode('');
      setResName('');
      setResPriceInput('0');
      setResSceneId('');
      setFeedback({ kind: 'success', text: labels.savedMessage });
    } catch {
      setFeedback({ kind: 'error', text: labels.genericError });
    } finally {
      setCreatingResource(false);
    }
  }

  function startEditResource(resource: SerializedBookableResource) {
    setEditingResId(resource.id);
    setEditResKind(resource.kind);
    setEditResCode(resource.code);
    setEditResName(resource.name);
    setEditResCapacity(String(resource.capacity));
    setEditResPriceInput(
      formatMinorForInput(resource.basePriceMinor, resource.currency)
    );
    setEditResCurrency(resource.currency);
    setEditResSceneId(resource.sceneId ?? '');
    setEditResActive(resource.isActive);
    setConfirmDeleteResId(null);
  }

  async function handleSaveResource(resourceId: string) {
    setFeedback(null);
    const parsedMinor = parseDisplayAmountToMinor(
      editResPriceInput,
      editResCurrency
    );
    if (parsedMinor === null) {
      setFeedback({ kind: 'error', text: labels.invalidPriceError });
      return;
    }

    setBusyId(resourceId);
    try {
      const response = await fetch(
        `/api/establishments/${establishmentId}/resources/${resourceId}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            kind: editResKind,
            code: editResCode,
            name: editResName,
            capacity: Number.parseInt(editResCapacity, 10) || 2,
            basePriceMinor: parsedMinor,
            currency: editResCurrency,
            sceneId: editResSceneId || null,
            isActive: editResActive,
          }),
        }
      );
      const data = (await response.json()) as {
        resource?: SerializedBookableResource;
        error?: { message?: string };
      };
      if (!response.ok || !data.resource) {
        setFeedback({
          kind: 'error',
          text: data.error?.message ?? labels.genericError,
        });
        return;
      }

      const updated = data.resource;
      setResources((prev) =>
        prev.map((r) => (r.id === resourceId ? updated : r))
      );
      setEditingResId(null);
      setFeedback({ kind: 'success', text: labels.savedMessage });
    } catch {
      setFeedback({ kind: 'error', text: labels.genericError });
    } finally {
      setBusyId(null);
    }
  }

  async function handleDeleteResource(resourceId: string) {
    setFeedback(null);
    setBusyId(resourceId);
    try {
      const response = await fetch(
        `/api/establishments/${establishmentId}/resources/${resourceId}`,
        { method: 'DELETE' }
      );
      const data = (await response.json()) as {
        deletedId?: string;
        error?: { message?: string };
      };
      if (!response.ok || !data.deletedId) {
        setFeedback({
          kind: 'error',
          text: data.error?.message ?? labels.genericError,
        });
        return;
      }

      setResources((prev) => prev.filter((r) => r.id !== resourceId));
      setReservations((prev) =>
        prev.map((res) =>
          res.resourceId === resourceId
            ? {
                ...res,
                resourceId: null,
                resourceCode: null,
                resourceName: null,
              }
            : res
        )
      );
      setConfirmDeleteResId(null);
      setFeedback({ kind: 'success', text: labels.savedMessage });
    } catch {
      setFeedback({ kind: 'error', text: labels.genericError });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-8">
      {/* En-tête */}
      <section className="qa-obsidian-stage rounded-[2rem] p-6 text-white shadow-xl sm:p-8">
        <div className="relative z-10 flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-2">
            <Link
              href="/espace"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#dfc084] transition hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              {labels.backToWorkspace}
            </Link>
            <div className="flex items-center gap-3 pt-1">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/[0.08] text-[#dfc084] ring-1 ring-[#dfc084]/35">
                <CalendarCheck2 className="h-5 w-5" />
              </div>
              <div>
                <h1 className="font-display text-2xl font-bold text-white sm:text-3xl">
                  {labels.pageTitle}
                </h1>
                <p className="text-xs font-semibold text-[#dfc084]">
                  {establishmentName}
                </p>
              </div>
            </div>
            <p className="max-w-2xl text-sm text-[#c4cddb]">
              {labels.pageSubtitle}
            </p>
          </div>

          <Link
            href={getPublicBookingPath(establishmentSlug)}
            target="_blank"
            rel="noopener noreferrer"
            className="qa-gold-btn inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            {labels.openPublicBookingButton}
          </Link>
        </div>

        {/* Statistiques */}
        <div className="relative z-10 mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-2xl border border-white/10 bg-white/[0.06] p-4">
            <p className="text-xs text-[#9ca7b8]">{labels.statsPending}</p>
            <p className="font-display mt-1 text-2xl font-bold text-[#dfc084]">
              {pendingCount}
            </p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-white/[0.06] p-4">
            <p className="text-xs text-[#9ca7b8]">{labels.statsConfirmed}</p>
            <p className="font-display mt-1 text-2xl font-bold text-emerald-300">
              {confirmedCount}
            </p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-white/[0.06] p-4">
            <p className="text-xs text-[#9ca7b8]">{labels.statsCheckedIn}</p>
            <p className="font-display mt-1 text-2xl font-bold text-white">
              {checkedInCount}
            </p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-white/[0.06] p-4">
            <p className="text-xs text-[#9ca7b8]">{labels.statsResources}</p>
            <p className="font-display mt-1 text-2xl font-bold text-white">
              {activeResourcesCount}
            </p>
          </div>
        </div>

        {/* Onglets */}
        <div className="relative z-10 mt-6 flex flex-wrap gap-2 border-t border-white/10 pt-4">
          <button
            type="button"
            onClick={() => setActiveTab('planning')}
            className={`rounded-full px-4 py-1.5 text-xs font-semibold transition ${
              activeTab === 'planning'
                ? 'bg-[#dfc084] text-[#0c0f16]'
                : 'border border-white/15 bg-white/[0.05] text-[#c4cddb] hover:text-white'
            }`}
          >
            {labels.tabPlanning}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('resources')}
            className={`rounded-full px-4 py-1.5 text-xs font-semibold transition ${
              activeTab === 'resources'
                ? 'bg-[#dfc084] text-[#0c0f16]'
                : 'border border-white/15 bg-white/[0.05] text-[#c4cddb] hover:text-white'
            }`}
          >
            {labels.tabResources}
          </button>
        </div>

        {!canManage ? (
          <p className="relative z-10 mt-4 rounded-xl border border-white/12 bg-white/[0.06] px-4 py-2.5 text-xs text-[#c4cddb]">
            {labels.readOnlyNotice}
          </p>
        ) : null}

        {feedback ? (
          <div
            role="status"
            className={`mt-4 rounded-xl px-4 py-2.5 text-xs font-medium ${
              feedback.kind === 'success'
                ? 'border border-[#b9e2d3] bg-[#e6f4ef] text-[#176b54]'
                : 'border border-red-200 bg-red-50 text-red-700'
            }`}
          >
            {feedback.text}
          </div>
        ) : null}
      </section>

      {activeTab === 'planning' ? (
        <div className="space-y-8">
          {/* Création manuelle */}
          {canManage ? (
            <section className="rounded-3xl border border-[#e7dfd1] bg-white p-6 shadow-sm">
              <div className="flex items-center gap-2 text-base font-semibold text-[#14181f]">
                <Plus className="h-4 w-4 text-[#8b6429]" />
                {labels.newManualBookingTitle}
              </div>

              <form
                onSubmit={(e) => void handleCreateManualBooking(e)}
                className="mt-4 space-y-4"
              >
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <div>
                    <label className="block text-xs font-medium text-[#5a6270]">
                      {labels.kindLabel}
                    </label>
                    <select
                      value={newKind}
                      onChange={(e) => {
                        setNewKind(e.target.value as ResourceKind);
                        setNewResourceId('');
                      }}
                      className="mt-1 w-full rounded-xl border border-[#e7dfd1] bg-[#faf7f2] px-3 py-2 text-sm text-[#14181f]"
                    >
                      {(['table', 'room', 'suite', 'lounge'] as const).map(
                        (kind) => (
                          <option key={kind} value={kind}>
                            {labels.kindLabels[kind]}
                          </option>
                        )
                      )}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[#5a6270]">
                      {labels.resourceAssignLabel}
                    </label>
                    <select
                      value={newResourceId}
                      onChange={(e) => setNewResourceId(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-[#e7dfd1] bg-[#faf7f2] px-3 py-2 text-sm text-[#14181f]"
                    >
                      <option value="">{labels.unassignedOption}</option>
                      {resourcesMatchingNewKind.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.code} — {r.name} ({r.capacity} {labels.persSuffix})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[#5a6270]">
                      {labels.startsAtLabel}
                    </label>
                    <input
                      type="datetime-local"
                      required
                      value={newStartsAt}
                      onChange={(e) => setNewStartsAt(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-[#e7dfd1] bg-[#faf7f2] px-3 py-2 text-sm text-[#14181f]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[#5a6270]">
                      {labels.endsAtLabel}
                    </label>
                    <input
                      type="datetime-local"
                      required
                      value={newEndsAt}
                      onChange={(e) => setNewEndsAt(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-[#e7dfd1] bg-[#faf7f2] px-3 py-2 text-sm text-[#14181f]"
                    />
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <div>
                    <label className="block text-xs font-medium text-[#5a6270]">
                      {labels.guestNameLabel}
                    </label>
                    <input
                      type="text"
                      required
                      minLength={2}
                      value={newGuestName}
                      onChange={(e) => setNewGuestName(e.target.value)}
                      placeholder={labels.guestNamePlaceholder}
                      className="mt-1 w-full rounded-xl border border-[#e7dfd1] bg-[#faf7f2] px-3 py-2 text-sm text-[#14181f]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[#5a6270]">
                      {labels.guestPhoneLabel}
                    </label>
                    <input
                      type="tel"
                      required
                      minLength={6}
                      value={newGuestPhone}
                      onChange={(e) => setNewGuestPhone(e.target.value)}
                      placeholder={labels.guestPhonePlaceholder}
                      className="mt-1 w-full rounded-xl border border-[#e7dfd1] bg-[#faf7f2] px-3 py-2 text-sm text-[#14181f]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[#5a6270]">
                      {labels.guestEmailLabel}
                    </label>
                    <input
                      type="email"
                      value={newGuestEmail}
                      onChange={(e) => setNewGuestEmail(e.target.value)}
                      placeholder={labels.guestEmailPlaceholder}
                      className="mt-1 w-full rounded-xl border border-[#e7dfd1] bg-[#faf7f2] px-3 py-2 text-sm text-[#14181f]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[#5a6270]">
                      {labels.partySizeLabel}
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={50}
                      required
                      value={newPartySize}
                      onChange={(e) => setNewPartySize(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-[#e7dfd1] bg-[#faf7f2] px-3 py-2 text-sm text-[#14181f]"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-end justify-between gap-4">
                  <div className="min-w-[260px] flex-1">
                    <label className="block text-xs font-medium text-[#5a6270]">
                      {labels.notesLabel}
                    </label>
                    <input
                      type="text"
                      value={newNotes}
                      onChange={(e) => setNewNotes(e.target.value)}
                      placeholder={labels.notesPlaceholder}
                      className="mt-1 w-full rounded-xl border border-[#e7dfd1] bg-[#faf7f2] px-3 py-2 text-sm text-[#14181f]"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={creatingBooking}
                    className="inline-flex items-center gap-2 rounded-xl bg-[#14181f] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#232a36] disabled:opacity-50"
                  >
                    <Plus className="h-3.5 w-3.5 text-[#d9b26f]" />
                    {creatingBooking
                      ? labels.creatingBooking
                      : labels.createBookingButton}
                  </button>
                </div>
              </form>
            </section>
          ) : null}

          {/* Liste des réservations */}
          <section className="rounded-3xl border border-[#e7dfd1] bg-white p-6 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e7dfd1] pb-4">
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    'all',
                    'pending',
                    'confirmed',
                    'seated_or_checked_in',
                    'completed',
                    'cancelled',
                  ] as const
                ).map((status) => (
                  <button
                    key={status}
                    type="button"
                    onClick={() => setStatusFilter(status)}
                    className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                      statusFilter === status
                        ? 'bg-[#14181f] text-white'
                        : 'border border-[#e7dfd1] bg-[#faf7f2] text-[#5a6270]'
                    }`}
                  >
                    {status === 'all'
                      ? labels.filterAllStatuses
                      : labels.statusLabels[status]}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap gap-2">
                {(['all', 'table', 'room', 'suite', 'lounge'] as const).map(
                  (kind) => (
                    <button
                      key={kind}
                      type="button"
                      onClick={() => setKindFilter(kind)}
                      className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                        kindFilter === kind
                          ? 'bg-[#8b6429] text-white'
                          : 'border border-[#e7dfd1] bg-[#faf7f2] text-[#5a6270]'
                      }`}
                    >
                      {kind === 'all'
                        ? labels.filterAllKinds
                        : labels.kindLabels[kind]}
                    </button>
                  )
                )}
              </div>
            </div>

            {filteredReservations.length === 0 ? (
              <p className="mt-6 rounded-2xl border border-dashed border-[#e7dfd1] bg-[#faf7f2] p-6 text-sm text-[#5a6270]">
                {labels.emptyReservations}
              </p>
            ) : (
              <div className="mt-6 space-y-4">
                {filteredReservations.map((res) => {
                  const isBusy = busyId === res.id;
                  const isConfirmingCancel = confirmCancelId === res.id;
                  const matchingResources = resources.filter(
                    (r) => r.kind === res.kind
                  );
                  const isActiveBooking =
                    res.status === 'pending' ||
                    res.status === 'confirmed' ||
                    res.status === 'seated_or_checked_in';

                  return (
                    <article
                      key={res.id}
                      className="rounded-2xl border border-[#e7dfd1] bg-[#faf7f2] p-5"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-4">
                        <div className="space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-xs font-bold text-[#14181f]">
                              {res.reservationCode}
                            </span>
                            <span
                              className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${getReservationStatusBadgeClasses(
                                res.status
                              )}`}
                            >
                              {labels.statusLabels[res.status]}
                            </span>
                            <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-medium text-[#8b6429] ring-1 ring-[#e7dfd1]">
                              {labels.kindLabels[res.kind]}
                            </span>
                            <span className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-0.5 text-[11px] text-[#5a6270] ring-1 ring-[#e7dfd1]">
                              <Users className="h-3 w-3" />
                              {res.partySize} {labels.persSuffix}
                            </span>
                          </div>

                          <p className="text-sm font-semibold text-[#14181f]">
                            {res.guestName}
                          </p>
                          <p className="text-xs font-medium text-[#8b6429]">
                            {formatDateRangeFr(res.startsAt, res.endsAt)}
                          </p>
                          <div className="flex flex-wrap items-center gap-4 text-xs text-[#5a6270]">
                            <span className="inline-flex items-center gap-1">
                              <Phone className="h-3 w-3 text-[#8b6429]" />
                              {res.guestPhone}
                            </span>
                            {res.guestEmail ? (
                              <span className="inline-flex items-center gap-1">
                                <Mail className="h-3 w-3 text-[#8b6429]" />
                                {res.guestEmail}
                              </span>
                            ) : null}
                          </div>
                          {res.notes ? (
                            <p className="rounded-xl bg-[#f5ebd8] px-3 py-1.5 text-xs text-[#8b6429]">
                              {res.notes}
                            </p>
                          ) : null}
                        </div>

                        <div className="space-y-3 sm:text-right">
                          {canManage && isActiveBooking ? (
                            <label className="block text-[11px] font-medium text-[#5a6270]">
                              {labels.assignResourceActionLabel}
                              <select
                                disabled={isBusy}
                                value={res.resourceId ?? ''}
                                onChange={(e) =>
                                  void handleUpdateReservation(res.id, {
                                    resourceId: e.target.value || null,
                                  })
                                }
                                className="mt-1 block w-full rounded-xl border border-[#e7dfd1] bg-white px-3 py-1.5 text-xs text-[#14181f]"
                              >
                                <option value="">
                                  {labels.unassignedOption}
                                </option>
                                {matchingResources.map((r) => (
                                  <option key={r.id} value={r.id}>
                                    {r.code} — {r.name}
                                  </option>
                                ))}
                              </select>
                            </label>
                          ) : (
                            <p className="text-xs font-medium text-[#14181f]">
                              {res.resourceCode && res.resourceName
                                ? `${res.resourceCode} — ${res.resourceName}`
                                : labels.unassignedOption}
                            </p>
                          )}

                          {canManage ? (
                            <div className="flex flex-wrap justify-end gap-2">
                              {res.status === 'pending' ? (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() =>
                                    void handleUpdateReservation(res.id, {
                                      status: 'confirmed',
                                    })
                                  }
                                  className="rounded-xl bg-[#14181f] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#232a36] disabled:opacity-50"
                                >
                                  {labels.actionConfirm}
                                </button>
                              ) : null}

                              {res.status === 'confirmed' ? (
                                <>
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() =>
                                      void handleUpdateReservation(res.id, {
                                        status: 'seated_or_checked_in',
                                      })
                                    }
                                    className="rounded-xl bg-[#14181f] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#232a36] disabled:opacity-50"
                                  >
                                    {labels.actionCheckIn}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() =>
                                      void handleUpdateReservation(res.id, {
                                        status: 'no_show',
                                      })
                                    }
                                    className="rounded-xl border border-[#e7dfd1] bg-white px-3 py-1.5 text-xs font-medium text-[#5a6270] hover:border-red-300 hover:text-red-700"
                                  >
                                    {labels.actionNoShow}
                                  </button>
                                </>
                              ) : null}

                              {res.status === 'seated_or_checked_in' ? (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() =>
                                    void handleUpdateReservation(res.id, {
                                      status: 'completed',
                                    })
                                  }
                                  className="rounded-xl bg-[#176b54] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#125542] disabled:opacity-50"
                                >
                                  {labels.actionComplete}
                                </button>
                              ) : null}

                              {isActiveBooking ? (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() =>
                                    setConfirmCancelId(
                                      isConfirmingCancel ? null : res.id
                                    )
                                  }
                                  className="rounded-xl border border-[#e7dfd1] bg-white px-3 py-1.5 text-xs font-medium text-[#5a6270] hover:border-red-300 hover:text-red-700"
                                >
                                  {labels.actionCancel}
                                </button>
                              ) : null}
                            </div>
                          ) : null}
                        </div>
                      </div>

                      {isConfirmingCancel ? (
                        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 p-2.5 text-xs text-red-700">
                          <span>{labels.confirmCancelPrompt}</span>
                          <div className="flex gap-2">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                void handleUpdateReservation(res.id, {
                                  status: 'cancelled',
                                })
                              }
                              className="rounded-lg bg-red-700 px-3 py-1 font-medium text-white"
                            >
                              {labels.confirmYes}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmCancelId(null)}
                              className="rounded-lg bg-white px-3 py-1 font-medium text-[#5a6270]"
                            >
                              {labels.confirmNo}
                            </button>
                          </div>
                        </div>
                      ) : null}
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      ) : (
        <section className="rounded-3xl border border-[#e7dfd1] bg-white p-6 shadow-sm">
          {canManage ? (
            <form
              onSubmit={(e) => void handleCreateResource(e)}
              className="rounded-2xl border border-[#e7dfd1] bg-[#faf7f2] p-5"
            >
              <div className="flex items-center gap-2 text-sm font-semibold text-[#14181f]">
                <Plus className="h-4 w-4 text-[#8b6429]" />
                {labels.newResourceTitle}
              </div>

              <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <label className="block text-xs font-medium text-[#5a6270]">
                    {labels.kindLabel}
                  </label>
                  <select
                    value={resKind}
                    onChange={(e) => setResKind(e.target.value as ResourceKind)}
                    className="mt-1 w-full rounded-xl border border-[#e7dfd1] bg-white px-3 py-2 text-sm text-[#14181f]"
                  >
                    {(['table', 'room', 'suite', 'lounge'] as const).map((k) => (
                      <option key={k} value={k}>
                        {labels.kindLabels[k]}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#5a6270]">
                    {labels.resourceCodeLabel}
                  </label>
                  <input
                    type="text"
                    required
                    value={resCode}
                    onChange={(e) => setResCode(e.target.value)}
                    placeholder={labels.resourceCodePlaceholder}
                    className="mt-1 w-full rounded-xl border border-[#e7dfd1] bg-white px-3 py-2 text-sm text-[#14181f]"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-[#5a6270]">
                    {labels.resourceNameLabel}
                  </label>
                  <input
                    type="text"
                    required
                    value={resName}
                    onChange={(e) => setResName(e.target.value)}
                    placeholder={labels.resourceNamePlaceholder}
                    className="mt-1 w-full rounded-xl border border-[#e7dfd1] bg-white px-3 py-2 text-sm text-[#14181f]"
                  />
                </div>
              </div>

              <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <label className="block text-xs font-medium text-[#5a6270]">
                    {labels.resourceCapacityLabel}
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    required
                    value={resCapacity}
                    onChange={(e) => setResCapacity(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#e7dfd1] bg-white px-3 py-2 text-sm text-[#14181f]"
                  />
                </div>

                <div className="lg:col-span-2">
                  <label className="block text-xs font-medium text-[#5a6270]">
                    {labels.resourcePriceLabel}
                  </label>
                  <div className="mt-1 flex gap-2">
                    <input
                      type="text"
                      inputMode="decimal"
                      value={resPriceInput}
                      onChange={(e) => setResPriceInput(e.target.value)}
                      className="w-full rounded-xl border border-[#e7dfd1] bg-white px-3 py-2 text-sm text-[#14181f]"
                    />
                    <select
                      aria-label={labels.resourceCurrencyLabel}
                      value={resCurrency}
                      onChange={(e) =>
                        setResCurrency(e.target.value as CurrencyCode)
                      }
                      className="rounded-xl border border-[#e7dfd1] bg-white px-2.5 py-2 text-xs font-medium text-[#14181f]"
                    >
                      <option value="XOF">{labels.currencyOptions.XOF}</option>
                      <option value="XAF">{labels.currencyOptions.XAF}</option>
                      <option value="EUR">{labels.currencyOptions.EUR}</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#5a6270]">
                    {labels.resourceSceneLabel}
                  </label>
                  <select
                    value={resSceneId}
                    onChange={(e) => setResSceneId(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#e7dfd1] bg-white px-3 py-2 text-sm text-[#14181f]"
                  >
                    <option value="">{labels.noSceneOption}</option>
                    {scenes.map((scene) => (
                      <option key={scene.id} value={scene.id}>
                        {scene.title}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-[#14181f]">
                  <input
                    type="checkbox"
                    checked={resIsActive}
                    onChange={(e) => setResIsActive(e.target.checked)}
                  />
                  {labels.resourceActiveLabel}
                </label>

                <button
                  type="submit"
                  disabled={creatingResource}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#14181f] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#232a36] disabled:opacity-50"
                >
                  <Plus className="h-3.5 w-3.5 text-[#d9b26f]" />
                  {creatingResource
                    ? labels.creatingResource
                    : labels.createResourceButton}
                </button>
              </div>
            </form>
          ) : null}

          {resources.length === 0 ? (
            <p className="mt-6 rounded-2xl border border-dashed border-[#e7dfd1] bg-[#faf7f2] p-6 text-sm text-[#5a6270]">
              {labels.emptyResources}
            </p>
          ) : (
            <div className="mt-6 grid gap-4 md:grid-cols-2">
              {resources.map((res) => {
                const isEditing = editingResId === res.id;
                const isConfirmingDelete = confirmDeleteResId === res.id;

                return (
                  <div
                    key={res.id}
                    className="rounded-2xl border border-[#e7dfd1] bg-[#faf7f2] p-5"
                  >
                    {isEditing ? (
                      <div className="space-y-3">
                        <div className="grid gap-3 sm:grid-cols-2">
                          <select
                            value={editResKind}
                            onChange={(e) =>
                              setEditResKind(e.target.value as ResourceKind)
                            }
                            className="rounded-xl border border-[#e7dfd1] bg-white px-3 py-2 text-sm"
                          >
                            {(
                              ['table', 'room', 'suite', 'lounge'] as const
                            ).map((k) => (
                              <option key={k} value={k}>
                                {labels.kindLabels[k]}
                              </option>
                            ))}
                          </select>
                          <input
                            type="text"
                            value={editResCode}
                            onChange={(e) => setEditResCode(e.target.value)}
                            className="rounded-xl border border-[#e7dfd1] bg-white px-3 py-2 text-sm"
                          />
                        </div>
                        <input
                          type="text"
                          value={editResName}
                          onChange={(e) => setEditResName(e.target.value)}
                          className="w-full rounded-xl border border-[#e7dfd1] bg-white px-3 py-2 text-sm"
                        />
                        <div className="grid gap-3 sm:grid-cols-3">
                          <input
                            type="number"
                            min={1}
                            max={100}
                            value={editResCapacity}
                            onChange={(e) => setEditResCapacity(e.target.value)}
                            className="rounded-xl border border-[#e7dfd1] bg-white px-3 py-2 text-sm"
                          />
                          <input
                            type="text"
                            value={editResPriceInput}
                            onChange={(e) =>
                              setEditResPriceInput(e.target.value)
                            }
                            className="rounded-xl border border-[#e7dfd1] bg-white px-3 py-2 text-sm"
                          />
                          <select
                            value={editResCurrency}
                            onChange={(e) =>
                              setEditResCurrency(e.target.value as CurrencyCode)
                            }
                            className="rounded-xl border border-[#e7dfd1] bg-white px-2.5 py-2 text-xs"
                          >
                            <option value="XOF">
                              {labels.currencyOptions.XOF}
                            </option>
                            <option value="XAF">
                              {labels.currencyOptions.XAF}
                            </option>
                            <option value="EUR">
                              {labels.currencyOptions.EUR}
                            </option>
                          </select>
                        </div>
                        <select
                          value={editResSceneId}
                          onChange={(e) => setEditResSceneId(e.target.value)}
                          className="w-full rounded-xl border border-[#e7dfd1] bg-white px-3 py-2 text-sm"
                        >
                          <option value="">{labels.noSceneOption}</option>
                          {scenes.map((scene) => (
                            <option key={scene.id} value={scene.id}>
                              {scene.title}
                            </option>
                          ))}
                        </select>
                        <label className="inline-flex items-center gap-2 text-xs font-medium text-[#14181f]">
                          <input
                            type="checkbox"
                            checked={editResActive}
                            onChange={(e) => setEditResActive(e.target.checked)}
                          />
                          {labels.resourceActiveLabel}
                        </label>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            disabled={busyId === res.id}
                            onClick={() => void handleSaveResource(res.id)}
                            className="rounded-xl bg-[#14181f] px-3.5 py-1.5 text-xs font-medium text-white"
                          >
                            {labels.saveButton}
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingResId(null)}
                            className="rounded-xl border border-[#e7dfd1] bg-white px-3.5 py-1.5 text-xs font-medium text-[#5a6270]"
                          >
                            {labels.cancelButton}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-start justify-between gap-3">
                        <div className="space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-xs font-bold text-[#8b6429]">
                              {res.code}
                            </span>
                            <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-medium text-[#14181f] ring-1 ring-[#e7dfd1]">
                              {labels.kindLabels[res.kind]}
                            </span>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                                res.isActive
                                  ? 'bg-[#e6f4ef] text-[#176b54]'
                                  : 'bg-[#ece6db] text-[#5a6270]'
                              }`}
                            >
                              {res.isActive
                                ? labels.activeBadge
                                : labels.inactiveBadge}
                            </span>
                          </div>
                          <h3 className="text-sm font-semibold text-[#14181f]">
                            {res.name}
                          </h3>
                          <div className="flex flex-wrap items-center gap-3 text-xs text-[#5a6270]">
                            <span className="inline-flex items-center gap-1">
                              <Users className="h-3 w-3 text-[#8b6429]" />
                              {res.capacity} {labels.persSuffix}
                            </span>
                            <span className="font-medium text-[#14181f]">
                              {res.basePriceMinor > 0
                                ? formatMoney(res.basePriceMinor, res.currency)
                                : labels.freePriceLabel}
                            </span>
                            {res.sceneTitle ? (
                              <span className="inline-flex items-center gap-1 text-[#8b6429]">
                                <Compass className="h-3 w-3" />
                                {res.sceneTitle}
                              </span>
                            ) : null}
                          </div>
                        </div>

                        {canManage ? (
                          <div className="flex shrink-0 gap-1.5">
                            <button
                              type="button"
                              aria-label={labels.editButton}
                              onClick={() => startEditResource(res)}
                              className="rounded-lg border border-[#e7dfd1] bg-white p-1.5 text-[#5a6270] hover:border-[#b88a44] hover:text-[#14181f]"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              aria-label={labels.deleteButton}
                              onClick={() =>
                                setConfirmDeleteResId(
                                  isConfirmingDelete ? null : res.id
                                )
                              }
                              className="rounded-lg border border-[#e7dfd1] bg-white p-1.5 text-[#5a6270] hover:border-red-300 hover:text-red-700"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ) : null}
                      </div>
                    )}

                    {isConfirmingDelete ? (
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 p-2.5 text-xs text-red-700">
                        <span>{labels.confirmDeleteResource}</span>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            disabled={busyId === res.id}
                            onClick={() => void handleDeleteResource(res.id)}
                            className="rounded-lg bg-red-700 px-2.5 py-1 font-medium text-white"
                          >
                            {labels.deleteButton}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteResId(null)}
                            className="rounded-lg bg-white px-2.5 py-1 font-medium text-[#5a6270]"
                          >
                            {labels.cancelButton}
                          </button>
                        </div>
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
