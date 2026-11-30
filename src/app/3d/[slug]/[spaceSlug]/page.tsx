import type { Metadata } from 'next';
import {
  ArrowLeft,
  Box,
  CalendarCheck2,
  MapPin,
  UtensilsCrossed,
} from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteHeader } from '@/components/SiteHeader';
import { PublicSpace3DViewer } from '@/components/spatial/PublicSpace3DViewer';
import {
  getPublicImmersiveSpaceBySlug,
  listPublicImmersiveSpacesByEstablishmentSlug,
} from '@/db/repositories/spatial';
import { getDictionary } from '@/i18n';
import { getServerSession } from '@/lib/auth/session';
import { getPublicBookingPath, getPublicMenuPath } from '@/lib/qr';
import { serializeImmersiveSpaceDetail } from '@/lib/spatial/serialize';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string; spaceSlug: string }>;
}): Promise<Metadata> {
  const dict = getDictionary('fr');
  const { slug, spaceSlug } = await params;
  const detail = await getPublicImmersiveSpaceBySlug(slug, spaceSlug);

  if (!detail) {
    return { title: dict.brand.signature };
  }

  return {
    title: `${detail.space.title} — ${detail.establishment.name} | ${dict.brand.name}`,
    description: detail.space.description ?? dict.brand.signature,
  };
}

export default async function PublicEstablishment3DPage({
  params,
}: {
  params: Promise<{ slug: string; spaceSlug: string }>;
}) {
  const { slug, spaceSlug } = await params;
  const [catalog, detail, session] = await Promise.all([
    listPublicImmersiveSpacesByEstablishmentSlug(slug),
    getPublicImmersiveSpaceBySlug(slug, spaceSlug),
    getServerSession(),
  ]);

  if (!catalog || !detail) {
    notFound();
  }

  const dict = getDictionary('fr');
  const serializedSpaces = catalog.spaces.map(serializeImmersiveSpaceDetail);

  return (
    <div className="min-h-screen bg-[#f7f3ec] text-[#12161f]">
      <SiteHeader session={session} />

      <section className="qa-obsidian-stage border-b border-[#dfc084]/20 text-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-end justify-between gap-6 px-6 py-8">
          <div>
            <div className="flex flex-wrap items-center gap-3 text-xs font-medium text-[#dfc084]">
              <Link
                href={`/etablissements/${encodeURIComponent(catalog.establishment.slug)}`}
                className="inline-flex items-center gap-1 hover:underline"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                {dict.public3dPage.backToProfile}
              </Link>
              <span className="text-white/25">/</span>
              <Link href="/etablissements" className="hover:underline">
                {dict.public3dPage.backToDirectory}
              </Link>
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-2.5">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#dfc084]/35 bg-[#dfc084]/15 px-3 py-1 text-xs font-semibold text-[#ead098]">
                <Box className="h-3.5 w-3.5" />
                {dict.public3dPage.badge}
              </span>
              <span className="inline-flex items-center gap-1 text-xs text-[#c6cfdc]">
                <MapPin className="h-3.5 w-3.5 text-[#dfc084]" />
                {catalog.establishment.city}
              </span>
            </div>

            <h1 className="font-display mt-2 text-3xl font-bold tracking-tight text-white sm:text-4xl">
              {detail.space.title} · {catalog.establishment.name}
            </h1>
            {detail.space.description ? (
              <p className="mt-1.5 max-w-3xl text-sm text-[#c6cfdc]">
                {detail.space.description}
              </p>
            ) : null}
          </div>

          <div className="flex flex-wrap gap-2.5">
            <Link
              href={getPublicMenuPath(catalog.establishment.slug)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/8 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-white/15"
            >
              <UtensilsCrossed className="h-3.5 w-3.5 text-[#dfc084]" />
              {dict.public3dPage.openMenu}
            </Link>

            <Link
              href={getPublicBookingPath(catalog.establishment.slug)}
              className="qa-gold-btn inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-semibold"
            >
              <CalendarCheck2 className="h-3.5 w-3.5" />
              {dict.public3dPage.bookTableRoom}
            </Link>
          </div>
        </div>
      </section>

      <main className="mx-auto max-w-6xl space-y-6 px-6 py-8">
        <PublicSpace3DViewer
          establishmentSlug={catalog.establishment.slug}
          spaces={serializedSpaces}
          initialSpaceSlug={detail.space.slug}
          labels={dict.spatial3d}
          switchLabel={dict.public3dPage.spacesListLabel}
        />
      </main>

      <SiteFooter />
    </div>
  );
}

