import { redirect } from 'next/navigation';
import {
  KitchenBoard,
  type SerializedOrderView,
} from '@/components/kitchen/KitchenBoard';
import { listEstablishmentOrders } from '@/db/repositories/orders';
import { getDictionary } from '@/i18n';
import { hasPermission } from '@/lib/auth/permissions';
import { getServerSession } from '@/lib/auth/session';

export const dynamic = 'force-dynamic';

export default async function WorkspaceKitchenPage() {
  const session = await getServerSession();
  if (!session) {
    redirect('/connexion');
  }

  const active = session.activeMembership;
  if (!active || !hasPermission(active.role, 'kitchen:view')) {
    redirect('/espace');
  }

  const dict = getDictionary('fr');
  const rawOrders = await listEstablishmentOrders(active.establishmentId);
  const canManageOrders = hasPermission(active.role, 'orders:manage');

  const serializedOrders: SerializedOrderView[] = rawOrders.map((order) => ({
    ...order,
    confirmedAt: order.confirmedAt ? order.confirmedAt.toISOString() : null,
    readyAt: order.readyAt ? order.readyAt.toISOString() : null,
    servedAt: order.servedAt ? order.servedAt.toISOString() : null,
    createdAt: order.createdAt.toISOString(),
    updatedAt: order.updatedAt.toISOString(),
  }));

  return (
    <KitchenBoard
      establishmentId={active.establishmentId}
      establishmentSlug={active.establishmentSlug}
      establishmentName={active.establishmentName}
      canManageOrders={canManageOrders}
      initialOrders={serializedOrders}
      initialNowIso={new Date().toISOString()}
      labels={dict.kitchenWorkspace}
    />
  );
}

