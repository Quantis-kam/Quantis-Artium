import { Box, Layers, ShieldCheck } from 'lucide-react';
import type { Dictionary } from '@/i18n';

interface AuthShowcasePanelProps {
  labels: Dictionary['authShowcase'];
}

export function AuthShowcasePanel({ labels }: AuthShowcasePanelProps) {
  return (
    <aside className="qa-hero-surface flex flex-col justify-between gap-8 rounded-3xl border border-[#d9b26f]/25 p-8 text-white shadow-lg">
      <div className="space-y-4">
        <span className="inline-flex items-center gap-2 rounded-full border border-[#d9b26f]/35 bg-white/5 px-3 py-1 text-xs font-medium text-[#d9b26f]">
          {labels.badge}
        </span>
        <h2 className="font-display text-3xl font-bold leading-tight tracking-tight text-white">
          {labels.title}
        </h2>
        <p className="text-sm leading-relaxed text-[#cfd5df]">
          {labels.subtitle}
        </p>
      </div>

      <div className="space-y-4 border-t border-white/10 pt-6">
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/10 text-[#d9b26f]">
            <Box className="h-4 w-4" />
          </div>
          <div>
            <p className="text-sm font-semibold text-white">
              {labels.point1Title}
            </p>
            <p className="text-xs leading-relaxed text-[#b7bec9]">
              {labels.point1Desc}
            </p>
          </div>
        </div>

        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/10 text-[#d9b26f]">
            <Layers className="h-4 w-4" />
          </div>
          <div>
            <p className="text-sm font-semibold text-white">
              {labels.point2Title}
            </p>
            <p className="text-xs leading-relaxed text-[#b7bec9]">
              {labels.point2Desc}
            </p>
          </div>
        </div>

        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/10 text-[#d9b26f]">
            <ShieldCheck className="h-4 w-4" />
          </div>
          <div>
            <p className="text-sm font-semibold text-white">
              {labels.point3Title}
            </p>
            <p className="text-xs leading-relaxed text-[#b7bec9]">
              {labels.point3Desc}
            </p>
          </div>
        </div>
      </div>
    </aside>
  );
}

