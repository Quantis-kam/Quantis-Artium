'use client';

import { useEffect, useRef, useState } from 'react';

type DishKind = 'drink' | 'dessert' | 'grill' | 'plate';

const KIND_PATTERNS: Array<[DishKind, RegExp]> = [
  ['drink', /\b(jus|bissap|gingembre|caf[ée]|th[ée]|eau|bi[èe]re|cocktail|vin|soda|boisson|smoothie|limonade|dolo|zoom[- ]?koom|lait)\b/i],
  ['dessert', /\b(g[âa]teau|glace|dessert|fruit|tarte|cr[èe]me|mousse|beignet|d[ée]gu[ée]|salade de fruits|chocolat|cake)\b/i],
  ['grill', /\b(poulet|brochette|poisson|viande|pav[ée]|grill|braise|capitaine|mouton|b[œoe]uf|porc|choukouya|carpe|thon)\b/i],
];

function dishKind(name: string): DishKind {
  for (const [kind, pattern] of KIND_PATTERNS) {
    if (pattern.test(name)) {
      return kind;
    }
  }
  return 'plate';
}

/** Teintes chaudes de la marque, choisies de façon stable à partir du nom. */
const PALETTES = [
  { bg: '#2b2118', glow: '#d9b26f', a: '#c97b4b', b: '#e3a857', c: '#176b54' },
  { bg: '#1d2420', glow: '#7fbf9d', a: '#d9b26f', b: '#c95f3b', c: '#f0d9a2' },
  { bg: '#271c1f', glow: '#e08e6d', a: '#b3452f', b: '#e8b04a', c: '#5d8f4e' },
  { bg: '#1b2029', glow: '#d9b26f', a: '#c97b4b', b: '#8fb35c', c: '#f2c66d' },
];

function hash(value: string): number {
  let h = 0;
  for (let i = 0; i < value.length; i++) {
    h = (h * 31 + value.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

function Illustration({ name }: { name: string }) {
  const kind = dishKind(name);
  const p = PALETTES[hash(name) % PALETTES.length]!;
  const id = `dv-${hash(name) % 100000}`;
  return (
    <svg viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice" className="h-full w-full" aria-hidden="true">
      <defs>
        <radialGradient id={`${id}-g`} cx="50%" cy="45%" r="65%">
          <stop offset="0%" stopColor={p.glow} stopOpacity="0.35" />
          <stop offset="100%" stopColor={p.bg} stopOpacity="1" />
        </radialGradient>
      </defs>
      <rect width="400" height="300" fill={p.bg} />
      <rect width="400" height="300" fill={`url(#${id}-g)`} />
      {/* motif discret */}
      <g fill={p.glow} opacity="0.12">
        {Array.from({ length: 18 }).map((_, i) => (
          <circle key={i} cx={(i * 71) % 400} cy={((i * 53) % 300) + 6} r={(i % 3) + 1.5} />
        ))}
      </g>
      {kind === 'drink' ? (
        <g>
          <ellipse cx="200" cy="256" rx="70" ry="10" fill="#000" opacity="0.25" />
          <path d="M160 92 h80 l-10 160 h-60 z" fill="#ffffff" opacity="0.16" />
          <path d="M165 140 h70 l-7 108 h-56 z" fill={p.a} />
          <path d="M165 140 h70 l-1.5 18 h-67 z" fill={p.b} opacity="0.7" />
          <circle cx="188" cy="190" r="6" fill="#fff" opacity="0.35" />
          <circle cx="210" cy="215" r="4" fill="#fff" opacity="0.3" />
          <path d="M226 70 l-12 90" stroke={p.c} strokeWidth="7" strokeLinecap="round" />
          <circle cx="245" cy="98" r="20" fill={p.b} />
          <circle cx="245" cy="98" r="13" fill={p.glow} opacity="0.6" />
        </g>
      ) : kind === 'dessert' ? (
        <g>
          <ellipse cx="200" cy="250" rx="110" ry="16" fill="#000" opacity="0.25" />
          <ellipse cx="200" cy="232" rx="105" ry="22" fill="#f4ede1" />
          <path d="M140 228 v-58 q0 -16 16 -16 h88 q16 0 16 16 v58 z" fill={p.b} />
          <path d="M140 196 h120" stroke={p.glow} strokeWidth="10" opacity="0.7" />
          <path d="M140 160 q20 18 40 0 q20 18 40 0 q20 18 40 0 v-6 h-120 z" fill="#fff6e8" />
          <circle cx="200" cy="132" r="14" fill={p.a} />
          <path d="M200 118 q6 -14 18 -14" stroke={p.c} strokeWidth="4" fill="none" strokeLinecap="round" />
        </g>
      ) : (
        <g>
          <ellipse cx="200" cy="246" rx="140" ry="20" fill="#000" opacity="0.25" />
          <ellipse cx="200" cy="216" rx="136" ry="44" fill="#f4ede1" />
          <ellipse cx="200" cy="212" rx="104" ry="31" fill="#fffaf2" />
          {kind === 'grill' ? (
            <>
              <path d="M138 206 q30 -40 78 -26 q38 12 36 34 q-30 18 -80 12 q-30 -4 -34 -20z" fill={p.a} />
              <path d="M160 196 l60 0 M166 208 l64 0" stroke="#5a2e1c" strokeWidth="5" strokeLinecap="round" opacity="0.5" />
              <circle cx="258" cy="206" r="14" fill={p.c} />
              <circle cx="276" cy="216" r="10" fill={p.b} />
            </>
          ) : (
            <>
              <ellipse cx="180" cy="206" rx="52" ry="18" fill={p.b} />
              <circle cx="162" cy="200" r="7" fill="#fff6e8" opacity="0.8" />
              <circle cx="196" cy="196" r="6" fill="#fff6e8" opacity="0.8" />
              <circle cx="244" cy="204" r="18" fill={p.a} />
              <circle cx="262" cy="214" r="9" fill={p.c} />
            </>
          )}
          <g stroke="#ffffff" strokeWidth="4" strokeLinecap="round" fill="none" opacity="0.45">
            <path className="qa-ill-steam" d="M178 160 q-8 -12 0 -24 q8 -12 0 -24" />
            <path className="qa-ill-steam" style={{ animationDelay: '0.8s' }} d="M210 156 q-8 -12 0 -24 q8 -12 0 -24" />
            <path className="qa-ill-steam" style={{ animationDelay: '1.6s' }} d="M240 162 q-8 -12 0 -24 q8 -12 0 -24" />
          </g>
        </g>
      )}
    </svg>
  );
}

/**
 * Visuel d'un plat : la photo de l'établissement si elle existe,
 * sinon une illustration chaleureuse adaptée (boisson, dessert, grillade…).
 */
export function DishVisual({
  name,
  imageUrl,
  className = '',
  sizes,
  priority = false,
}: {
  name: string;
  imageUrl: string | null;
  className?: string;
  sizes?: string;
  priority?: boolean;
}) {
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);

  // L'image peut être chargée avant l'hydratation : onLoad ne serait jamais reçu
  useEffect(() => {
    const img = imgRef.current;
    if (img?.complete) {
      if (img.naturalWidth > 0) {
        setLoaded(true);
      } else {
        setFailed(true);
      }
    }
  }, [imageUrl]);
  const showPhoto = imageUrl && !failed;

  return (
    <div className={`relative overflow-hidden ${className}`}>
      {!showPhoto || !loaded ? <Illustration name={name} /> : null}
      {showPhoto ? (
        // eslint-disable-next-line @next/next/no-img-element -- médias servis par /api/media (déjà optimisés en WebP)
        <img
          ref={imgRef}
          src={imageUrl}
          alt={name}
          sizes={sizes}
          loading={priority ? 'eager' : 'lazy'}
          decoding="async"
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
          className={`absolute inset-0 h-full w-full object-cover transition-all duration-700 ${
            loaded ? 'scale-100 opacity-100' : 'scale-105 opacity-0'
          }`}
        />
      ) : null}
    </div>
  );
}
