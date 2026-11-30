'use client';

import { Building2, UserRound } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import type { Dictionary } from '@/i18n';

interface RegisterFormProps {
  labels: Dictionary['auth']['register'];
  establishmentTypes: Pick<
    Dictionary['establishmentsSection'],
    'typeHotel' | 'typeRestaurant' | 'typeHotelRestaurant'
  >;
}

export function RegisterForm({
  labels,
  establishmentTypes,
}: RegisterFormProps) {
  const router = useRouter();
  const [mode, setMode] = useState<'partner' | 'client'>('partner');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [establishmentName, setEstablishmentName] = useState('');
  const [establishmentType, setEstablishmentType] = useState<
    'hotel' | 'restaurant' | 'hotel_restaurant'
  >('hotel');
  const [city, setCity] = useState('');
  const [country, setCountry] = useState('CI');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);
    setSubmitting(true);

    try {
      const payload =
        mode === 'partner'
          ? {
              mode,
              fullName,
              email,
              phone,
              password,
              establishmentName,
              establishmentType,
              city,
              country,
            }
          : {
              mode,
              fullName,
              email,
              phone,
              password,
            };

      const response = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = (await response.json()) as {
        error?: { message?: string };
      };

      if (!response.ok) {
        setErrorMessage(data.error?.message ?? labels.genericError);
        return;
      }

      router.push('/espace');
      router.refresh();
    } catch {
      setErrorMessage(labels.genericError);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="qa-luxury-card w-full max-w-xl rounded-[2rem] p-8 sm:p-10">
      <div className="space-y-2">
        <h1 className="font-display text-3xl font-bold tracking-tight text-[#12161f]">
          {labels.title}
        </h1>
        <p className="text-sm text-[#565e6d]">{labels.subtitle}</p>
      </div>

      {/* Sélecteur profil Établissement vs Client */}
      <div className="mt-6 grid gap-3 sm:grid-cols-2">
        <button
          type="button"
          onClick={() => setMode('partner')}
          className={`rounded-2xl border p-4 text-left transition ${
            mode === 'partner'
              ? 'qa-obsidian-stage border-[#dfc084]/50 text-white shadow-md'
              : 'border-[#e5dccb] bg-white hover:border-[#cfb07a]'
          }`}
        >
          <div className="flex items-center gap-2 font-semibold">
            <Building2 className="h-4 w-4 text-[#dfc084]" />
            <span className="text-sm">{labels.modePartnerLabel}</span>
          </div>
          <p
            className={`mt-1 text-xs ${
              mode === 'partner' ? 'text-[#c6cfdc]' : 'text-[#565e6d]'
            }`}
          >
            {labels.modePartnerHint}
          </p>
        </button>

        <button
          type="button"
          onClick={() => setMode('client')}
          className={`rounded-2xl border p-4 text-left transition ${
            mode === 'client'
              ? 'qa-obsidian-stage border-[#dfc084]/50 text-white shadow-md'
              : 'border-[#e5dccb] bg-white hover:border-[#cfb07a]'
          }`}
        >
          <div className="flex items-center gap-2 font-semibold">
            <UserRound className="h-4 w-4 text-emerald-400" />
            <span className="text-sm">{labels.modeClientLabel}</span>
          </div>
          <p
            className={`mt-1 text-xs ${
              mode === 'client' ? 'text-[#c6cfdc]' : 'text-[#565e6d]'
            }`}
          >
            {labels.modeClientHint}
          </p>
        </button>
      </div>

      <form onSubmit={handleSubmit} className="mt-6 space-y-4">
        {errorMessage ? (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
          >
            {errorMessage}
          </div>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label
              htmlFor="reg-fullname"
              className="block text-xs font-medium text-[#14181f]"
            >
              {labels.fullNameLabel}
            </label>
            <input
              id="reg-fullname"
              type="text"
              required
              minLength={2}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder={labels.fullNamePlaceholder}
              className="w-full rounded-xl border border-[#e7dfd1] bg-[#faf7f2]/60 px-3.5 py-2.5 text-sm text-[#14181f] outline-none focus:border-[#b88a44] focus:bg-white"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="reg-phone"
              className="block text-xs font-medium text-[#14181f]"
            >
              {labels.phoneLabel}
            </label>
            <input
              id="reg-phone"
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder={labels.phonePlaceholder}
              className="w-full rounded-xl border border-[#e7dfd1] bg-[#faf7f2]/60 px-3.5 py-2.5 text-sm text-[#14181f] outline-none focus:border-[#b88a44] focus:bg-white"
            />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label
              htmlFor="reg-email"
              className="block text-xs font-medium text-[#14181f]"
            >
              {labels.emailLabel}
            </label>
            <input
              id="reg-email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={labels.emailPlaceholder}
              className="w-full rounded-xl border border-[#e7dfd1] bg-[#faf7f2]/60 px-3.5 py-2.5 text-sm text-[#14181f] outline-none focus:border-[#b88a44] focus:bg-white"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="reg-password"
              className="block text-xs font-medium text-[#14181f]"
            >
              {labels.passwordLabel}
            </label>
            <input
              id="reg-password"
              type="password"
              autoComplete="new-password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={labels.passwordPlaceholder}
              className="w-full rounded-xl border border-[#e7dfd1] bg-[#faf7f2]/60 px-3.5 py-2.5 text-sm text-[#14181f] outline-none focus:border-[#b88a44] focus:bg-white"
            />
          </div>
        </div>

        {mode === 'partner' ? (
          <div className="space-y-4 rounded-2xl border border-[#e7dfd1] bg-[#faf7f2]/60 p-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#8b6429]">
              {labels.establishmentSectionTitle}
            </p>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label
                  htmlFor="reg-est-name"
                  className="block text-xs font-medium text-[#14181f]"
                >
                  {labels.establishmentNameLabel}
                </label>
                <input
                  id="reg-est-name"
                  type="text"
                  required
                  minLength={2}
                  value={establishmentName}
                  onChange={(e) => setEstablishmentName(e.target.value)}
                  placeholder={labels.establishmentNamePlaceholder}
                  className="w-full rounded-xl border border-[#e7dfd1] bg-white px-3.5 py-2.5 text-sm text-[#14181f] outline-none focus:border-[#b88a44]"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="reg-est-type"
                  className="block text-xs font-medium text-[#14181f]"
                >
                  {labels.establishmentTypeLabel}
                </label>
                <select
                  id="reg-est-type"
                  value={establishmentType}
                  onChange={(e) =>
                    setEstablishmentType(
                      e.target.value as
                        | 'hotel'
                        | 'restaurant'
                        | 'hotel_restaurant'
                    )
                  }
                  className="w-full rounded-xl border border-[#e7dfd1] bg-white px-3.5 py-2.5 text-sm text-[#14181f] outline-none focus:border-[#b88a44]"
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
                  htmlFor="reg-city"
                  className="block text-xs font-medium text-[#14181f]"
                >
                  {labels.cityLabel}
                </label>
                <input
                  id="reg-city"
                  type="text"
                  required
                  minLength={2}
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder={labels.cityPlaceholder}
                  className="w-full rounded-xl border border-[#e7dfd1] bg-white px-3.5 py-2.5 text-sm text-[#14181f] outline-none focus:border-[#b88a44]"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="reg-country"
                  className="block text-xs font-medium text-[#14181f]"
                >
                  {labels.countryLabel}
                </label>
                <input
                  id="reg-country"
                  type="text"
                  required
                  minLength={2}
                  maxLength={4}
                  value={country}
                  onChange={(e) => setCountry(e.target.value.toUpperCase())}
                  placeholder={labels.countryPlaceholder}
                  className="w-full rounded-xl border border-[#e7dfd1] bg-white px-3.5 py-2.5 text-sm text-[#14181f] outline-none focus:border-[#b88a44]"
                />
              </div>
            </div>
          </div>
        ) : null}

        <button
          type="submit"
          disabled={submitting}
          className="qa-gold-btn w-full rounded-xl px-4 py-3 text-sm font-semibold disabled:opacity-60"
        >
          {submitting
            ? labels.submittingButton
            : mode === 'partner'
              ? labels.submitPartnerButton
              : labels.submitClientButton}
        </button>
      </form>

      <p className="mt-6 text-center text-xs text-[#5a6270]">
        {labels.hasAccountPrompt}{' '}
        <Link
          href="/connexion"
          className="font-semibold text-[#8b6429] hover:underline"
        >
          {labels.loginLink}
        </Link>
      </p>
    </div>
  );
}

