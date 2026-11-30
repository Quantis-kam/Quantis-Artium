'use client';

import {
  ArrowLeft,
  Bike,
  Camera,
  CheckCircle2,
  KeyRound,
  Loader2,
  MapPin,
  Navigation,
  Phone,
  Radio,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import Link from 'next/link';
import { type FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import type { DeliveryStatus } from '@/db/schema/enums';
import type { Dictionary } from '@/i18n';
import type { SerializedDeliveryRun } from '@/lib/delivery/serialize';
import { ACTIVE_DELIVERY_STATUSES } from '@/lib/delivery/state-machine';
import { formatMoney } from '@/lib/money';

interface CourierAppClientProps {
  establishmentId: string;
  establishmentName: string;
  currentUserId: string;
  canManageDelivery: boolean;
  initialRuns: SerializedDeliveryRun[];
  labels: Dictionary['courierApp'];
  statusLabels: Dictionary['deliveryWorkspace']['statusLabels'];
}

const ACTIVE_SET = new Set<DeliveryStatus>(ACTIVE_DELIVERY_STATUSES);

export function CourierAppClient({
  establishmentId,
  establishmentName,
  currentUserId,
  canManageDelivery,
  initialRuns,
  labels,
  statusLabels,
}: CourierAppClientProps) {
  const [runs, setRuns] = useState<SerializedDeliveryRun[]>(initialRuns);
  const [scope, setScope] = useState<'mine' | 'all'>(() =>
    initialRuns.some((r) => r.driverUserId === currentUserId) ? 'mine' : 'all'
  );
  const [streamConnected, setStreamConnected] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedbackSuccess, setFeedbackSuccess] = useState<string | null>(null);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);

  // Formulaire preuve de livraison ouvert pour une course
  const [proofDeliveryId, setProofDeliveryId] = useState<string | null>(null);
  const [otpInput, setOtpInput] = useState('');
  const [recipientInput, setRecipientInput] = useState('');
  const [notesInput, setNotesInput] = useState('');
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [submittingProof, setSubmittingProof] = useState(false);

  const fetchRuns = useCallback(async () => {
    setRefreshing(true);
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
      // Ignorer erreur réseau ponctuelle
    } finally {
      setRefreshing(false);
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

    const fallbackInterval = setInterval(() => {
      void fetchRuns();
    }, 20_000);

    return () => {
      clearInterval(fallbackInterval);
      source.close();
    };
  }, [establishmentId, fetchRuns]);

  const visibleRuns = useMemo(() => {
    const base =
      scope === 'mine'
        ? runs.filter((r) => r.driverUserId === currentUserId)
        : runs;

    return [...base].sort((a, b) => {
      const aActive = ACTIVE_SET.has(a.status) ? 0 : 1;
      const bActive = ACTIVE_SET.has(b.status) ? 0 : 1;
      if (aActive !== bActive) return aActive - bActive;
      return Date.parse(b.createdAt) - Date.parse(a.createdAt);
    });
  }, [runs, scope, currentUserId]);

  function clearFeedback() {
    setFeedbackSuccess(null);
    setFeedbackError(null);
  }

  async function handleStatusTransition(
    deliveryId: string,
    status: 'accepted' | 'picked_up' | 'en_route'
  ) {
    setBusyId(deliveryId);
    clearFeedback();
    try {
      const res = await fetch(
        `/api/establishments/${encodeURIComponent(establishmentId)}/deliveries/${encodeURIComponent(deliveryId)}/status`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status }),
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
      setRuns((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item))
      );
      setFeedbackSuccess(labels.updateSuccess);
    } catch {
      setFeedbackError(labels.genericError);
    } finally {
      setBusyId(null);
    }
  }

  async function handleShareLocation(run: SerializedDeliveryRun) {
    clearFeedback();
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setFeedbackError(labels.gpsUnsupported);
      return;
    }

    setBusyId(run.id);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const res = await fetch(
            `/api/establishments/${encodeURIComponent(establishmentId)}/deliveries/${encodeURIComponent(run.id)}/location`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                lat: pos.coords.latitude,
                lng: pos.coords.longitude,
              }),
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
          setRuns((prev) =>
            prev.map((item) => (item.id === updated.id ? updated : item))
          );
          setFeedbackSuccess(labels.gpsUpdatedMessage);
        } catch {
          setFeedbackError(labels.genericError);
        } finally {
          setBusyId(null);
        }
      },
      () => {
        setBusyId(null);
        setFeedbackError(labels.gpsUnsupported);
      },
      { enableHighAccuracy: true, timeout: 10_000 }
    );
  }

  function openProofDrawer(deliveryId: string) {
    clearFeedback();
    setProofDeliveryId(deliveryId);
    setOtpInput('');
    setRecipientInput('');
    setNotesInput('');
    setPhotoFile(null);
  }

  async function handleSubmitProof(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!proofDeliveryId) return;

    clearFeedback();
    setSubmittingProof(true);

    try {
      const formData = new FormData();
      if (otpInput.trim()) formData.set('otpCode', otpInput.trim());
      if (recipientInput.trim())
        formData.set('recipientName', recipientInput.trim());
      if (notesInput.trim()) formData.set('notes', notesInput.trim());
      if (photoFile) formData.set('photo', photoFile);

      const res = await fetch(
        `/api/establishments/${encodeURIComponent(establishmentId)}/deliveries/${encodeURIComponent(proofDeliveryId)}/proof`,
        {
          method: 'POST',
          body: formData,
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
      setRuns((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item))
      );
      setProofDeliveryId(null);
      setFeedbackSuccess(labels.updateSuccess);
    } catch {
      setFeedbackError(labels.genericError);
    } finally {
      setSubmittingProof(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div className="qa-obsidian-stage rounded-[2rem] p-5 text-white shadow-xl sm:p-6">
        <div className="relative z-10">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Link
              href="/espace"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#dfc084] transition hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              {labels.backToWorkspace}
            </Link>

            {canManageDelivery ? (
              <Link
                href="/espace/livraison"
                className="text-xs font-medium text-[#c4cddb] transition hover:text-white hover:underline"
              >
                {labels.backToDeliveryDesk}
              </Link>
            ) : null}
          </div>

          <div className="mt-3 flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/[0.08] text-[#dfc084] ring-1 ring-[#dfc084]/35">
                  <Bike className="h-5 w-5" />
                </div>
                <h1 className="font-display text-2xl font-bold tracking-tight text-white">
                  {labels.title}
                </h1>
              </div>
              <p className="mt-1 text-xs font-semibold text-[#dfc084]">
                {establishmentName}
              </p>
              <p className="mt-1 text-xs text-[#c4cddb]">{labels.subtitle}</p>
            </div>

            <div className="flex items-center gap-2">
              {streamConnected ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/30 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-300">
                  <Radio className="h-3 w-3 animate-pulse" />
                  {labels.liveConnected}
                </span>
              ) : null}

              <button
                type="button"
                onClick={() => void fetchRuns()}
                disabled={refreshing}
                aria-label={labels.refreshButton}
                className="rounded-xl border border-white/15 bg-white/[0.06] p-2 text-white transition hover:border-[#dfc084]/45"
              >
                <RefreshCw
                  className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`}
                />
              </button>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-2 border-t border-white/10 pt-4">
            <button
              type="button"
              onClick={() => setScope('mine')}
              className={`rounded-xl px-3 py-2 text-xs font-semibold transition ${
                scope === 'mine'
                  ? 'bg-[#dfc084] text-[#0c0f16]'
                  : 'border border-white/15 bg-white/[0.05] text-[#c4cddb] hover:text-white'
              }`}
            >
              {labels.scopeMine}
            </button>
            <button
              type="button"
              onClick={() => setScope('all')}
              className={`rounded-xl px-3 py-2 text-xs font-semibold transition ${
                scope === 'all'
                  ? 'bg-[#dfc084] text-[#0c0f16]'
                  : 'border border-white/15 bg-white/[0.05] text-[#c4cddb] hover:text-white'
              }`}
            >
              {labels.scopeAll}
            </button>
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

      {visibleRuns.length === 0 ? (
        <div className="rounded-3xl border border-[#e7dfd1] bg-white p-8 text-center shadow-sm">
          <Sparkles className="mx-auto h-7 w-7 text-[#8b6429]" />
          <p className="mt-2 text-sm text-[#5a6270]">{labels.emptyRuns}</p>
        </div>
      ) : (
        <div className="space-y-4">
          {visibleRuns.map((run) => {
            const isBusy = busyId === run.id;
            const isProofOpen = proofDeliveryId === run.id;
            const canAccept = run.status === 'assigned';
            const canPickUp = run.status === 'accepted';
            const canEnRoute = run.status === 'picked_up';
            const canCompleteProof =
              run.status === 'en_route' || run.status === 'picked_up';
            const isActive = ACTIVE_SET.has(run.status) && run.status !== 'pending_dispatch';

            return (
              <article
                key={run.id}
                className="space-y-4 rounded-3xl border border-[#e7dfd1] bg-white p-5 shadow-sm"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-mono text-xs font-bold text-[#8b6429]">
                      {labels.orderLabel} {run.orderNumber}
                    </p>
                    <p className="mt-0.5 text-base font-semibold text-[#14181f]">
                      {run.zoneName}
                    </p>
                  </div>

                  <span
                    className={`rounded-full px-3 py-1 text-xs font-semibold ${
                      run.status === 'delivered'
                        ? 'bg-[#e6f4ef] text-[#176b54]'
                        : run.status === 'en_route'
                          ? 'bg-[#14181f] text-[#d9b26f]'
                          : 'bg-[#f5ebd8] text-[#8b6429]'
                    }`}
                  >
                    {statusLabels[run.status]}
                  </span>
                </div>

                <div className="space-y-2 rounded-2xl border border-[#efe8da] bg-[#fcfaf6] p-4 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-[#14181f]">
                      <UserCheck className="h-3.5 w-3.5 text-[#8b6429]" />
                      {run.customerName}
                    </span>
                    <a
                      href={`tel:${run.customerPhone}`}
                      className="inline-flex items-center gap-1 font-medium text-[#176b54] hover:underline"
                    >
                      <Phone className="h-3.5 w-3.5" />
                      {run.customerPhone}
                    </a>
                  </div>

                  <p className="flex items-start gap-1.5 text-[#14181f]">
                    <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#8b6429]" />
                    <span>
                      <strong className="font-medium">
                        {labels.addressLabel} :
                      </strong>{' '}
                      {run.deliveryAddress}
                    </span>
                  </p>

                  {run.deliveryLandmarks ? (
                    <p className="pl-5 text-[11px] text-[#5a6270]">
                      <strong>{labels.landmarksLabel} :</strong>{' '}
                      {run.deliveryLandmarks}
                    </p>
                  ) : null}

                  <div className="border-t border-[#efe8da] pt-2">
                    <p className="text-[11px] font-medium text-[#5a6270]">
                      {labels.itemsLabel} :{' '}
                      {run.items
                        .map((i) => `${i.quantity}× ${i.itemName}`)
                        .join(', ')}
                    </p>
                    <p className="mt-1 font-semibold text-[#14181f]">
                      {labels.totalToCollectLabel} :{' '}
                      {formatMoney(run.orderTotalMinor, run.currency)}
                    </p>
                  </div>
                </div>

                {run.status === 'delivered' ? (
                  <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-[#e6f4ef]/70 px-4 py-2.5 text-xs text-[#176b54]">
                    <ShieldCheck className="h-4 w-4" />
                    <span className="font-semibold">
                      {labels.completedBadge}
                    </span>
                    {run.proofVerifiedOtp ? (
                      <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-medium">
                        {labels.otpVerifiedBadge}
                      </span>
                    ) : null}
                    {run.hasProofPhoto ? (
                      <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-medium">
                        {labels.photoAttachedBadge}
                      </span>
                    ) : null}
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="flex flex-wrap gap-2">
                      {canAccept ? (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            void handleStatusTransition(run.id, 'accepted')
                          }
                          className="flex-1 rounded-xl bg-[#14181f] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#232a36] disabled:opacity-60"
                        >
                          {labels.actionAccept}
                        </button>
                      ) : null}

                      {canPickUp ? (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            void handleStatusTransition(run.id, 'picked_up')
                          }
                          className="flex-1 rounded-xl bg-[#14181f] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#232a36] disabled:opacity-60"
                        >
                          {labels.actionPickUp}
                        </button>
                      ) : null}

                      {canEnRoute ? (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            void handleStatusTransition(run.id, 'en_route')
                          }
                          className="flex-1 rounded-xl bg-[#8b6429] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#73511f] disabled:opacity-60"
                        >
                          {labels.actionEnRoute}
                        </button>
                      ) : null}

                      {isActive ? (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleShareLocation(run)}
                          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#e7dfd1] bg-[#faf7f2] px-3.5 py-2.5 text-xs font-medium text-[#14181f] hover:border-[#b88a44]"
                        >
                          <Navigation className="h-3.5 w-3.5 text-[#176b54]" />
                          {labels.actionShareGps}
                        </button>
                      ) : null}
                    </div>

                    {canCompleteProof && !isProofOpen ? (
                      <button
                        type="button"
                        onClick={() => openProofDrawer(run.id)}
                        className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#176b54] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#125542]"
                      >
                        <KeyRound className="h-3.5 w-3.5" />
                        {labels.proofSectionTitle}
                      </button>
                    ) : null}

                    {isProofOpen ? (
                      <form
                        onSubmit={handleSubmitProof}
                        className="space-y-3 rounded-2xl border border-[#b5dfd1] bg-[#faf7f2] p-4"
                      >
                        <p className="text-xs font-semibold text-[#14181f]">
                          {labels.proofSectionTitle}
                        </p>

                        <div>
                          <label className="mb-1 block text-[11px] font-medium text-[#5a6270]">
                            {labels.proofOtpLabel}
                          </label>
                          <input
                            type="text"
                            inputMode="numeric"
                            pattern="\d{4}"
                            maxLength={4}
                            value={otpInput}
                            onChange={(e) =>
                              setOtpInput(e.target.value.replace(/\D/g, ''))
                            }
                            placeholder={labels.proofOtpPlaceholder}
                            className="w-full rounded-xl border border-[#e7dfd1] bg-white px-3.5 py-2 font-mono text-sm tracking-widest text-[#14181f]"
                          />
                        </div>

                        <div>
                          <label className="mb-1 flex items-center gap-1.5 text-[11px] font-medium text-[#5a6270]">
                            <Camera className="h-3.5 w-3.5 text-[#8b6429]" />
                            {labels.proofPhotoLabel}
                          </label>
                          <input
                            type="file"
                            accept="image/*"
                            capture="environment"
                            onChange={(e) =>
                              setPhotoFile(e.target.files?.[0] ?? null)
                            }
                            className="w-full rounded-xl border border-[#e7dfd1] bg-white px-3 py-2 text-xs text-[#5a6270]"
                          />
                        </div>

                        <div>
                          <label className="mb-1 block text-[11px] font-medium text-[#5a6270]">
                            {labels.proofRecipientLabel}
                          </label>
                          <input
                            type="text"
                            maxLength={80}
                            value={recipientInput}
                            onChange={(e) => setRecipientInput(e.target.value)}
                            placeholder={labels.proofRecipientPlaceholder}
                            className="w-full rounded-xl border border-[#e7dfd1] bg-white px-3 py-2 text-xs text-[#14181f]"
                          />
                        </div>

                        <div>
                          <label className="mb-1 block text-[11px] font-medium text-[#5a6270]">
                            {labels.proofNotesLabel}
                          </label>
                          <input
                            type="text"
                            maxLength={300}
                            value={notesInput}
                            onChange={(e) => setNotesInput(e.target.value)}
                            placeholder={labels.proofNotesPlaceholder}
                            className="w-full rounded-xl border border-[#e7dfd1] bg-white px-3 py-2 text-xs text-[#14181f]"
                          />
                        </div>

                        <div className="flex gap-2">
                          <button
                            type="submit"
                            disabled={submittingProof}
                            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#176b54] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#125542] disabled:opacity-60"
                          >
                            {submittingProof ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <CheckCircle2 className="h-3.5 w-3.5" />
                            )}
                            {submittingProof
                              ? labels.submittingProof
                              : labels.submitProofButton}
                          </button>
                        </div>
                      </form>
                    ) : null}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

