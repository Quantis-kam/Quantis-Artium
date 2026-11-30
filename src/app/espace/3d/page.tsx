import { redirect } from 'next/navigation';
import { SpatialStudioListClient } from '@/components/spatial/SpatialStudioListClient';
import { listEstablishmentImmersiveSpaces } from '@/db/repositories/spatial';
import { listEstablishmentTours } from '@/db/repositories/tours';
import { getDictionary } from '@/i18n';
import { hasPermission } from '@/lib/auth/permissions';
import { getServerSession } from '@/lib/auth/session';
import { serializeImmersiveSpace } from '@/lib/spatial/serialize';

export const dynamic = 'force-dynamic';

export default async function WorkspaceSpatialStudioPage() {
  const session = await getServerSession();
  if (!session) {
    redirect('/connexion');
  }

  const active = session.activeMembership;
  if (!active || !hasPermission(active.role, 'spatial:read')) {
    redirect('/espace');
  }

  const dict = getDictionary('fr');
  const canWrite = hasPermission(active.role, 'spatial:write');
  const canReadTours = hasPermission(active.role, 'tours:read_draft');

  const [spaces, tours] = await Promise.all([
    listEstablishmentImmersiveSpaces(active.establishmentId),
    canReadTours ? listEstablishmentTours(active.establishmentId) : [],
  ]);

  return (
    <SpatialStudioListClient
      establishmentId={active.establishmentId}
      establishmentSlug={active.establishmentSlug}
      establishmentName={active.establishmentName}
      canWrite={canWrite}
      initialSpaces={spaces.map(serializeImmersiveSpace)}
      tours={tours.map((t) => ({ id: t.id, title: t.title }))}
      labels={dict.spatialWorkspace}
      spatialLabels={dict.spatial3d}
    />
  );
}

