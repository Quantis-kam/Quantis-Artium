import { ArrowRight, ExternalLink, QrCode, UtensilsCrossed } from 'lucide-react';
import Link from 'next/link';
import type { Dictionary } from '@/i18n';
import { getPublicMenuPath } from '@/lib/qr';

interface MenuWorkspaceCardProps {
  establishmentSlug: string;
  canReadMenu: boolean;
  labels: Dictionary['menuWorkspace'];
}

export function MenuWorkspaceCard({
  establishmentSlug,
  canReadMenu,
  labels,
}: MenuWorkspaceCardProps) {
  if (!canReadMenu) {
    return (
      <section className="flex h-full items-center rounded-3xl border border-[#e7dfd1] bg-white p-6 text-sm text-[#5a6270] shadow-sm">
        {labels.noPermissionNotice}
      </section>
    );
  }

  const publicMenuPath = getPublicMenuPath(establishmentSlug);
  const qrPreviewUrl = `/api/public/establishments/${encodeURIComponent(
    establishmentSlug
  )}/menu/qr?format=svg`;

  return (
    <section className="flex h-full flex-col justify-between gap-5 rounded-3xl border border-[#e7dfd1] bg-white p-6 shadow-sm transition hover:border-[#d3b683] hover:shadow-md">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#14181f] text-[#d9b26f]">
              <UtensilsCrossed className="h-4 w-4" />
            </div>
            <h2 className="text-base font-semibold text-[#14181f]">
              {labels.cardTitle}
            </h2>
          </div>
          <p className="text-sm leading-relaxed text-[#5a6270]">
            {labels.cardSubtitle}
          </p>
        </div>

        <div className="flex items-center gap-3 rounded-2xl border border-[#e7dfd1] bg-[#faf7f2] p-2.5">
          <div className="rounded-xl border border-[#e7dfd1] bg-white p-1">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={qrPreviewUrl}
              alt={labels.qrCardTitle}
              className="h-14 w-14"
            />
          </div>
          <div className="space-y-0.5 pr-1">
            <p className="flex items-center gap-1 text-[11px] font-semibold text-[#14181f]">
              <QrCode className="h-3.5 w-3.5 text-[#8b6429]" />
              {labels.qrCardTitle}
            </p>
            <a
              href={`${qrPreviewUrl.replace('?format=svg', '')}?format=png&download=1`}
              className="inline-block text-[11px] font-medium text-[#8b6429] underline-offset-2 hover:underline"
            >
              {labels.downloadQrPng}
            </a>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2.5">
        <Link
          href="/espace/menu"
          className="inline-flex items-center gap-2 rounded-xl bg-[#14181f] px-4 py-2 text-xs font-medium text-white transition hover:bg-[#232a36]"
        >
          {labels.openManagerButton}
          <ArrowRight className="h-3.5 w-3.5 text-[#d9b26f]" />
        </Link>
        <Link
          href={publicMenuPath}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 rounded-xl border border-[#e7dfd1] bg-[#faf7f2] px-4 py-2 text-xs font-medium text-[#14181f] transition hover:border-[#b88a44]"
        >
          <ExternalLink className="h-3.5 w-3.5 text-[#8b6429]" />
          {labels.openPublicMenuButton}
        </Link>
      </div>
    </section>
  );
}

