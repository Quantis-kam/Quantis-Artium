'use client';

import { Camera, Compass, LayoutDashboard, Menu, Store, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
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

  const isHome = pathname === '/';
  const isDirectory = pathname.startsWith('/etablissements');
  const isCapture = pathname.startsWith('/demande-capture');

  return (
    <header className="sticky top-0 z-50 border-b border-[#dfc084]/20 bg-[#0b0e14]/90 text-white backdrop-blur-xl">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-3.5 sm:px-6">
        <Link href="/" className="group flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-b from-[#1a2231] to-[#0e121a] shadow-inner ring-1 ring-[#dfc084]/40 transition group-hover:ring-[#dfc084]">
            <BrandMark size={22} />
          </div>
          <div>
            <p className="font-display text-xl font-bold tracking-wide text-white">
              {brandName}
            </p>
            <p className="hidden text-[11px] tracking-wide text-[#b5becd] lg:block">
              {brandSignature}
            </p>
          </div>
        </Link>

        {/* Navigation centrale desktop */}
        <nav className="hidden items-center gap-1 rounded-full border border-white/10 bg-white/[0.04] p-1 md:flex">
          <Link
            href="/"
            className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-medium transition ${
              isHome
                ? 'bg-[#dfc084] font-semibold text-[#0b0e14] shadow-sm'
                : 'text-[#d5dce6] hover:bg-white/10 hover:text-white'
            }`}
          >
            <Compass className="h-3.5 w-3.5" />
            {navLabels.homeLink}
          </Link>
          <Link
            href="/etablissements"
            className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-medium transition ${
              isDirectory
                ? 'bg-[#dfc084] font-semibold text-[#0b0e14] shadow-sm'
                : 'text-[#d5dce6] hover:bg-white/10 hover:text-white'
            }`}
          >
            <Store className="h-3.5 w-3.5" />
            {navLabels.directoryLink}
          </Link>
          <Link
            href="/demande-capture"
            className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-medium transition ${
              isCapture
                ? 'bg-[#dfc084] font-semibold text-[#0b0e14] shadow-sm'
                : 'text-[#d5dce6] hover:bg-white/10 hover:text-white'
            }`}
          >
            <Camera className="h-3.5 w-3.5" />
            {navLabels.captureLink}
          </Link>
        </nav>

        {/* Actions compte desktop */}
        <div className="hidden items-center gap-2.5 md:flex">
          {dbHealthy === false ? (
            <span className="rounded-full bg-red-500/20 px-3 py-1 text-xs font-medium text-red-200 ring-1 ring-red-400/30">
              {dbUnavailableLabel}
            </span>
          ) : null}

          {userSummary ? (
            <>
              <span className="hidden rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-[#cfd6e2] xl:inline-flex">
                {userSummary.fullName}
                {userSummary.roleLabel ? ` · ${userSummary.roleLabel}` : ''}
              </span>
              <Link
                href="/espace"
                className="qa-gold-btn inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold"
              >
                <LayoutDashboard className="h-3.5 w-3.5" />
                {userSummary.isClientOnly
                  ? navLabels.clientTrackingLink
                  : navLabels.workspaceLink}
              </Link>
              <LogoutButton labels={navLabels} />
            </>
          ) : (
            <>
              <Link
                href="/connexion"
                className="rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-medium text-white transition hover:border-[#dfc084]/50 hover:bg-white/10"
              >
                {navLabels.loginLink}
              </Link>
              <Link
                href="/inscription"
                className="qa-gold-btn rounded-xl px-4 py-2 text-xs font-semibold"
              >
                {navLabels.registerLink}
              </Link>
            </>
          )}
        </div>

        {/* Bouton tiroir mobile */}
        <button
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          aria-expanded={mobileOpen}
          className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-white/15 bg-white/5 text-white md:hidden"
        >
          {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {/* Menu mobile déroulant */}
      {mobileOpen ? (
        <div className="space-y-3 border-t border-white/10 bg-[#0e121a] px-5 py-4 md:hidden">
          <div className="flex flex-col gap-1.5">
            <Link
              href="/"
              onClick={() => setMobileOpen(false)}
              className="flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-medium text-white hover:bg-white/10"
            >
              <Compass className="h-4 w-4 text-[#dfc084]" />
              {navLabels.homeLink}
            </Link>
            <Link
              href="/etablissements"
              onClick={() => setMobileOpen(false)}
              className="flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-medium text-white hover:bg-white/10"
            >
              <Store className="h-4 w-4 text-[#dfc084]" />
              {navLabels.directoryLink}
            </Link>
            <Link
              href="/demande-capture"
              onClick={() => setMobileOpen(false)}
              className="flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-medium text-white hover:bg-white/10"
            >
              <Camera className="h-4 w-4 text-[#dfc084]" />
              {navLabels.captureLink}
            </Link>
          </div>

          <div className="flex flex-wrap items-center gap-2 border-t border-white/10 pt-3">
            {userSummary ? (
              <>
                <Link
                  href="/espace"
                  onClick={() => setMobileOpen(false)}
                  className="qa-gold-btn inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-semibold"
                >
                  <LayoutDashboard className="h-3.5 w-3.5" />
                  {userSummary.isClientOnly
                    ? navLabels.clientTrackingLink
                    : navLabels.workspaceLink}
                </Link>
                <LogoutButton labels={navLabels} />
              </>
            ) : (
              <>
                <Link
                  href="/connexion"
                  onClick={() => setMobileOpen(false)}
                  className="flex-1 rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-center text-xs font-medium text-white"
                >
                  {navLabels.loginLink}
                </Link>
                <Link
                  href="/inscription"
                  onClick={() => setMobileOpen(false)}
                  className="qa-gold-btn flex-1 rounded-xl px-4 py-2.5 text-center text-xs font-semibold"
                >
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

