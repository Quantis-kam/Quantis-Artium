'use client';

import {
  ArrowRight,
  Box,
  CalendarCheck2,
  Compass,
  Loader2,
  MapPin,
  RotateCcw,
  Search,
  Sparkles,
  Star,
  UtensilsCrossed,
} from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { type FormEvent, useState } from 'react';
import type { DirectoryEstablishmentCard } from '@/db/repositories/directory';
import type { Dictionary } from '@/i18n';
import {
  DIRECTORY_ESTABLISHMENT_TYPES,
  DIRECTORY_PRICE_TIERS,
  DIRECTORY_SORTS,
  type DirectoryPriceTier,
  type DirectorySort,
  type RawDirectoryFilterState,
} from '@/lib/directory/schemas';
import { formatMoney } from '@/lib/money';
import { getPublic3DSpacePath } from '@/lib/qr';

interface PublicDirectoryClientProps {
  initialEstablishments: DirectoryEstablishmentCard[];
  availableCities: string[];
  totalActiveCount: number;
  initialFilters: RawDirectoryFilterState;
  labels: Dictionary['directory'];
  syncUrlBasePath: '/' | '/etablissements';
}

const DEFAULT_FILTERS: RawDirectoryFilterState = {
  q: '',
  city: '',
  type: '',
  priceTier: '',
  minRating: '',
  sort: 'rating',
};

export function PublicDirectoryClient({
  initialEstablishments,
  availableCities,
  totalActiveCount,
  initialFilters,
  labels,
  syncUrlBasePath,
}: PublicDirectoryClientProps) {
  const [filters, setFilters] =
    useState<RawDirectoryFilterState>(initialFilters);
  const [establishments, setEstablishments] = useState<
    DirectoryEstablishmentCard[]
  >(initialEstablishments);
  const [totalCount, setTotalCount] = useState<number>(totalActiveCount);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const hasActiveFilters =
    filters.q.trim() !== '' ||
    filters.city !== '' ||
    filters.type !== '' ||
    filters.priceTier !== '' ||
    filters.minRating !== '' ||
    filters.sort !== 'rating';

  function buildSearchParams(state: RawDirectoryFilterState): URLSearchParams {
    const sp = new URLSearchParams();
    if (state.q.trim()) sp.set('q', state.q.trim());
    if (state.city) sp.set('city', state.city);
    if (state.type) sp.set('type', state.type);
    if (state.priceTier) sp.set('priceTier', state.priceTier);
    if (state.minRating) sp.set('minRating', state.minRating);
    if (state.sort && state.sort !== 'rating') sp.set('sort', state.sort);
    return sp;
  }

  async function executeSearch(nextState: RawDirectoryFilterState) {
    setFilters(nextState);
    setIsLoading(true);
    setErrorMessage(null);

    const sp = buildSearchParams(nextState);
    const qs = sp.toString();

    if (typeof window !== 'undefined') {
      const targetUrl = qs ? `${syncUrlBasePath}?${qs}` : syncUrlBasePath;
      window.history.replaceState(null, '', targetUrl);
    }

    try {
      const response = await fetch(
        `/api/public/establishments${qs ? `?${qs}` : ''}`,
        { cache: 'no-store' }
      );
      if (!response.ok) {
        throw new Error('Request failed');
      }
      const data = (await response.json()) as {
        establishments: DirectoryEstablishmentCard[];
        totalActiveCount: number;
      };
      setEstablishments(data.establishments);
      setTotalCount(data.totalActiveCount);
    } catch {
      setErrorMessage(labels.errorLoading);
    } finally {
      setIsLoading(false);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void executeSearch(filters);
  }

  function handleFieldChange<K extends keyof RawDirectoryFilterState>(
    field: K,
    value: RawDirectoryFilterState[K],
    immediate = true
  ) {
    const nextState: RawDirectoryFilterState = {
      ...filters,
      [field]: value,
    };
    if (immediate) {
      void executeSearch(nextState);
    } else {
      setFilters(nextState);
    }
  }

  function handleReset() {
    void executeSearch(DEFAULT_FILTERS);
  }

  function formatRatingDisplay(rating: number): string {
    return rating.toFixed(1).replace('.', ',');
  }

  return (
    <div className="space-y-6">
      {/* Filtres rapides par catégorie */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => handleFieldChange('type', '')}
          className={`rounded-full px-4 py-1.5 text-xs font-semibold transition ${
            filters.type === ''
              ? 'bg-[#14181f] text-[#d9b26f] shadow-sm'
              : 'border border-[#e7dfd1] bg-white text-[#5a6270] hover:border-[#b88a44] hover:text-[#14181f]'
          }`}
        >
          {labels.typeAll}
        </button>
        {DIRECTORY_ESTABLISHMENT_TYPES.map((typeValue) => (
          <button
            key={typeValue}
            type="button"
            onClick={() => handleFieldChange('type', typeValue)}
            className={`rounded-full px-4 py-1.5 text-xs font-semibold transition ${
              filters.type === typeValue
                ? 'bg-[#14181f] text-[#d9b26f] shadow-sm'
                : 'border border-[#e7dfd1] bg-white text-[#5a6270] hover:border-[#b88a44] hover:text-[#14181f]'
            }`}
          >
            {labels.typeLabels[typeValue]}
          </button>
        ))}
      </div>

      {/* Barre de recherche et filtres */}
      <form
        onSubmit={handleSubmit}
        className="qa-luxury-card rounded-[1.75rem] p-5 sm:p-6"
      >
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-6">
          <div className="lg:col-span-2">
            <label
              htmlFor="directory-search-q"
              className="mb-1.5 block text-xs font-medium text-[#5a6270]"
            >
              {labels.searchLabel}
            </label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8b6429]" />
              <input
                id="directory-search-q"
                type="search"
                value={filters.q}
                onChange={(e) => handleFieldChange('q', e.target.value, false)}
                placeholder={labels.searchPlaceholder}
                className="w-full rounded-xl border border-[#e7dfd1] bg-[#faf7f2] py-2.5 pl-9 pr-3 text-sm text-[#14181f] placeholder:text-[#8c93a0] focus:border-[#b88a44] focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="directory-city"
              className="mb-1.5 block text-xs font-medium text-[#5a6270]"
            >
              {labels.cityLabel}
            </label>
            <select
              id="directory-city"
              value={filters.city}
              onChange={(e) => handleFieldChange('city', e.target.value)}
              className="w-full rounded-xl border border-[#e7dfd1] bg-[#faf7f2] px-3 py-2.5 text-sm text-[#14181f] focus:border-[#b88a44] focus:bg-white focus:outline-none"
            >
              <option value="">{labels.cityAll}</option>
              {availableCities.map((city) => (
                <option key={city} value={city}>
                  {city}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="directory-type"
              className="mb-1.5 block text-xs font-medium text-[#5a6270]"
            >
              {labels.typeLabel}
            </label>
            <select
              id="directory-type"
              value={filters.type}
              onChange={(e) =>
                handleFieldChange(
                  'type',
                  e.target.value as RawDirectoryFilterState['type']
                )
              }
              className="w-full rounded-xl border border-[#e7dfd1] bg-[#faf7f2] px-3 py-2.5 text-sm text-[#14181f] focus:border-[#b88a44] focus:bg-white focus:outline-none"
            >
              <option value="">{labels.typeAll}</option>
              {DIRECTORY_ESTABLISHMENT_TYPES.map((typeValue) => (
                <option key={typeValue} value={typeValue}>
                  {labels.typeLabels[typeValue]}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="directory-price-tier"
              className="mb-1.5 block text-xs font-medium text-[#5a6270]"
            >
              {labels.priceTierLabel}
            </label>
            <select
              id="directory-price-tier"
              value={filters.priceTier}
              onChange={(e) =>
                handleFieldChange(
                  'priceTier',
                  e.target.value as '' | DirectoryPriceTier
                )
              }
              className="w-full rounded-xl border border-[#e7dfd1] bg-[#faf7f2] px-3 py-2.5 text-sm text-[#14181f] focus:border-[#b88a44] focus:bg-white focus:outline-none"
            >
              <option value="">{labels.priceTierAll}</option>
              {DIRECTORY_PRICE_TIERS.map((tier) => (
                <option key={tier} value={tier}>
                  {labels.priceTierLabels[tier]}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="directory-min-rating"
              className="mb-1.5 block text-xs font-medium text-[#5a6270]"
            >
              {labels.minRatingLabel}
            </label>
            <select
              id="directory-min-rating"
              value={filters.minRating}
              onChange={(e) =>
                handleFieldChange(
                  'minRating',
                  e.target.value as RawDirectoryFilterState['minRating']
                )
              }
              className="w-full rounded-xl border border-[#e7dfd1] bg-[#faf7f2] px-3 py-2.5 text-sm text-[#14181f] focus:border-[#b88a44] focus:bg-white focus:outline-none"
            >
              <option value="">{labels.minRatingAll}</option>
              <option value="4">{labels.minRatingOptions['4']}</option>
              <option value="4.5">{labels.minRatingOptions['4.5']}</option>
            </select>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#efe8da] pt-4">
          <div className="flex flex-wrap items-center gap-2.5">
            <label
              htmlFor="directory-sort"
              className="text-xs font-medium text-[#5a6270]"
            >
              {labels.sortLabel}
            </label>
            <select
              id="directory-sort"
              value={filters.sort}
              onChange={(e) =>
                handleFieldChange('sort', e.target.value as DirectorySort)
              }
              className="rounded-xl border border-[#e7dfd1] bg-[#faf7f2] px-3 py-1.5 text-xs font-medium text-[#14181f] focus:border-[#b88a44] focus:bg-white focus:outline-none"
            >
              {DIRECTORY_SORTS.map((sortValue) => (
                <option key={sortValue} value={sortValue}>
                  {labels.sortLabels[sortValue]}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {hasActiveFilters ? (
              <button
                type="button"
                onClick={handleReset}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#e7dfd1] bg-white px-3.5 py-2 text-xs font-medium text-[#5a6270] transition hover:border-[#b88a44] hover:text-[#14181f]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                {labels.resetButton}
              </button>
            ) : null}

            <button
              type="submit"
              disabled={isLoading}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#14181f] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#232a36] disabled:opacity-60"
            >
              {isLoading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#d9b26f]" />
              ) : (
                <Search className="h-3.5 w-3.5 text-[#d9b26f]" />
              )}
              {isLoading ? labels.searchingLabel : labels.searchButton}
            </button>
          </div>
        </div>
      </form>

      {/* Résumé de résultats & état de chargement */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <p className="text-sm text-[#5a6270]">
          <span className="font-semibold text-[#14181f]">
            {establishments.length}
          </span>{' '}
          {establishments.length <= 1
            ? labels.resultsCountSingular
            : labels.resultsCountPlural}{' '}
          <span className="text-xs text-[#8c93a0]">
            ({labels.outOfPrefix} {totalCount} {labels.activeCatalogUnit})
          </span>
        </p>

        {isLoading ? (
          <span
            aria-live="polite"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#8b6429]"
          >
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            {labels.loadingLabel}
          </span>
        ) : null}
      </div>

      {errorMessage ? (
        <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {errorMessage}
        </div>
      ) : null}

      {/* Liste des établissements */}
      {establishments.length === 0 ? (
        <div className="rounded-3xl border border-[#e7dfd1] bg-white p-10 text-center shadow-sm">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#faf7f2] text-[#8b6429]">
            <Sparkles className="h-6 w-6" />
          </div>
          <h3 className="mt-4 text-lg font-semibold text-[#14181f]">
            {labels.emptyTitle}
          </h3>
          <p className="mx-auto mt-1 max-w-md text-sm text-[#5a6270]">
            {labels.emptySubtitle}
          </p>
          {hasActiveFilters ? (
            <button
              type="button"
              onClick={handleReset}
              className="mt-5 inline-flex items-center gap-1.5 rounded-xl bg-[#14181f] px-4 py-2 text-xs font-medium text-white transition hover:bg-[#232a36]"
            >
              <RotateCcw className="h-3.5 w-3.5 text-[#d9b26f]" />
              {labels.resetButton}
            </button>
          ) : null}
        </div>
      ) : (
        <div className="grid gap-6 md:grid-cols-2">
          {establishments.map((est) => (
            <article
              key={est.id}
              className="qa-luxury-card group flex flex-col justify-between overflow-hidden rounded-[2rem]"
            >
              <div>
                {/* Aperçu visuel 360° */}
                <Link
                  href={`/etablissements/${encodeURIComponent(est.slug)}`}
                  className="relative block h-64 w-full overflow-hidden bg-[#0b0e14]"
                >
                  {est.coverImageUrl ? (
                    <Image
                      src={est.coverImageUrl}
                      alt={est.name}
                      fill
                      unoptimized
                      sizes="(max-width: 768px) 100vw, 50vw"
                      className="object-cover transition duration-500 group-hover:scale-105"
                    />
                  ) : (
                    <div
                      className="flex h-full w-full flex-col items-center justify-center gap-2 text-[#d9b26f]"
                      style={{
                        background: est.primaryColor ?? '#14181f',
                      }}
                    >
                      <Compass className="h-10 w-10 opacity-85" />
                      <span className="text-xs font-medium tracking-wide uppercase">
                        {labels.noCoverFallback}
                      </span>
                    </div>
                  )}

                  <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-black/25" />

                  {/* Badges supérieurs */}
                  <div className="absolute top-4 right-4 left-4 flex items-center justify-between gap-2">
                    <span className="rounded-full bg-white/95 px-3 py-1 text-xs font-semibold text-[#14181f] shadow-sm backdrop-blur-sm">
                      {labels.typeLabels[est.type]}
                    </span>

                    <span className="inline-flex items-center gap-1 rounded-full bg-[#14181f]/85 px-3 py-1 text-xs font-semibold text-white backdrop-blur-sm">
                      <Star className="h-3.5 w-3.5 fill-[#d9b26f] text-[#d9b26f]" />
                      {est.averageRating !== null ? (
                        <>
                          {formatRatingDisplay(est.averageRating)}
                          <span className="font-normal text-[#e7dfd1]">
                            ({est.reviewsCount}{' '}
                            {est.reviewsCount <= 1
                              ? labels.reviewSingular
                              : labels.reviewPlural}
                            )
                          </span>
                        </>
                      ) : (
                        <span>{labels.noReviewsYet}</span>
                      )}
                    </span>
                  </div>

                  {/* Ville et prix d'appel en bas de l'image */}
                  <div className="absolute right-4 bottom-3.5 left-4 flex items-end justify-between gap-2 text-white">
                    <div className="flex items-center gap-1.5 text-xs font-medium">
                      <MapPin className="h-3.5 w-3.5 shrink-0 text-[#d9b26f]" />
                      <span>
                        {est.city}, {est.country}
                        {est.address ? ` · ${est.address}` : ''}
                      </span>
                    </div>

                    <span className="shrink-0 rounded-lg bg-[#d9b26f] px-2.5 py-1 text-xs font-semibold text-[#14181f]">
                      {est.minPriceMinor !== null
                        ? `${labels.fromPricePrefix} ${formatMoney(est.minPriceMinor, est.currency)}`
                        : labels.priceUnavailable}
                    </span>
                  </div>
                </Link>

                {/* Informations établissement */}
                <div className="space-y-3 p-6">
                  <div>
                    <h2 className="font-display text-2xl font-bold tracking-tight text-[#12161f]">
                      <Link
                        href={`/etablissements/${encodeURIComponent(est.slug)}`}
                        className="transition hover:text-[#8b6429]"
                      >
                        {est.name}
                      </Link>
                    </h2>
                    {est.tagline ? (
                      <p className="mt-0.5 text-sm font-medium text-[#8b6429]">
                        {est.tagline}
                      </p>
                    ) : null}
                  </div>

                  {est.description ? (
                    <p className="line-clamp-2 text-sm leading-relaxed text-[#5a6270]">
                      {est.description}
                    </p>
                  ) : null}

                  {/* Capacités disponibles */}
                  <div className="flex flex-wrap gap-2 pt-1">
                    {est.primaryTour ? (
                      <span className="inline-flex items-center gap-1 rounded-full border border-[#e7dfd1] bg-[#faf7f2] px-2.5 py-1 text-xs font-medium text-[#14181f]">
                        <Compass className="h-3.5 w-3.5 text-[#8b6429]" />
                        {labels.badgeTour360} · {est.primaryTour.scenesCount}{' '}
                        {labels.badgeScenesUnit}
                      </span>
                    ) : null}

                    {est.primary3dSpace ? (
                      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-900">
                        <Box className="h-3.5 w-3.5 text-emerald-700" />
                        {est.primary3dSpace.level === 'scan_3d'
                          ? labels.badge3dScan
                          : labels.badge3dPlan}
                      </span>
                    ) : null}

                    {est.hasMenu ? (
                      <span className="inline-flex items-center gap-1 rounded-full border border-[#e7dfd1] bg-[#faf7f2] px-2.5 py-1 text-xs font-medium text-[#14181f]">
                        <UtensilsCrossed className="h-3.5 w-3.5 text-[#8b6429]" />
                        {labels.badgeMenuQr} · {est.menuItemsCount}{' '}
                        {labels.badgeDishesUnit}
                      </span>
                    ) : null}

                    {est.hasBookableResources ? (
                      <span className="inline-flex items-center gap-1 rounded-full border border-[#e7dfd1] bg-[#faf7f2] px-2.5 py-1 text-xs font-medium text-[#14181f]">
                        <CalendarCheck2 className="h-3.5 w-3.5 text-[#8b6429]" />
                        {labels.badgeBooking}
                      </span>
                    ) : null}
                  </div>
                </div>
              </div>

              {/* Actions client */}
              <div className="flex flex-wrap gap-2.5 border-t border-[#efe8da] bg-[#fcfaf6] px-6 py-4">
                <Link
                  href={`/etablissements/${encodeURIComponent(est.slug)}`}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#14181f] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#232a36]"
                >
                  {labels.openProfileCta}
                  <ArrowRight className="h-3.5 w-3.5 text-[#d9b26f]" />
                </Link>

                {est.primaryTour ? (
                  <Link
                    href={`/visite/${encodeURIComponent(est.primaryTour.qrCodeSlug)}`}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#e7dfd1] bg-white px-4 py-2 text-xs font-semibold text-[#14181f] transition hover:border-[#b88a44] hover:bg-[#faf7f2]"
                  >
                    <Compass className="h-3.5 w-3.5 text-[#8b6429]" />
                    {labels.openTourCta}
                  </Link>
                ) : null}

                {est.primary3dSpace ? (
                  <Link
                    href={getPublic3DSpacePath(est.slug, est.primary3dSpace.slug)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2 text-xs font-semibold text-emerald-900 transition hover:bg-emerald-100"
                  >
                    <Box className="h-3.5 w-3.5 text-emerald-700" />
                    {labels.open3dCta}
                  </Link>
                ) : null}

                {est.hasMenu ? (
                  <Link
                    href={`/menu/${encodeURIComponent(est.slug)}`}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#e7dfd1] bg-white px-4 py-2 text-xs font-semibold text-[#14181f] transition hover:border-[#b88a44] hover:bg-[#faf7f2]"
                  >
                    <UtensilsCrossed className="h-3.5 w-3.5 text-[#8b6429]" />
                    {labels.openMenuCta}
                  </Link>
                ) : null}

                {est.hasBookableResources ? (
                  <Link
                    href={`/reserver/${encodeURIComponent(est.slug)}`}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#e7dfd1] bg-white px-4 py-2 text-xs font-semibold text-[#14181f] transition hover:border-[#b88a44] hover:bg-[#faf7f2]"
                  >
                    <CalendarCheck2 className="h-3.5 w-3.5 text-[#8b6429]" />
                    {labels.openBookingCta}
                  </Link>
                ) : null}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

