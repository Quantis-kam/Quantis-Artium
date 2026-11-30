import { redirect } from 'next/navigation';
import { AuthShowcasePanel } from '@/components/auth/AuthShowcasePanel';
import { RegisterForm } from '@/components/auth/RegisterForm';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteHeader } from '@/components/SiteHeader';
import { getDictionary } from '@/i18n';
import { getServerSession } from '@/lib/auth/session';

export const dynamic = 'force-dynamic';

export default async function InscriptionPage() {
  const session = await getServerSession();
  if (session) {
    redirect('/espace');
  }

  const dict = getDictionary('fr');

  return (
    <div className="min-h-screen bg-[#faf7f2]">
      <SiteHeader session={null} />
      <main className="mx-auto grid max-w-6xl items-start gap-8 px-6 py-12 lg:grid-cols-12">
        <div className="lg:sticky lg:top-24 lg:col-span-5">
          <AuthShowcasePanel labels={dict.authShowcase} />
        </div>
        <div className="flex justify-center lg:col-span-7">
          <RegisterForm
            labels={dict.auth.register}
            establishmentTypes={{
              typeHotel: dict.establishmentsSection.typeHotel,
              typeRestaurant: dict.establishmentsSection.typeRestaurant,
              typeHotelRestaurant: dict.establishmentsSection.typeHotelRestaurant,
            }}
          />
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
