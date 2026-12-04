import {
  ArrowRight,
  Box,
  Building2,
  CalendarCheck2,
  Camera,
  Check,
  Compass,
  Layers,
  MapPin,
  QrCode,
  Smartphone,
  Sparkles,
  Star,
  UtensilsCrossed,
} from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { PublicDirectoryClient } from '@/components/directory/PublicDirectoryClient';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteHeader } from '@/components/SiteHeader';
import {
  PublicTourViewer,
  type PublicEstablishmentDisplay,
} from '@/components/tours/PublicTourViewer';
import type { SerializedSceneView } from '@/components/tours/SceneUploadManager';
import type { SerializedHotspotView } from '@/components/tours/TourEditor360';
import type { SerializedTourSummary } from '@/components/tours/ToursOverviewPanel';
import { searchPublicEstablishments } from '@/db/repositories/directory';
import { getFoundationSnapshot } from '@/db/repositories/foundation';
import { getPublishedTourByQrSlug } from '@/db/repositories/tours';
import { getDictionary } from '@/i18n';
import { getServerSession } from '@/lib/auth/session';
import {
  parseSafeDirectoryQuery,
  toInitialFilterState,
} from '@/lib/directory/schemas';
import { formatMoney } from '@/lib/money';
import { SAAS_PLAN_ORDER, SAAS_PLANS } from '@/lib/platform/plans';
import {
  getPublic3DSpacePath,
  getPublicBookingPath,
  getPublicMenuPath,
  getPublicTourPath,
} from '@/lib/qr';

const SHOWCASE_ESTABLISHMENT_SLUG = 'atrium-lodge-demo';
const SHOWCASE_TOUR_QR_SLUG = 'atrium-lodge';

export const dynamic = 'force-dynamic';

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const dict = getDictionary('fr');
  const resolvedSearchParams = await searchParams;
  const parsedQuery = parseSafeDirectoryQuery(resolvedSearchParams);

  const [snapshot, directoryResult, session, lodgeTourData] = await Promise.all([
    getFoundationSnapshot(),
    searchPublicEstablishments(parsedQuery).catch(() => ({
      establishments: [],
      availableCities: [],
      totalActiveCount: 0,
    })),
    getServerSession().catch(() => null),
    getPublishedTourByQrSlug(SHOWCASE_TOUR_QR_SLUG).catch(() => null),
  ]);

  const lodgeCard =
    directoryResult.establishments.find(
      (item) => item.slug === SHOWCASE_ESTABLISHMENT_SLUG
    ) ?? null;
  const featured = lodgeCard ?? directoryResult.establishments[0] ?? null;
  const isLodgeFeatured = featured?.slug === SHOWCASE_ESTABLISHMENT_SLUG;
  const total3dSpaces = directoryResult.establishments.reduce(
    (sum, item) => sum + item.published3dSpacesCount,
    0
  );

  const showcaseTour =
    lodgeTourData && lodgeTourData.scenes.length > 0
      ? {
          establishment: {
            id: lodgeTourData.establishment.id,
            slug: lodgeTourData.establishment.slug,
            name: lodgeTourData.establishment.name,
            type: lodgeTourData.establishment.type,
            city: lodgeTourData.establishment.city,
            country: lodgeTourData.establishment.country,
            address: lodgeTourData.establishment.address,
            phone: lodgeTourData.establishment.phone,
            description: lodgeTourData.establishment.description,
          } satisfies PublicEstablishmentDisplay,
          typeLabel:
            dict.directory.typeLabels[lodgeTourData.establishment.type],
          tour: {
            ...lodgeTourData.tour,
            createdAt: lodgeTourData.tour.createdAt.toISOString(),
          } satisfies SerializedTourSummary,
          scenes: lodgeTourData.scenes.map(
            (s): SerializedSceneView => ({
              ...s,
              createdAt: s.createdAt.toISOString(),
            })
          ),
          hotspots: lodgeTourData.hotspots.map(
            (h): SerializedHotspotView => ({
              ...h,
              createdAt: h.createdAt.toISOString(),
            })
          ),
        }
      : null;

  return (
    <div className="min-h-screen bg-[#f7f3ec] text-[#12161f]">
      <SiteHeader session={session} dbHealthy={snapshot.dbHealthy} />

      {/* SECTION 1 : Scène Héroïque Architecturale & Vitrine Spatiale Flottante */}
      <section className="qa-obsidian-stage overflow-hidden border-b border-[#dfc084]/20 text-white">
        <div className="mx-auto grid max-w-6xl items-center gap-12 px-6 py-14 lg:grid-cols-12 lg:py-20">
          {/* Colonne Éditoriale */}
          <div className="space-y-7 lg:col-span-7">
            <div className="inline-flex items-center gap-2 rounded-full border border-[#dfc084]/35 bg-[#dfc084]/10 px-4 py-1.5 text-xs font-medium tracking-wide text-[#ead098]">
              <Sparkles className="h-3.5 w-3.5" />
              {dict.landing.heroEyebrow}
            </div>

            <h1 className="font-display text-4xl font-semibold leading-[1.04] tracking-tight text-white sm:text-5xl lg:text-[3.65rem]">
              {dict.landing.heroHeadlineStart}
              <span className="italic text-[#dfc084]">
                {dict.landing.heroHeadlineAccent}
              </span>
            </h1>

            <p className="max-w-xl text-base leading-relaxed text-[#c6cfdc]">
              {dict.landing.heroSubtitle}
            </p>

            <div className="flex flex-wrap items-center gap-3.5 pt-1">
              <a
                href={showcaseTour ? '#demo-lodge' : '#annuaire'}
                className="qa-gold-btn inline-flex items-center gap-2.5 rounded-2xl px-6 py-3.5 text-sm font-semibold"
              >
                <Compass className="h-4 w-4" />
                {showcaseTour
                  ? dict.landing.heroTryDemoCta
                  : dict.landing.primaryCta}
                <ArrowRight className="h-4 w-4" />
              </a>

              {showcaseTour ? (
                <a
                  href="#annuaire"
                  className="inline-flex items-center gap-2 rounded-2xl border border-white/20 bg-white/[0.06] px-6 py-3.5 text-sm font-semibold text-white backdrop-blur-md transition hover:border-[#dfc084]/50 hover:bg-white/12"
                >
                  {dict.landing.primaryCta}
                  <ArrowRight className="h-4 w-4 text-[#dfc084]" />
                </a>
              ) : (
                <Link
                  href={session ? '/espace' : '/demande-capture'}
                  className="inline-flex items-center gap-2 rounded-2xl border border-white/20 bg-white/[0.06] px-6 py-3.5 text-sm font-semibold text-white backdrop-blur-md transition hover:border-[#dfc084]/50 hover:bg-white/12"
                >
                  {session ? (
                    <>
                      {dict.landing.workspaceCta}
                      <ArrowRight className="h-4 w-4 text-[#dfc084]" />
                    </>
                  ) : (
                    <>
                      <Camera className="h-4 w-4 text-[#dfc084]" />
                      {dict.landing.secondaryCta}
                    </>
                  )}
                </Link>
              )}
            </div>

            {/* Parcours client en 3 temps */}
            <div className="grid gap-3 border-t border-white/10 pt-7 sm:grid-cols-3">
              <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3.5">
                <span className="font-mono text-xs font-semibold text-[#dfc084]">
                  {dict.landing.journeyStep1Num}
                </span>
                <p className="mt-1 text-xs font-semibold text-white">
                  {dict.landing.journeyStep1Title}
                </p>
                <p className="mt-0.5 text-[11px] leading-relaxed text-[#9ca7b8]">
                  {dict.landing.journeyStep1Desc}
                </p>
              </div>
              <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3.5">
                <span className="font-mono text-xs font-semibold text-[#dfc084]">
                  {dict.landing.journeyStep2Num}
                </span>
                <p className="mt-1 text-xs font-semibold text-white">
                  {dict.landing.journeyStep2Title}
                </p>
                <p className="mt-0.5 text-[11px] leading-relaxed text-[#9ca7b8]">
                  {dict.landing.journeyStep2Desc}
                </p>
              </div>
              <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3.5">
                <span className="font-mono text-xs font-semibold text-[#dfc084]">
                  {dict.landing.journeyStep3Num}
                </span>
                <p className="mt-1 text-xs font-semibold text-white">
                  {dict.landing.journeyStep3Title}
                </p>
                <p className="mt-0.5 text-[11px] leading-relaxed text-[#9ca7b8]">
                  {dict.landing.journeyStep3Desc}
                </p>
              </div>
            </div>
          </div>

          {/* Colonne Scène Spatiale 3D & Lieu Phare avec HUD flottants */}
          <div className="relative lg:col-span-5">
            {/* Pastilles HUD flottantes */}
            <div className="qa-float qa-glass-dark pointer-events-none absolute -top-4 -left-3 z-20 hidden items-center gap-2 rounded-2xl px-3.5 py-2 text-xs font-medium text-white sm:inline-flex">
              <Box className="h-4 w-4 text-[#dfc084]" />
              <span>{dict.landing.hud3dBadge}</span>
            </div>

            <div className="qa-float-delayed qa-glass-dark pointer-events-none absolute -right-3 bottom-24 z-20 hidden items-center gap-2 rounded-2xl px-3.5 py-2 text-xs font-medium text-emerald-200 sm:inline-flex">
              <Smartphone className="h-4 w-4 text-emerald-400" />
              <span>{dict.landing.hudPayBadge}</span>
            </div>

            {featured ? (
              <div className="qa-glass-dark overflow-hidden rounded-[2rem] p-2.5">
                <Link
                  href={`/etablissements/${encodeURIComponent(featured.slug)}`}
                  className="group relative block h-72 w-full overflow-hidden rounded-[1.5rem] bg-[#0b0e14]"
                >
                  {featured.coverImageUrl ? (
                    <Image
                      src={featured.coverImageUrl}
                      alt={featured.name}
                      fill
                      unoptimized
                      sizes="(max-width: 1024px) 100vw, 42vw"
                      className="object-cover transition duration-700 group-hover:scale-105"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#1b2430] to-[#0b0e14] text-[#dfc084]">
                      <Compass className="h-14 w-14 opacity-80" />
                    </div>
                  )}

                  <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0b0e14] via-[#0b0e14]/25 to-black/20" />

                  <div className="absolute top-4 right-4 left-4 flex items-center justify-between gap-2">
                    <span className="rounded-full bg-[#dfc084] px-3 py-1 text-[11px] font-bold tracking-wide text-[#0b0e14] uppercase">
                      {isLodgeFeatured
                        ? dict.landing.featuredDemoBadge
                        : dict.landing.featuredBadge}
                    </span>
                    {featured.averageRating !== null ? (
                      <span className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-[#0b0e14]/80 px-3 py-1 text-xs font-semibold text-white backdrop-blur-md">
                        <Star className="h-3.5 w-3.5 fill-[#dfc084] text-[#dfc084]" />
                        {featured.averageRating.toFixed(1).replace('.', ',')}
                      </span>
                    ) : null}
                  </div>

                  <div className="absolute right-5 bottom-4 left-5">
                    <p className="flex items-center gap-1.5 text-xs font-medium text-[#ead098]">
                      <MapPin className="h-3.5 w-3.5" />
                      {featured.city}, {featured.country} ·{' '}
                      {dict.directory.typeLabels[featured.type]}
                    </p>
                    <h2 className="font-display mt-1 text-3xl font-bold text-white">
                      {featured.name}
                    </h2>
                  </div>
                </Link>

                <div className="space-y-4 p-4">
                  {featured.tagline ? (
                    <p className="text-sm text-[#dce2ec]">{featured.tagline}</p>
                  ) : null}

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3">
                    <div className="flex flex-wrap gap-1.5">
                      {featured.primaryTour ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-white/8 px-2.5 py-1 text-[11px] font-medium text-[#ead098]">
                          <Compass className="h-3 w-3" />
                          {dict.directory.badgeTour360}
                        </span>
                      ) : null}
                      {featured.primary3dSpace ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-1 text-[11px] font-medium text-emerald-200">
                          <Box className="h-3 w-3" />
                          {dict.directory.open3dCta}
                        </span>
                      ) : null}
                    </div>

                    {featured.minPriceMinor !== null ? (
                      <span className="qa-tabular text-xs font-semibold text-white">
                        {dict.directory.fromPricePrefix}{' '}
                        <span className="text-[#dfc084]">
                          {formatMoney(featured.minPriceMinor, featured.currency)}
                        </span>
                      </span>
                    ) : null}
                  </div>

                  <div className="flex gap-2.5">
                    {featured.primaryTour ? (
                      <Link
                        href={getPublicTourPath(featured.primaryTour.qrCodeSlug)}
                        className="qa-gold-btn inline-flex flex-1 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold"
                      >
                        <Compass className="h-3.5 w-3.5" />
                        {dict.landing.featuredTour360Cta}
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    ) : (
                      <Link
                        href={`/etablissements/${encodeURIComponent(featured.slug)}`}
                        className="qa-gold-btn inline-flex flex-1 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold"
                      >
                        {dict.landing.featuredOpenCta}
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    )}
                    {featured.primary3dSpace ? (
                      <Link
                        href={getPublic3DSpacePath(
                          featured.slug,
                          featured.primary3dSpace.slug
                        )}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/8 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-white/15"
                      >
                        <Box className="h-3.5 w-3.5 text-[#dfc084]" />
                        {dict.directory.open3dCta}
                      </Link>
                    ) : (
                      <Link
                        href={`/etablissements/${encodeURIComponent(featured.slug)}`}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/8 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-white/15"
                      >
                        {dict.landing.featuredProfileCta}
                      </Link>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <div className="qa-glass-dark rounded-[2rem] p-8">
                <Compass className="h-10 w-10 text-[#dfc084]" />
                <h2 className="font-display mt-4 text-3xl font-bold text-white">
                  {dict.landing.featuredFallbackTitle}
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-[#cfd5df]">
                  {dict.landing.featuredFallbackSubtitle}
                </p>
              </div>
            )}

            {/* Compteurs de confiance sous la carte */}
            <div className="mt-4 grid grid-cols-3 gap-2.5 text-center">
              <div className="rounded-2xl border border-white/10 bg-white/[0.04] px-3 py-2.5">
                <p className="qa-tabular font-display text-2xl font-bold text-[#dfc084]">
                  {directoryResult.totalActiveCount}
                </p>
                <p className="text-[11px] text-[#adb6c5]">
                  {dict.landing.statEstablishmentsLabel}
                </p>
              </div>
              <div className="rounded-2xl border border-white/10 bg-white/[0.04] px-3 py-2.5">
                <p className="qa-tabular font-display text-2xl font-bold text-white">
                  {snapshot.publishedToursCount}
                </p>
                <p className="text-[11px] text-[#adb6c5]">
                  {dict.landing.statToursLabel}
                </p>
              </div>
              <div className="rounded-2xl border border-white/10 bg-white/[0.04] px-3 py-2.5">
                <p className="qa-tabular font-display text-2xl font-bold text-white">
                  {total3dSpaces}
                </p>
                <p className="text-[11px] text-[#adb6c5]">
                  {dict.landing.statSpaces3dLabel}
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      <main className="mx-auto max-w-6xl space-y-20 px-6 py-16">
        {/* SECTION 1B : Démo Interactive en Direct — Atrium Lodge 360° */}
        {showcaseTour ? (
          <section
            id="demo-lodge"
            className="qa-obsidian-stage scroll-mt-24 space-y-6 overflow-hidden rounded-[2.25rem] border border-[#dfc084]/30 p-6 text-white shadow-2xl sm:p-9"
          >
            <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
              <div className="max-w-2xl space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-2 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-3.5 py-1 text-xs font-semibold text-emerald-200">
                    <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
                    {dict.landing.lodgeDemoEyebrow}
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/8 px-3 py-1 text-xs font-medium text-[#ead098]">
                    <MapPin className="h-3.5 w-3.5 text-[#dfc084]" />
                    {showcaseTour.establishment.city},{' '}
                    {showcaseTour.establishment.country} ·{' '}
                    {showcaseTour.scenes.length}{' '}
                    {dict.landing.lodgeDemoSpacesUnit}
                  </span>
                </div>

                <h2 className="font-display text-3xl font-bold tracking-tight text-white sm:text-4xl">
                  {dict.landing.lodgeDemoTitle}
                </h2>
                <p className="text-sm leading-relaxed text-[#c6cfdc]">
                  {dict.landing.lodgeDemoSubtitle}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <Link
                  href={getPublicMenuPath(showcaseTour.establishment.slug)}
                  className="inline-flex items-center gap-2 rounded-2xl border border-[#dfc084]/35 bg-[#dfc084]/12 px-4 py-2.5 text-xs font-semibold text-[#f3dfad] transition hover:bg-[#dfc084]/22"
                >
                  <UtensilsCrossed className="h-3.5 w-3.5 text-[#dfc084]" />
                  {dict.landing.lodgeDemoMenuCta}
                </Link>
                <Link
                  href={getPublicBookingPath(showcaseTour.establishment.slug)}
                  className="inline-flex items-center gap-2 rounded-2xl border border-white/20 bg-white/8 px-4 py-2.5 text-xs font-semibold text-white transition hover:border-[#dfc084]/50 hover:bg-white/15"
                >
                  <CalendarCheck2 className="h-3.5 w-3.5 text-[#dfc084]" />
                  {dict.landing.lodgeDemoBookingCta}
                </Link>
                <Link
                  href={`/etablissements/${encodeURIComponent(showcaseTour.establishment.slug)}`}
                  className="inline-flex items-center gap-1.5 rounded-2xl border border-white/15 bg-white/[0.04] px-4 py-2.5 text-xs font-medium text-[#dce2ec] transition hover:bg-white/12 hover:text-white"
                >
                  {dict.landing.lodgeDemoProfileCta}
                  <ArrowRight className="h-3.5 w-3.5 text-[#dfc084]" />
                </Link>
              </div>
            </div>

            <PublicTourViewer
              establishment={showcaseTour.establishment}
              tour={showcaseTour.tour}
              scenes={showcaseTour.scenes}
              hotspots={showcaseTour.hotspots}
              labels={dict.publicTour}
              typeLabel={showcaseTour.typeLabel}
              embedded={true}
              theme="dark"
              scrollFriendly={true}
              autoRotate={true}
              hintText={dict.landing.lodgeDemoHint}
              fullscreenHref={getPublicTourPath(showcaseTour.tour.qrCodeSlug)}
              fullscreenLabel={dict.landing.lodgeDemoFullscreenCta}
            />
          </section>
        ) : null}

        {/* SECTION 2 : Bento Showcase Asymétrique */}
        <section className="space-y-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="max-w-2xl space-y-2">
              <p className="text-xs font-semibold tracking-widest text-[#8b6429] uppercase">
                {dict.landing.pillarsEyebrow}
              </p>
              <h2 className="font-display text-3xl font-bold tracking-tight text-[#12161f] sm:text-4xl">
                {dict.landing.pillarsTitle}
              </h2>
            </div>
            <p className="max-w-md text-sm leading-relaxed text-[#565e6d]">
              {dict.landing.pillarsSubtitle}
            </p>
          </div>

          <div className="grid gap-5 lg:grid-cols-12">
            {/* Bento 1 : Grand bloc Obsidienne 3D Spatial */}
            <div className="qa-obsidian-stage flex flex-col justify-between gap-6 overflow-hidden rounded-[2rem] border border-[#dfc084]/25 p-7 text-white shadow-xl lg:col-span-7">
              <div className="space-y-3">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#dfc084]/35 bg-[#dfc084]/10 px-3 py-1 text-[11px] font-semibold text-[#ead098]">
                  <Box className="h-3.5 w-3.5" />
                  {dict.landing.bentoSpatialTag}
                </span>
                <h3 className="font-display text-2xl font-bold sm:text-3xl">
                  {dict.landing.pillar1Title}
                </h3>
                <p className="max-w-lg text-sm leading-relaxed text-[#c6cfdc]">
                  {dict.landing.pillar1Desc}
                </p>
              </div>

              {/* Schéma architectural 3D stylisé */}
              <div className="grid grid-cols-3 gap-3 rounded-2xl border border-white/10 bg-black/30 p-4">
                <div className="rounded-xl border border-[#dfc084]/30 bg-[#dfc084]/10 p-3">
                  <Compass className="h-4 w-4 text-[#dfc084]" />
                  <p className="mt-2 text-xs font-semibold text-white">
                    {dict.landing.hud360Badge}
                  </p>
                </div>
                <div className="rounded-xl border border-emerald-400/30 bg-emerald-500/10 p-3">
                  <Box className="h-4 w-4 text-emerald-300" />
                  <p className="mt-2 text-xs font-semibold text-white">
                    {dict.directory.badge3dScan}
                  </p>
                </div>
                <div className="rounded-xl border border-white/15 bg-white/5 p-3">
                  <Sparkles className="h-4 w-4 text-[#dfc084]" />
                  <p className="mt-2 text-xs font-semibold text-white">
                    {dict.directory.badge3dPlan}
                  </p>
                </div>
              </div>
            </div>

            {/* Bento 2 : Carte QR, Commande & Paiement Mobile */}
            <div className="qa-luxury-card flex flex-col justify-between gap-6 rounded-[2rem] p-7 lg:col-span-5">
              <div className="space-y-3">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#f5ebd8] px-3 py-1 text-[11px] font-semibold text-[#8b6429]">
                  <QrCode className="h-3.5 w-3.5" />
                  {dict.landing.bentoCommerceTag}
                </span>
                <h3 className="font-display text-2xl font-bold text-[#12161f]">
                  {dict.landing.pillar2Title}
                </h3>
                <p className="text-sm leading-relaxed text-[#565e6d]">
                  {dict.landing.pillar2Desc}
                </p>
              </div>

              <div className="flex flex-wrap gap-2 border-t border-[#ece3d3] pt-4">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#e6f4ef] px-3 py-1 text-xs font-semibold text-[#176b54]">
                  <UtensilsCrossed className="h-3.5 w-3.5" />
                  {dict.directory.badgeMenuQr}
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#12161f] px-3 py-1 text-xs font-semibold text-[#dfc084]">
                  <Smartphone className="h-3.5 w-3.5" />
                  {dict.landing.hudPayBadge}
                </span>
              </div>
            </div>

            {/* Bento 3 : Cockpit Hôtelier & Marque Blanche */}
            <div className="qa-luxury-card flex flex-col justify-between gap-6 rounded-[2rem] p-7 lg:col-span-12 lg:flex-row lg:items-center">
              <div className="max-w-2xl space-y-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#f5ebd8] px-3 py-1 text-[11px] font-semibold text-[#8b6429]">
                  <Layers className="h-3.5 w-3.5" />
                  {dict.landing.bentoCockpitTag}
                </span>
                <h3 className="font-display text-2xl font-bold text-[#12161f] sm:text-3xl">
                  {dict.landing.pillar3Title}
                </h3>
                <p className="text-sm leading-relaxed text-[#565e6d]">
                  {dict.landing.pillar3Desc}
                </p>
              </div>

              <Link
                href={session ? '/espace' : '/inscription'}
                className="qa-ink-btn inline-flex shrink-0 items-center gap-2 rounded-2xl px-5 py-3 text-xs font-semibold"
              >
                {session
                  ? dict.landing.workspaceCta
                  : dict.landing.pricingStartCta}
                <ArrowRight className="h-4 w-4 text-[#dfc084]" />
              </Link>
            </div>
          </div>
        </section>

        {/* SECTION 3 : Annuaire Interactif des Établissements */}
        <section id="annuaire" className="scroll-mt-24 space-y-7">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="max-w-2xl space-y-2">
              <p className="text-xs font-semibold tracking-widest text-[#8b6429] uppercase">
                {dict.landing.directoryEyebrow}
              </p>
              <h2 className="font-display text-3xl font-bold tracking-tight text-[#12161f] sm:text-4xl">
                {dict.landing.directoryTitle}
              </h2>
              <p className="text-sm leading-relaxed text-[#565e6d]">
                {dict.landing.directorySubtitle}
              </p>
            </div>
          </div>

          <PublicDirectoryClient
            initialEstablishments={directoryResult.establishments}
            availableCities={directoryResult.availableCities}
            totalActiveCount={directoryResult.totalActiveCount}
            initialFilters={toInitialFilterState(parsedQuery)}
            labels={dict.directory}
            syncUrlBasePath="/"
          />
        </section>

        {/* SECTION 4 : Grille Tarifaire SaaS */}
        <section className="qa-luxury-card space-y-8 rounded-[2rem] p-7 sm:p-10">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="max-w-2xl space-y-2">
              <p className="text-xs font-semibold tracking-widest text-[#8b6429] uppercase">
                {dict.landing.pricingEyebrow}
              </p>
              <h2 className="font-display text-3xl font-bold tracking-tight text-[#12161f] sm:text-4xl">
                {dict.landing.pricingTitle}
              </h2>
              <p className="text-sm leading-relaxed text-[#565e6d]">
                {dict.landing.pricingSubtitle}
              </p>
            </div>

            <Link
              href={session ? '/espace/plateforme' : '/inscription'}
              className="qa-ink-btn inline-flex items-center gap-2 rounded-2xl px-5 py-3 text-xs font-semibold"
            >
              {session
                ? dict.landing.pricingWorkspaceCta
                : dict.landing.pricingStartCta}
              <ArrowRight className="h-3.5 w-3.5 text-[#dfc084]" />
            </Link>
          </div>

          <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-4">
            {SAAS_PLAN_ORDER.map((planId) => {
              const def = SAAS_PLANS[planId];
              const isHighlighted = planId === 'premium_3d';
              const pLabels = dict.platformWorkspace;

              return (
                <div
                  key={planId}
                  className={`flex flex-col justify-between rounded-3xl border p-6 transition ${
                    isHighlighted
                      ? 'qa-obsidian-stage border-[#dfc084]/50 text-white shadow-xl'
                      : 'border-[#e5dccb] bg-[#faf7f2]/80 text-[#12161f] hover:border-[#cfb07a]'
                  }`}
                >
                  <div className="space-y-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-display text-xl font-bold">
                        {pLabels.planTitles[planId]}
                      </h3>
                      {isHighlighted ? (
                        <span className="rounded-full bg-[#dfc084] px-2.5 py-0.5 text-[10px] font-bold tracking-wide text-[#0b0e14] uppercase">
                          {dict.landing.pricingRecommendedBadge}
                        </span>
                      ) : null}
                    </div>
                    <p
                      className={`text-xs leading-relaxed ${
                        isHighlighted ? 'text-[#c6cfdc]' : 'text-[#565e6d]'
                      }`}
                    >
                      {pLabels.planDescriptions[planId]}
                    </p>
                    <p className="qa-tabular pt-1 text-2xl font-bold">
                      {formatMoney(def.monthlyPriceMinor, def.currency)}{' '}
                      <span
                        className={`text-xs font-normal ${
                          isHighlighted ? 'text-[#adb6c5]' : 'text-[#565e6d]'
                        }`}
                      >
                        {pLabels.perMonthSuffix}
                      </span>
                    </p>
                    <ul
                      className={`space-y-2 border-t pt-4 text-xs ${
                        isHighlighted
                          ? 'border-white/10 text-[#e7dfd1]'
                          : 'border-[#e5dccb] text-[#3b424f]'
                      }`}
                    >
                      <li className="flex items-center gap-2">
                        <Check className="h-3.5 w-3.5 shrink-0 text-[#dfc084]" />
                        {def.tourLimit === null
                          ? pLabels.featureToursUnlimited
                          : `${pLabels.featureToursLimitPrefix} ${def.tourLimit} ${pLabels.featureToursLimitSuffix}`}
                      </li>
                      <li className="flex items-center gap-2">
                        <Check
                          className={`h-3.5 w-3.5 shrink-0 ${
                            def.space3dLimit === 0
                              ? 'opacity-35'
                              : 'text-[#dfc084]'
                          }`}
                        />
                        {def.space3dLimit === null
                          ? pLabels.featureSpacesUnlimited
                          : def.space3dLimit === 0
                            ? pLabels.featureNoSpaces
                            : `${pLabels.featureSpacesPrefix} ${def.space3dLimit} ${pLabels.featureSpacesSuffix}`}
                      </li>
                      <li className="flex items-center gap-2">
                        <Check
                          className={`h-3.5 w-3.5 shrink-0 ${
                            def.whiteLabelEnabled
                              ? 'text-[#dfc084]'
                              : 'opacity-35'
                          }`}
                        />
                        {def.whiteLabelEnabled
                          ? pLabels.featureWhiteLabelIncluded
                          : pLabels.featureWhiteLabelNotIncluded}
                      </li>
                      <li className="flex items-center gap-2">
                        <Check
                          className={`h-3.5 w-3.5 shrink-0 ${
                            def.multiEstablishmentEnabled
                              ? 'text-[#dfc084]'
                              : 'opacity-35'
                          }`}
                        />
                        {def.multiEstablishmentEnabled
                          ? pLabels.featureMultiEstablishmentIncluded
                          : pLabels.featureMultiEstablishmentNotIncluded}
                      </li>
                    </ul>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* SECTION 5 : Bannière Finale Hôteliers & Restaurateurs */}
        <section className="qa-obsidian-stage rounded-[2rem] border border-[#dfc084]/30 p-8 text-white shadow-xl sm:p-12">
          <div className="flex flex-col justify-between gap-8 lg:flex-row lg:items-center">
            <div className="max-w-2xl space-y-3">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#dfc084]/35 bg-[#dfc084]/10 px-3.5 py-1 text-xs font-medium text-[#ead098]">
                <Building2 className="h-3.5 w-3.5" />
                {dict.directory.partnerBannerBadge}
              </span>
              <h2 className="font-display text-3xl font-bold tracking-tight sm:text-4xl">
                {dict.directory.partnerBannerTitle}
              </h2>
              <p className="text-sm leading-relaxed text-[#c6cfdc]">
                {dict.directory.partnerBannerSubtitle}
              </p>
            </div>

            <div className="flex flex-wrap gap-3">
              <Link
                href="/demande-capture"
                className="qa-gold-btn inline-flex items-center gap-2 rounded-2xl px-6 py-3.5 text-sm font-semibold"
              >
                <Camera className="h-4 w-4" />
                {dict.directory.partnerBannerPrimaryCta}
              </Link>

              <Link
                href={session ? '/espace' : '/inscription'}
                className="inline-flex items-center gap-2 rounded-2xl border border-white/20 bg-white/8 px-6 py-3.5 text-sm font-semibold text-white transition hover:bg-white/15"
              >
                {session
                  ? dict.directory.partnerBannerWorkspaceCta
                  : dict.directory.partnerBannerSecondaryCta}
                <ArrowRight className="h-4 w-4 text-[#dfc084]" />
              </Link>
            </div>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
