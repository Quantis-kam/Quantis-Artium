'use client';

import {
  CalendarDays,
  Camera,
  ChevronDown,
  Compass,
  LayoutDashboard,
  Menu,
  Store,
  User,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import type { Dictionary } from '@/i18n';
import { BrandMark } from './BrandMark';
import { LogoutButton } from './LogoutButton';

interface SiteHeaderClientProps {
  brandName: string;
  brandSignature: string;
  navLabels: Dictionary['nav'];
  dbUnavailableLabel: string;
  dbHealthy?: boolean;
  userSummary: {
    fullName: string;
    roleLabel: string | null;
    isClientOnly?: boolean;
  } | null;
}

function initials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? '') : '')).toUpperCase();
}

export function SiteHeaderClient({
  brandName,
  brandSignature,
  navLabels,
  dbUnavailableLabel,
  dbHealthy,
  userSummary,
}: SiteHeaderClientProps) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const accountRef = useRef<HTMLDivElement>(null);

  // Fermer les menus quand on change de page
  useEffect(() => {
    setMobileOpen(false);
    setAccountOpen(false);
  }, [pathname]);

  // Fermer le menu du compte au clic extérieur ou avec Échap
  useEffect(() => {
    if (!accountOpen) {
      return;
    }
    const onPointer = (e: PointerEvent) => {
      if (!accountRef.current?.contains(e.target as Node)) {
        setAccountOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setAccountOpen(false);
      }
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [accountOpen]);

  const links = [
    { href: '/', label: navLabels.homeLink, Icon: Compass, active: pathname === '/' },
    { href: '/etablissements', label: navLabels.directoryLink, Icon: Store, active: pathname.startsWith('/etablissements') },
    { href: '/demande-capture', label: navLabels.captureLink, Icon: Camera, active: pathname.startsWith('/demande-capture') },
  ];

  const isClient = Boolean(userSummary?.isClientOnly);
  const spaceLabel = isClient ? navLabels.clientSpaceLink : navLabels.workspaceLink;
  const accountLinks = isClient
    ? [
        { href: '/espace', label: navLabels.clientSpaceLink, Icon: LayoutDashboard },
        { href: '/espace#mes-commandes', label: navLabels.clientOrdersLink, Icon: UtensilsCrossed },
        { href: '/espace#mes-reservations', label: navLabels.clientReservationsLink, Icon: CalendarDays },
        { href: '/espace#mes-coordonnees', label: navLabels.clientProfileLink, Icon: User },
      ]
    : [{ href: '/espace', label: navLabels.workspaceLink, Icon: LayoutDashboard }];

  return (
    <header className="sticky top-0 z-50 border-b border-white/10 bg-[#0b0e14]/90 text-white backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-5 sm:px-6">
        {/* Marque */}
        <Link href="/" className="group flex shrink-0 items-center gap-2.5" title={brandSignature}>
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-b from-[#1a2231] to-[#0e121a] ring-1 ring-[#dfc084]/40 transition group-hover:ring-[#dfc084]">
            <BrandMark size={20} />
          </span>
          <span className="font-display text-xl font-bold whitespace-nowrap">{brandName}</span>
        </Link>

        {/* Navigation desktop */}
        <nav className="hidden items-center gap-1 md:flex">
          {links.map(({ href, label, Icon, active }) => (
            <Link
              key={href}
              href={href}
              aria-current={active ? 'page' : undefined}
              className={`relative inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-sm whitespace-nowrap transition ${
                active ? 'font-semibold text-[#f0d9a2]' : 'text-[#c9d1dd] hover:bg-white/5 hover:text-white'
              }`}
            >
              <Icon className="h-4 w-4" />
              {label}
              {active ? <span className="absolute inset-x-3.5 -bottom-[13px] h-0.5 rounded-full bg-[#dfc084]" /> : null}
            </Link>
          ))}
        </nav>

        {/* Compte desktop */}
        <div className="hidden shrink-0 items-center gap-2 md:flex">
          {dbHealthy === false ? (
            <span className="rounded-full bg-red-500/20 px-3 py-1 text-xs font-medium whitespace-nowrap text-red-200 ring-1 ring-red-400/30">
              {dbUnavailableLabel}
            </span>
          ) : null}

          {userSummary ? (
            <>
              <Link
                href="/espace"
                className="qa-gold-btn hidden items-center gap-1.5 rounded-full px-4 py-2 text-sm font-semibold whitespace-nowrap lg:inline-flex"
              >
                <LayoutDashboard className="h-4 w-4" />
                {spaceLabel}
              </Link>
              <div ref={accountRef} className="relative">
                <button
                  type="button"
                  onClick={() => setAccountOpen((v) => !v)}
                  aria-expanded={accountOpen}
                  aria-haspopup="menu"
                  aria-label={navLabels.accountMenuLabel}
                  className="flex items-center gap-1 rounded-full p-1 pr-2 ring-1 ring-white/15 transition hover:bg-white/5 hover:ring-[#dfc084]/50"
                >
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-[#f0d9a2] to-[#b88a44] text-xs font-bold text-[#14181f]">
                    {initials(userSummary.fullName)}
                  </span>
                  <ChevronDown className={`h-4 w-4 text-[#c9d1dd] transition ${accountOpen ? 'rotate-180' : ''}`} />
                </button>
                {accountOpen ? (
                  <div role="menu" className="absolute top-full right-0 mt-2 w-64 overflow-hidden rounded-2xl bg-[#14181f] shadow-2xl ring-1 ring-white/10">
                    <div className="border-b border-white/10 px-4 py-3">
                      <p className="truncate text-sm font-semibold">{userSummary.fullName}</p>
                      {userSummary.roleLabel ? <p className="text-xs text-[#9aa3b2]">{userSummary.roleLabel}</p> : null}
                    </div>
                    <div className="p-1.5">
                      {accountLinks.map(({ href, label, Icon }) => (
                        <Link
                          key={href}
                          href={href}
                          role="menuitem"
                          onClick={() => setAccountOpen(false)}
                          className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-[#d5dce6] hover:bg-white/5 hover:text-white"
                        >
                          <Icon className="h-4 w-4 text-[#dfc084]" />
                          {label}
                        </Link>
                      ))}
                    </div>
                    <div className="border-t border-white/10 p-2">
                      <LogoutButton labels={navLabels} />
                    </div>
                  </div>
                ) : null}
              </div>
            </>
          ) : (
            <>
              <Link href="/connexion" className="rounded-full px-4 py-2 text-sm font-medium whitespace-nowrap text-white transition hover:bg-white/5">
                {navLabels.loginLink}
              </Link>
              <Link href="/inscription" className="qa-gold-btn rounded-full px-4 py-2 text-sm font-semibold whitespace-nowrap">
                {navLabels.registerLink}
              </Link>
            </>
          )}
        </div>

        {/* Bouton menu mobile */}
        <button
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          aria-expanded={mobileOpen}
          aria-label={mobileOpen ? navLabels.closeMenuLabel : navLabels.openMenuLabel}
          className="inline-flex h-10 w-10 items-center justify-center rounded-xl ring-1 ring-white/15 md:hidden"
        >
          {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {/* Menu mobile */}
      {mobileOpen ? (
        <div className="max-h-[calc(100dvh-4rem)] overflow-y-auto border-t border-white/10 bg-[#0e121a] px-5 pt-3 pb-5 md:hidden">
          {userSummary ? (
            <div className="mb-3 flex items-center gap-3 rounded-2xl bg-white/5 p-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#f0d9a2] to-[#b88a44] text-sm font-bold text-[#14181f]">
                {initials(userSummary.fullName)}
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold">{userSummary.fullName}</p>
                {userSummary.roleLabel ? <p className="text-xs text-[#9aa3b2]">{userSummary.roleLabel}</p> : null}
              </div>
            </div>
          ) : null}
          <nav className="flex flex-col gap-0.5">
            {[...links, ...(userSummary ? accountLinks.map((l) => ({ ...l, active: false })) : [])].map(({ href, label, Icon, active }) => (
              <Link
                key={href}
                href={href}
                onClick={() => setMobileOpen(false)}
                className={`flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-medium ${
                  active ? 'bg-[#dfc084]/10 text-[#f0d9a2]' : 'text-white hover:bg-white/5'
                }`}
              >
                <Icon className="h-4 w-4 text-[#dfc084]" />
                {label}
              </Link>
            ))}
          </nav>
          <div className="mt-3 flex gap-2 border-t border-white/10 pt-4">
            {userSummary ? (
              <LogoutButton labels={navLabels} />
            ) : (
              <>
                <Link href="/connexion" onClick={() => setMobileOpen(false)} className="flex-1 rounded-full px-4 py-2.5 text-center text-sm font-medium ring-1 ring-white/15">
                  {navLabels.loginLink}
                </Link>
                <Link href="/inscription" onClick={() => setMobileOpen(false)} className="qa-gold-btn flex-1 rounded-full px-4 py-2.5 text-center text-sm font-semibold">
                  {navLabels.registerLink}
                </Link>
              </>
            )}
          </div>
        </div>
      ) : null}
    </header>
  );
}
