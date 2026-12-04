import {
  Building2,
  CheckCircle2,
  ChevronDown,
  Compass,
  ShieldCheck,
} from 'lucide-react';
import { revalidatePath } from 'next/cache';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { DeliveryWorkspaceCard } from '@/components/delivery/DeliveryWorkspaceCard';
import { AnalyticsWorkspaceCard } from '@/components/growth/AnalyticsWorkspaceCard';
import { LoyaltyWorkspaceCard } from '@/components/growth/LoyaltyWorkspaceCard';
import { PlatformWorkspaceCard } from '@/components/growth/PlatformWorkspaceCard';
import { KitchenWorkspaceCard } from '@/components/kitchen/KitchenWorkspaceCard';
import { MenuWorkspaceCard } from '@/components/menu/MenuWorkspaceCard';
import { OperationsWorkspaceCard } from '@/components/operations/OperationsWorkspaceCard';
import { PaymentsWorkspaceCard } from '@/components/payments/PaymentsWorkspaceCard';
import { ReservationsWorkspaceCard } from '@/components/reservations/ReservationsWorkspaceCard';
import { ReviewsWorkspaceCard } from '@/components/reviews/ReviewsWorkspaceCard';
import { SpatialWorkspaceCard } from '@/components/spatial/SpatialWorkspaceCard';
import { ToursOverviewPanel } from '@/components/tours/ToursOverviewPanel';
import { TeamMembersPanel } from '@/components/workspace/TeamMembersPanel';
import { getEstablishmentAnalytics } from '@/db/repositories/analytics';
import {
  listEstablishmentMembers,
  updateUserOwnProfile,
} from '@/db/repositories/auth';
import { getClientConciergeOverview } from '@/db/repositories/client-concierge';
import { searchPublicEstablishments } from '@/db/repositories/directory';
import {
  ClientHome,
  type ClientDiscoverPlace,
} from '@/components/client/ClientHome';
import { countEstablishmentDeliverySummary } from '@/db/repositories/delivery';
import { countEstablishmentLoyaltySummary } from '@/db/repositories/loyalty';
import { countEstablishmentNotifications } from '@/db/repositories/notifications';
import { countEstablishmentOperationsSummary } from '@/db/repositories/operations';
import { countActiveKitchenOrders } from '@/db/repositories/orders';
import { countEstablishmentPlatformSummary } from '@/db/repositories/platform';
import { countUpcomingReservations } from '@/db/repositories/reservations';
import { countEstablishmentReviewsSummary } from '@/db/repositories/reviews';
import { countEstablishmentSpatialSummary } from '@/db/repositories/spatial';
import { listEstablishmentTours } from '@/db/repositories/tours';
import { getDictionary } from '@/i18n';
import { hasPermission } from '@/lib/auth/permissions';
import { updateOwnProfileSchema } from '@/lib/auth/schemas';
import { getServerSession } from '@/lib/auth/session';
import { formatMoney } from '@/lib/money';

export const dynamic = 'force-dynamic';

async function saveClientProfileAction(formData: FormData): Promise<void> {
  'use server';
  const currentSession = await getServerSession();
  if (!currentSession) {
    redirect('/connexion');
  }

  const parsed = updateOwnProfileSchema.safeParse({
    fullName: String(formData.get('fullName') ?? ''),
    phone: String(formData.get('phone') ?? ''),
  });

  if (!parsed.success) {
    redirect('/espace?profile=error#mes-coordonnees');
  }

  await updateUserOwnProfile(currentSession.user.id, parsed.data);
  revalidatePath('/espace');
  redirect('/espace?profile=saved#mes-coordonnees');
}

export default async function EspacePage({
  searchParams,
}: {
  searchParams?: Promise<{ profile?: string }>;
}) {
  const session = await getServerSession();
  if (!session) {
    redirect('/connexion');
  }

  const dict = getDictionary('fr');
  const active = session.activeMembership;

  if (!active || active.role === 'client') {
    const [clientOverview, resolvedParams, directory] = await Promise.all([
      getClientConciergeOverview(session.user.id),
      searchParams ? searchParams : Promise.resolve({ profile: undefined }),
      searchPublicEstablishments(),
    ]);
    const profileStatus =
      resolvedParams.profile === 'saved'
        ? 'saved'
        : resolvedParams.profile === 'error'
          ? 'error'
          : null;

    const discover: ClientDiscoverPlace[] = directory.establishments
      .slice()
      .sort(
        (a, b) =>
          Number(Boolean(b.coverImageUrl)) - Number(Boolean(a.coverImageUrl)) ||
          Number(Boolean(b.primaryTour)) - Number(Boolean(a.primaryTour))
      )
      .slice(0, 8)
      .map((est) => ({
        id: est.id,
        slug: est.slug,
        name: est.name,
        city: est.city,
        country: est.country,
        tagline: est.tagline,
        coverImageUrl: est.coverImageUrl,
        tourQrSlug: est.primaryTour?.qrCodeSlug ?? null,
        hasMenu: est.hasMenu,
        hasBooking: est.hasBookableResources,
      }));

    return (
      <ClientHome
        user={{
          fullName: session.user.fullName,
          email: session.user.email,
          phone: session.user.phone,
        }}
        overview={clientOverview}
        discover={discover}
        profileStatus={profileStatus}
        saveProfileAction={saveClientProfileAction}
        labels={dict.clientHome}
        conciergeLabels={dict.clientConcierge}
        journeyLabels={dict.orderJourney}
        orderStatusLabels={dict.publicMenu.statusLabels}
        reservationStatusLabels={dict.publicBooking.statusLabels}
        reservationKindLabels={dict.publicBooking.kindLabels}
      />
    );
  }

  const canReadMembers = active
    ? hasPermission(active.role, 'members:read')
    : false;
  const canReadTours = active
    ? hasPermission(active.role, 'tours:read_draft')
    : false;
  const canWriteTours = active
    ? hasPermission(active.role, 'tours:write')
    : false;
  const canViewKitchen = active
    ? hasPermission(active.role, 'kitchen:view')
    : false;
  const canReadReservations = active
    ? hasPermission(active.role, 'reservations:read')
    : false;
  const canReadPayments = active
    ? hasPermission(active.role, 'payments:read')
    : false;
  const canReadNotifications = active
    ? hasPermission(active.role, 'notifications:read')
    : false;
  const canReadReviews = active
    ? hasPermission(active.role, 'reviews:read')
    : false;
  const canReadDelivery = active
    ? hasPermission(active.role, 'delivery:read')
    : false;
  const canUseCourier = active
    ? hasPermission(active.role, 'delivery:courier')
    : false;
  const canReadSpatial = active
    ? hasPermission(active.role, 'spatial:read')
    : false;
  const canReadOperations = active
    ? hasPermission(active.role, 'inventory:read') ||
      hasPermission(active.role, 'cashier:read') ||
      hasPermission(active.role, 'schedule:read')
    : false;
  const canReadLoyalty = active
    ? hasPermission(active.role, 'loyalty:read')
    : false;
  const canReadAnalytics = active
    ? hasPermission(active.role, 'analytics:read')
    : false;
  const canReadPlatform = active
    ? hasPermission(active.role, 'establishment:update') ||
      hasPermission(active.role, 'establishment:billing') ||
      hasPermission(active.role, 'api_keys:read')
    : false;

  const [
    initialMembers,
    initialTours,
    activeKitchenOrdersCount,
    upcomingReservationsCount,
    notificationsCount,
    reviewsSummaryCounts,
    deliverySummaryCounts,
    spatialSummaryCounts,
    operationsSummaryCounts,
    loyaltySummaryCounts,
    analytics30d,
    platformSummaryCounts,
  ] = await Promise.all([
    active && canReadMembers
      ? listEstablishmentMembers(active.establishmentId).then((rows) =>
          rows.map((m) => ({
            ...m,
            createdAt: m.createdAt.toISOString(),
          }))
        )
      : Promise.resolve([]),
    active && canReadTours
      ? listEstablishmentTours(active.establishmentId).then((rows) =>
          rows.map((t) => ({
            ...t,
            createdAt: t.createdAt.toISOString(),
          }))
        )
      : Promise.resolve([]),
    active && canViewKitchen
      ? countActiveKitchenOrders(active.establishmentId)
      : Promise.resolve(0),
    active && canReadReservations
      ? countUpcomingReservations(active.establishmentId)
      : Promise.resolve(0),
    active && canReadNotifications
      ? countEstablishmentNotifications(active.establishmentId)
      : Promise.resolve(0),
    active && canReadReviews
      ? countEstablishmentReviewsSummary(active.establishmentId)
      : Promise.resolve({ publishedCount: 0, pendingReplyCount: 0 }),
    active && canReadDelivery
      ? countEstablishmentDeliverySummary(active.establishmentId)
      : Promise.resolve({
          activeZonesCount: 0,
          availableDriversCount: 0,
          activeDeliveriesCount: 0,
        }),
    active && canReadSpatial
      ? countEstablishmentSpatialSummary(active.establishmentId)
      : Promise.resolve({
          totalSpacesCount: 0,
          publishedSpacesCount: 0,
          totalPinsCount: 0,
        }),
    active && canReadOperations
      ? countEstablishmentOperationsSummary(active.establishmentId)
      : Promise.resolve({
          totalItemsCount: 0,
          lowStockCount: 0,
          openRegisterName: null,
          upcomingShiftsCount: 0,
        }),
    active && canReadLoyalty
      ? countEstablishmentLoyaltySummary(active.establishmentId)
      : Promise.resolve({
          accountsCount: 0,
          totalActivePoints: 0,
          vipGoldPlusCount: 0,
        }),
    active && canReadAnalytics
      ? getEstablishmentAnalytics(active.establishmentId, '30d')
      : Promise.resolve(null),
    active && canReadPlatform
      ? countEstablishmentPlatformSummary(active.establishmentId)
      : Promise.resolve(null),
  ]);

  const establishmentTypeLabel = (
    type: 'hotel' | 'restaurant' | 'hotel_restaurant'
  ) => {
    switch (type) {
      case 'hotel':
        return dict.establishmentsSection.typeHotel;
      case 'restaurant':
        return dict.establishmentsSection.typeRestaurant;
      case 'hotel_restaurant':
        return dict.establishmentsSection.typeHotelRestaurant;
    }
  };

  return (
    <div className="space-y-10">
      {/* Bandeau Exécutif Obsidienne & Champagne */}
      <section className="qa-obsidian-stage rounded-[2rem] border border-[#dfc084]/25 p-7 text-white shadow-xl sm:p-9">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-2">
            <p className="text-xs font-medium text-[#dfc084]">
              {dict.workspace.welcomePrefix} {session.user.fullName} (
              {session.user.email})
            </p>
            <h1 className="font-display text-3xl font-bold tracking-tight text-white sm:text-4xl">
              {active ? active.establishmentName : dict.workspace.title}
            </h1>
            {active ? (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 px-3 py-1 text-xs font-medium text-emerald-200 ring-1 ring-emerald-400/30">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  {dict.workspace.roleBadgePrefix}{' '}
                  {dict.rolesSection.roleLabels[active.role]}
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#dfc084]/30 bg-[#dfc084]/10 px-3 py-1 text-xs font-medium text-[#ead098]">
                  <Building2 className="h-3.5 w-3.5" />
                  {establishmentTypeLabel(active.establishmentType)} ·{' '}
                  {active.city}, {active.country}
                </span>
              </div>
            ) : null}
          </div>
        </div>

        {active ? (
          <div className="mt-7 space-y-5">
            {/* 4 Tuiles KPI Verre Sombre */}
            <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-2xl border border-white/12 bg-white/[0.05] p-4 backdrop-blur-md">
                <p className="text-xs text-[#adb6c5]">
                  {dict.workspace.kpis.revenue30dLabel}
                </p>
                <p className="qa-tabular font-display mt-1.5 text-2xl font-bold text-[#ead098]">
                  {canReadAnalytics && analytics30d
                    ? formatMoney(
                        analytics30d.summary.grossRevenueMinor,
                        analytics30d.currency
                      )
                    : dict.workspace.kpis.restrictedLabel}
                </p>
              </div>
              <div className="rounded-2xl border border-white/12 bg-white/[0.05] p-4 backdrop-blur-md">
                <p className="text-xs text-[#adb6c5]">
                  {dict.workspace.kpis.kitchenOrdersLabel}
                </p>
                <p className="qa-tabular font-display mt-1.5 text-2xl font-bold text-white">
                  {canViewKitchen
                    ? activeKitchenOrdersCount
                    : dict.workspace.kpis.restrictedLabel}
                </p>
              </div>
              <div className="rounded-2xl border border-white/12 bg-white/[0.05] p-4 backdrop-blur-md">
                <p className="text-xs text-[#adb6c5]">
                  {dict.workspace.kpis.upcomingReservationsLabel}
                </p>
                <p className="qa-tabular font-display mt-1.5 text-2xl font-bold text-white">
                  {canReadReservations
                    ? upcomingReservationsCount
                    : dict.workspace.kpis.restrictedLabel}
                </p>
              </div>
              <div className="rounded-2xl border border-white/12 bg-white/[0.05] p-4 backdrop-blur-md">
                <p className="text-xs text-[#adb6c5]">
                  {dict.workspace.kpis.publishedReviewsLabel}
                </p>
                <p className="qa-tabular font-display mt-1.5 text-2xl font-bold text-white">
                  {canReadReviews
                    ? reviewsSummaryCounts.publishedCount
                    : dict.workspace.kpis.restrictedLabel}
                </p>
              </div>
            </div>

            {/* Détail des permissions RBAC repliable */}
            <details className="group rounded-2xl border border-white/10 bg-white/[0.03] p-4">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-xs font-semibold tracking-wider text-[#c6cfdc] uppercase">
                <span>
                  {dict.workspace.permissionsSummaryToggle} (
                  {active.permissions.length})
                </span>
                <ChevronDown className="h-4 w-4 text-[#dfc084] transition group-open:rotate-180" />
              </summary>
              <div className="mt-3 flex flex-wrap gap-2 border-t border-white/10 pt-3">
                {active.permissions.map((perm) => (
                  <span
                    key={perm}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.06] px-3 py-1.5 text-xs text-white"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                    {dict.rolesSection.permissionLabels[perm]}
                  </span>
                ))}
              </div>
            </details>
          </div>
        ) : (
          <div className="mt-6 rounded-2xl border border-white/12 bg-white/[0.05] p-6">
            <h2 className="text-base font-semibold text-white">
              {dict.workspace.noEstablishmentTitle}
            </h2>
            <p className="mt-1 text-sm text-[#c6cfdc]">
              {dict.workspace.noEstablishmentSubtitle}
            </p>
            <Link
              href="/"
              className="qa-gold-btn mt-4 inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold"
            >
              <Compass className="h-3.5 w-3.5" />
              {dict.workspace.exploreEstablishmentsButton}
            </Link>
          </div>
        )}
      </section>

      {/* Pôle 1 : Expérience 3D, Visites & Réputation */}
      {active ? (
        <section className="space-y-4">
          <div>
            <h2 className="font-display text-2xl font-bold text-[#12161f] sm:text-3xl">
              {dict.workspace.poles.immersiveTitle}
            </h2>
            <p className="text-sm text-[#565e6d]">
              {dict.workspace.poles.immersiveSubtitle}
            </p>
          </div>

          <div className="grid gap-5 md:grid-cols-2">
            <SpatialWorkspaceCard
              canReadSpatial={canReadSpatial}
              totalSpacesCount={spatialSummaryCounts.totalSpacesCount}
              publishedSpacesCount={spatialSummaryCounts.publishedSpacesCount}
              totalPinsCount={spatialSummaryCounts.totalPinsCount}
              labels={dict.spatialWorkspace}
            />
            <ReviewsWorkspaceCard
              canReadReviews={canReadReviews}
              publishedCount={reviewsSummaryCounts.publishedCount}
              pendingReplyCount={reviewsSummaryCounts.pendingReplyCount}
              labels={dict.reviewsWorkspace}
            />
          </div>

          {canReadTours ? (
            <ToursOverviewPanel
              establishmentId={active.establishmentId}
              canWriteTours={canWriteTours}
              initialTours={initialTours}
              labels={dict.workspace.tours}
            />
          ) : (
            <section className="rounded-3xl border border-[#e5dccb] bg-white p-6 text-sm text-[#565e6d]">
              {dict.workspace.tours.noPermissionNotice}
            </section>
          )}
        </section>
      ) : null}

      {/* Pôle 2 : Carte, Cuisine, Réservations & Livraison */}
      {active ? (
        <section className="space-y-4">
          <div>
            <h2 className="font-display text-2xl font-bold text-[#12161f] sm:text-3xl">
              {dict.workspace.poles.serviceTitle}
            </h2>
            <p className="text-sm text-[#565e6d]">
              {dict.workspace.poles.serviceSubtitle}
            </p>
          </div>

          <div className="grid gap-5 md:grid-cols-2">
            <MenuWorkspaceCard
              establishmentSlug={active.establishmentSlug}
              canReadMenu={active.permissions.includes('menu:read')}
              labels={dict.menuWorkspace}
            />
            <KitchenWorkspaceCard
              canViewKitchen={canViewKitchen}
              activeTicketsCount={activeKitchenOrdersCount}
              labels={dict.kitchenWorkspace}
            />
            <ReservationsWorkspaceCard
              establishmentSlug={active.establishmentSlug}
              canReadReservations={canReadReservations}
              upcomingCount={upcomingReservationsCount}
              labels={dict.reservationsWorkspace}
            />
            <DeliveryWorkspaceCard
              canReadDelivery={canReadDelivery}
              canUseCourier={canUseCourier}
              activeZonesCount={deliverySummaryCounts.activeZonesCount}
              availableDriversCount={
                deliverySummaryCounts.availableDriversCount
              }
              activeDeliveriesCount={
                deliverySummaryCounts.activeDeliveriesCount
              }
              labels={dict.deliveryWorkspace}
            />
          </div>
        </section>
      ) : null}

      {/* Pôle 3 : Finance, Croissance, Plateforme & Équipe */}
      {active ? (
        <section className="space-y-4">
          <div>
            <h2 className="font-display text-2xl font-bold text-[#12161f] sm:text-3xl">
              {dict.workspace.poles.growthTitle}
            </h2>
            <p className="text-sm text-[#565e6d]">
              {dict.workspace.poles.growthSubtitle}
            </p>
          </div>

          <div className="grid gap-5 md:grid-cols-2">
            <PaymentsWorkspaceCard
              canReadPayments={canReadPayments}
              notificationsCount={notificationsCount}
              labels={dict.paymentsWorkspace}
            />
            <OperationsWorkspaceCard
              canReadOperations={canReadOperations}
              totalItemsCount={operationsSummaryCounts.totalItemsCount}
              lowStockCount={operationsSummaryCounts.lowStockCount}
              openRegisterName={operationsSummaryCounts.openRegisterName}
              upcomingShiftsCount={operationsSummaryCounts.upcomingShiftsCount}
              labels={dict.operationsWorkspace}
            />
            <LoyaltyWorkspaceCard
              canReadLoyalty={canReadLoyalty}
              accountsCount={loyaltySummaryCounts.accountsCount}
              vipGoldPlusCount={loyaltySummaryCounts.vipGoldPlusCount}
              totalActivePoints={loyaltySummaryCounts.totalActivePoints}
              labels={dict.loyaltyWorkspace}
            />
            <AnalyticsWorkspaceCard
              canReadAnalytics={canReadAnalytics}
              revenue30dMinor={analytics30d?.summary.grossRevenueMinor ?? 0}
              orders30dCount={analytics30d?.summary.ordersCount ?? 0}
              currency={analytics30d?.currency ?? 'XOF'}
              labels={dict.analyticsWorkspace}
            />
            <div className="md:col-span-2">
              <PlatformWorkspaceCard
                canReadPlatform={canReadPlatform}
                plan={platformSummaryCounts?.plan ?? active.establishmentPlan}
                whiteLabelEnabled={
                  platformSummaryCounts?.whiteLabelEnabled ?? false
                }
                activeApiKeysCount={
                  platformSummaryCounts?.activeApiKeysCount ?? 0
                }
                labels={dict.platformWorkspace}
              />
            </div>
          </div>

          {canReadMembers ? (
            <TeamMembersPanel
              establishmentId={active.establishmentId}
              actorRole={active.role}
              actorUserId={session.user.id}
              initialMembers={initialMembers}
              teamLabels={dict.workspace.team}
              roleLabels={dict.rolesSection.roleLabels}
            />
          ) : (
            <section className="rounded-3xl border border-[#e5dccb] bg-white p-6 text-sm text-[#565e6d]">
              {dict.workspace.team.noPermissionNotice}
            </section>
          )}
        </section>
      ) : null}
    </div>
  );
}
