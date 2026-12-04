import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import type {
  SerializedMenuCategory,
  SerializedMenuItem,
} from '@/components/menu/MenuManager';
import { PublicMenuView } from '@/components/menu/PublicMenuView';
import { getClientContextForEstablishment } from '@/db/repositories/client-concierge';
import { getPublicMenuByEstablishmentSlug } from '@/db/repositories/menu';
import { getDictionary } from '@/i18n';
import { getServerSession } from '@/lib/auth/session';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const dict = getDictionary('fr');
  const { slug } = await params;
  const menu = await getPublicMenuByEstablishmentSlug(slug);

  if (!menu) {
    return { title: dict.brand.signature };
  }

  return {
    title: `${menu.establishment.name} — ${dict.publicMenu.badge} | ${dict.brand.name}`,
    description: menu.establishment.description ?? dict.brand.signature,
  };
}

export default async function PublicEstablishmentMenuPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ table?: string }>;
}) {
  const { slug } = await params;
  const resolvedSearchParams = await searchParams;
  const rawTable = resolvedSearchParams.table?.trim() ?? '';
  const qrTableLabel = rawTable.length > 0 ? rawTable.slice(0, 40) : null;
  const [menu, session] = await Promise.all([
    getPublicMenuByEstablishmentSlug(slug),
    getServerSession().catch(() => null),
  ]);

  if (!menu) {
    notFound();
  }

  const clientContext = session
    ? await getClientContextForEstablishment(
        session.user.id,
        menu.establishment.id
      ).catch(() => null)
    : null;

  const effectiveTableLabel =
    qrTableLabel ??
    clientContext?.activeReservation?.suggestedTableLabel ??
    null;
  const linkedReservationCode =
    !qrTableLabel && clientContext?.activeReservation
      ? clientContext.activeReservation.reservationCode
      : null;

  const dict = getDictionary('fr');

  const typeLabel =
    menu.establishment.type === 'hotel'
      ? dict.establishmentsSection.typeHotel
      : menu.establishment.type === 'restaurant'
        ? dict.establishmentsSection.typeRestaurant
        : dict.establishmentsSection.typeHotelRestaurant;

  const serializedCategories: SerializedMenuCategory[] = menu.categories.map(
    (category) => ({
      ...category,
      createdAt: category.createdAt.toISOString(),
      updatedAt: category.updatedAt.toISOString(),
    })
  );

  const serializedItems: SerializedMenuItem[] = menu.items.map((item) => ({
    ...item,
    createdAt: item.createdAt.toISOString(),
    updatedAt: item.updatedAt.toISOString(),
  }));

  const serializedDeliveryZones = menu.deliveryZones.map((zone) => ({
    ...zone,
    createdAt: zone.createdAt.toISOString(),
    updatedAt: zone.updatedAt.toISOString(),
  }));

  return (
    <PublicMenuView
      establishment={menu.establishment}
      typeLabel={typeLabel}
      publishedTourQrSlug={menu.publishedTourQrSlug}
      initialTableLabel={effectiveTableLabel}
      linkedReservationCode={linkedReservationCode}
      guestProfile={
        session
          ? {
              isAuthenticated: true,
              fullName: session.user.fullName,
              email: session.user.email,
              phone:
                session.user.phone ?? clientContext?.lastKnownPhone ?? null,
            }
          : null
      }
      identityLabels={dict.guestIdentity}
      categories={serializedCategories}
      items={serializedItems}
      deliveryZones={serializedDeliveryZones}
      labels={dict.publicMenu}
      journeyLabels={dict.orderJourney}
    />
  );
}

