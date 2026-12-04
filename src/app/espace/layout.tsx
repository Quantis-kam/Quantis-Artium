import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteHeader } from '@/components/SiteHeader';
import {
  WorkspaceShell,
  type WorkspaceNavGroup,
} from '@/components/workspace/WorkspaceShell';
import { getDictionary } from '@/i18n';
import { hasPermission } from '@/lib/auth/permissions';
import { getServerSession } from '@/lib/auth/session';
import { getPlanEntitlements } from '@/lib/platform/plans';

export default async function WorkspaceLayout({
  children,
}: {
  children: ReactNode;
}) {
  const session = await getServerSession();
  if (!session) {
    redirect('/connexion');
  }

  const dict = getDictionary('fr');
  const s = dict.workspaceShell;
  const active = session.activeMembership;

  const canCreateEstablishment = session.memberships.some(
    (m) =>
      m.role === 'owner' &&
      getPlanEntitlements(m.establishmentPlan).multiEstablishmentEnabled
  );

  const isPartnerWorkspace = Boolean(active && active.role !== 'client');

  // Espace client : mise en page grand public (pas de cockpit d'administration)
  if (!isPartnerWorkspace) {
    return (
      <div className="min-h-screen bg-[#f7f3ec] text-[#12161f]">
        <SiteHeader session={session} />
        <main>{children}</main>
        <SiteFooter />
      </div>
    );
  }

  const navGroups: WorkspaceNavGroup[] = isPartnerWorkspace && active
    ? [
        {
          title: s.groupPilotage,
          items: [
            {
              href: '/espace',
              label: s.navOverview,
              icon: 'overview',
              exact: true,
            },
            ...(hasPermission(active.role, 'analytics:read')
              ? [
                  {
                    href: '/espace/statistiques',
                    label: s.navAnalytics,
                    icon: 'analytics' as const,
                  },
                ]
              : []),
          ],
        },
        {
          title: s.groupImmersive,
          items: [
            ...(hasPermission(active.role, 'spatial:read')
              ? [
                  {
                    href: '/espace/3d',
                    label: s.navStudio3d,
                    icon: 'studio3d' as const,
                  },
                ]
              : []),
            ...(hasPermission(active.role, 'reviews:read')
              ? [
                  {
                    href: '/espace/avis',
                    label: s.navReviews,
                    icon: 'reviews' as const,
                  },
                ]
              : []),
          ],
        },
        {
          title: s.groupService,
          items: [
            ...(hasPermission(active.role, 'menu:read')
              ? [
                  {
                    href: '/espace/menu',
                    label: s.navMenu,
                    icon: 'menu' as const,
                  },
                ]
              : []),
            ...(hasPermission(active.role, 'kitchen:view')
              ? [
                  {
                    href: '/espace/cuisine',
                    label: s.navKitchen,
                    icon: 'kitchen' as const,
                  },
                ]
              : []),
            ...(hasPermission(active.role, 'reservations:read')
              ? [
                  {
                    href: '/espace/reservations',
                    label: s.navReservations,
                    icon: 'reservations' as const,
                  },
                ]
              : []),
            ...(hasPermission(active.role, 'delivery:read')
              ? [
                  {
                    href: '/espace/livraison',
                    label: s.navDelivery,
                    icon: 'delivery' as const,
                  },
                ]
              : []),
            ...(hasPermission(active.role, 'delivery:courier')
              ? [
                  {
                    href: '/espace/livreur',
                    label: s.navCourier,
                    icon: 'courier' as const,
                  },
                ]
              : []),
          ],
        },
        {
          title: s.groupOperations,
          items: [
            ...(hasPermission(active.role, 'inventory:read') ||
            hasPermission(active.role, 'cashier:read') ||
            hasPermission(active.role, 'schedule:read')
              ? [
                  {
                    href: '/espace/gestion',
                    label: s.navOperations,
                    icon: 'operations' as const,
                  },
                ]
              : []),
            ...(hasPermission(active.role, 'loyalty:read')
              ? [
                  {
                    href: '/espace/loyalty-redirect',
                    label: s.navLoyalty,
                    icon: 'loyalty' as const,
                  },
                ]
              : []),
            ...(hasPermission(active.role, 'payments:read')
              ? [
                  {
                    href: '/espace/paiements',
                    label: s.navPayments,
                    icon: 'payments' as const,
                  },
                ]
              : []),
          ],
        },
        {
          title: s.groupConfig,
          items: [
            ...(hasPermission(active.role, 'establishment:update') ||
            hasPermission(active.role, 'establishment:billing') ||
            hasPermission(active.role, 'api_keys:read')
              ? [
                  {
                    href: '/espace/plateforme',
                    label: s.navPlatform,
                    icon: 'platform' as const,
                  },
                ]
              : []),
          ],
        },
      ]
    : [
        {
          title: dict.clientConcierge.eyebrow,
          items: [
            {
              href: '/espace',
              label: dict.clientConcierge.navOverview,
              icon: 'overview',
              exact: true,
            },
            {
              href: '/espace#mes-commandes',
              label: dict.clientConcierge.navOrders,
              icon: 'menu',
              exact: true,
            },
            {
              href: '/espace#mes-reservations',
              label: dict.clientConcierge.navReservations,
              icon: 'reservations',
              exact: true,
            },
            {
              href: '/espace#mes-coordonnees',
              label: dict.clientConcierge.navProfile,
              icon: 'loyalty',
              exact: true,
            },
            {
              href: '/etablissements',
              label: dict.clientConcierge.exploreDirectoryCta,
              icon: 'studio3d',
              exact: true,
            },
          ],
        },
      ];

  // Correction chemin exact fidélité : /espace/fidelite
  for (const g of navGroups) {
    for (const item of g.items) {
      if (item.href === '/espace/loyalty-redirect') {
        item.href = '/espace/fidelite';
      }
    }
  }

  return (
    <WorkspaceShell
      brandName={dict.brand.name}
      shellLabels={dict.workspaceShell}
      navLabels={dict.nav}
      workspaceLabels={dict.workspace}
      roleLabels={dict.rolesSection.roleLabels}
      planTitles={dict.platformWorkspace.planTitles}
      establishmentTypeLabels={{
        hotel: dict.establishmentsSection.typeHotel,
        restaurant: dict.establishmentsSection.typeRestaurant,
        hotel_restaurant: dict.establishmentsSection.typeHotelRestaurant,
      }}
      user={{
        fullName: session.user.fullName,
        email: session.user.email,
      }}
      activeMembership={active}
      memberships={session.memberships}
      canCreateEstablishment={canCreateEstablishment}
      navGroups={navGroups}
    >
      {children}
    </WorkspaceShell>
  );
}

