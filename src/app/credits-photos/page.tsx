import type { Metadata } from 'next';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteHeader } from '@/components/SiteHeader';
import {
  allShowcasePhotos,
  commonsFilePageUrl,
  LODGE_PANORAMA_CREDITS,
} from '@/db/showcase/burkina-menus';
import { getDictionary } from '@/i18n';
import { getServerSession } from '@/lib/auth/session';

const LICENSE_URLS: Record<string, string> = {
  CC0: 'https://creativecommons.org/publicdomain/zero/1.0/deed.fr',
  'CC BY-SA 4.0': 'https://creativecommons.org/licenses/by-sa/4.0/deed.fr',
};

export function generateMetadata(): Metadata {
  const dict = getDictionary('fr');
  return { title: `${dict.photoCredits.pageTitle} | ${dict.brand.name}` };
}

export default async function PhotoCreditsPage() {
  const dict = getDictionary('fr');
  const labels = dict.photoCredits;
  const session = await getServerSession();
  const photos = allShowcasePhotos();

  return (
    <div className="min-h-screen bg-[#f7f3ec] text-[#12161f]">
      <SiteHeader session={session} />
      <main className="mx-auto max-w-4xl px-5 py-12 sm:px-6">
        <h1 className="font-display text-4xl font-bold">{labels.pageTitle}</h1>
        <p className="mt-4 text-sm leading-relaxed text-[#3d4450]">{labels.intro}</p>
        <p className="mt-2 text-xs text-[#5a6270]">{labels.changesNote}</p>

        <div className="mt-8 overflow-x-auto rounded-3xl border border-[#e7dfd1] bg-white shadow-sm">
          <table className="w-full text-left text-sm">
            <thead className="bg-[#faf7f2] text-xs text-[#5a6270]">
              <tr>
                <th className="px-4 py-3 font-semibold">{labels.columnUsedFor}</th>
                <th className="px-4 py-3 font-semibold">{labels.columnPhoto}</th>
                <th className="px-4 py-3 font-semibold">{labels.columnAuthor}</th>
                <th className="px-4 py-3 font-semibold">{labels.columnLicense}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#efe6d6]">
              {photos.map((photo) => (
                <tr key={photo.usedFor}>
                  <td className="px-4 py-2.5 font-medium">{photo.usedFor}</td>
                  <td className="px-4 py-2.5">
                    <a
                      href={commonsFilePageUrl(photo.commonsFile)}
                      className="text-[#8b6429] underline-offset-2 hover:underline"
                      rel="noopener noreferrer"
                      target="_blank"
                    >
                      {photo.commonsFile}
                    </a>
                  </td>
                  <td className="px-4 py-2.5">{photo.author}</td>
                  <td className="px-4 py-2.5">
                    <a
                      href={LICENSE_URLS[photo.license]}
                      className="text-[#8b6429] underline-offset-2 hover:underline"
                      rel="noopener noreferrer license"
                      target="_blank"
                    >
                      {photo.license}
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <h2 className="mt-10 font-display text-2xl font-bold">{labels.panoramasTitle}</h2>
        <p className="mt-2 text-sm text-[#3d4450]">{labels.panoramasNote}</p>
        <ul className="mt-3 flex flex-wrap gap-2">
          {LODGE_PANORAMA_CREDITS.map((slug) => (
            <li key={slug}>
              <a
                href={`https://polyhaven.com/a/${slug}`}
                className="inline-block rounded-full bg-white px-3 py-1.5 text-xs font-medium text-[#8b6429] ring-1 ring-[#e7dfd1] hover:ring-[#d9b26f]"
                rel="noopener noreferrer"
                target="_blank"
              >
                {slug} · {labels.viewSource}
              </a>
            </li>
          ))}
        </ul>
      </main>
      <SiteFooter />
    </div>
  );
}
