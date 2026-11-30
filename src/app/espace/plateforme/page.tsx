import { redirect } from 'next/navigation';
import { PlatformSettingsClient } from '@/components/growth/PlatformSettingsClient';
import { getEstablishmentPlatformOverview } from '@/db/repositories/platform';
import { getDictionary } from '@/i18n';
import { hasPermission } from '@/lib/auth/permissions';
import { getServerSession } from '@/lib/auth/session';
import { serializePlatformOverview } from '@/lib/platform/serialize';

export const dynamic = 'force-dynamic';

export default async function WorkspacePlatformPage() {
  const session = await getServerSession();
  if (!session) {
    redirect('/connexion');
  }

  const active = session.activeMembership;
  const canViewPlatform = active
    ? hasPermission(active.role, 'establishment:update') ||
      hasPermission(active.role, 'establishment:billing') ||
      hasPermission(active.role, 'api_keys:read')
    : false;

  if (!active || !canViewPlatform) {
    redirect('/espace');
  }

  const dict = getDictionary('fr');
  const overview = await getEstablishmentPlatformOverview(
    active.establishmentId
  );

  return (
    <PlatformSettingsClient
      establishmentId={active.establishmentId}
      initialOverview={serializePlatformOverview(overview)}
      canEditBranding={hasPermission(active.role, 'establishment:update')}
      canManageBilling={hasPermission(active.role, 'establishment:billing')}
      canManageApiKeys={hasPermission(active.role, 'api_keys:manage')}
      labels={dict.platformWorkspace}
    />
  );
}

