import type { Metadata } from 'next';
import {
  ArrowRight,
  Box,
  CalendarCheck2,
  Clock,
  Compass,
  MapPin,
  Star,
  Users,
  UtensilsCrossed,
} from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteHeader } from '@/components/SiteHeader';
import {
  PublicReviewsSection,
  type SerializedPublicReviewsSummary,
} from '@/components/reviews/PublicReviewsSection';
import { PublicSpace3DViewer } from '@/components/spatial/PublicSpace3DViewer';
import { PublicTourViewer } from '@/components/tours/PublicTourViewer';
import type { SerializedSceneView } from '@/components/tours/SceneUploadManager';
import type { SerializedHotspotView } from '@/components/tours/TourEditor360';
import type { SerializedTourSummary } from '@/components/tours/ToursOverviewPanel';
import { getPublicEstablishmentProfileBySlug } from '@/db/repositories/directory';
import { getDictionary } from '@/i18n';
import { getServerSession } from '@/lib/auth/session';
import { formatMoney } from '@/lib/money';
import {
  getPublicBookingPath,
  getPublicMenuPath,
  getPublicTourPath,
} from '@/lib/qr';
import { serializeImmersiveSpaceDetail } from '@/lib/spatial/serialize';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const dict = getDictionary('fr');
  const { slug } = await params;
  const profile = await getPublicEstablishmentProfileBySlug(slug);

  if (!profile) {
    return { title: dict.brand.signature };
  }

  return {
    title: `${profile.establishment.name} (${profile.establishment.city}) | ${dict.brand.name}`,
    description:
      profile.establishment.description ??
      profile.establishment.tagline ??
      dict.brand.signature,
  };
}

export default async function PublicEstablishmentProfilePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const [profile, session] = await Promise.all([
    getPublicEstablishmentProfileBySlug(slug),
    getServerSession(),
  ]);

  if (!profile) {
    notFound();
  }

  const dict = getDictionary('fr');
  const est = profile.establishment;
  const typeLabel = dict.directory.typeLabels[est.type];

  const serializedTourDetail = profile.primaryTour
    ? {
        establishment: {
          ...profile.primaryTour.establishment,
          phone: null,
        },
        tour: {
          ...profile.primaryTour.tour,
          createdAt: profile.primaryTour.tour.createdAt.toISOString(),
        } satisfies SerializedTourSummary,
        scenes: profile.primaryTour.scenes.map(
          (s): SerializedSceneView => ({
            ...s,
            createdAt: s.createdAt.toISOString(),
          })
        ),
        hotspots: profile.primaryTour.hotspots.map(
          (h): SerializedHotspotView => ({
            ...h,
            createdAt: h.createdAt.toISOString(),
          })
        ),
      }
    : null;

  const serializedSpaces = profile.immersiveSpaces.map(
    serializeImmersiveSpaceDetail
  );

  const serializedReviews: SerializedPublicReviewsSummary = {
    averageRating: profile.reviewsSummary.averageRating,
    reviewsCount: profile.reviewsSummary.reviewsCount,
    ratingDistribution: profile.reviewsSummary.ratingDistribution,
    reviews: profile.reviewsSummary.reviews.map((r) => ({
      ...r,
      ownerRepliedAt: r.ownerRepliedAt ? r.ownerRepliedAt.toISOString() : null,
      createdAt: r.createdAt.toISOString(),
    })),
  };

  const menuCategoriesById = new Map(
    (profile.menu?.categories ?? []).map((c) => [c.id, c.name])
  );
  const featuredOrSampleItems = (profile.menu?.items ?? []).slice(0, 6);
  const remainingMenuCount = Math.max(
    0,
    (profile.menu?.items.length ?? 0) - featuredOrSampleItems.length
  );

  const brandPrimary = est.primaryColor ?? '#14181f';
  const brandAccent = est.accentColor ?? '#d9b26f';

  return (
    <div className="min-h-screen bg-[#faf7f2] text-[#14181f]">
      {est.hideQuantisBranding ? null : <SiteHeader session={session} />}

      {/* Bannière héroïque personnalisée (couleurs marque blanche + aperçu visuel) */}
      <section
        className="border-b border-[#d9b26f]/20 text-white"
        style={{ backgroundColor: brandPrimary }}
      >
        <div className="mx-auto max-w-6xl px-6 py-8 sm:py-10">
          <Link
            href="/etablissements"
            className="text-xs font-medium hover:underline"
            style={{ color: brandAccent }}
          >
            {dict.establishmentProfile.backToDirectory}
          </Link>

          <div className="mt-5 grid items-center gap-8 lg:grid-cols-12">
            <div className="space-y-3 lg:col-span-7">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-semibold text-white">
                  {typeLabel}
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-black/35 px-3 py-1 text-xs font-semibold text-white">
                  <Star
                    className="h-3.5 w-3.5"
                    style={{ color: brandAccent, fill: brandAccent }}
                  />
                  {serializedReviews.averageRating !== null ? (
                    <>
                      {serializedReviews.averageRating
                        .toFixed(1)
                        .replace('.', ',')}{' '}
                      ({serializedReviews.reviewsCount}{' '}
                      {serializedReviews.reviewsCount <= 1
                        ? dict.directory.reviewSingular
                        : dict.directory.reviewPlural}
                      )
                    </>
                  ) : (
                    dict.directory.noReviewsYet
                  )}
                </span>
                {profile.minPriceMinor !== null ? (
                  <span
                    className="rounded-full px-3 py-1 text-xs font-semibold text-[#14181f]"
                    style={{ backgroundColor: brandAccent }}
                  >
                    {dict.directory.fromPricePrefix}{' '}
                    {formatMoney(profile.minPriceMinor, profile.currency)}
                  </span>
                ) : null}
              </div>

              <h1 className="font-display text-3xl font-bold tracking-tight text-white sm:text-5xl">
                {est.name}
              </h1>

              {est.tagline ? (
                <p
                  className="text-base font-medium"
                  style={{ color: brandAccent }}
                >
                  {est.tagline}
                </p>
              ) : null}

              <p className="flex items-center gap-1.5 text-sm text-white/80">
                <MapPin
                  className="h-4 w-4 shrink-0"
                  style={{ color: brandAccent }}
                />
                <span>
                  {est.city}, {est.country}
                  {est.address ? ` · ${est.address}` : ''}
                </span>
              </p>

              {est.description ? (
                <p className="max-w-2xl pt-1 text-sm leading-relaxed text-white/85">
                  {est.description}
                </p>
              ) : null}

              <div className="flex flex-wrap gap-2.5 pt-2">
                {profile.menu && profile.menu.items.length > 0 ? (
                  <Link
                    href={getPublicMenuPath(est.slug)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-white/20"
                  >
                    <UtensilsCrossed
                      className="h-3.5 w-3.5"
                      style={{ color: brandAccent }}
                    />
                    {dict.directory.openMenuCta}
                  </Link>
                ) : null}

                {profile.bookingResources.length > 0 ? (
                  <Link
                    href={getPublicBookingPath(est.slug)}
                    className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-semibold text-[#14181f] shadow-sm transition hover:opacity-90"
                    style={{ backgroundColor: brandAccent }}
                  >
                    <CalendarCheck2 className="h-3.5 w-3.5" />
                    {dict.directory.openBookingCta}
                  </Link>
                ) : null}
              </div>
            </div>

            <div className="lg:col-span-5">
              <div className="relative h-56 overflow-hidden rounded-3xl border border-white/15 bg-black/30 shadow-xl sm:h-64">
                {est.coverImageUrl ? (
                  <Image
                    src={est.coverImageUrl}
                    alt={est.name}
                    fill
                    unoptimized
                    sizes="(max-width: 1024px) 100vw, 40vw"
                    className="object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-white/80">
                    <Compass className="h-10 w-10" style={{ color: brandAccent }} />
                    <span className="text-xs font-medium uppercase tracking-wider">
                      {dict.directory.noCoverFallback}
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Barre de navigation interne sticky */}
      <div className="sticky top-0 z-30 border-b border-[#e7dfd1] bg-white/90 backdrop-blur-md">
        <nav className="mx-auto flex max-w-6xl flex-wrap gap-2 px-6 py-3">
          <a
            href="#visite-360"
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#e7dfd1] bg-[#faf7f2] px-3.5 py-2 text-xs font-medium text-[#14181f] transition hover:border-[#b88a44]"
          >
            <Compass className="h-3.5 w-3.5 text-[#8b6429]" />
            {dict.establishmentProfile.navTour}
          </a>
          {serializedSpaces.length > 0 ? (
            <a
              href="#espace-3d"
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-medium text-emerald-900 transition hover:bg-emerald-100"
            >
              <Box className="h-3.5 w-3.5 text-emerald-700" />
              {dict.establishmentProfile.nav3d}
            </a>
          ) : null}
          <a
            href="#carte"
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#e7dfd1] bg-[#faf7f2] px-3.5 py-2 text-xs font-medium text-[#14181f] transition hover:border-[#b88a44]"
          >
            <UtensilsCrossed className="h-3.5 w-3.5 text-[#8b6429]" />
            {dict.establishmentProfile.navMenu}
          </a>
          <a
            href="#reservations"
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#e7dfd1] bg-[#faf7f2] px-3.5 py-2 text-xs font-medium text-[#14181f] transition hover:border-[#b88a44]"
          >
            <CalendarCheck2 className="h-3.5 w-3.5 text-[#8b6429]" />
            {dict.establishmentProfile.navBooking}
          </a>
          <a
            href="#avis"
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#e7dfd1] bg-[#faf7f2] px-3.5 py-2 text-xs font-medium text-[#14181f] transition hover:border-[#b88a44]"
          >
            <Star className="h-3.5 w-3.5 text-[#8b6429]" />
            {dict.establishmentProfile.navReviews} (
            {serializedReviews.reviewsCount})
          </a>
        </nav>
      </div>

      <main className="mx-auto max-w-6xl space-y-8 px-6 py-10">

        {/* Section Visite 360° intégrée */}
        <section
          id="visite-360"
          className="scroll-mt-8 space-y-5 rounded-3xl border border-[#e7dfd1] bg-white p-6 shadow-sm sm:p-8"
        >
          <div>
            <h2 className="text-2xl font-semibold tracking-tight text-[#14181f]">
              {dict.establishmentProfile.tourSectionTitle}
            </h2>
            <p className="mt-1 text-sm text-[#5a6270]">
              {dict.establishmentProfile.tourSectionSubtitle}
            </p>
          </div>

          {serializedTourDetail ? (
            <PublicTourViewer
              establishment={serializedTourDetail.establishment}
              tour={serializedTourDetail.tour}
              scenes={serializedTourDetail.scenes}
              hotspots={serializedTourDetail.hotspots}
              labels={dict.publicTour}
              typeLabel={typeLabel}
              embedded={true}
              fullscreenHref={getPublicTourPath(
                serializedTourDetail.tour.qrCodeSlug
              )}
              fullscreenLabel={dict.establishmentProfile.openTourFullscreen}
            />
          ) : (
            <div className="rounded-2xl border border-dashed border-[#e7dfd1] bg-[#faf7f2] p-8 text-center">
              <Compass className="mx-auto h-8 w-8 text-[#8b6429]" />
              <p className="mt-3 text-sm font-semibold text-[#14181f]">
                {dict.establishmentProfile.noTourTitle}
              </p>
              <p className="mt-1 text-xs text-[#5a6270]">
                {dict.establishmentProfile.noTourSubtitle}
              </p>
            </div>
          )}
        </section>

        {/* Section Maquette & Immersion 3D (Phase 5) */}
        {serializedSpaces.length > 0 ? (
          <section
            id="espace-3d"
            className="scroll-mt-8 space-y-5 rounded-3xl border border-[#e7dfd1] bg-white p-6 shadow-sm sm:p-8"
          >
            <div>
              <h2 className="text-2xl font-semibold tracking-tight text-[#14181f]">
                {dict.establishmentProfile.spatialSectionTitle}
              </h2>
              <p className="mt-1 text-sm text-[#5a6270]">
                {dict.establishmentProfile.spatialSectionSubtitle}
              </p>
            </div>

            <PublicSpace3DViewer
              establishmentSlug={est.slug}
              spaces={serializedSpaces}
              labels={dict.spatial3d}
              switchLabel={dict.establishmentProfile.switchSpaceLabel}
              fullscreenLabel={dict.establishmentProfile.open3dFullscreen}
              embedded={true}
            />
          </section>
        ) : null}

        {/* Section Carte & Commande en ligne */}
        <section
          id="carte"
          className="scroll-mt-8 space-y-6 rounded-3xl border border-[#e7dfd1] bg-white p-6 shadow-sm sm:p-8"
        >
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h2 className="text-2xl font-semibold tracking-tight text-[#14181f]">
                {dict.establishmentProfile.menuSectionTitle}
              </h2>
              <p className="mt-1 text-sm text-[#5a6270]">
                {dict.establishmentProfile.menuSectionSubtitle}
              </p>
            </div>

            {profile.menu && profile.menu.items.length > 0 ? (
              <Link
                href={getPublicMenuPath(est.slug)}
                className="inline-flex items-center gap-2 rounded-xl bg-[#14181f] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#232a36]"
              >
                <UtensilsCrossed className="h-3.5 w-3.5 text-[#d9b26f]" />
                {dict.establishmentProfile.openFullMenuCta}
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            ) : null}
          </div>

          {featuredOrSampleItems.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-[#e7dfd1] bg-[#faf7f2] p-6 text-sm text-[#5a6270]">
              {dict.establishmentProfile.noMenuSubtitle}
            </p>
          ) : (
            <>
              <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                {featuredOrSampleItems.map((item) => (
                  <div
                    key={item.id}
                    className="flex flex-col justify-between rounded-2xl border border-[#e7dfd1] bg-[#fcfaf6] p-4"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-[11px] font-medium uppercase tracking-wide text-[#8b6429]">
                          {menuCategoriesById.get(item.categoryId) ?? ''}
                        </span>
                        {item.isFeatured ? (
                          <span className="rounded-full bg-[#f5ebd8] px-2 py-0.5 text-[10px] font-semibold text-[#8b6429]">
                            {dict.establishmentProfile.featuredBadge}
                          </span>
                        ) : null}
                      </div>

                      <h3 className="mt-1 text-sm font-semibold text-[#14181f]">
                        {item.name}
                      </h3>
                      {item.description ? (
                        <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-[#5a6270]">
                          {item.description}
                        </p>
                      ) : null}
                    </div>

                    <div className="mt-4 flex items-center justify-between border-t border-[#efe8da] pt-3">
                      <span className="text-sm font-semibold text-[#14181f]">
                        {formatMoney(item.priceMinor, item.currency)}
                      </span>
                      {item.prepTimeMinutes ? (
                        <span className="inline-flex items-center gap-1 text-xs text-[#5a6270]">
                          <Clock className="h-3 w-3" />
                          {item.prepTimeMinutes}{' '}
                          {dict.establishmentProfile.prepMinutesUnit}
                        </span>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>

              {remainingMenuCount > 0 ? (
                <p className="text-xs text-[#5a6270]">
                  {dict.establishmentProfile.moreDishesPrefix}{' '}
                  {remainingMenuCount}{' '}
                  {dict.establishmentProfile.moreDishesSuffix}
                </p>
              ) : null}
            </>
          )}
        </section>

        {/* Section Tables & Chambres réservables */}
        <section
          id="reservations"
          className="scroll-mt-8 space-y-6 rounded-3xl border border-[#e7dfd1] bg-white p-6 shadow-sm sm:p-8"
        >
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h2 className="text-2xl font-semibold tracking-tight text-[#14181f]">
                {dict.establishmentProfile.bookingSectionTitle}
              </h2>
              <p className="mt-1 text-sm text-[#5a6270]">
                {dict.establishmentProfile.bookingSectionSubtitle}
              </p>
            </div>

            {profile.bookingResources.length > 0 ? (
              <Link
                href={getPublicBookingPath(est.slug)}
                className="inline-flex items-center gap-2 rounded-xl bg-[#14181f] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#232a36]"
              >
                <CalendarCheck2 className="h-3.5 w-3.5 text-[#d9b26f]" />
                {dict.establishmentProfile.openBookingCta}
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            ) : null}
          </div>

          {profile.bookingResources.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-[#e7dfd1] bg-[#faf7f2] p-6 text-sm text-[#5a6270]">
              {dict.establishmentProfile.noBookingSubtitle}
            </p>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {profile.bookingResources.map((res) => (
                <div
                  key={res.id}
                  className="flex flex-col justify-between rounded-2xl border border-[#e7dfd1] bg-[#fcfaf6] p-4"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-medium text-[#8b6429] ring-1 ring-[#e7dfd1]">
                        {dict.reservationsWorkspace.kindLabels[res.kind]}
                      </span>
                      <span className="inline-flex items-center gap-1 text-xs text-[#5a6270]">
                        <Users className="h-3.5 w-3.5 text-[#b88a44]" />
                        {res.capacity} {dict.establishmentProfile.capacityUnit}
                      </span>
                    </div>

                    <h3 className="mt-2 text-sm font-semibold text-[#14181f]">
                      {res.name}
                    </h3>
                  </div>

                  <div className="mt-4 flex items-center justify-between border-t border-[#efe8da] pt-3">
                    <span className="text-sm font-semibold text-[#14181f]">
                      {res.basePriceMinor > 0
                        ? formatMoney(res.basePriceMinor, res.currency)
                        : dict.establishmentProfile.freeBookingLabel}
                    </span>
                    <Link
                      href={getPublicBookingPath(est.slug)}
                      className="text-xs font-semibold text-[#8b6429] hover:underline"
                    >
                      {dict.directory.openBookingCta} →
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Section Avis clients & dépôt */}
        <PublicReviewsSection
          establishmentSlug={est.slug}
          initialSummary={serializedReviews}
          initialAuthorName={session?.user.fullName ?? null}
          identityLabels={dict.guestIdentity}
          labels={dict.establishmentProfile}
          reviewSingular={dict.directory.reviewSingular}
          reviewPlural={dict.directory.reviewPlural}
        />

      </main>
      {est.hideQuantisBranding ? null : <SiteFooter />}
    </div>
  );
}
