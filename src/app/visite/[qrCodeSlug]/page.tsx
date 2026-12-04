import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ImmersiveTourViewer } from '@/components/tours/ImmersiveTourViewer';
import type { PublicEstablishmentDisplay } from '@/components/tours/PublicTourViewer';
import type { SerializedSceneView } from '@/components/tours/SceneUploadManager';
import type { SerializedHotspotView } from '@/components/tours/TourEditor360';
import type { SerializedTourSummary } from '@/components/tours/ToursOverviewPanel';
import { getPublishedTourByQrSlug } from '@/db/repositories/tours';
import { getDictionary } from '@/i18n';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ qrCodeSlug: string }>;
}): Promise<Metadata> {
  const dict = getDictionary('fr');
  const { qrCodeSlug } = await params;
  const data = await getPublishedTourByQrSlug(qrCodeSlug);

  if (!data) {
    return { title: dict.brand.signature };
  }

  return {
    title: `${data.establishment.name} — ${data.tour.title} | ${dict.brand.name}`,
    description:
      data.tour.description ??
      data.establishment.description ??
      dict.brand.signature,
  };
}

export default async function PublicTourPage({
  params,
  searchParams,
}: {
  params: Promise<{ qrCodeSlug: string }>;
  searchParams?: Promise<{ scene?: string }>;
}) {
  const { qrCodeSlug } = await params;
  // ?scene=<id> : ouvrir directement sur une scène (ex. la table réservée)
  const requestedSceneId = (await searchParams)?.scene ?? null;
  const data = await getPublishedTourByQrSlug(qrCodeSlug);

  if (!data) {
    notFound();
  }

  const dict = getDictionary('fr');

  const typeLabel =
    data.establishment.type === 'hotel'
      ? dict.establishmentsSection.typeHotel
      : data.establishment.type === 'restaurant'
        ? dict.establishmentsSection.typeRestaurant
        : dict.establishmentsSection.typeHotelRestaurant;

  const establishment: PublicEstablishmentDisplay = {
    id: data.establishment.id,
    slug: data.establishment.slug,
    name: data.establishment.name,
    type: data.establishment.type,
    city: data.establishment.city,
    country: data.establishment.country,
    address: data.establishment.address,
    phone: data.establishment.phone,
    description: data.establishment.description,
  };

  const serializedTour: SerializedTourSummary = {
    ...data.tour,
    createdAt: data.tour.createdAt.toISOString(),
  };

  const serializedScenes: SerializedSceneView[] = data.scenes.map((s) => ({
    ...s,
    createdAt: s.createdAt.toISOString(),
  }));

  const serializedHotspots: SerializedHotspotView[] = data.hotspots.map(
    (h) => ({
      ...h,
      createdAt: h.createdAt.toISOString(),
    })
  );

  return (
    <ImmersiveTourViewer
      establishment={establishment}
      tour={serializedTour}
      scenes={serializedScenes}
      hotspots={serializedHotspots}
      labels={dict.publicTour}
      roomCategoryLabels={dict.workspace.scenes.roomCategories}
      typeLabel={typeLabel}
      startSceneId={requestedSceneId}
    />
  );
}

