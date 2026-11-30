import { notFound, redirect } from 'next/navigation';
import { z } from 'zod';
import type { SerializedSceneView } from '@/components/tours/SceneUploadManager';
import type { SerializedHotspotView } from '@/components/tours/TourEditor360';
import type { SerializedTourSummary } from '@/components/tours/ToursOverviewPanel';
import { TourWorkspaceShell } from '@/components/tours/TourWorkspaceShell';
import { getEstablishmentTourWithScenes } from '@/db/repositories/tours';
import { getDictionary } from '@/i18n';
import { hasPermission } from '@/lib/auth/permissions';
import { getServerSession } from '@/lib/auth/session';
import { AppError } from '@/lib/errors';

export const dynamic = 'force-dynamic';

const uuidSchema = z.string().uuid();

export default async function TourScenesPage({
  params,
}: {
  params: Promise<{ tourId: string }>;
}) {
  const session = await getServerSession();
  if (!session) {
    redirect('/connexion');
  }

  const active = session.activeMembership;
  if (!active || !hasPermission(active.role, 'tours:read_draft')) {
    redirect('/espace');
  }

  const { tourId } = await params;
  if (!uuidSchema.safeParse(tourId).success) {
    notFound();
  }

  let data;
  try {
    data = await getEstablishmentTourWithScenes(active.establishmentId, tourId);
  } catch (error) {
    if (error instanceof AppError && error.status === 404) {
      notFound();
    }
    throw error;
  }

  const dict = getDictionary('fr');
  const canWriteTours = hasPermission(active.role, 'tours:write');
  const canPublishTours = hasPermission(active.role, 'tours:publish');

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
    <TourWorkspaceShell
      initialTour={serializedTour}
      initialScenes={serializedScenes}
      initialHotspots={serializedHotspots}
      canWriteTours={canWriteTours}
      canPublishTours={canPublishTours}
      scenesLabels={dict.workspace.scenes}
      tourLabels={dict.workspace.tours}
      editorLabels={dict.workspace.editor}
    />
  );
}
