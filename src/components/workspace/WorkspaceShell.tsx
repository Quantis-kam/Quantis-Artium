'use client';

import {
  Award,
  BarChart3,
  Bike,
  Box,
  CalendarCheck2,
  ChefHat,
  ClipboardList,
  ExternalLink,
  Globe,
  Layers,
  LayoutDashboard,
  Menu,
  MessageSquareQuote,
  Truck,
  UtensilsCrossed,
  Wallet,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { BrandMark } from '@/components/BrandMark';
import { LogoutButton } from '@/components/LogoutButton';
import type { Dictionary } from '@/i18n';
import type { SessionMembership } from '@/lib/auth/session';
import { getPublicBookingPath, getPublicMenuPath } from '@/lib/qr';
import { EstablishmentSwitcher } from './EstablishmentSwitcher';

export type WorkspaceNavIconKey =
  | 'overview'
  | 'analytics'
  | 'studio3d'
  | 'reviews'
  | 'menu'
  | 'kitchen'
  | 'reservations'
  | 'delivery'
  | 'courier'
  | 'operations'
  | 'loyalty'
  | 'payments'
  | 'platform';

export interface WorkspaceNavItem {
  href: string;
  label: string;
  icon: WorkspaceNavIconKey;
  exact?: boolean;
}

export interface WorkspaceNavGroup {
  title: string;
  items: WorkspaceNavItem[];
}

interface WorkspaceShellProps {
  brandName: string;
  shellLabels: Dictionary['workspaceShell'];
  navLabels: Pick<Dictionary['nav'], 'logoutButton' | 'loggingOut'>;
  workspaceLabels: Pick<
    Dictionary['workspace'],
    'switchEstablishmentLabel' | 'switchingLabel' | 'multiEstablishment' | 'statusLabels'
  >;
  roleLabels: Dictionary['rolesSection']['roleLabels'];
  planTitles: Dictionary['platformWorkspace']['planTitles'];
  establishmentTypeLabels: {
    hotel: string;
    restaurant: string;
    hotel_restaurant: string;
  };
  user: {
    fullName: string;
    email: string;
  };
  activeMembership: SessionMembership | null;
  memberships: SessionMembership[];
  canCreateEstablishment: boolean;
  navGroups: WorkspaceNavGroup[];
  children: ReactNode;
}

function renderNavIcon(icon: WorkspaceNavIconKey) {
  const cls = 'h-4 w-4 shrink-0';
  switch (icon) {
    case 'overview':
      return <LayoutDashboard className={cls} />;
    case 'analytics':
      return <BarChart3 className={cls} />;
    case 'studio3d':
      return <Box className={cls} />;
    case 'reviews':
      return <MessageSquareQuote className={cls} />;
    case 'menu':
      return <UtensilsCrossed className={cls} />;
    case 'kitchen':
      return <ChefHat className={cls} />;
    case 'reservations':
      return <CalendarCheck2 className={cls} />;
    case 'delivery':
      return <Truck className={cls} />;
    case 'courier':
      return <Bike className={cls} />;
    case 'operations':
      return <ClipboardList className={cls} />;
    case 'loyalty':
      return <Award className={cls} />;
    case 'payments':
      return <Wallet className={cls} />;
    case 'platform':
      return <Layers className={cls} />;
  }
}

export function WorkspaceShell({
  brandName,
  shellLabels,
  navLabels,
  workspaceLabels,
  roleLabels,
  planTitles,
  establishmentTypeLabels,
  user,
  activeMembership,
  memberships,
  canCreateEstablishment,
  navGroups,
  children,
}: WorkspaceShellProps) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

  function isActiveRoute(item: WorkspaceNavItem): boolean {
    if (item.exact) {
      return pathname === item.href;
    }
    return pathname === item.href || pathname.startsWith(`${item.href}/`);
  }

  const sidebarContent = (
    <div className="qa-sidebar-surface flex h-full flex-col justify-between border-r border-[#dfc084]/15 text-white">
      <div className="space-y-6 overflow-y-auto px-4 py-5">
        {/* Marque & retour vitrine */}
        <div className="flex items-center justify-between px-2">
          <Link
            href="/espace"
            onClick={() => setMobileOpen(false)}
            className="flex items-center gap-3"
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/6 ring-1 ring-[#dfc084]/40">
              <BrandMark size={22} />
            </div>
            <div>
              <p className="font-display text-lg font-bold tracking-wide text-white">
                {brandName}
              </p>
              <p className="text-[10px] font-semibold tracking-widest text-[#dfc084] uppercase">
                {activeMembership && activeMembership.role !== 'client'
                  ? shellLabels.cockpitLabel
                  : shellLabels.clientSpaceLabel}
              </p>
            </div>
          </Link>

          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            aria-label={shellLabels.closeMobileNav}
            className="rounded-xl p-1.5 text-[#adb6c5] hover:bg-white/10 hover:text-white lg:hidden"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Groupes de navigation */}
        <nav className="space-y-5">
          {navGroups.map((group) =>
            group.items.length > 0 ? (
              <div key={group.title} className="space-y-1">
                <p className="px-3 text-[10px] font-semibold tracking-widest text-[#8893a6] uppercase">
                  {group.title}
                </p>
                <div className="space-y-0.5">
                  {group.items.map((item) => {
                    const active = isActiveRoute(item);
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        onClick={() => setMobileOpen(false)}
                        className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-xs font-medium transition ${
                          active
                            ? 'bg-[#dfc084]/15 font-semibold text-[#ead098] ring-1 ring-[#dfc084]/35'
                            : 'text-[#c4cddb] hover:bg-white/[0.06] hover:text-white'
                        }`}
                      >
                        <span
                          className={
                            active ? 'text-[#dfc084]' : 'text-[#8893a6]'
                          }
                        >
                          {renderNavIcon(item.icon)}
                        </span>
                        <span className="truncate">{item.label}</span>
                      </Link>
                    );
                  })}
                </div>
              </div>
            ) : null
          )}
        </nav>
      </div>

      {/* Pied de barre latérale : raccourcis publics & profil */}
      <div className="space-y-3 border-t border-white/10 p-4">
        {activeMembership ? (
          <div className="grid grid-cols-2 gap-2">
            <Link
              href={`/etablissements/${encodeURIComponent(activeMembership.establishmentSlug)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/12 bg-white/[0.04] px-2.5 py-2 text-[11px] font-medium text-[#dce2ec] transition hover:border-[#dfc084]/45 hover:text-white"
            >
              <ExternalLink className="h-3 w-3 text-[#dfc084]" />
              <span className="truncate">{shellLabels.viewPublicSite}</span>
            </Link>
            <Link
              href="/"
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/12 bg-white/[0.04] px-2.5 py-2 text-[11px] font-medium text-[#dce2ec] transition hover:border-[#dfc084]/45 hover:text-white"
            >
              <Globe className="h-3 w-3 text-[#dfc084]" />
              <span className="truncate">{shellLabels.backToSite}</span>
            </Link>
          </div>
        ) : (
          <Link
            href="/"
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-white/12 bg-white/[0.04] px-3 py-2 text-xs font-medium text-[#dce2ec] transition hover:text-white"
          >
            <Globe className="h-3.5 w-3.5 text-[#dfc084]" />
            {shellLabels.backToSite}
          </Link>
        )}

        <div className="flex items-center justify-between gap-2 rounded-2xl border border-white/10 bg-white/[0.04] p-3">
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold text-white">
              {user.fullName}
            </p>
            <p className="truncate text-[11px] text-[#9ca7b8]">
              {activeMembership
                ? roleLabels[activeMembership.role]
                : user.email}
            </p>
          </div>
          <LogoutButton labels={navLabels} variant="dark" />
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#f7f3ec] text-[#12161f]">
      {/* Sidebar fixe Desktop */}
      <aside className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-40 lg:flex lg:w-72 lg:flex-col">
        {sidebarContent}
      </aside>

      {/* Tiroir Mobile */}
      {mobileOpen ? (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            aria-hidden="true"
            onClick={() => setMobileOpen(false)}
            className="fixed inset-0 bg-black/65 backdrop-blur-xs"
          />
          <div className="relative z-10 flex w-72 max-w-[85vw] flex-col">
            {sidebarContent}
          </div>
        </div>
      ) : null}

      {/* Colonne principale du Cockpit */}
      <div className="flex min-h-screen flex-col lg:pl-72">
        {/* Barre de commande supérieure collante */}
        <header className="sticky top-0 z-30 border-b border-[#e5dccb] bg-[#f7f3ec]/90 backdrop-blur-xl">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-3.5 sm:px-8">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                aria-label={shellLabels.openMobileNav}
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[#e5dccb] bg-white text-[#12161f] shadow-2xs lg:hidden"
              >
                <Menu className="h-4 w-4" />
              </button>

              {activeMembership && activeMembership.role !== 'client' ? (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-display text-lg font-bold text-[#12161f] sm:text-xl">
                    {activeMembership.establishmentName}
                  </span>
                  <span className="rounded-full bg-[#12161f] px-2.5 py-0.5 text-[11px] font-semibold text-[#dfc084]">
                    {planTitles[activeMembership.establishmentPlan]}
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                      activeMembership.establishmentStatus === 'active'
                        ? 'bg-[#e6f4ef] text-[#176b54]'
                        : 'bg-[#f5ebd8] text-[#8b6429]'
                    }`}
                  >
                    {
                      workspaceLabels.statusLabels[
                        activeMembership.establishmentStatus
                      ]
                    }
                  </span>
                </div>
              ) : (
                <span className="font-display text-lg font-bold text-[#12161f] sm:text-xl">
                  {shellLabels.clientTopBarTitle}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {activeMembership ? (
                <>
                  <div className="hidden items-center gap-1.5 xl:flex">
                    <Link
                      href={getPublicMenuPath(
                        activeMembership.establishmentSlug
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-xl border border-[#e5dccb] bg-white px-3 py-1.5 text-xs font-medium text-[#12161f] transition hover:border-[#b88a44]"
                    >
                      <ExternalLink className="h-3 w-3 text-[#8b6429]" />
                      {shellLabels.viewPublicMenu}
                    </Link>
                    <Link
                      href={getPublicBookingPath(
                        activeMembership.establishmentSlug
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-xl border border-[#e5dccb] bg-white px-3 py-1.5 text-xs font-medium text-[#12161f] transition hover:border-[#b88a44]"
                    >
                      <ExternalLink className="h-3 w-3 text-[#8b6429]" />
                      {shellLabels.viewPublicBooking}
                    </Link>
                  </div>

                  <EstablishmentSwitcher
                    memberships={memberships}
                    activeEstablishmentId={activeMembership.establishmentId}
                    canCreateEstablishment={canCreateEstablishment}
                    labels={workspaceLabels}
                    roleLabels={roleLabels}
                    establishmentTypeLabels={establishmentTypeLabels}
                  />
                </>
              ) : null}
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-5 py-8 sm:px-8">
          {children}
        </main>
      </div>
    </div>
  );
}
