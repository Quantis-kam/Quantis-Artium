import { notFound, redirect } from 'next/navigation';
import { z } from 'zod';
import { SpatialSpaceEditorClient } from '@/components/spatial/SpatialSpaceEditorClient';
import { listEstablishmentMenu } from '@/db/repositories/menu';
import { listEstablishmentResources } from '@/db/repositories/reservations';
import { getEstablishmentImmersiveSpaceById } from '@/db/repositories/spatial';
import { getDictionary } from '@/i18n';
import { hasPermission } from '@/lib/auth/permissions';
import { getServerSession } from '@/lib/auth/session';
import { serializeImmersiveSpaceDetail } from '@/lib/spatial/serialize';

export const dynamic = 'force-dynamic';

const uuidSchema = z.string().uuid();

export default async function WorkspaceSpatialSpaceEditorPage({
  params,
}: {
  params: Promise<{ spaceId: string }>;
}) {
  const session = await getServerSession();
  if (!session) {
    redirect('/connexion');
  }

  const active = session.activeMembership;
  if (!active || !hasPermission(active.role, 'spatial:read')) {
    redirect('/espace');
  }

  const { spaceId } = await params;
  if (!uuidSchema.safeParse(spaceId).success) {
    notFound();
  }

  const dict = getDictionary('fr');
  const canWrite = hasPermission(active.role, 'spatial:write');
  const canPublish = hasPermission(active.role, 'spatial:publish');
  const canReadResources = hasPermission(active.role, 'reservations:read');
  const canReadMenu = hasPermission(active.role, 'menu:read');

  let detail;
  try {
    detail = await getEstablishmentImmersiveSpaceById(
      active.establishmentId,
      spaceId
    );
  } catch {
    notFound();
  }

  const [resources, menuView] = await Promise.all([
    canReadResources
      ? listEstablishmentResources(active.establishmentId)
      : [],
    canReadMenu ? listEstablishmentMenu(active.establishmentId) : null,
  ]);

  const serialized = serializeImmersiveSpaceDetail(detail);

  return (
    <SpatialSpaceEditorClient
      establishmentId={active.establishmentId}
      establishmentSlug={active.establishmentSlug}
      establishmentName={active.establishmentName}
      canWrite={canWrite}
      canPublish={canPublish}
      initialSpace={serialized.space}
      initialPins={serialized.pins}
      resources={resources.map((r) => ({
        id: r.id,
        code: r.code,
        name: r.name,
      }))}
      menuItems={(menuView?.items ?? []).map((m) => ({
        id: m.id,
        name: m.name,
      }))}
      labels={dict.spatialWorkspace}
      spatialLabels={dict.spatial3d}
    />
  );
}

