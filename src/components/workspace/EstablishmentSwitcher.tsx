'use client';

import { Plus, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import type { EstablishmentType } from '@/db/schema/enums';
import type { Dictionary } from '@/i18n';
import type { SessionMembership } from '@/lib/auth/session';

interface EstablishmentSwitcherProps {
  memberships: SessionMembership[];
  activeEstablishmentId: string;
  canCreateEstablishment: boolean;
  labels: Pick<
    Dictionary['workspace'],
    'switchEstablishmentLabel' | 'switchingLabel' | 'multiEstablishment'
  >;
  roleLabels: Dictionary['rolesSection']['roleLabels'];
  establishmentTypeLabels: {
    hotel: string;
    restaurant: string;
    hotel_restaurant: string;
  };
}

export function EstablishmentSwitcher({
  memberships,
  activeEstablishmentId,
  canCreateEstablishment,
  labels,
  roleLabels,
  establishmentTypeLabels,
}: EstablishmentSwitcherProps) {
  const router = useRouter();
  const [switching, setSwitching] = useState(false);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [creating, setCreating] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [establishmentName, setEstablishmentName] = useState('');
  const [establishmentType, setEstablishmentType] =
    useState<EstablishmentType>('hotel_restaurant');
  const [city, setCity] = useState('');
  const [country, setCountry] = useState('CI');
  const [description, setDescription] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');

  if (memberships.length <= 1 && !canCreateEstablishment) {
    return null;
  }

  async function handleChange(establishmentId: string) {
    setSwitching(true);
    try {
      const response = await fetch('/api/auth/switch-establishment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ establishmentId }),
      });
      if (response.ok) {
        router.refresh();
      }
    } finally {
      setSwitching(false);
    }
  }

  async function handleCreateSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canCreateEstablishment || creating) return;
    setErrorMessage(null);
    setCreating(true);
    try {
      const response = await fetch('/api/establishments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          establishmentName: establishmentName.trim(),
          establishmentType,
          city: city.trim(),
          country: country.trim().toUpperCase(),
          description: description.trim() || undefined,
          email: email.trim() || undefined,
          phone: phone.trim() || undefined,
        }),
      });
      const data = (await response.json()) as {
        error?: { message?: string };
      };
      if (!response.ok) {
        setErrorMessage(
          data.error?.message ?? labels.multiEstablishment.errorGeneric
        );
        return;
      }

      setEstablishmentName('');
      setCity('');
      setDescription('');
      setEmail('');
      setPhone('');
      setShowCreateForm(false);
      router.refresh();
    } catch {
      setErrorMessage(labels.multiEstablishment.errorGeneric);
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="relative flex flex-col items-end">
      <div className="flex flex-wrap items-center gap-2">
        {memberships.length > 1 ? (
          <>
            <label
              htmlFor="establishment-switcher"
              className="hidden text-xs font-medium text-[#5a6270] sm:inline"
            >
              {switching
                ? labels.switchingLabel
                : labels.switchEstablishmentLabel}
            </label>
            <select
              id="establishment-switcher"
              disabled={switching}
              value={activeEstablishmentId}
              onChange={(e) => handleChange(e.target.value)}
              className="rounded-xl border border-[#e5dccb] bg-white px-3 py-1.5 text-xs font-semibold text-[#12161f] shadow-2xs outline-none transition focus:border-[#b88a44]"
            >
              {memberships.map((m) => (
                <option key={m.establishmentId} value={m.establishmentId}>
                  {m.establishmentName} ({roleLabels[m.role]})
                </option>
              ))}
            </select>
          </>
        ) : null}

        {canCreateEstablishment ? (
          <button
            type="button"
            onClick={() => {
              setErrorMessage(null);
              setShowCreateForm((v) => !v);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#12161f] px-3 py-1.5 text-xs font-semibold text-[#dfc084] shadow-2xs transition hover:bg-[#1e2431]"
          >
            {showCreateForm ? (
              <>
                <X className="h-3.5 w-3.5" />
                {labels.multiEstablishment.closeButton}
              </>
            ) : (
              <>
                <Plus className="h-3.5 w-3.5" />
                {labels.multiEstablishment.newButton}
              </>
            )}
          </button>
        ) : null}
      </div>

      {showCreateForm && canCreateEstablishment ? (
        <form
          onSubmit={handleCreateSubmit}
          className="qa-luxury-card absolute top-full right-0 z-50 mt-2.5 w-[min(92vw,32rem)] space-y-3.5 rounded-3xl p-5 text-left shadow-2xl"
        >
          <div className="space-y-0.5">
            <h3 className="text-sm font-semibold text-[#14181f]">
              {labels.multiEstablishment.panelTitle}
            </h3>
            <p className="text-xs text-[#5a6270]">
              {labels.multiEstablishment.panelSubtitle}
            </p>
          </div>

          {errorMessage ? (
            <p
              role="alert"
              className="rounded-xl border border-[#e7b4b4] bg-[#fdf2f2] px-3 py-2 text-xs text-[#8f2929]"
            >
              {errorMessage}
            </p>
          ) : null}

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-xs font-medium text-[#3b424f]">
              {labels.multiEstablishment.nameLabel}
              <input
                type="text"
                required
                minLength={2}
                maxLength={120}
                value={establishmentName}
                onChange={(e) => setEstablishmentName(e.target.value)}
                placeholder={labels.multiEstablishment.namePlaceholder}
                className="rounded-xl border border-[#ddd3c2] bg-white px-3 py-1.5 text-sm text-[#14181f] outline-none focus:border-[#b88a44]"
              />
            </label>

            <label className="flex flex-col gap-1 text-xs font-medium text-[#3b424f]">
              {labels.multiEstablishment.typeLabel}
              <select
                value={establishmentType}
                onChange={(e) =>
                  setEstablishmentType(e.target.value as EstablishmentType)
                }
                className="rounded-xl border border-[#ddd3c2] bg-white px-3 py-1.5 text-sm text-[#14181f] outline-none focus:border-[#b88a44]"
              >
                <option value="hotel_restaurant">
                  {establishmentTypeLabels.hotel_restaurant}
                </option>
                <option value="hotel">{establishmentTypeLabels.hotel}</option>
                <option value="restaurant">
                  {establishmentTypeLabels.restaurant}
                </option>
              </select>
            </label>

            <label className="flex flex-col gap-1 text-xs font-medium text-[#3b424f]">
              {labels.multiEstablishment.cityLabel}
              <input
                type="text"
                required
                minLength={2}
                maxLength={80}
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder={labels.multiEstablishment.cityPlaceholder}
                className="rounded-xl border border-[#ddd3c2] bg-white px-3 py-1.5 text-sm text-[#14181f] outline-none focus:border-[#b88a44]"
              />
            </label>

            <label className="flex flex-col gap-1 text-xs font-medium text-[#3b424f]">
              {labels.multiEstablishment.countryLabel}
              <input
                type="text"
                required
                minLength={2}
                maxLength={4}
                value={country}
                onChange={(e) => setCountry(e.target.value.toUpperCase())}
                className="rounded-xl border border-[#ddd3c2] bg-white px-3 py-1.5 font-mono text-sm text-[#14181f] outline-none focus:border-[#b88a44]"
              />
            </label>

            <label className="flex flex-col gap-1 text-xs font-medium text-[#3b424f]">
              {labels.multiEstablishment.emailLabel}
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={labels.multiEstablishment.emailPlaceholder}
                className="rounded-xl border border-[#ddd3c2] bg-white px-3 py-1.5 text-sm text-[#14181f] outline-none focus:border-[#b88a44]"
              />
            </label>

            <label className="flex flex-col gap-1 text-xs font-medium text-[#3b424f]">
              {labels.multiEstablishment.phoneLabel}
              <input
                type="text"
                maxLength={30}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder={labels.multiEstablishment.phonePlaceholder}
                className="rounded-xl border border-[#ddd3c2] bg-white px-3 py-1.5 text-sm text-[#14181f] outline-none focus:border-[#b88a44]"
              />
            </label>
          </div>

          <label className="flex flex-col gap-1 text-xs font-medium text-[#3b424f]">
            {labels.multiEstablishment.descriptionLabel}
            <textarea
              rows={2}
              maxLength={600}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={labels.multiEstablishment.descriptionPlaceholder}
              className="rounded-xl border border-[#ddd3c2] bg-white px-3 py-1.5 text-sm text-[#14181f] outline-none focus:border-[#b88a44]"
            />
          </label>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={creating}
              className="rounded-xl bg-[#14181f] px-4 py-2 text-xs font-medium text-white transition hover:bg-[#232a36] disabled:opacity-50"
            >
              {creating
                ? labels.multiEstablishment.submittingButton
                : labels.multiEstablishment.submitButton}
            </button>
          </div>
        </form>
      ) : null}
    </div>
  );
}
