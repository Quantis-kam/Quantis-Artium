import { redirect } from 'next/navigation';
import { AnalyticsDashboardClient } from '@/components/growth/AnalyticsDashboardClient';
import { getEstablishmentAnalytics } from '@/db/repositories/analytics';
import { getDictionary } from '@/i18n';
import { hasPermission } from '@/lib/auth/permissions';
import { getServerSession } from '@/lib/auth/session';

export const dynamic = 'force-dynamic';

export default async function WorkspaceAnalyticsPage() {
  const session = await getServerSession();
  if (!session) {
    redirect('/connexion');
  }

  const active = session.activeMembership;
  if (!active || !hasPermission(active.role, 'analytics:read')) {
    redirect('/espace');
  }

  const dict = getDictionary('fr');
  const analytics = await getEstablishmentAnalytics(active.establishmentId, '30d');

  return (
    <AnalyticsDashboardClient
      establishmentId={active.establishmentId}
      establishmentName={active.establishmentName}
      initialAnalytics={analytics}
      labels={dict.analyticsWorkspace}
      providerLabels={dict.paymentsCheckout.providerLabels}
    />
  );
}

