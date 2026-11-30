import { WifiOff } from 'lucide-react';
import Link from 'next/link';
import { OfflineRetryButton } from '@/components/pwa/OfflineRetryButton';
import { getDictionary } from '@/i18n';

export default function OfflinePage() {
  const dict = getDictionary('fr');

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#faf7f2] px-6 py-12 text-[#14181f]">
      <section className="w-full max-w-md space-y-5 rounded-3xl border border-[#e7dfd1] bg-white p-8 text-center shadow-sm">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#14181f] text-[#d9b26f]">
          <WifiOff className="h-5 w-5" />
        </div>
        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#8b6429]">
            {dict.brand.name}
          </p>
          <h1 className="text-xl font-semibold text-[#14181f]">
            {dict.pwa.offlineTitle}
          </h1>
          <p className="text-sm leading-relaxed text-[#5a6270]">
            {dict.pwa.offlineBody}
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <OfflineRetryButton label={dict.pwa.retryButton} />
          <Link
            href="/"
            className="rounded-xl border border-[#ddd3c2] bg-white px-4 py-2 text-xs font-medium text-[#14181f] transition hover:bg-[#faf7f2]"
          >
            {dict.pwa.homeButton}
          </Link>
        </div>
      </section>
    </main>
  );
}

