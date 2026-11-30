import type { Metadata } from 'next';
import { Compass } from 'lucide-react';
import { PublicDirectoryClient } from '@/components/directory/PublicDirectoryClient';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteHeader } from '@/components/SiteHeader';
import { searchPublicEstablishments } from '@/db/repositories/directory';
import { getFoundationSnapshot } from '@/db/repositories/foundation';
import { getDictionary } from '@/i18n';
import { getServerSession } from '@/lib/auth/session';
import {
  parseSafeDirectoryQuery,
  toInitialFilterState,
} from '@/lib/directory/schemas';

export const dynamic = 'force-dynamic';

export function generateMetadata(): Metadata {
  const dict = getDictionary('fr');
  return {
    title: `${dict.directory.directoryPageTitle} | ${dict.brand.name}`,
    description: dict.directory.directoryPageSubtitle,
  };
}

export default async function EstablishmentsDirectoryPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const dict = getDictionary('fr');
  const resolvedSearchParams = await searchParams;
  const parsedQuery = parseSafeDirectoryQuery(resolvedSearchParams);

  const [snapshot, directoryResult, session] = await Promise.all([
    getFoundationSnapshot(),
    searchPublicEstablishments(parsedQuery).catch(() => ({
      establishments: [],
      availableCities: [],
      totalActiveCount: 0,
    })),
    getServerSession().catch(() => null),
  ]);

  return (
    <div className="min-h-screen bg-[#f7f3ec] text-[#12161f]">
      <SiteHeader session={session} dbHealthy={snapshot.dbHealthy} />

      <section className="qa-obsidian-stage border-b border-[#dfc084]/20 text-white">
        <div className="mx-auto max-w-6xl space-y-3 px-6 py-12">
          <div className="inline-flex items-center gap-2 rounded-full border border-[#dfc084]/35 bg-[#dfc084]/10 px-3.5 py-1 text-xs font-medium text-[#ead098]">
            <Compass className="h-3.5 w-3.5" />
            {dict.directory.heroBadge}
          </div>
          <h1 className="font-display text-4xl font-bold tracking-tight sm:text-5xl">
            {dict.directory.directoryPageTitle}
          </h1>
          <p className="max-w-2xl text-sm leading-relaxed text-[#c4cddb] sm:text-base">
            {dict.directory.directoryPageSubtitle}
          </p>
        </div>
      </section>

      <main className="qa-ivory-glow mx-auto max-w-6xl space-y-8 px-6 py-10">
        <PublicDirectoryClient
          initialEstablishments={directoryResult.establishments}
          availableCities={directoryResult.availableCities}
          totalActiveCount={directoryResult.totalActiveCount}
          initialFilters={toInitialFilterState(parsedQuery)}
          labels={dict.directory}
          syncUrlBasePath="/etablissements"
        />
      </main>

      <SiteFooter />
    </div>
  );
}
