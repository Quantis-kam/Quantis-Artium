'use client';

import { Camera, CheckCircle2 } from 'lucide-react';
import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import type {
  CaptureRequestStatus,
  EstablishmentType,
} from '@/db/schema/enums';
import type { Dictionary } from '@/i18n';

export interface SerializedCaptureRequestView {
  id: string;
  establishmentName: string;
  establishmentType: EstablishmentType;
  city: string;
  preferredDate: string | null;
  status: CaptureRequestStatus;
  createdAt: string;
}

interface CaptureRequestFormProps {
  labels: Dictionary['captureRequest'];
  establishmentTypes: Pick<
    Dictionary['establishmentsSection'],
    'typeHotel' | 'typeRestaurant' | 'typeHotelRestaurant'
  >;
  prefill?: {
    contactName?: string;
    contactEmail?: string;
    contactPhone?: string;
    establishmentName?: string;
    establishmentType?: EstablishmentType;
    city?: string;
    canAttachToActive?: boolean;
  };
  initialHistory?: SerializedCaptureRequestView[];
}

export function CaptureRequestForm({
  labels,
  establishmentTypes,
  prefill,
  initialHistory = [],
}: CaptureRequestFormProps) {
  const [establishmentName, setEstablishmentName] = useState(
    prefill?.establishmentName ?? ''
  );
  const [establishmentType, setEstablishmentType] = useState<EstablishmentType>(
    prefill?.establishmentType ?? 'hotel'
  );
  const [city, setCity] = useState(prefill?.city ?? '');
  const [address, setAddress] = useState('');
  const [contactName, setContactName] = useState(prefill?.contactName ?? '');
  const [contactPhone, setContactPhone] = useState(prefill?.contactPhone ?? '');
  const [contactEmail, setContactEmail] = useState(prefill?.contactEmail ?? '');
  const [estimatedRoomsCount, setEstimatedRoomsCount] = useState('');
  const [preferredDate, setPreferredDate] = useState('');
  const [notes, setNotes] = useState('');
  const [forActiveEstablishment, setForActiveEstablishment] = useState(
    Boolean(prefill?.canAttachToActive)
  );

  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [createdId, setCreatedId] = useState<string | null>(null);
  const [history, setHistory] =
    useState<SerializedCaptureRequestView[]>(initialHistory);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);
    setSubmitting(true);

    try {
      const response = await fetch('/api/capture-requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          establishmentName,
          establishmentType,
          city,
          address,
          contactName,
          contactPhone,
          contactEmail,
          estimatedRoomsCount: estimatedRoomsCount || undefined,
          preferredDate,
          notes,
          forActiveEstablishment,
        }),
      });

      const data = (await response.json()) as {
        request?: { id: string; status: CaptureRequestStatus };
        error?: { message?: string };
      };

      if (!response.ok || !data.request) {
        setErrorMessage(data.error?.message ?? labels.genericError);
        return;
      }

      setCreatedId(data.request.id);
      if (prefill?.contactName) {
        setHistory((prev) => [
          {
            id: data.request!.id,
            establishmentName,
            establishmentType,
            city,
            preferredDate: preferredDate || null,
            status: data.request!.status,
            createdAt: new Date().toISOString(),
          },
          ...prev,
        ]);
      }
    } catch {
      setErrorMessage(labels.genericError);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-8">
      <div className="qa-luxury-card rounded-[2rem] p-8 sm:p-10">
        <div className="space-y-2.5">
          <span className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-[#12161f] text-[#dfc084] shadow-sm">
            <Camera className="h-5 w-5" />
          </span>
          <h1 className="font-display text-3xl font-bold tracking-tight text-[#12161f] sm:text-4xl">
            {labels.title}
          </h1>
          <p className="text-sm leading-relaxed text-[#565e6d]">
            {labels.subtitle}
          </p>
        </div>

        {createdId ? (
          <div className="mt-6 space-y-4 rounded-2xl border border-emerald-200 bg-[#e6f4ef] p-6">
            <div className="flex items-center gap-2 text-base font-semibold text-[#176b54]">
              <CheckCircle2 className="h-5 w-5" />
              <h2>{labels.successTitle}</h2>
            </div>
            <p className="text-sm text-[#14181f]">{labels.successBody}</p>
            <p className="text-xs font-medium text-[#176b54]">
              {labels.referenceLabel} {createdId}
            </p>
            <div className="flex flex-wrap gap-3 pt-2">
              <button
                type="button"
                onClick={() => {
                  setCreatedId(null);
                  setNotes('');
                  setPreferredDate('');
                }}
                className="rounded-xl bg-[#14181f] px-4 py-2 text-xs font-medium text-white transition hover:bg-[#232a36]"
              >
                {labels.newRequestButton}
              </button>
              <Link
                href="/"
                className="rounded-xl border border-[#e7dfd1] bg-white px-4 py-2 text-xs font-medium text-[#14181f] transition hover:bg-[#faf7f2]"
              >
                {labels.backHomeLink}
              </Link>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            {errorMessage ? (
              <div
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
              >
                {errorMessage}
              </div>
            ) : null}

            {prefill?.canAttachToActive && prefill.establishmentName ? (
              <label className="flex items-center gap-2.5 rounded-2xl border border-[#e7dfd1] bg-[#faf7f2] px-4 py-3 text-xs font-medium text-[#14181f]">
                <input
                  type="checkbox"
                  checked={forActiveEstablishment}
                  onChange={(e) => setForActiveEstablishment(e.target.checked)}
                  className="h-4 w-4 accent-[#14181f]"
                />
                <span>
                  {labels.attachToActiveLabel} {prefill.establishmentName}
                </span>
              </label>
            ) : null}

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label
                  htmlFor="cap-est-name"
                  className="block text-xs font-medium text-[#14181f]"
                >
                  {labels.establishmentNameLabel}
                </label>
                <input
                  id="cap-est-name"
                  type="text"
                  required
                  minLength={2}
                  value={establishmentName}
                  onChange={(e) => setEstablishmentName(e.target.value)}
                  placeholder={labels.establishmentNamePlaceholder}
                  className="w-full rounded-xl border border-[#e7dfd1] bg-[#faf7f2]/60 px-3.5 py-2.5 text-sm text-[#14181f] outline-none focus:border-[#b88a44] focus:bg-white"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="cap-est-type"
                  className="block text-xs font-medium text-[#14181f]"
                >
                  {labels.establishmentTypeLabel}
                </label>
                <select
                  id="cap-est-type"
                  value={establishmentType}
                  onChange={(e) =>
                    setEstablishmentType(e.target.value as EstablishmentType)
                  }
                  className="w-full rounded-xl border border-[#e7dfd1] bg-[#faf7f2]/60 px-3.5 py-2.5 text-sm text-[#14181f] outline-none focus:border-[#b88a44] focus:bg-white"
                >
                  <option value="hotel">{establishmentTypes.typeHotel}</option>
                  <option value="restaurant">
                    {establishmentTypes.typeRestaurant}
                  </option>
                  <option value="hotel_restaurant">
                    {establishmentTypes.typeHotelRestaurant}
                  </option>
                </select>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label
                  htmlFor="cap-city"
                  className="block text-xs font-medium text-[#14181f]"
                >
                  {labels.cityLabel}
                </label>
                <input
                  id="cap-city"
                  type="text"
                  required
                  minLength={2}
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder={labels.cityPlaceholder}
                  className="w-full rounded-xl border border-[#e7dfd1] bg-[#faf7f2]/60 px-3.5 py-2.5 text-sm text-[#14181f] outline-none focus:border-[#b88a44] focus:bg-white"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="cap-address"
                  className="block text-xs font-medium text-[#14181f]"
                >
                  {labels.addressLabel}
                </label>
                <input
                  id="cap-address"
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder={labels.addressPlaceholder}
                  className="w-full rounded-xl border border-[#e7dfd1] bg-[#faf7f2]/60 px-3.5 py-2.5 text-sm text-[#14181f] outline-none focus:border-[#b88a44] focus:bg-white"
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label
                  htmlFor="cap-contact-name"
                  className="block text-xs font-medium text-[#14181f]"
                >
                  {labels.contactNameLabel}
                </label>
                <input
                  id="cap-contact-name"
                  type="text"
                  required
                  minLength={2}
                  value={contactName}
                  onChange={(e) => setContactName(e.target.value)}
                  placeholder={labels.contactNamePlaceholder}
                  className="w-full rounded-xl border border-[#e7dfd1] bg-[#faf7f2]/60 px-3.5 py-2.5 text-sm text-[#14181f] outline-none focus:border-[#b88a44] focus:bg-white"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="cap-contact-phone"
                  className="block text-xs font-medium text-[#14181f]"
                >
                  {labels.contactPhoneLabel}
                </label>
                <input
                  id="cap-contact-phone"
                  type="tel"
                  required
                  minLength={6}
                  value={contactPhone}
                  onChange={(e) => setContactPhone(e.target.value)}
                  placeholder={labels.contactPhonePlaceholder}
                  className="w-full rounded-xl border border-[#e7dfd1] bg-[#faf7f2]/60 px-3.5 py-2.5 text-sm text-[#14181f] outline-none focus:border-[#b88a44] focus:bg-white"
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-1.5 sm:col-span-1">
                <label
                  htmlFor="cap-email"
                  className="block text-xs font-medium text-[#14181f]"
                >
                  {labels.contactEmailLabel}
                </label>
                <input
                  id="cap-email"
                  type="email"
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                  placeholder={labels.contactEmailPlaceholder}
                  className="w-full rounded-xl border border-[#e7dfd1] bg-[#faf7f2]/60 px-3.5 py-2.5 text-sm text-[#14181f] outline-none focus:border-[#b88a44] focus:bg-white"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="cap-rooms"
                  className="block text-xs font-medium text-[#14181f]"
                >
                  {labels.roomsCountLabel}
                </label>
                <input
                  id="cap-rooms"
                  type="number"
                  min={1}
                  max={500}
                  value={estimatedRoomsCount}
                  onChange={(e) => setEstimatedRoomsCount(e.target.value)}
                  placeholder={labels.roomsCountPlaceholder}
                  className="w-full rounded-xl border border-[#e7dfd1] bg-[#faf7f2]/60 px-3.5 py-2.5 text-sm text-[#14181f] outline-none focus:border-[#b88a44] focus:bg-white"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="cap-date"
                  className="block text-xs font-medium text-[#14181f]"
                >
                  {labels.preferredDateLabel}
                </label>
                <input
                  id="cap-date"
                  type="date"
                  value={preferredDate}
                  onChange={(e) => setPreferredDate(e.target.value)}
                  className="w-full rounded-xl border border-[#e7dfd1] bg-[#faf7f2]/60 px-3.5 py-2.5 text-sm text-[#14181f] outline-none focus:border-[#b88a44] focus:bg-white"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="cap-notes"
                className="block text-xs font-medium text-[#14181f]"
              >
                {labels.notesLabel}
              </label>
              <textarea
                id="cap-notes"
                rows={3}
                maxLength={800}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder={labels.notesPlaceholder}
                className="w-full rounded-xl border border-[#e7dfd1] bg-[#faf7f2]/60 px-3.5 py-2.5 text-sm text-[#14181f] outline-none focus:border-[#b88a44] focus:bg-white"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-xl bg-[#14181f] px-4 py-3 text-sm font-medium text-white transition hover:bg-[#232a36] disabled:opacity-60"
            >
              {submitting ? labels.submittingButton : labels.submitButton}
            </button>
          </form>
        )}
      </div>

      {history.length > 0 ? (
        <section className="rounded-3xl border border-[#e7dfd1] bg-white p-6 shadow-sm">
          <h2 className="text-base font-semibold text-[#14181f]">
            {labels.myRequestsTitle}
          </h2>
          <div className="mt-4 space-y-2.5">
            {history.map((item) => (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#e7dfd1] bg-[#faf7f2]/60 px-4 py-3 text-xs"
              >
                <div>
                  <p className="font-semibold text-[#14181f]">
                    {item.establishmentName} · {item.city}
                  </p>
                  {item.preferredDate ? (
                    <p className="text-[#5a6270]">{item.preferredDate}</p>
                  ) : null}
                </div>
                <span className="rounded-full bg-white px-3 py-1 font-medium text-[#8b6429] ring-1 ring-[#e7dfd1]">
                  {labels.statusLabels[item.status]}
                </span>
              </div>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}

