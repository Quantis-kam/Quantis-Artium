import { z } from 'zod';

export const DIRECTORY_ESTABLISHMENT_TYPES = [
  'hotel',
  'restaurant',
  'hotel_restaurant',
] as const;

export const DIRECTORY_PRICE_TIERS = ['budget', 'mid', 'prestige'] as const;
export type DirectoryPriceTier = (typeof DIRECTORY_PRICE_TIERS)[number];

export const DIRECTORY_SORTS = [
  'rating',
  'price_asc',
  'price_desc',
  'recent',
] as const;
export type DirectorySort = (typeof DIRECTORY_SORTS)[number];

/**
 * Normalise une chaîne de requête : chaîne vide ou espaces -> undefined.
 */
function emptyToUndefined(value: unknown): unknown {
  if (typeof value !== 'string') {
    return value;
  }
  const trimmed = value.trim();
  return trimmed.length === 0 ? undefined : trimmed;
}

function parseOptionalInt(value: unknown): unknown {
  const cleaned = emptyToUndefined(value);
  if (cleaned === undefined) {
    return undefined;
  }
  if (typeof cleaned === 'number') {
    return cleaned;
  }
  if (typeof cleaned === 'string' && /^\d+$/.test(cleaned)) {
    return Number.parseInt(cleaned, 10);
  }
  return Number.NaN;
}

function parseOptionalFloat(value: unknown): unknown {
  const cleaned = emptyToUndefined(value);
  if (cleaned === undefined) {
    return undefined;
  }
  if (typeof cleaned === 'number') {
    return cleaned;
  }
  if (typeof cleaned === 'string' && /^\d+(\.\d+)?$/.test(cleaned)) {
    return Number.parseFloat(cleaned);
  }
  return Number.NaN;
}

export const publicDirectoryQuerySchema = z
  .object({
    q: z.preprocess(
      emptyToUndefined,
      z
        .string()
        .max(120, 'La recherche est limitée à 120 caractères.')
        .optional()
    ),
    city: z.preprocess(
      emptyToUndefined,
      z.string().max(80, 'Le filtre ville est trop long.').optional()
    ),
    type: z.preprocess(
      emptyToUndefined,
      z
        .enum(DIRECTORY_ESTABLISHMENT_TYPES, {
          message: "Type d'établissement invalide.",
        })
        .optional()
    ),
    priceTier: z.preprocess(
      emptyToUndefined,
      z
        .enum(DIRECTORY_PRICE_TIERS, {
          message: 'Gamme tarifaire invalide.',
        })
        .optional()
    ),
    minPrice: z.preprocess(
      parseOptionalInt,
      z
        .number()
        .int('Le prix minimum doit être entier.')
        .min(0, 'Le prix minimum doit être positif.')
        .optional()
    ),
    maxPrice: z.preprocess(
      parseOptionalInt,
      z
        .number()
        .int('Le prix maximum doit être entier.')
        .min(0, 'Le prix maximum doit être positif.')
        .optional()
    ),
    minRating: z.preprocess(
      parseOptionalFloat,
      z
        .number()
        .min(1, 'La note minimum est comprise entre 1 et 5.')
        .max(5, 'La note minimum est comprise entre 1 et 5.')
        .optional()
    ),
    sort: z.preprocess(
      emptyToUndefined,
      z
        .enum(DIRECTORY_SORTS, {
          message: 'Critère de tri invalide.',
        })
        .default('rating')
    ),
  })
  .refine(
    (data) =>
      data.minPrice === undefined ||
      data.maxPrice === undefined ||
      data.minPrice <= data.maxPrice,
    {
      message: 'Le prix minimum doit être inférieur ou égal au prix maximum.',
      path: ['minPrice'],
    }
  );

export type PublicDirectoryQuery = z.infer<typeof publicDirectoryQuerySchema>;

export interface RawDirectoryFilterState {
  q: string;
  city: string;
  type: '' | (typeof DIRECTORY_ESTABLISHMENT_TYPES)[number];
  priceTier: '' | DirectoryPriceTier;
  minRating: '' | '4' | '4.5';
  sort: DirectorySort;
}

function pickFirst(
  value: string | string[] | null | undefined
): string | undefined {
  if (Array.isArray(value)) {
    return value[0];
  }
  return value ?? undefined;
}

export function extractRawDirectoryObject(
  input: URLSearchParams | Record<string, string | string[] | undefined>
): Record<string, string | undefined> {
  const getVal = (key: string): string | undefined => {
    if (input instanceof URLSearchParams) {
      return input.get(key) ?? undefined;
    }
    return pickFirst(input[key]);
  };

  return {
    q: getVal('q'),
    city: getVal('city'),
    type: getVal('type'),
    priceTier: getVal('priceTier'),
    minPrice: getVal('minPrice'),
    maxPrice: getVal('maxPrice'),
    minRating: getVal('minRating'),
    sort: getVal('sort'),
  };
}

export function parseSafeDirectoryQuery(
  input: Record<string, string | string[] | undefined>
): PublicDirectoryQuery {
  const parsed = publicDirectoryQuerySchema.safeParse(
    extractRawDirectoryObject(input)
  );
  if (parsed.success) {
    return parsed.data;
  }
  return { sort: 'rating' };
}

export function toInitialFilterState(
  query: PublicDirectoryQuery
): RawDirectoryFilterState {
  const ratingStr =
    query.minRating === 4.5 ? '4.5' : query.minRating === 4 ? '4' : '';

  return {
    q: query.q ?? '',
    city: query.city ?? '',
    type: query.type ?? '',
    priceTier: query.priceTier ?? '',
    minRating: ratingStr,
    sort: query.sort,
  };
}
