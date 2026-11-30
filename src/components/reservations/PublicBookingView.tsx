'use client';

import {
  Box,
  CalendarCheck2,
  CheckCircle2,
  Compass,
  MapPin,
  PencilLine,
  RefreshCw,
  Search,
  UserCheck,
  Users,
  UtensilsCrossed,
} from 'lucide-react';
import Link from 'next/link';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import {
  Viewer3DCanvas,
  type SerializedSpatialPin,
} from '@/components/spatial/Viewer3DCanvas';
import type {
  CurrencyCode,
  EstablishmentType,
  PaymentProvider,
  ReservationStatus,
  ResourceKind,
} from '@/db/schema/enums';
import type { Dictionary } from '@/i18n';
import {
  formatDateRangeFr,
  getReservationStatusBadgeClasses,
} from '@/lib/date';
import {
  readStoredGuestPreferences,
  saveStoredGuestPreferences,
} from '@/lib/guest-prefs';
import { formatMoney } from '@/lib/money';
import { getPublicMenuPath, getPublicTourPath } from '@/lib/qr';
import type { SerializedImmersiveSpaceDetail } from '@/lib/spatial/serialize';
import type { SerializedPublicPaymentRef } from '../menu/PublicMenuView';
import type { SerializedBookableResource } from './ReservationsManager';

interface PublicEstablishmentInfo {
  id: string;
  slug: string;
  name: string;
  type: EstablishmentType;
  city: string;
  country: string;
  description: string | null;
  tagline: string | null;
}

export interface SerializedAvailabilityResource
  extends SerializedBookableResource {
  available: boolean;
  capacityMatch: boolean;
  conflictingCount: number;
}

export interface SerializedPublicReservationReceipt {
  id: string;
  establishmentId: string;
  establishmentSlug: string;
  establishmentName: string;
  reservationCode: string;
  kind: ResourceKind;
  resourceId: string | null;
  resourceName: string | null;
  partySize: number;
  startsAt: string;
  endsAt: string;
  status: ReservationStatus;
  depositMinor: number;
  currency: CurrencyCode;
  notes: string | null;
  createdAt: string;
  trackingToken: string;
  payment?: SerializedPublicPaymentRef | null;
}

interface StoredReservationRef {
  id: string;
  trackingToken: string;
}

export interface GuestSessionIdentity {
  isAuthenticated: boolean;
  fullName: string;
  email: string;
  phone: string | null;
}

interface PublicBookingViewProps {
  establishment: PublicEstablishmentInfo;
  typeLabel: string;
  publishedTourQrSlug: string | null;
  initialResources: SerializedBookableResource[];
  initialResourceId?: string | null;
  spatialSpaces?: SerializedImmersiveSpaceDetail[];
  spatialLabels?: Dictionary['spatial3d'];
  defaultStartLocal: string;
  defaultEndLocal: string;
  guestProfile?: GuestSessionIdentity | null;
  identityLabels?: Dictionary['guestIdentity'];
  labels: Dictionary['publicBooking'];
}

export function PublicBookingView({
  establishment,
  typeLabel,
  publishedTourQrSlug,
  initialResources,
  initialResourceId = null,
  spatialSpaces = [],
  spatialLabels,
  defaultStartLocal,
  defaultEndLocal,
  guestProfile = null,
  identityLabels,
  labels,
}: PublicBookingViewProps) {
  const preselectedResource = useMemo(
    () =>
      initialResourceId
        ? (initialResources.find((r) => r.id === initialResourceId) ?? null)
        : null,
    [initialResources, initialResourceId]
  );

  const defaultKind: ResourceKind = useMemo(() => {
    if (preselectedResource) {
      return preselectedResource.kind;
    }
    if (establishment.type === 'hotel') {
      return initialResources.some((r) => r.kind === 'suite')
        ? 'suite'
        : 'room';
    }
    return 'table';
  }, [establishment.type, initialResources, preselectedResource]);

  const [kind, setKind] = useState<ResourceKind>(defaultKind);
  const [startsAtLocal, setStartsAtLocal] = useState(defaultStartLocal);
  const [endsAtLocal, setEndsAtLocal] = useState(defaultEndLocal);
  const [partySize, setPartySize] = useState('2');

  const [availability, setAvailability] = useState<
    SerializedAvailabilityResource[]
  >(() =>
    initialResources
      .filter((r) => r.kind === defaultKind)
      .map((r) => ({
        ...r,
        available: r.capacity >= 2,
        capacityMatch: r.capacity >= 2,
        conflictingCount: 0,
      }))
  );
  const [checkingAvailability, setCheckingAvailability] = useState(false);
  const [selectedResourceId, setSelectedResourceId] = useState<string>(
    preselectedResource?.id ?? ''
  );
  const [showVisual3dPicker, setShowVisual3dPicker] = useState<boolean>(
    Boolean(preselectedResource && spatialSpaces.length > 0)
  );
  const [visual3dUnavailableMsg, setVisual3dUnavailableMsg] = useState<
    string | null
  >(null);
  const selectedResourceIdRef = useRef<string>(preselectedResource?.id ?? '');

  useEffect(() => {
    selectedResourceIdRef.current = selectedResourceId;
  }, [selectedResourceId]);

  // Formulaire coordonnées (pré-rempli depuis la session client ou préférences locales)
  const [guestName, setGuestName] = useState(guestProfile?.fullName ?? '');
  const [guestPhone, setGuestPhone] = useState(guestProfile?.phone ?? '');
  const [guestEmail, setGuestEmail] = useState(guestProfile?.email ?? '');
  const [editingIdentity, setEditingIdentity] = useState<boolean>(
    !Boolean(
      guestProfile?.isAuthenticated &&
        guestProfile.fullName.trim().length >= 2 &&
        guestProfile.phone &&
        guestProfile.phone.trim().length >= 6
    )
  );
  const [notes, setNotes] = useState('');
  const [paymentProvider, setPaymentProvider] =
    useState<PaymentProvider>('cash_on_site');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const prefs = readStoredGuestPreferences();
    if (!guestProfile?.fullName && prefs.name) {
      setGuestName((prev) => prev || prefs.name || '');
    }
    if (!guestProfile?.email && prefs.email) {
      setGuestEmail((prev) => prev || prefs.email || '');
    }
    if (!guestProfile?.phone && prefs.phone) {
      setGuestPhone((prev) => {
        const next = prev || prefs.phone || '';
        if (guestProfile?.isAuthenticated && next.trim().length >= 6) {
          setEditingIdentity(false);
        }
        return next;
      });
    }
  }, [guestProfile]);

  const selectedResource = useMemo(
    () => availability.find((r) => r.id === selectedResourceId) ?? null,
    [availability, selectedResourceId]
  );
  const canPayDepositOnline =
    selectedResource !== null && selectedResource.basePriceMinor > 0;
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Suivi réservation
  const [trackedReservation, setTrackedReservation] =
    useState<SerializedPublicReservationReceipt | null>(null);
  const [refreshingTrack, setRefreshingTrack] = useState(false);
  const trackingStorageKey = `quantis_tracked_reservation_${establishment.id}`;

  const checkAvailability = useCallback(async (): Promise<void> => {
    setErrorMessage(null);
    const startDate = new Date(startsAtLocal);
    const endDate = new Date(endsAtLocal);
    if (
      Number.isNaN(startDate.getTime()) ||
      Number.isNaN(endDate.getTime()) ||
      endDate <= startDate
    ) {
      return;
    }

    setCheckingAvailability(true);
    try {
      const qs = new URLSearchParams({
        startsAt: startDate.toISOString(),
        endsAt: endDate.toISOString(),
        kind,
        partySize: String(Number.parseInt(partySize, 10) || 1),
      });
      const res = await fetch(
        `/api/public/establishments/${encodeURIComponent(
          establishment.slug
        )}/reservations/availability?${qs.toString()}`,
        { cache: 'no-store' }
      );
      if (!res.ok) {
        return;
      }
      const data = (await res.json()) as {
        resources?: SerializedAvailabilityResource[];
      };
      if (data.resources) {
        setAvailability(data.resources);
        const currentSelected = selectedResourceIdRef.current;
        const stillAvailable = data.resources.find(
          (r) => r.id === currentSelected && r.available
        );
        if (currentSelected && !stillAvailable) {
          setSelectedResourceId('');
          setVisual3dUnavailableMsg(labels.visual3dUnavailableHint);
        } else {
          setVisual3dUnavailableMsg(null);
        }
      }
    } catch {
      // Conserver l'état existant
    } finally {
      setCheckingAvailability(false);
    }
  }, [
    endsAtLocal,
    establishment.slug,
    kind,
    labels.visual3dUnavailableHint,
    partySize,
    startsAtLocal,
  ]);

  const activeSpatialSpace = spatialSpaces[0] ?? null;
  const selectedPin3DId = useMemo(() => {
    if (!activeSpatialSpace || !selectedResourceId) {
      return null;
    }
    return (
      activeSpatialSpace.pins.find((p) => p.resourceId === selectedResourceId)
        ?.id ?? null
    );
  }, [activeSpatialSpace, selectedResourceId]);

  const handleSelectPin3D = useCallback(
    (pin: SerializedSpatialPin | null) => {
      setVisual3dUnavailableMsg(null);
      if (!pin?.resourceId) {
        return;
      }
      const target = initialResources.find((r) => r.id === pin.resourceId);
      if (!target) {
        return;
      }
      if (target.kind !== kind) {
        selectedResourceIdRef.current = target.id;
        setSelectedResourceId(target.id);
        setKind(target.kind);
        return;
      }
      const inCurrent = availability.find((r) => r.id === target.id);
      if (inCurrent && !inCurrent.available) {
        setVisual3dUnavailableMsg(labels.visual3dUnavailableHint);
        return;
      }
      setSelectedResourceId(target.id);
    },
    [
      availability,
      initialResources,
      kind,
      labels.visual3dUnavailableHint,
    ]
  );

  const fetchTrackedReservation = useCallback(
    async (reservationId: string, token: string) => {
      setRefreshingTrack(true);
      try {
        const res = await fetch(
          `/api/public/establishments/${encodeURIComponent(
            establishment.slug
          )}/reservations/${encodeURIComponent(
            reservationId
          )}?token=${encodeURIComponent(token)}`,
          { cache: 'no-store' }
        );
        if (!res.ok) {
          if (res.status === 404) {
            window.localStorage.removeItem(trackingStorageKey);
            setTrackedReservation(null);
          }
          return;
        }
        const data = (await res.json()) as {
          reservation?: SerializedPublicReservationReceipt;
        };
        if (data.reservation) {
          setTrackedReservation(data.reservation);
        }
      } catch {
        // Ignorer
      } finally {
        setRefreshingTrack(false);
      }
    },
    [establishment.slug, trackingStorageKey]
  );

  useEffect(() => {
    void checkAvailability();
  }, [checkAvailability]);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(trackingStorageKey);
      if (raw) {
        const ref = JSON.parse(raw) as Partial<StoredReservationRef>;
        if (
          typeof ref.id === 'string' &&
          typeof ref.trackingToken === 'string'
        ) {
          void fetchTrackedReservation(ref.id, ref.trackingToken);
        }
      }
    } catch {
      // Ignorer
    }
  }, [fetchTrackedReservation, trackingStorageKey]);

  useEffect(() => {
    if (
      !trackedReservation ||
      trackedReservation.status === 'completed' ||
      trackedReservation.status === 'cancelled' ||
      trackedReservation.status === 'no_show'
    ) {
      return;
    }

    const timer = setInterval(() => {
      void fetchTrackedReservation(
        trackedReservation.id,
        trackedReservation.trackingToken
      );
    }, 8000);
    return () => clearInterval(timer);
  }, [fetchTrackedReservation, trackedReservation]);

  async function handleSubmitReservation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);
    setSubmitting(true);

    try {
      const response = await fetch(
        `/api/public/establishments/${encodeURIComponent(
          establishment.slug
        )}/reservations`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            kind,
            resourceId: selectedResourceId || null,
            guestName,
            guestPhone,
            guestEmail: guestEmail.trim() || null,
            partySize: Number.parseInt(partySize, 10) || 2,
            startsAt: new Date(startsAtLocal).toISOString(),
            endsAt: new Date(endsAtLocal).toISOString(),
            notes: notes.trim() || null,
            paymentProvider: canPayDepositOnline
              ? paymentProvider
              : 'cash_on_site',
          }),
        }
      );

      const data = (await response.json()) as {
        reservation?: SerializedPublicReservationReceipt;
        error?: { message?: string };
      };

      if (!response.ok || !data.reservation) {
        setErrorMessage(data.error?.message ?? labels.errorGeneric);
        void checkAvailability();
        return;
      }

      const created = data.reservation;
      setTrackedReservation(created);
      setEditingIdentity(false);
      setNotes('');
      saveStoredGuestPreferences({
        name: guestName,
        phone: guestPhone,
        email: guestEmail,
        establishmentId: establishment.id,
        tableLabelForEstablishment:
          created.resourceName ?? created.reservationCode,
      });
      try {
        window.localStorage.setItem(
          trackingStorageKey,
          JSON.stringify({
            id: created.id,
            trackingToken: created.trackingToken,
          })
        );
      } catch {
        // Ignorer
      }
      if (created.payment?.checkoutUrl) {
        window.location.assign(created.payment.checkoutUrl);
        return;
      }
      void checkAvailability();
    } catch {
      setErrorMessage(labels.errorGeneric);
    } finally {
      setSubmitting(false);
    }
  }

  function handleClearTracked() {
    setTrackedReservation(null);
    try {
      window.localStorage.removeItem(trackingStorageKey);
    } catch {
      // Ignorer
    }
  }

  return (
    <div className="min-h-screen bg-[#f7f3ec] pb-14 text-[#12161f]">
      {/* En-tête Obsidienne & Champagne */}
      <header className="sticky top-0 z-40 border-b border-[#dfc084]/20 bg-[#0b0e14]/92 text-white backdrop-blur-xl">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-5 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <Link
              href={`/etablissements/${encodeURIComponent(establishment.slug)}`}
              aria-label={labels.backHome}
              className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/8 text-[#dfc084] ring-1 ring-[#dfc084]/35 transition hover:ring-[#dfc084]"
            >
              <CalendarCheck2 className="h-5 w-5" />
            </Link>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  href={`/etablissements/${encodeURIComponent(establishment.slug)}`}
                  className="font-display text-xl font-bold text-white transition hover:text-[#dfc084]"
                >
                  {establishment.name}
                </Link>
                <span className="rounded-full border border-[#dfc084]/30 bg-[#dfc084]/15 px-2.5 py-0.5 text-[11px] font-medium text-[#ead098]">
                  {typeLabel}
                </span>
              </div>
              <p className="flex items-center gap-1.5 text-xs text-[#adb6c5]">
                <MapPin className="h-3 w-3 text-[#dfc084]" />
                {establishment.city} · {establishment.country}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={getPublicMenuPath(establishment.slug)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-medium text-white transition hover:border-[#dfc084]/50"
            >
              <UtensilsCrossed className="h-3.5 w-3.5 text-[#dfc084]" />
              {labels.openMenu}
            </Link>
            {publishedTourQrSlug ? (
              <Link
                href={getPublicTourPath(publishedTourQrSlug)}
                className="qa-gold-btn inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold"
              >
                <Compass className="h-3.5 w-3.5" />
                {labels.openTour360}
              </Link>
            ) : null}
            {identityLabels ? (
              guestProfile?.isAuthenticated ? (
                <Link
                  href="/espace"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#dfc084]/40 bg-[#dfc084]/12 px-3.5 py-2 text-xs font-semibold text-[#ead098] transition hover:bg-[#dfc084]/20"
                >
                  <UserCheck className="h-3.5 w-3.5 text-[#dfc084]" />
                  <span className="max-w-[160px] truncate">
                    {guestProfile.fullName} · {identityLabels.mySpaceShortcut}
                  </span>
                </Link>
              ) : (
                <Link
                  href="/connexion"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-medium text-white transition hover:border-[#dfc084]/50"
                >
                  {identityLabels.loginShortcut}
                </Link>
              )
            ) : null}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-8 px-5 py-8 sm:px-6">
        <section className="qa-obsidian-stage rounded-[2rem] border border-[#dfc084]/25 p-6 text-white shadow-xl sm:p-8">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#dfc084]/35 bg-[#dfc084]/15 px-3 py-1 text-xs font-semibold text-[#ead098]">
            <CalendarCheck2 className="h-3.5 w-3.5" />
            {labels.badge}
          </span>
          <h1 className="font-display mt-3 text-3xl font-bold tracking-tight text-white sm:text-4xl">
            {labels.pageHeading}
          </h1>
          {establishment.tagline ? (
            <p className="mt-1.5 text-sm font-medium text-[#dfc084]">
              {establishment.tagline}
            </p>
          ) : null}
        </section>

        {/* Suivi réservation active */}
        {trackedReservation ? (
          <section
            aria-live="polite"
            className="rounded-3xl border border-[#b9e2d3] bg-white p-6 shadow-sm"
          >
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#e7dfd1] pb-4">
              <div>
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-[#176b54]" />
                  <h2 className="text-base font-semibold text-[#14181f]">
                    {labels.trackingTitle}
                  </h2>
                </div>
                <p className="mt-1 font-mono text-xs font-bold text-[#8b6429]">
                  {labels.trackingCodePrefix} {trackedReservation.reservationCode}
                </p>
              </div>

              <span
                className={`rounded-full px-3 py-1 text-xs font-semibold ${getReservationStatusBadgeClasses(
                  trackedReservation.status
                )}`}
              >
                {labels.statusLabels[trackedReservation.status]}
              </span>
            </div>

            <div className="mt-4 grid gap-3 text-xs text-[#5a6270] sm:grid-cols-3">
              <div className="rounded-2xl border border-[#e7dfd1] bg-[#faf7f2] p-3">
                <p className="font-semibold text-[#14181f]">
                  {labels.kindLabels[trackedReservation.kind]}
                </p>
                <p className="mt-1">
                  {trackedReservation.resourceName ?? labels.anyResourceTitle}
                </p>
              </div>
              <div className="rounded-2xl border border-[#e7dfd1] bg-[#faf7f2] p-3">
                <p className="font-semibold text-[#14181f]">
                  {trackedReservation.partySize} {labels.persSuffix}
                </p>
                <p className="mt-1">
                  {formatDateRangeFr(
                    trackedReservation.startsAt,
                    trackedReservation.endsAt
                  )}
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-end gap-2">
                {identityLabels ? (
                  <Link
                    href={getPublicMenuPath(
                      establishment.slug,
                      trackedReservation.resourceName ??
                        trackedReservation.reservationCode
                    )}
                    className="qa-gold-btn inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold"
                  >
                    <UtensilsCrossed className="h-3.5 w-3.5" />
                    {identityLabels.orderAfterBookingCta}
                  </Link>
                ) : null}
                <button
                  type="button"
                  disabled={refreshingTrack}
                  onClick={() =>
                    void fetchTrackedReservation(
                      trackedReservation.id,
                      trackedReservation.trackingToken
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#e7dfd1] bg-[#faf7f2] px-3 py-2 text-xs font-medium text-[#14181f]"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${
                      refreshingTrack ? 'animate-spin' : ''
                    }`}
                  />
                  {labels.trackingRefreshButton}
                </button>
                <button
                  type="button"
                  onClick={handleClearTracked}
                  className="rounded-xl border border-[#e7dfd1] bg-white px-3 py-2 text-xs font-medium text-[#5a6270] hover:text-[#14181f]"
                >
                  {labels.trackingNewButton}
                </button>
              </div>
            </div>

            {trackedReservation.payment?.status === 'succeeded' ? (
              <div className="mt-3">
                <span className="inline-block rounded-full bg-[#e6f4ef] px-3 py-1 text-xs font-medium text-[#176b54]">
                  {labels.paymentCompletedBadge}
                </span>
              </div>
            ) : trackedReservation.payment &&
              (trackedReservation.payment.status === 'pending' ||
                trackedReservation.payment.status === 'failed') &&
              trackedReservation.payment.checkoutUrl ? (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#f0d9b5] bg-[#faf7f2] p-3">
                <span className="text-xs font-medium text-[#8b6429]">
                  {labels.paymentDepositPrefix}{' '}
                  {formatMoney(
                    trackedReservation.payment.amountMinor,
                    trackedReservation.payment.currency
                  )}
                </span>
                <Link
                  href={trackedReservation.payment.checkoutUrl}
                  className="rounded-xl bg-[#176b54] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#125542]"
                >
                  {labels.paymentProceedButton}
                </Link>
              </div>
            ) : null}
          </section>
        ) : null}

        <div className="grid gap-8 lg:grid-cols-3">
          {/* Critères & disponibilités */}
          <div className="space-y-6 lg:col-span-2">
            <section className="rounded-3xl border border-[#e7dfd1] bg-white p-6 shadow-sm">
              <div className="flex items-center gap-2 text-base font-semibold text-[#14181f]">
                <Search className="h-4 w-4 text-[#8b6429]" />
                {labels.searchCardTitle}
              </div>

              <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <label className="block text-xs font-medium text-[#5a6270]">
                    {labels.kindLabel}
                  </label>
                  <select
                    value={kind}
                    onChange={(e) => {
                      setKind(e.target.value as ResourceKind);
                      setSelectedResourceId('');
                    }}
                    className="mt-1 w-full rounded-xl border border-[#e7dfd1] bg-[#faf7f2] px-3 py-2 text-sm text-[#14181f]"
                  >
                    {(['table', 'room', 'suite', 'lounge'] as const).map(
                      (k) => (
                        <option key={k} value={k}>
                          {labels.kindLabels[k]}
                        </option>
                      )
                    )}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#5a6270]">
                    {labels.startsAtLabel}
                  </label>
                  <input
                    type="datetime-local"
                    value={startsAtLocal}
                    onChange={(e) => setStartsAtLocal(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#e7dfd1] bg-[#faf7f2] px-3 py-2 text-sm text-[#14181f]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#5a6270]">
                    {labels.endsAtLabel}
                  </label>
                  <input
                    type="datetime-local"
                    value={endsAtLocal}
                    onChange={(e) => setEndsAtLocal(e.target.value)}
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
                    value={partySize}
                    onChange={(e) => setPartySize(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#e7dfd1] bg-[#faf7f2] px-3 py-2 text-sm text-[#14181f]"
                  />
                </div>
              </div>

              <div className="mt-4 flex justify-end">
                <button
                  type="button"
                  disabled={checkingAvailability}
                  onClick={() => void checkAvailability()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#e7dfd1] bg-[#faf7f2] px-4 py-2 text-xs font-medium text-[#14181f] hover:border-[#b88a44]"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${
                      checkingAvailability ? 'animate-spin' : ''
                    }`}
                  />
                  {checkingAvailability
                    ? labels.checkingAvailability
                    : labels.checkAvailabilityButton}
                </button>
              </div>
            </section>

            {/* Choix de la ressource */}
            <section className="rounded-3xl border border-[#e7dfd1] bg-white p-6 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-base font-semibold text-[#14181f]">
                  {labels.chooseResourceTitle}
                </h2>

                {activeSpatialSpace && spatialLabels ? (
                  <button
                    type="button"
                    onClick={() => setShowVisual3dPicker((prev) => !prev)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-900 transition hover:bg-emerald-100"
                  >
                    <Box className="h-3.5 w-3.5 text-emerald-700" />
                    {showVisual3dPicker
                      ? labels.visual3dToggleClose
                      : labels.visual3dToggleOpen}
                  </button>
                ) : null}
              </div>

              {showVisual3dPicker && activeSpatialSpace && spatialLabels ? (
                <div className="mt-4 space-y-2.5 rounded-2xl border border-[#e7dfd1] bg-[#faf7f2] p-4">
                  <div>
                    <p className="text-xs font-semibold text-[#14181f]">
                      {labels.visual3dTitle} — {activeSpatialSpace.space.title}
                    </p>
                    <p className="text-[11px] text-[#5a6270]">
                      {labels.visual3dSubtitle}
                    </p>
                  </div>

                  {visual3dUnavailableMsg ? (
                    <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                      {visual3dUnavailableMsg}
                    </p>
                  ) : null}

                  <Viewer3DCanvas
                    space={activeSpatialSpace.space}
                    pins={activeSpatialSpace.pins}
                    labels={spatialLabels}
                    selectedPinId={selectedPin3DId}
                    onSelectPin={handleSelectPin3D}
                    heightClassName="h-[340px] sm:h-[400px]"
                  />
                </div>
              ) : null}

              <div className="mt-4 space-y-3">
                <button
                  type="button"
                  onClick={() => setSelectedResourceId('')}
                  className={`w-full rounded-2xl border p-4 text-left transition ${
                    selectedResourceId === ''
                      ? 'border-[#14181f] bg-[#faf7f2] ring-1 ring-[#14181f]'
                      : 'border-[#e7dfd1] bg-white hover:border-[#b88a44]'
                  }`}
                >
                  <p className="text-sm font-semibold text-[#14181f]">
                    {labels.anyResourceTitle}
                  </p>
                  <p className="mt-1 text-xs text-[#5a6270]">
                    {labels.anyResourceSubtitle}
                  </p>
                </button>

                {availability.length === 0 ? (
                  <p className="rounded-2xl border border-dashed border-[#e7dfd1] bg-[#faf7f2] p-4 text-xs text-[#5a6270]">
                    {labels.noResourcesHint}
                  </p>
                ) : (
                  <div className="grid gap-3 sm:grid-cols-2">
                    {availability.map((res) => {
                      const isSelected = selectedResourceId === res.id;
                      const badgeText = res.available
                        ? labels.availableBadge
                        : !res.capacityMatch
                          ? labels.capacityExceededBadge
                          : labels.unavailableSlotBadge;

                      return (
                        <button
                          key={res.id}
                          type="button"
                          disabled={!res.available}
                          onClick={() => setSelectedResourceId(res.id)}
                          className={`rounded-2xl border p-4 text-left transition ${
                            !res.available
                              ? 'cursor-not-allowed border-[#e7dfd1] bg-[#faf7f2] opacity-60'
                              : isSelected
                                ? 'border-[#14181f] bg-[#faf7f2] ring-1 ring-[#14181f]'
                                : 'border-[#e7dfd1] bg-white hover:border-[#b88a44]'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-mono text-xs font-bold text-[#8b6429]">
                              {res.code}
                            </span>
                            <span
                              className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                                res.available
                                  ? 'bg-[#e6f4ef] text-[#176b54]'
                                  : 'bg-red-100 text-red-700'
                              }`}
                            >
                              {badgeText}
                            </span>
                          </div>
                          <h3 className="mt-1.5 text-sm font-semibold text-[#14181f]">
                            {res.name}
                          </h3>
                          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-[#5a6270]">
                            <span className="inline-flex items-center gap-1">
                              <Users className="h-3 w-3 text-[#8b6429]" />
                              {labels.capacityPrefix} {res.capacity}{' '}
                              {labels.capacitySuffix}
                            </span>
                            <span className="font-semibold text-[#14181f]">
                              {res.basePriceMinor > 0
                                ? formatMoney(res.basePriceMinor, res.currency)
                                : labels.freeRateBadge}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </section>
          </div>

          {/* Formulaire client */}
          <aside className="lg:sticky lg:top-6 lg:self-start">
            <section className="rounded-3xl border border-[#e7dfd1] bg-white p-6 shadow-sm">
              <h2 className="text-base font-semibold text-[#14181f]">
                {labels.guestFormTitle}
              </h2>

              <form
                onSubmit={(e) => void handleSubmitReservation(e)}
                className="mt-4 space-y-3"
              >
                {identityLabels &&
                !editingIdentity &&
                guestName.trim().length >= 2 &&
                guestPhone.trim().length >= 6 ? (
                  <div className="qa-obsidian-stage rounded-2xl p-4 text-white">
                    <div className="relative z-10 flex items-start justify-between gap-3">
                      <div className="space-y-1">
                        <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-300">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          {identityLabels.expressCardTitle}
                        </p>
                        <p className="text-sm font-bold text-white">
                          {guestName}
                        </p>
                        <p className="font-mono text-xs text-[#dfc084]">
                          {guestPhone}
                        </p>
                        {guestEmail ? (
                          <p className="text-[11px] text-[#c4cddb]">
                            {guestEmail}
                          </p>
                        ) : null}
                      </div>
                      <button
                        type="button"
                        onClick={() => setEditingIdentity(true)}
                        className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/[0.08] px-2.5 py-1 text-[11px] font-semibold text-[#ead098] transition hover:border-[#dfc084]"
                      >
                        <PencilLine className="h-3 w-3" />
                        {identityLabels.editDetailsButton}
                      </button>
                    </div>
                  </div>
                ) : identityLabels &&
                  guestProfile?.isAuthenticated &&
                  !editingIdentity &&
                  guestName.trim().length >= 2 ? (
                  <div className="space-y-3">
                    <div className="qa-obsidian-stage rounded-2xl p-3.5 text-white">
                      <div className="relative z-10 flex items-center justify-between gap-2">
                        <div>
                          <p className="text-xs font-bold text-white">
                            {guestName}
                          </p>
                          <p className="text-[11px] text-[#c4cddb]">
                            {guestEmail}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setEditingIdentity(true)}
                          className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/[0.08] px-2.5 py-1 text-[11px] font-semibold text-[#ead098]"
                        >
                          <PencilLine className="h-3 w-3" />
                          {identityLabels.editDetailsButton}
                        </button>
                      </div>
                    </div>

                    <div className="rounded-2xl border border-[#dfc084]/50 bg-[#faf5ea] p-3">
                      <p className="text-[11px] leading-relaxed text-[#7c581f]">
                        {identityLabels.missingPhonePrompt}
                      </p>
                      <label className="mt-2 block text-[11px] font-semibold text-[#14181f]">
                        {labels.guestPhoneLabel}
                      </label>
                      <input
                        type="tel"
                        required
                        minLength={6}
                        maxLength={25}
                        value={guestPhone}
                        onChange={(e) => setGuestPhone(e.target.value)}
                        placeholder={labels.guestPhonePlaceholder}
                        className="mt-1 w-full rounded-xl border border-[#dfc084] bg-white px-3 py-2 text-xs text-[#14181f] focus:border-[#8b6429] focus:outline-none"
                      />
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {identityLabels &&
                    guestProfile?.isAuthenticated &&
                    guestName.trim().length >= 2 &&
                    guestPhone.trim().length >= 6 ? (
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() => setEditingIdentity(false)}
                          className="text-[11px] font-semibold text-[#8b6429] hover:underline"
                        >
                          {identityLabels.doneEditingButton}
                        </button>
                      </div>
                    ) : null}

                    <div>
                      <label className="block text-[11px] font-medium text-[#5a6270]">
                        {labels.guestNameLabel}
                      </label>
                      <input
                        type="text"
                        required
                        minLength={2}
                        maxLength={80}
                        value={guestName}
                        onChange={(e) => setGuestName(e.target.value)}
                        placeholder={labels.guestNamePlaceholder}
                        className="mt-1 w-full rounded-xl border border-[#e7dfd1] bg-[#faf7f2] px-3 py-2 text-xs text-[#14181f] focus:border-[#b88a44] focus:bg-white focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-medium text-[#5a6270]">
                        {labels.guestPhoneLabel}
                      </label>
                      <input
                        type="tel"
                        required
                        minLength={6}
                        maxLength={25}
                        value={guestPhone}
                        onChange={(e) => setGuestPhone(e.target.value)}
                        placeholder={labels.guestPhonePlaceholder}
                        className="mt-1 w-full rounded-xl border border-[#e7dfd1] bg-[#faf7f2] px-3 py-2 text-xs text-[#14181f] focus:border-[#b88a44] focus:bg-white focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-medium text-[#5a6270]">
                        {labels.guestEmailLabel}
                      </label>
                      <input
                        type="email"
                        value={guestEmail}
                        onChange={(e) => setGuestEmail(e.target.value)}
                        placeholder={labels.guestEmailPlaceholder}
                        className="mt-1 w-full rounded-xl border border-[#e7dfd1] bg-[#faf7f2] px-3 py-2 text-xs text-[#14181f] focus:border-[#b88a44] focus:bg-white focus:outline-none"
                      />
                    </div>
                  </div>
                )}

                <div>
                  <label className="block text-[11px] font-medium text-[#5a6270]">
                    {labels.notesLabel}
                  </label>
                  <input
                    type="text"
                    maxLength={400}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder={labels.notesPlaceholder}
                    className="mt-1 w-full rounded-xl border border-[#e7dfd1] bg-[#faf7f2] px-3 py-2 text-xs text-[#14181f] focus:border-[#b88a44] focus:bg-white focus:outline-none"
                  />
                </div>

                {canPayDepositOnline ? (
                  <div>
                    <label className="block text-[11px] font-medium text-[#5a6270]">
                      {labels.paymentMethodLabel} (
                      {formatMoney(
                        selectedResource.basePriceMinor,
                        selectedResource.currency
                      )}
                      )
                    </label>
                    <select
                      value={paymentProvider}
                      onChange={(e) =>
                        setPaymentProvider(e.target.value as PaymentProvider)
                      }
                      className="mt-1 w-full rounded-xl border border-[#e7dfd1] bg-[#faf7f2] px-3 py-2 text-xs font-medium text-[#14181f] focus:border-[#b88a44] focus:bg-white focus:outline-none"
                    >
                      {(
                        [
                          'cash_on_site',
                          'wave',
                          'orange_money',
                          'moov_money',
                          'card',
                        ] as const
                      ).map((provider) => (
                        <option key={provider} value={provider}>
                          {labels.paymentProviders[provider]}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : null}

                {errorMessage ? (
                  <p
                    role="alert"
                    className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
                  >
                    {errorMessage}
                  </p>
                ) : null}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full rounded-xl bg-[#14181f] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#232a36] disabled:opacity-50"
                >
                  {submitting ? labels.submitting : labels.submitButton}
                </button>

                <p className="text-[11px] leading-relaxed text-[#5a6270]">
                  {labels.submitHint}
                </p>
              </form>
            </section>
          </aside>
        </div>
      </main>
    </div>
  );
}
