import { redirect } from 'next/navigation';
import { AuthShowcasePanel } from '@/components/auth/AuthShowcasePanel';
import { LoginForm } from '@/components/auth/LoginForm';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteHeader } from '@/components/SiteHeader';
import { getDictionary } from '@/i18n';
import { getServerSession } from '@/lib/auth/session';

export const dynamic = 'force-dynamic';

export default async function ConnexionPage() {
  const session = await getServerSession();
  if (session) {
    redirect('/espace');
  }

  const dict = getDictionary('fr');

  return (
    <div className="min-h-screen bg-[#faf7f2]">
      <SiteHeader session={null} />
      <main className="mx-auto grid max-w-6xl items-stretch gap-8 px-6 py-12 lg:grid-cols-12">
        <div className="lg:col-span-6">
          <AuthShowcasePanel labels={dict.authShowcase} />
        </div>
        <div className="flex items-center justify-center lg:col-span-6">
          <LoginForm labels={dict.auth.login} />
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
