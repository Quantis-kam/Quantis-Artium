import { Camera, Layers, Sparkles } from 'lucide-react';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteHeader } from '@/components/SiteHeader';
import {
  CaptureRequestForm,
  type SerializedCaptureRequestView,
} from '@/components/capture/CaptureRequestForm';
import { listUserCaptureRequests } from '@/db/repositories/capture-requests';
import { getDictionary } from '@/i18n';
import { hasPermission } from '@/lib/auth/permissions';
import { getServerSession } from '@/lib/auth/session';

export const dynamic = 'force-dynamic';

export default async function DemandeCapturePage() {
  const dict = getDictionary('fr');
  const session = await getServerSession();

  const initialHistory: SerializedCaptureRequestView[] = session
    ? (await listUserCaptureRequests(session.user.id)).map((item) => ({
        id: item.id,
        establishmentName: item.establishmentName,
        establishmentType: item.establishmentType,
        city: item.city,
        preferredDate: item.preferredDate,
        status: item.status,
        createdAt: item.createdAt.toISOString(),
      }))
    : [];

  const active = session?.activeMembership;
  const canAttachToActive = Boolean(
    active && hasPermission(active.role, 'capture_requests:create')
  );

  return (
    <div className="min-h-screen bg-[#f7f3ec] text-[#12161f]">
      <SiteHeader session={session} />
      <main className="mx-auto grid max-w-6xl items-start gap-8 px-6 py-12 lg:grid-cols-12">
        {/* Colonne Éditoriale Studio de Capture */}
        <aside className="qa-obsidian-stage space-y-6 rounded-[2rem] border border-[#dfc084]/25 p-8 text-white shadow-xl lg:sticky lg:top-24 lg:col-span-5">
          <span className="inline-flex items-center gap-2 rounded-full border border-[#dfc084]/35 bg-[#dfc084]/10 px-3.5 py-1 text-xs font-medium text-[#ead098]">
            <Camera className="h-3.5 w-3.5" />
            {dict.captureShowcase.eyebrow}
          </span>
          <h2 className="font-display text-3xl font-bold leading-tight text-white">
            {dict.captureShowcase.title}
          </h2>
          <p className="text-sm leading-relaxed text-[#c6cfdc]">
            {dict.captureShowcase.subtitle}
          </p>

          <div className="space-y-4 border-t border-white/10 pt-5">
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/10 text-[#dfc084]">
                <Sparkles className="h-4 w-4" />
              </div>
              <div>
                <p className="text-sm font-semibold text-white">
                  {dict.captureShowcase.step1Title}
                </p>
                <p className="text-xs leading-relaxed text-[#adb6c5]">
                  {dict.captureShowcase.step1Desc}
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/10 text-[#dfc084]">
                <Layers className="h-4 w-4" />
              </div>
              <div>
                <p className="text-sm font-semibold text-white">
                  {dict.captureShowcase.step2Title}
                </p>
                <p className="text-xs leading-relaxed text-[#adb6c5]">
                  {dict.captureShowcase.step2Desc}
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/10 text-[#dfc084]">
                <Camera className="h-4 w-4" />
              </div>
              <div>
                <p className="text-sm font-semibold text-white">
                  {dict.captureShowcase.step3Title}
                </p>
                <p className="text-xs leading-relaxed text-[#adb6c5]">
                  {dict.captureShowcase.step3Desc}
                </p>
              </div>
            </div>
          </div>
        </aside>

        <div className="lg:col-span-7">
          <CaptureRequestForm
            labels={dict.captureRequest}
            establishmentTypes={{
              typeHotel: dict.establishmentsSection.typeHotel,
              typeRestaurant: dict.establishmentsSection.typeRestaurant,
              typeHotelRestaurant:
                dict.establishmentsSection.typeHotelRestaurant,
            }}
            prefill={
              session
                ? {
                    contactName: session.user.fullName,
                    contactEmail: session.user.email,
                    contactPhone: session.user.phone ?? undefined,
                    establishmentName: active?.establishmentName,
                    establishmentType: active?.establishmentType,
                    city: active?.city,
                    canAttachToActive,
                  }
                : undefined
            }
            initialHistory={initialHistory}
          />
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
