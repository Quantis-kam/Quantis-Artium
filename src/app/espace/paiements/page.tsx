import { redirect } from 'next/navigation';
import {
  PaymentsAndNotificationsPanel,
  type SerializedNotificationLog,
  type SerializedPaymentTransaction,
} from '@/components/payments/PaymentsAndNotificationsPanel';
import { listEstablishmentNotifications } from '@/db/repositories/notifications';
import { listEstablishmentPayments } from '@/db/repositories/payments';
import { getDictionary } from '@/i18n';
import { hasPermission } from '@/lib/auth/permissions';
import { getServerSession } from '@/lib/auth/session';

export const dynamic = 'force-dynamic';

export default async function WorkspacePaymentsPage() {
  const session = await getServerSession();
  if (!session) {
    redirect('/connexion');
  }

  const active = session.activeMembership;
  if (!active || !hasPermission(active.role, 'payments:read')) {
    redirect('/espace');
  }

  const dict = getDictionary('fr');
  const canReadNotifications = hasPermission(active.role, 'notifications:read');
  const canRefund = hasPermission(active.role, 'payments:refund');

  const [transactions, notifications] = await Promise.all([
    listEstablishmentPayments(active.establishmentId),
    canReadNotifications
      ? listEstablishmentNotifications(active.establishmentId)
      : Promise.resolve([]),
  ]);

  const serializedTransactions: SerializedPaymentTransaction[] =
    transactions.map((tx) => ({
      ...tx,
      paidAt: tx.paidAt ? tx.paidAt.toISOString() : null,
      createdAt: tx.createdAt.toISOString(),
      updatedAt: tx.updatedAt.toISOString(),
    }));

  const serializedNotifications: SerializedNotificationLog[] =
    notifications.map((n) => ({
      ...n,
      sentAt: n.sentAt ? n.sentAt.toISOString() : null,
      createdAt: n.createdAt.toISOString(),
    }));

  return (
    <PaymentsAndNotificationsPanel
      establishmentId={active.establishmentId}
      establishmentName={active.establishmentName}
      canRefund={canRefund}
      initialTransactions={serializedTransactions}
      initialNotifications={serializedNotifications}
      labels={dict.paymentsWorkspace}
    />
  );
}

