import { redirect } from 'next/navigation';
import { LoyaltyManagerClient } from '@/components/growth/LoyaltyManagerClient';
import { listEstablishmentLoyalty } from '@/db/repositories/loyalty';
import { getDictionary } from '@/i18n';
import { hasPermission } from '@/lib/auth/permissions';
import { getServerSession } from '@/lib/auth/session';
import {
  serializeLoyaltyAccount,
  serializeLoyaltyTransaction,
} from '@/lib/growth/serialize';

export const dynamic = 'force-dynamic';

export default async function WorkspaceLoyaltyPage() {
  const session = await getServerSession();
  if (!session) {
    redirect('/connexion');
  }

  const active = session.activeMembership;
  if (!active || !hasPermission(active.role, 'loyalty:read')) {
    redirect('/espace');
  }

  const dict = getDictionary('fr');
  const canManage = hasPermission(active.role, 'loyalty:manage');
  const loyaltyData = await listEstablishmentLoyalty(active.establishmentId);

  return (
    <LoyaltyManagerClient
      establishmentId={active.establishmentId}
      establishmentName={active.establishmentName}
      canManage={canManage}
      initialAccounts={loyaltyData.accounts.map(serializeLoyaltyAccount)}
      initialTransactions={loyaltyData.recentTransactions.map(
        serializeLoyaltyTransaction
      )}
      initialSummary={loyaltyData.summary}
      labels={dict.loyaltyWorkspace}
    />
  );
}

