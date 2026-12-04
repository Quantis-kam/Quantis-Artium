'use client';

import { Camera, Loader2, Trash2 } from 'lucide-react';
import { useRef, useState } from 'react';
import type { Dictionary } from '@/i18n';
import { DishVisual } from './DishVisual';
import type { SerializedMenuItem } from './MenuManager';

type Labels = Dictionary['menuWorkspace'];

/** Vignette de photo d'un plat, avec envoi / remplacement / retrait. */
export function DishPhotoEditor({
  establishmentId,
  item,
  canWrite,
  labels,
  onUpdated,
  onError,
}: {
  establishmentId: string;
  item: SerializedMenuItem;
  canWrite: boolean;
  labels: Labels;
  onUpdated: (item: SerializedMenuItem) => void;
  onError: (message: string) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const endpoint = `/api/establishments/${establishmentId}/menu/items/${item.id}/image`;

  async function send(method: 'POST' | 'DELETE', file?: File) {
    setBusy(true);
    try {
      let body: FormData | undefined;
      if (file) {
        body = new FormData();
        body.append('file', file);
      }
      const res = await fetch(endpoint, { method, body });
      const data = (await res.json().catch(() => ({}))) as {
        item?: SerializedMenuItem & { createdAt: string; updatedAt: string };
        error?: { message?: string };
      };
      if (!res.ok || !data.item) {
        onError(data.error?.message ?? labels.genericError);
        return;
      }
      onUpdated({ ...item, imageKey: data.item.imageKey, imageUrl: data.item.imageUrl });
    } catch {
      onError(labels.genericError);
    } finally {
      setBusy(false);
      if (inputRef.current) {
        inputRef.current.value = '';
      }
    }
  }

  return (
    <div className="group relative h-24 w-32 shrink-0 overflow-hidden rounded-xl bg-[#14181f]">
      <DishVisual name={item.name} imageUrl={item.imageUrl} className="h-full w-full" sizes="128px" />
      {canWrite ? (
        <>
          <input
            ref={inputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/avif,image/heic,image/heif"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) {
                void send('POST', file);
              }
            }}
          />
          <div
            className={`absolute inset-0 flex items-center justify-center gap-1.5 bg-black/55 transition ${
              busy ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 focus-within:opacity-100'
            }`}
          >
            {busy ? (
              <Loader2 className="h-5 w-5 animate-spin text-white" aria-label={labels.photoUploading} />
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => inputRef.current?.click()}
                  className="inline-flex items-center gap-1 rounded-lg bg-white/95 px-2 py-1 text-[11px] font-semibold text-[#14181f]"
                >
                  <Camera className="h-3.5 w-3.5" />
                  {item.imageUrl ? labels.photoChange : labels.photoAdd}
                </button>
                {item.imageUrl ? (
                  <button
                    type="button"
                    onClick={() => void send('DELETE')}
                    aria-label={labels.photoRemove}
                    title={labels.photoRemove}
                    className="rounded-lg bg-white/95 p-1 text-red-600"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                ) : null}
              </>
            )}
          </div>
          {!item.imageUrl && !busy ? (
            <span className="pointer-events-none absolute right-1 bottom-1 rounded-md bg-black/60 px-1.5 py-0.5 text-[10px] font-medium text-white group-hover:hidden">
              {labels.photoAdd}
            </span>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
