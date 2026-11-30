import { redirect } from 'next/navigation';
import {
  ReservationsManager,
  type SerializedBookableResource,
  type SerializedReservation,
} from '@/components/reservations/ReservationsManager';
import {
  listEstablishmentReservations,
  listEstablishmentResources,
  listEstablishmentScenesShort,
} from '@/db/repositories/reservations';
import { getDictionary } from '@/i18n';
import { hasPermission } from '@/lib/auth/permissions';
import { getServerSession } from '@/lib/auth/session';
import { formatDateToLocalInput } from '@/lib/date';

export const dynamic = 'force-dynamic';

export default async function WorkspaceReservationsPage() {
  const session = await getServerSession();
  if (!session) {
    redirect('/connexion');
  }

  const active = session.activeMembership;
  if (!active || !hasPermission(active.role, 'reservations:read')) {
    redirect('/espace');
  }

  const dict = getDictionary('fr');
  const canManage = hasPermission(active.role, 'reservations:manage');

  const [resources, reservations, scenes] = await Promise.all([
    listEstablishmentResources(active.establishmentId),
    listEstablishmentReservations(active.establishmentId),
    listEstablishmentScenesShort(active.establishmentId),
  ]);

  const serializedResources: SerializedBookableResource[] = resources.map(
    (res) => ({
      ...res,
      createdAt: res.createdAt.toISOString(),
      updatedAt: res.updatedAt.toISOString(),
    })
  );

  const serializedReservations: SerializedReservation[] = reservations.map(
    (r) => ({
      ...r,
      startsAt: r.startsAt.toISOString(),
      endsAt: r.endsAt.toISOString(),
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
    })
  );

  const defaultStart = new Date(Date.now() + 3 * 3600_000);
  defaultStart.setMinutes(0, 0, 0);
  const defaultEnd = new Date(defaultStart.getTime() + 2 * 3600_000);

  return (
    <ReservationsManager
      establishmentId={active.establishmentId}
      establishmentSlug={active.establishmentSlug}
      establishmentName={active.establishmentName}
      canManage={canManage}
      initialResources={serializedResources}
      initialReservations={serializedReservations}
      scenes={scenes}
      defaultStartLocal={formatDateToLocalInput(defaultStart)}
      defaultEndLocal={formatDateToLocalInput(defaultEnd)}
      labels={dict.reservationsWorkspace}
    />
  );
}
