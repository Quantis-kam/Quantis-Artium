import { ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import { getDictionary } from '@/i18n';
import { BrandMark } from './BrandMark';

export function SiteFooter() {
  const dict = getDictionary('fr');

  return (
    <footer className="mt-16 border-t border-[#e5dccb] bg-[#14181f] text-[#e7dfd1]">
      <div className="mx-auto max-w-6xl px-6 py-12">
        <div className="grid gap-10 md:grid-cols-4">
          <div className="space-y-3 md:col-span-2">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/5 ring-1 ring-[#d9b26f]/30">
                <BrandMark size={22} />
              </div>
              <div>
                <p className="font-display text-lg font-bold text-white">
                  {dict.brand.name}
                </p>
                <p className="text-xs text-[#d9b26f]">{dict.brand.signature}</p>
              </div>
            </div>
            <p className="max-w-md text-sm leading-relaxed text-[#b7bec9]">
              {dict.footer.description}
            </p>
            <div className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-[#d7d1c7]">
              <ShieldCheck className="h-3.5 w-3.5 text-[#d9b26f]" />
              {dict.footer.securityNote}
            </div>
          </div>

          <div className="space-y-3">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#d9b26f]">
              {dict.footer.colDiscoverTitle}
            </p>
            <ul className="space-y-2 text-sm text-[#c7cdd6]">
              <li>
                <Link href="/" className="transition hover:text-white">
                  {dict.footer.colDiscoverHome}
                </Link>
              </li>
              <li>
                <Link
                  href="/etablissements"
                  className="transition hover:text-white"
                >
                  {dict.footer.colDiscoverDirectory}
                </Link>
              </li>
              <li>
                <Link
                  href="/demande-capture"
                  className="transition hover:text-white"
                >
                  {dict.footer.colDiscoverCapture}
                </Link>
              </li>
              <li>
                <Link
                  href="/credits-photos"
                  className="transition hover:text-white"
                >
                  {dict.footer.colDiscoverCredits}
                </Link>
              </li>
            </ul>
          </div>

          <div className="space-y-3">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#d9b26f]">
              {dict.footer.colPartnersTitle}
            </p>
            <ul className="space-y-2 text-sm text-[#c7cdd6]">
              <li>
                <Link
                  href="/inscription"
                  className="transition hover:text-white"
                >
                  {dict.footer.colPartnersRegister}
                </Link>
              </li>
              <li>
                <Link href="/connexion" className="transition hover:text-white">
                  {dict.footer.colPartnersLogin}
                </Link>
              </li>
              <li>
                <Link href="/espace" className="transition hover:text-white">
                  {dict.footer.colPartnersWorkspace}
                </Link>
              </li>
            </ul>
          </div>
        </div>
      </div>
    </footer>
  );
}

