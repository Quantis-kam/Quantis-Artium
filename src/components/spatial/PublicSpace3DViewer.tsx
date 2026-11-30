'use client';

import { Maximize2 } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import type { Dictionary } from '@/i18n';
import { getPublic3DSpacePath } from '@/lib/qr';
import type { SerializedImmersiveSpaceDetail } from '@/lib/spatial/serialize';
import { Viewer3DCanvas } from './Viewer3DCanvas';

interface PublicSpace3DViewerProps {
  establishmentSlug: string;
  spaces: SerializedImmersiveSpaceDetail[];
  initialSpaceSlug?: string;
  labels: Dictionary['spatial3d'];
  switchLabel: string;
  fullscreenLabel?: string;
  embedded?: boolean;
}

export function PublicSpace3DViewer({
  establishmentSlug,
  spaces,
  initialSpaceSlug,
  labels,
  switchLabel,
  fullscreenLabel,
  embedded = false,
}: PublicSpace3DViewerProps) {
  const [activeSlug, setActiveSlug] = useState<string>(
    initialSpaceSlug ?? spaces[0]?.space.slug ?? ''
  );

  const current =
    spaces.find((item) => item.space.slug === activeSlug) ?? spaces[0];

  if (!current) {
    return null;
  }

  return (
    <div className="space-y-4">
      {spaces.length > 1 || (embedded && fullscreenLabel) ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          {spaces.length > 1 ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-[#5a6270]">
                {switchLabel}
              </span>
              {spaces.map((item) => (
                <button
                  key={item.space.id}
                  type="button"
                  onClick={() => setActiveSlug(item.space.slug)}
                  className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                    item.space.slug === current.space.slug
                      ? 'bg-[#14181f] text-white'
                      : 'border border-[#e7dfd1] bg-[#faf7f2] text-[#14181f] hover:border-[#b88a44]'
                  }`}
                >
                  {item.space.title}
                </button>
              ))}
            </div>
          ) : (
            <div className="text-sm font-semibold text-[#14181f]">
              {current.space.title}
            </div>
          )}

          {embedded && fullscreenLabel ? (
            <Link
              href={getPublic3DSpacePath(establishmentSlug, current.space.slug)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#e7dfd1] bg-[#faf7f2] px-3.5 py-2 text-xs font-medium text-[#14181f] transition hover:border-[#b88a44]"
            >
              <Maximize2 className="h-3.5 w-3.5 text-[#8b6429]" />
              {fullscreenLabel}
            </Link>
          ) : null}
        </div>
      ) : null}

      <Viewer3DCanvas
        space={current.space}
        pins={current.pins}
        labels={labels}
        establishmentSlug={establishmentSlug}
        heightClassName={embedded ? 'h-[430px] sm:h-[500px]' : 'h-[520px] sm:h-[620px]'}
      />
    </div>
  );
}

