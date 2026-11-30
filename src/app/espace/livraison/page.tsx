import { redirect } from 'next/navigation';
import {
  DeliveryZonesAndDriversManager,
  type DeliveryStaffOption,
  type SerializedDeliveryDriver,
  type SerializedDeliveryZone,
} from '@/components/delivery/DeliveryZonesAndDriversManager';
import { listEstablishmentMembers } from '@/db/repositories/auth';
import {
  listEstablishmentDeliveries,
  listEstablishmentDeliveryDrivers,
  listEstablishmentDeliveryZones,
} from '@/db/repositories/delivery';
import { getDictionary } from '@/i18n';
import { hasPermission } from '@/lib/auth/permissions';
import { getServerSession } from '@/lib/auth/session';
import { serializeDeliveryRun } from '@/lib/delivery/serialize';

export const dynamic = 'force-dynamic';

export default async function WorkspaceDeliveryPage() {
  const session = await getServerSession();
  if (!session) {
    redirect('/connexion');
  }

  const active = session.activeMembership;
  if (!active || !hasPermission(active.role, 'delivery:read')) {
    redirect('/espace');
  }

  const dict = getDictionary('fr');
  const canManage = hasPermission(active.role, 'delivery:manage');
  const canUseCourier = hasPermission(active.role, 'delivery:courier');
  const canReadMembers = hasPermission(active.role, 'members:read');

  const [zones, drivers, runs, members] = await Promise.all([
    listEstablishmentDeliveryZones(active.establishmentId),
    listEstablishmentDeliveryDrivers(active.establishmentId),
    listEstablishmentDeliveries(active.establishmentId),
    canReadMembers
      ? listEstablishmentMembers(active.establishmentId)
      : Promise.resolve([]),
  ]);

  const serializedZones: SerializedDeliveryZone[] = zones.map((z) => ({
    ...z,
    createdAt: z.createdAt.toISOString(),
    updatedAt: z.updatedAt.toISOString(),
  }));

  const serializedDrivers: SerializedDeliveryDriver[] = drivers.map((d) => ({
    ...d,
    locationUpdatedAt: d.locationUpdatedAt
      ? d.locationUpdatedAt.toISOString()
      : null,
    createdAt: d.createdAt.toISOString(),
    updatedAt: d.updatedAt.toISOString(),
  }));

  const staffOptions: DeliveryStaffOption[] = members
    .filter((m) => m.isActive && m.role !== 'client')
    .map((m) => ({
      userId: m.userId,
      fullName: m.fullName,
    }));

  return (
    <DeliveryZonesAndDriversManager
      establishmentId={active.establishmentId}
      establishmentName={active.establishmentName}
      canManage={canManage}
      canUseCourier={canUseCourier}
      initialZones={serializedZones}
      initialDrivers={serializedDrivers}
      initialRuns={runs.map(serializeDeliveryRun)}
      staffOptions={staffOptions}
      labels={dict.deliveryWorkspace}
      currencyLabels={dict.menuWorkspace.currencyOptions}
    />
  );
}

