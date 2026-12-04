'use client';

import { Clock, Minus, Plus, Sparkles } from 'lucide-react';
import { useRef } from 'react';
import type { Dictionary } from '@/i18n';
import { formatMoney } from '@/lib/money';
import { DishVisual } from './DishVisual';
import type { SerializedMenuItem } from './MenuManager';

type Labels = Dictionary['publicMenu'];

export function QuantityStepper({
  qty,
  onAdd,
  onRemove,
  labels,
  tone = 'light',
}: {
  qty: number;
  onAdd: () => void;
  onRemove: () => void;
  labels: Labels;
  tone?: 'light' | 'dark';
}) {
  const dark = tone === 'dark';
  return (
    <div
      className={`qa-stepper-in inline-flex items-center gap-1 rounded-full p-1 shadow-sm ${
        dark ? 'bg-[#14181f] text-white' : 'bg-white text-[#14181f] ring-1 ring-[#e7dfd1]'
      }`}
    >
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onRemove();
        }}
        aria-label={labels.removeLine}
        className={`flex h-8 w-8 items-center justify-center rounded-full transition ${
          dark ? 'hover:bg-white/10' : 'hover:bg-[#f5ebd8]'
        }`}
      >
        <Minus className="h-4 w-4" />
      </button>
      <span key={qty} className="qa-qty-pop min-w-[1.5rem] text-center text-sm font-bold">
        {qty}
      </span>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onAdd();
        }}
        aria-label={labels.addToCart}
        className="flex h-8 w-8 items-center justify-center rounded-full bg-[#d9b26f] text-[#14181f] transition hover:bg-[#e6c487]"
      >
        <Plus className="h-4 w-4" />
      </button>
    </div>
  );
}

/**
 * Carte d'un plat : grande photo (ou illustration), badges, prix
 * et bouton d'ajout qui se transforme en compteur.
 */
export function MenuDishCard({
  item,
  qty,
  labels,
  variant = 'grid',
  onAdd,
  onRemove,
  onOpen,
}: {
  item: SerializedMenuItem;
  qty: number;
  labels: Labels;
  variant?: 'grid' | 'featured';
  onAdd: (source: Element | null) => void;
  onRemove: () => void;
  onOpen: () => void;
}) {
  const visualRef = useRef<HTMLDivElement>(null);
  const featured = variant === 'featured';
  const soldOut = !item.isAvailable;

  return (
    <article
      className={`group relative flex flex-col overflow-hidden rounded-3xl bg-white shadow-sm ring-1 ring-[#e7dfd1] transition duration-300 ${
        soldOut ? '' : 'hover:-translate-y-0.5 hover:shadow-xl hover:ring-[#d9b26f]/60'
      } ${featured ? 'w-[78vw] max-w-[300px] shrink-0 snap-start sm:w-[300px]' : ''} ${
        qty > 0 ? 'ring-2 ring-[#d9b26f]' : ''
      }`}
    >
      <button
        type="button"
        onClick={onOpen}
        className="relative block text-left"
        aria-label={`${labels.viewDish} : ${item.name}`}
      >
        <div ref={visualRef} className="relative aspect-[4/3] overflow-hidden">
          <DishVisual
            name={item.name}
            imageUrl={item.imageUrl}
            className={`h-full w-full transition duration-500 ${soldOut ? 'grayscale' : 'group-hover:scale-[1.04]'}`}
            sizes="(min-width: 1024px) 320px, 90vw"
          />
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-black/45 to-transparent" />
          <div className="absolute top-3 left-3 flex flex-wrap gap-1.5">
            {item.isFeatured ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#14181f]/85 px-2.5 py-1 text-[11px] font-semibold text-[#f0d9a2] backdrop-blur">
                <Sparkles className="h-3 w-3" />
                {labels.chefPick}
              </span>
            ) : null}
          </div>
          {item.prepTimeMinutes !== null ? (
            <span className="absolute bottom-3 left-3 inline-flex items-center gap-1 rounded-full bg-white/90 px-2.5 py-1 text-[11px] font-semibold text-[#14181f] backdrop-blur">
              <Clock className="h-3 w-3 text-[#b88a44]" />
              {item.prepTimeMinutes} {labels.prepTimeSuffix}
            </span>
          ) : null}
          {soldOut ? (
            <span className="absolute inset-0 flex items-center justify-center">
              <span className="-rotate-6 rounded-xl border-2 border-white/90 bg-black/50 px-4 py-1.5 text-sm font-bold tracking-widest text-white uppercase">
                {labels.soldOut}
              </span>
            </span>
          ) : null}
          {qty > 0 ? (
            <span
              key={qty}
              className="qa-qty-pop absolute top-3 right-3 flex h-8 min-w-8 items-center justify-center rounded-full bg-[#d9b26f] px-2 text-sm font-bold text-[#14181f] shadow-lg"
            >
              ×{qty}
            </span>
          ) : null}
        </div>
      </button>

      <div className="flex flex-1 flex-col p-4">
        <button type="button" onClick={onOpen} className="text-left">
          <h3 className="font-display text-lg leading-tight font-semibold text-[#14181f]">{item.name}</h3>
          {item.description ? (
            <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-[#5a6270]">{item.description}</p>
          ) : null}
        </button>
        <div className="mt-auto flex items-center justify-between gap-2 pt-4">
          <span className="text-base font-bold text-[#14181f]">{formatMoney(item.priceMinor, item.currency)}</span>
          {soldOut ? null : qty > 0 ? (
            <QuantityStepper qty={qty} onAdd={() => onAdd(visualRef.current)} onRemove={onRemove} labels={labels} />
          ) : (
            <button
              type="button"
              onClick={() => onAdd(visualRef.current)}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#14181f] py-2 pr-4 pl-3 text-xs font-semibold text-white shadow-sm transition hover:bg-[#232a36] active:scale-95"
            >
              <Plus className="h-4 w-4 text-[#d9b26f]" />
              {labels.addToCart}
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
