'use client';

import { Clock, Sparkles, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { Dictionary } from '@/i18n';
import { formatMoney } from '@/lib/money';
import { DishVisual } from './DishVisual';
import type { SerializedMenuItem } from './MenuManager';

type Labels = Dictionary['publicMenu'];

/**
 * Fiche d'un plat : grande photo, description complète, temps de préparation
 * et ajout au panier avec quantité. Feuille du bas sur mobile, fenêtre sur ordinateur.
 */
export function DishDetailSheet({
  item,
  categoryName,
  inCartQty,
  labels,
  onClose,
  onAdd,
}: {
  item: SerializedMenuItem;
  categoryName: string | null;
  inCartQty: number;
  labels: Labels;
  onClose: () => void;
  onAdd: (quantity: number, source: Element | null) => void;
}) {
  const [qty, setQty] = useState(1);
  const visualRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    document.addEventListener('keydown', onKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [onClose]);

  const soldOut = !item.isAvailable;

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-label={item.name}>
      <button type="button" aria-label={labels.closeSheet} onClick={onClose} className="qa-sheet-backdrop absolute inset-0 bg-black/55 backdrop-blur-sm" />
      <div className="qa-sheet-panel relative flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-t-[28px] bg-white shadow-2xl sm:rounded-[28px]">
        <div ref={visualRef} className="relative aspect-[4/3] w-full shrink-0 bg-[#14181f]">
          <DishVisual name={item.name} imageUrl={item.imageUrl} className={`h-full w-full ${soldOut ? 'grayscale' : ''}`} sizes="512px" priority />
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/70 to-transparent" />
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label={labels.closeSheet}
            className="absolute top-3 right-3 flex h-10 w-10 items-center justify-center rounded-full bg-white/90 text-[#14181f] shadow transition hover:bg-white"
          >
            <X className="h-5 w-5" />
          </button>
          <div className="absolute inset-x-5 bottom-4 text-white">
            {categoryName ? (
              <p className="text-[11px] font-semibold tracking-[0.2em] text-[#f0d9a2] uppercase">{categoryName}</p>
            ) : null}
            <h2 className="font-display text-3xl leading-tight font-bold">{item.name}</h2>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-5 pt-4 pb-2">
          <div className="flex flex-wrap items-center gap-2">
            {item.isFeatured ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#f5ebd8] px-2.5 py-1 text-[11px] font-semibold text-[#8b6429]">
                <Sparkles className="h-3 w-3" />
                {labels.chefPick}
              </span>
            ) : null}
            {item.prepTimeMinutes !== null ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#faf7f2] px-2.5 py-1 text-[11px] font-semibold text-[#14181f] ring-1 ring-[#e7dfd1]">
                <Clock className="h-3 w-3 text-[#b88a44]" />
                {labels.prepTimePrefix} {item.prepTimeMinutes} {labels.prepTimeSuffix}
              </span>
            ) : null}
            {inCartQty > 0 ? (
              <span className="rounded-full bg-[#e6f4ef] px-2.5 py-1 text-[11px] font-semibold text-[#176b54]">
                {labels.inCartCount.replace('{n}', String(inCartQty))}
              </span>
            ) : null}
          </div>
          {item.description ? (
            <p className="mt-3 text-sm leading-relaxed text-[#3d4450]">{item.description}</p>
          ) : null}
        </div>

        <div className="flex items-center gap-3 border-t border-[#efe6d6] px-5 py-4">
          {soldOut ? (
            <p className="w-full rounded-2xl bg-[#f3f1ee] py-3 text-center text-sm font-semibold text-[#5a6270]">{labels.soldOut}</p>
          ) : (
            <>
              <div className="inline-flex items-center gap-1 rounded-full bg-[#faf7f2] p-1 ring-1 ring-[#e7dfd1]">
                <button
                  type="button"
                  onClick={() => setQty((q) => Math.max(1, q - 1))}
                  aria-label={labels.removeLine}
                  className="flex h-10 w-10 items-center justify-center rounded-full text-lg font-bold text-[#14181f] hover:bg-white disabled:opacity-40"
                  disabled={qty <= 1}
                >
                  −
                </button>
                <span key={qty} className="qa-qty-pop min-w-[2rem] text-center text-base font-bold text-[#14181f]">
                  {qty}
                </span>
                <button
                  type="button"
                  onClick={() => setQty((q) => Math.min(20, q + 1))}
                  aria-label={labels.addToCart}
                  className="flex h-10 w-10 items-center justify-center rounded-full text-lg font-bold text-[#14181f] hover:bg-white"
                >
                  +
                </button>
              </div>
              <button
                type="button"
                onClick={() => onAdd(qty, visualRef.current)}
                className="qa-gold-btn flex-1 rounded-full px-5 py-3.5 text-sm font-bold active:scale-[0.98]"
              >
                {labels.addWithPrice.replace('{price}', formatMoney(item.priceMinor * qty, item.currency))}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
