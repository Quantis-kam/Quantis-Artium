import { getDictionary } from '@/i18n';
import type { AuthenticatedSession } from '@/lib/auth/session';
import { SiteHeaderClient } from './SiteHeaderClient';

interface SiteHeaderProps {
  session: AuthenticatedSession | null;
  dbHealthy?: boolean;
}

export function SiteHeader({ session, dbHealthy }: SiteHeaderProps) {
  const dict = getDictionary('fr');

  return (
    <SiteHeaderClient
      brandName={dict.brand.name}
      brandSignature={dict.brand.signature}
      navLabels={dict.nav}
      dbUnavailableLabel={dict.hero.dbUnavailable}
      dbHealthy={dbHealthy}
      userSummary={
        session
          ? {
              fullName: session.user.fullName,
              roleLabel: session.activeMembership
                ? dict.rolesSection.roleLabels[session.activeMembership.role]
                : null,
              isClientOnly:
                !session.activeMembership ||
                session.activeMembership.role === 'client',
            }
          : null
      }
    />
  );
}
