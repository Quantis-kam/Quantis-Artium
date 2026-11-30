import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PublicBookingView } from '@/components/reservations/PublicBookingView';
import type { SerializedBookableResource } from '@/components/reservations/ReservationsManager';
import { getClientContextForEstablishment } from '@/db/repositories/client-concierge';
import { getPublicBookingCatalogBySlug } from '@/db/repositories/reservations';
import { listPublicImmersiveSpacesByEstablishmentSlug } from '@/db/repositories/spatial';
import { getDictionary } from '@/i18n';
import { getServerSession } from '@/lib/auth/session';
import { formatDateToLocalInput } from '@/lib/date';
import { serializeImmersiveSpaceDetail } from '@/lib/spatial/serialize';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const dict = getDictionary('fr');
  const { slug } = await params;
  const catalog = await getPublicBookingCatalogBySlug(slug);

  if (!catalog) {
    return { title: dict.brand.signature };
  }

  return {
    title: `${catalog.establishment.name} — ${dict.publicBooking.badge} | ${dict.brand.name}`,
    description: catalog.establishment.description ?? dict.brand.signature,
  };
}

export default async function PublicEstablishmentBookingPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ resourceId?: string }>;
}) {
  const [{ slug }, { resourceId }] = await Promise.all([params, searchParams]);
  const [catalog, spatialCatalog, session] = await Promise.all([
    getPublicBookingCatalogBySlug(slug),
    listPublicImmersiveSpacesByEstablishmentSlug(slug),
    getServerSession().catch(() => null),
  ]);

  if (!catalog) {
    notFound();
  }

  const clientContext = session
    ? await getClientContextForEstablishment(
        session.user.id,
        catalog.establishment.id
      ).catch(() => null)
    : null;

  const dict = getDictionary('fr');
  const typeLabel =
    catalog.establishment.type === 'hotel'
      ? dict.establishmentsSection.typeHotel
      : catalog.establishment.type === 'restaurant'
        ? dict.establishmentsSection.typeRestaurant
        : dict.establishmentsSection.typeHotelRestaurant;

  const serializedResources: SerializedBookableResource[] =
    catalog.resources.map((res) => ({
      ...res,
      createdAt: res.createdAt.toISOString(),
      updatedAt: res.updatedAt.toISOString(),
    }));

  const serializedSpaces = (spatialCatalog?.spaces ?? []).map(
    serializeImmersiveSpaceDetail
  );

  const defaultStart = new Date(Date.now() + 24 * 3600_000);
  defaultStart.setHours(19, 30, 0, 0);
  const defaultEnd = new Date(defaultStart.getTime() + 2 * 3600_000);

  return (
    <PublicBookingView
      establishment={catalog.establishment}
      typeLabel={typeLabel}
      publishedTourQrSlug={catalog.publishedTourQrSlug}
      initialResources={serializedResources}
      initialResourceId={resourceId ?? null}
      spatialSpaces={serializedSpaces}
      spatialLabels={dict.spatial3d}
      defaultStartLocal={formatDateToLocalInput(defaultStart)}
      defaultEndLocal={formatDateToLocalInput(defaultEnd)}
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
      labels={dict.publicBooking}
    />
  );
}
