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

function Avatar({ fullName, large = false }: { fullName: string; large?: boolean }) {
  return (
    <span
      className={`flex shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#f0d9a2] to-[#b88a44] font-bold text-[#14181f] ${
        large ? 'h-10 w-10 text-sm' : 'h-8 w-8 text-xs'
      }`}
    >
      {initials(fullName)}
    </span>
  );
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
  const [scrolled, setScrolled] = useState(false);
  const accountRef = useRef<HTMLDivElement>(null);

  // Fermer les menus quand on change de page
  useEffect(() => {
    setMobileOpen(false);
    setAccountOpen(false);
  }, [pathname]);

  // En-tête plus marqué dès que la page défile
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // Menu mobile : bloquer le défilement de la page, fermer avec Échap ou en repassant en grand écran
  useEffect(() => {
    if (!mobileOpen) {
      return;
    }
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileOpen(false);
      }
    };
    const desktop = window.matchMedia('(min-width: 1024px)');
    const onBreakpoint = (e: MediaQueryListEvent) => {
      if (e.matches) {
        setMobileOpen(false);
      }
    };
    document.addEventListener('keydown', onKey);
    desktop.addEventListener('change', onBreakpoint);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', onKey);
      desktop.removeEventListener('change', onBreakpoint);
    };
  }, [mobileOpen]);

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

  const dbBadge =
    dbHealthy === false ? (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-red-500/15 px-3 py-1 text-xs font-medium whitespace-nowrap text-red-200 ring-1 ring-red-400/30">
        <span className="h-1.5 w-1.5 rounded-full bg-red-400" />
        {dbUnavailableLabel}
      </span>
    ) : null;

  return (
    <header
      className={`sticky top-0 z-50 border-b text-white backdrop-blur-xl transition-[background-color,box-shadow,border-color] duration-300 ${
        scrolled || mobileOpen
          ? 'border-white/10 bg-[#0b0e14]/95 shadow-[0_10px_30px_-12px_rgba(0,0,0,0.6)]'
          : 'border-white/[0.06] bg-[#0b0e14]/85'
      }`}
    >
      <div className="mx-auto grid h-16 max-w-6xl grid-cols-[1fr_auto] items-center gap-4 px-5 sm:px-6 lg:grid-cols-[1fr_auto_1fr]">
        {/* Marque */}
        <Link href="/" className="group flex min-w-0 items-center gap-2.5 justify-self-start" title={brandSignature}>
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-b from-[#1a2231] to-[#0e121a] ring-1 ring-[#dfc084]/40 transition group-hover:ring-[#dfc084]">
            <BrandMark size={20} />
          </span>
          <span className="truncate font-display text-xl font-bold">{brandName}</span>
        </Link>

        {/* Navigation grand écran, réellement centrée */}
        <nav className="hidden h-full items-stretch gap-1 lg:flex">
          {links.map(({ href, label, Icon, active }) => (
            <Link
              key={href}
              href={href}
              aria-current={active ? 'page' : undefined}
              className={`group relative flex items-center gap-1.5 px-3 text-sm whitespace-nowrap transition-colors ${
                active ? 'font-semibold text-[#f0d9a2]' : 'text-[#c9d1dd] hover:text-white'
              }`}
            >
              <Icon className={`h-4 w-4 transition-colors ${active ? 'text-[#dfc084]' : 'text-[#8d97a8] group-hover:text-[#dfc084]'}`} />
              {label}
              <span
                aria-hidden="true"
                className={`absolute inset-x-3 -bottom-px h-0.5 rounded-full bg-[#dfc084] transition-transform duration-300 ${
                  active ? 'scale-x-100' : 'scale-x-0 group-hover:scale-x-50'
                }`}
              />
            </Link>
          ))}
        </nav>

        {/* Compte grand écran */}
        <div className="hidden items-center gap-2 justify-self-end lg:flex">
          {dbBadge}

          {userSummary ? (
            <>
              <Link
                href="/espace"
                className="qa-gold-btn hidden items-center gap-1.5 rounded-full px-4 py-2 text-sm font-semibold whitespace-nowrap xl:inline-flex"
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
                  className={`flex items-center gap-1 rounded-full p-1 pr-2 ring-1 transition hover:bg-white/5 ${
                    accountOpen ? 'bg-white/5 ring-[#dfc084]/60' : 'ring-white/15 hover:ring-[#dfc084]/50'
                  }`}
                >
                  <Avatar fullName={userSummary.fullName} />
                  <ChevronDown className={`h-4 w-4 text-[#c9d1dd] transition-transform ${accountOpen ? 'rotate-180' : ''}`} />
                </button>
                <div
                  role="menu"
                  inert={!accountOpen}
                  className={`absolute top-full right-0 mt-3 w-64 origin-top-right overflow-hidden rounded-2xl bg-[#14181f] shadow-2xl ring-1 ring-white/10 transition duration-200 ${
                    accountOpen ? 'visible scale-100 opacity-100' : 'invisible scale-95 opacity-0'
                  }`}
                >
                  <div className="flex items-center gap-3 border-b border-white/10 px-4 py-3">
                    <Avatar fullName={userSummary.fullName} />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold">{userSummary.fullName}</p>
                      {userSummary.roleLabel ? <p className="truncate text-xs text-[#9aa3b2]">{userSummary.roleLabel}</p> : null}
                    </div>
                  </div>
                  <div className="p-1.5">
                    {accountLinks.map(({ href, label, Icon }) => (
                      <Link
                        key={href}
                        href={href}
                        role="menuitem"
                        onClick={() => setAccountOpen(false)}
                        className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-[#d5dce6] transition hover:bg-white/5 hover:text-white"
                      >
                        <Icon className="h-4 w-4 text-[#dfc084]" />
                        {label}
                      </Link>
                    ))}
                  </div>
                  <div className="border-t border-white/10 p-2 [&>button]:w-full [&>button]:justify-center">
                    <LogoutButton labels={navLabels} />
                  </div>
                </div>
              </div>
            </>
          ) : (
            <>
              <Link
                href="/connexion"
                className="rounded-full px-4 py-2 text-sm font-medium whitespace-nowrap text-[#e4e9f0] transition hover:bg-white/5 hover:text-white"
              >
                {navLabels.loginLink}
              </Link>
              <Link href="/inscription" className="qa-gold-btn rounded-full px-4 py-2 text-sm font-semibold whitespace-nowrap">
                {navLabels.registerLink}
              </Link>
            </>
          )}
        </div>

        {/* Bouton menu mobile et tablette */}
        <button
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          aria-expanded={mobileOpen}
          aria-controls="site-mobile-menu"
          aria-label={mobileOpen ? navLabels.closeMenuLabel : navLabels.openMenuLabel}
          className={`inline-flex h-10 w-10 items-center justify-center justify-self-end rounded-xl ring-1 transition lg:hidden ${
            mobileOpen ? 'bg-white/5 ring-[#dfc084]/60' : 'ring-white/15 hover:ring-white/30'
          }`}
        >
          {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {/* Menu mobile et tablette (déroulé animé) */}
      <div
        id="site-mobile-menu"
        inert={!mobileOpen}
        className={`grid transition-[grid-template-rows] duration-300 ease-out lg:hidden ${
          mobileOpen ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'
        }`}
      >
        <div className="overflow-hidden">
          <div className="max-h-[calc(100dvh-4rem)] overflow-y-auto border-t border-white/10 bg-[#0e121a] px-5 pt-4 pb-6 sm:px-6">
            {dbBadge ? <div className="mb-3">{dbBadge}</div> : null}

            {userSummary ? (
              <div className="mb-4 flex items-center gap-3 rounded-2xl bg-white/5 p-3 ring-1 ring-white/10">
                <Avatar fullName={userSummary.fullName} large />
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">{userSummary.fullName}</p>
                  {userSummary.roleLabel ? <p className="truncate text-xs text-[#9aa3b2]">{userSummary.roleLabel}</p> : null}
                </div>
              </div>
            ) : null}

            <nav className="flex flex-col gap-0.5">
              {links.map(({ href, label, Icon, active }) => (
                <Link
                  key={href}
                  href={href}
                  aria-current={active ? 'page' : undefined}
                  onClick={() => setMobileOpen(false)}
                  className={`flex items-center gap-3 rounded-xl px-3 py-3 text-[15px] font-medium transition ${
                    active ? 'bg-[#dfc084]/10 text-[#f0d9a2]' : 'text-white hover:bg-white/5'
                  }`}
                >
                  <Icon className="h-[18px] w-[18px] text-[#dfc084]" />
                  {label}
                </Link>
              ))}
            </nav>

            {userSummary ? (
              <nav aria-label={navLabels.accountMenuLabel} className="mt-3 flex flex-col gap-0.5 border-t border-white/10 pt-3">
                {accountLinks.map(({ href, label, Icon }) => (
                  <Link
                    key={href}
                    href={href}
                    onClick={() => setMobileOpen(false)}
                    className="flex items-center gap-3 rounded-xl px-3 py-3 text-[15px] font-medium text-[#d5dce6] transition hover:bg-white/5 hover:text-white"
                  >
                    <Icon className="h-[18px] w-[18px] text-[#dfc084]" />
                    {label}
                  </Link>
                ))}
              </nav>
            ) : null}

            <div className="mt-4 flex gap-2 border-t border-white/10 pt-4">
              {userSummary ? (
                <div className="flex-1 [&>button]:w-full [&>button]:justify-center [&>button]:py-2.5 [&>button]:text-sm">
                  <LogoutButton labels={navLabels} />
                </div>
              ) : (
                <>
                  <Link
                    href="/connexion"
                    onClick={() => setMobileOpen(false)}
                    className="flex-1 rounded-full px-4 py-2.5 text-center text-sm font-medium ring-1 ring-white/15 transition hover:bg-white/5"
                  >
                    {navLabels.loginLink}
                  </Link>
                  <Link
                    href="/inscription"
                    onClick={() => setMobileOpen(false)}
                    className="qa-gold-btn flex-1 rounded-full px-4 py-2.5 text-center text-sm font-semibold"
                  >
                    {navLabels.registerLink}
                  </Link>
                </>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Voile derrière le menu mobile : un toucher dessus le referme */}
      {mobileOpen ? (
        <div
          aria-hidden="true"
          onClick={() => setMobileOpen(false)}
          className="fixed inset-x-0 top-16 -z-10 h-dvh bg-black/50 lg:hidden"
        />
      ) : null}
    </header>
  );
}
