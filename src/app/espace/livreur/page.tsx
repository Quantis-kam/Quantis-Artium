import { redirect } from 'next/navigation';
import { CourierAppClient } from '@/components/delivery/CourierAppClient';
import { listEstablishmentDeliveries } from '@/db/repositories/delivery';
import { getDictionary } from '@/i18n';
import { hasPermission } from '@/lib/auth/permissions';
import { getServerSession } from '@/lib/auth/session';
import { serializeDeliveryRun } from '@/lib/delivery/serialize';

export const dynamic = 'force-dynamic';

export default async function WorkspaceCourierPage() {
  const session = await getServerSession();
  if (!session) {
    redirect('/connexion');
  }

  const active = session.activeMembership;
  if (!active || !hasPermission(active.role, 'delivery:courier')) {
    redirect('/espace');
  }

  const dict = getDictionary('fr');
  const canManageDelivery = hasPermission(active.role, 'delivery:manage');
  const runs = await listEstablishmentDeliveries(active.establishmentId);

  return (
    <CourierAppClient
      establishmentId={active.establishmentId}
      establishmentName={active.establishmentName}
      currentUserId={session.user.id}
      canManageDelivery={canManageDelivery}
      initialRuns={runs.map(serializeDeliveryRun)}
      labels={dict.courierApp}
      statusLabels={dict.deliveryWorkspace.statusLabels}
    />
  );
}

