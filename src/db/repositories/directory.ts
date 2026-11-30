import { and, asc, desc, eq } from 'drizzle-orm';
import { getStorageAdapter } from '@/lib/storage';
import type {
  DirectoryPriceTier,
  PublicDirectoryQuery,
} from '@/lib/directory/schemas';
import { withPublicReadContext } from '../context';
import {
  bookableResources,
  establishments,
  immersiveSpaces,
  menuItems,
  reviews,
  scenes,
  tours,
} from '../schema';
import type {
  CurrencyCode,
  EstablishmentType,
  SubscriptionPlan,
} from '../schema/enums';
import type { ImmersiveLevel } from '@/lib/spatial/schemas';
import {
  getPublicMenuByEstablishmentSlug,
  type MenuCategoryView,
  type MenuItemView,
} from './menu';
import {
  getPublicBookingCatalogBySlug,
  type BookableResourceView,
} from './reservations';
import {
  listPublicReviewsByEstablishmentId,
  type PublicReviewsSummary,
} from './reviews';
import {
  listPublicImmersiveSpacesByEstablishmentSlug,
  type ImmersiveSpaceDetailView,
} from './spatial';
import {
  getPublishedPrimaryTourByEstablishmentSlug,
  type PublishedTourDetailView,
} from './tours';

export interface DirectoryPrimaryTour {
  id: string;
  title: string;
  qrCodeSlug: string;
  scenesCount: number;
}

export interface DirectoryPrimary3DSpace {
  slug: string;
  title: string;
  level: ImmersiveLevel;
}

export interface DirectoryEstablishmentCard {
  id: string;
  slug: string;
  name: string;
  type: EstablishmentType;
  plan: SubscriptionPlan;
  city: string;
  country: string;
  address: string | null;
  description: string | null;
  tagline: string | null;
  primaryColor: string | null;
  accentColor: string | null;
  coverImageUrl: string | null;
  primaryTour: DirectoryPrimaryTour | null;
  publishedToursCount: number;
  primary3dSpace: DirectoryPrimary3DSpace | null;
  published3dSpacesCount: number;
  hasMenu: boolean;
  menuItemsCount: number;
  hasBookableResources: boolean;
  bookableResourcesCount: number;
  minPriceMinor: number | null;
  maxPriceMinor: number | null;
  currency: CurrencyCode;
  priceTier: DirectoryPriceTier | null;
  averageRating: number | null;
  reviewsCount: number;
  createdAt: string;
}

export interface PublicDirectoryResult {
  establishments: DirectoryEstablishmentCard[];
  availableCities: string[];
  totalActiveCount: number;
}

function normalizeSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function computePriceTier(
  maxPriceMinor: number | null
): DirectoryPriceTier | null {
  if (maxPriceMinor === null) {
    return null;
  }
  if (maxPriceMinor <= 10_000) {
    return 'budget';
  }
  if (maxPriceMinor <= 50_000) {
    return 'mid';
  }
  return 'prestige';
}

export async function searchPublicEstablishments(
  query: Partial<PublicDirectoryQuery> = {}
): Promise<PublicDirectoryResult> {
  const storage = getStorageAdapter();

  const allCards = await withPublicReadContext(async (tx) => {
    const [
      estRows,
      tourRows,
      sceneRows,
      menuItemRows,
      resourceRows,
      reviewRows,
      spatialRows,
    ] = await Promise.all([
      tx
        .select({
          id: establishments.id,
          slug: establishments.slug,
          name: establishments.name,
          type: establishments.type,
          plan: establishments.plan,
          city: establishments.city,
          country: establishments.country,
          address: establishments.address,
          description: establishments.description,
          coverImageKey: establishments.coverImageKey,
          brandingJson: establishments.brandingJson,
          createdAt: establishments.createdAt,
        })
        .from(establishments)
        .where(eq(establishments.status, 'active'))
        .orderBy(asc(establishments.name)),
      tx
        .select({
          id: tours.id,
          establishmentId: tours.establishmentId,
          title: tours.title,
          qrCodeSlug: tours.qrCodeSlug,
          initialSceneId: tours.initialSceneId,
          publishedAt: tours.publishedAt,
        })
        .from(tours)
        .where(eq(tours.isPublished, true))
        .orderBy(desc(tours.publishedAt)),
      tx
        .select({
          id: scenes.id,
          tourId: scenes.tourId,
          establishmentId: scenes.establishmentId,
          sortOrder: scenes.sortOrder,
          thumbnailKey: scenes.thumbnailKey,
          previewImageKey: scenes.previewImageKey,
          fallbackImageKey: scenes.fallbackImageKey,
          processingStatus: scenes.processingStatus,
        })
        .from(scenes)
        .orderBy(asc(scenes.sortOrder)),
      tx
        .select({
          establishmentId: menuItems.establishmentId,
          priceMinor: menuItems.priceMinor,
          currency: menuItems.currency,
        })
        .from(menuItems)
        .where(eq(menuItems.isAvailable, true)),
      tx
        .select({
          establishmentId: bookableResources.establishmentId,
          basePriceMinor: bookableResources.basePriceMinor,
          currency: bookableResources.currency,
        })
        .from(bookableResources)
        .where(eq(bookableResources.isActive, true)),
      tx
        .select({
          establishmentId: reviews.establishmentId,
          rating: reviews.rating,
        })
        .from(reviews)
        .where(eq(reviews.isPublished, true)),
      tx
        .select({
          establishmentId: immersiveSpaces.establishmentId,
          slug: immersiveSpaces.slug,
          title: immersiveSpaces.title,
          level: immersiveSpaces.level,
        })
        .from(immersiveSpaces)
        .where(eq(immersiveSpaces.isPublished, true))
        .orderBy(asc(immersiveSpaces.sortOrder), desc(immersiveSpaces.publishedAt)),
    ]);

    const scenesByTour = new Map<string, typeof sceneRows>();
    for (const sc of sceneRows) {
      const list = scenesByTour.get(sc.tourId) ?? [];
      list.push(sc);
      scenesByTour.set(sc.tourId, list);
    }

    const toursByEst = new Map<string, typeof tourRows>();
    for (const t of tourRows) {
      const list = toursByEst.get(t.establishmentId) ?? [];
      list.push(t);
      toursByEst.set(t.establishmentId, list);
    }

    const menuStatsByEst = new Map<
      string,
      { count: number; positivePrices: number[]; currency: CurrencyCode }
    >();
    for (const item of menuItemRows) {
      const existing = menuStatsByEst.get(item.establishmentId) ?? {
        count: 0,
        positivePrices: [],
        currency: item.currency,
      };
      existing.count += 1;
      if (item.priceMinor > 0) {
        existing.positivePrices.push(item.priceMinor);
      }
      menuStatsByEst.set(item.establishmentId, existing);
    }

    const resourceStatsByEst = new Map<
      string,
      { count: number; positivePrices: number[]; currency: CurrencyCode }
    >();
    for (const res of resourceRows) {
      const existing = resourceStatsByEst.get(res.establishmentId) ?? {
        count: 0,
        positivePrices: [],
        currency: res.currency,
      };
      existing.count += 1;
      if (res.basePriceMinor > 0) {
        existing.positivePrices.push(res.basePriceMinor);
      }
      resourceStatsByEst.set(res.establishmentId, existing);
    }

    const reviewStatsByEst = new Map<string, { sum: number; count: number }>();
    for (const rev of reviewRows) {
      const existing = reviewStatsByEst.get(rev.establishmentId) ?? {
        sum: 0,
        count: 0,
      };
      existing.sum += rev.rating;
      existing.count += 1;
      reviewStatsByEst.set(rev.establishmentId, existing);
    }

    const spatialByEst = new Map<
      string,
      Array<{ slug: string; title: string; level: ImmersiveLevel }>
    >();
    for (const sp of spatialRows) {
      const level: ImmersiveLevel = sp.level === 'scan_3d' ? 'scan_3d' : 'model_3d';
      const list = spatialByEst.get(sp.establishmentId) ?? [];
      list.push({ slug: sp.slug, title: sp.title, level });
      spatialByEst.set(sp.establishmentId, list);
    }

    return estRows.map((est): DirectoryEstablishmentCard => {
      const estTours = toursByEst.get(est.id) ?? [];
      const firstTour = estTours[0] ?? null;
      const firstTourScenes = firstTour
        ? (scenesByTour.get(firstTour.id) ?? [])
        : [];
      const estSpaces = spatialByEst.get(est.id) ?? [];
      const firstSpace = estSpaces[0] ?? null;

      let coverKey: string | null = est.coverImageKey ?? null;
      if (!coverKey && firstTour) {
        const readyScenes = firstTourScenes.filter(
          (sc) => sc.processingStatus === 'ready'
        );
        const preferredScene =
          readyScenes.find((sc) => sc.id === firstTour.initialSceneId) ??
          readyScenes[0] ??
          null;
        coverKey =
          preferredScene?.previewImageKey ??
          preferredScene?.thumbnailKey ??
          preferredScene?.fallbackImageKey ??
          null;
      }

      const menuStat = menuStatsByEst.get(est.id);
      const resourceStat = resourceStatsByEst.get(est.id);
      const allPositivePrices = [
        ...(menuStat?.positivePrices ?? []),
        ...(resourceStat?.positivePrices ?? []),
      ];

      const minPriceMinor =
        allPositivePrices.length > 0 ? Math.min(...allPositivePrices) : null;
      const maxPriceMinor =
        allPositivePrices.length > 0 ? Math.max(...allPositivePrices) : null;
      const currency: CurrencyCode =
        menuStat?.currency ?? resourceStat?.currency ?? 'XOF';

      const reviewStat = reviewStatsByEst.get(est.id);
      const reviewsCount = reviewStat?.count ?? 0;
      const averageRating =
        reviewsCount > 0 && reviewStat
          ? Math.round((reviewStat.sum / reviewsCount) * 10) / 10
          : null;

      return {
        id: est.id,
        slug: est.slug,
        name: est.name,
        type: est.type,
        plan: est.plan,
        city: est.city,
        country: est.country,
        address: est.address,
        description: est.description,
        tagline: est.brandingJson?.tagline ?? null,
        primaryColor: est.brandingJson?.primaryColor ?? null,
        accentColor: est.brandingJson?.accentColor ?? null,
        coverImageUrl: coverKey ? storage.getMediaUrl(coverKey) : null,
        primaryTour: firstTour
          ? {
              id: firstTour.id,
              title: firstTour.title,
              qrCodeSlug: firstTour.qrCodeSlug,
              scenesCount: firstTourScenes.length,
            }
          : null,
        publishedToursCount: estTours.length,
        primary3dSpace: firstSpace,
        published3dSpacesCount: estSpaces.length,
        hasMenu: (menuStat?.count ?? 0) > 0,
        menuItemsCount: menuStat?.count ?? 0,
        hasBookableResources: (resourceStat?.count ?? 0) > 0,
        bookableResourcesCount: resourceStat?.count ?? 0,
        minPriceMinor,
        maxPriceMinor,
        currency,
        priceTier: computePriceTier(maxPriceMinor),
        averageRating,
        reviewsCount,
        createdAt: est.createdAt.toISOString(),
      };
    });
  });

  const availableCities = Array.from(
    new Set(allCards.map((est) => est.city.trim()).filter(Boolean))
  ).sort((a, b) => a.localeCompare(b, 'fr'));

  const normalizedQ = query.q ? normalizeSearchText(query.q) : null;
  const normalizedCity = query.city ? normalizeSearchText(query.city) : null;

  const filtered = allCards.filter((est) => {
    if (normalizedCity && normalizeSearchText(est.city) !== normalizedCity) {
      return false;
    }

    if (query.type && est.type !== query.type) {
      return false;
    }

    if (query.priceTier && est.priceTier !== query.priceTier) {
      return false;
    }

    if (query.minPrice !== undefined) {
      if (est.maxPriceMinor === null || est.maxPriceMinor < query.minPrice) {
        return false;
      }
    }

    if (query.maxPrice !== undefined) {
      if (est.minPriceMinor === null || est.minPriceMinor > query.maxPrice) {
        return false;
      }
    }

    if (query.minRating !== undefined) {
      if (est.averageRating === null || est.averageRating < query.minRating) {
        return false;
      }
    }

    if (normalizedQ) {
      const haystack = normalizeSearchText(
        [
          est.name,
          est.city,
          est.country,
          est.address ?? '',
          est.tagline ?? '',
          est.description ?? '',
        ].join(' ')
      );
      if (!haystack.includes(normalizedQ)) {
        return false;
      }
    }

    return true;
  });

  const sortMode = query.sort ?? 'rating';
  const sorted = [...filtered].sort((a, b) => {
    switch (sortMode) {
      case 'price_asc': {
        const aVal = a.minPriceMinor ?? Number.MAX_SAFE_INTEGER;
        const bVal = b.minPriceMinor ?? Number.MAX_SAFE_INTEGER;
        if (aVal !== bVal) return aVal - bVal;
        return a.name.localeCompare(b.name, 'fr');
      }
      case 'price_desc': {
        const aVal = a.maxPriceMinor ?? a.minPriceMinor ?? -1;
        const bVal = b.maxPriceMinor ?? b.minPriceMinor ?? -1;
        if (aVal !== bVal) return bVal - aVal;
        return a.name.localeCompare(b.name, 'fr');
      }
      case 'recent': {
        const diff =
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
        if (diff !== 0) return diff;
        return a.name.localeCompare(b.name, 'fr');
      }
      case 'rating':
      default: {
        const aRating = a.averageRating ?? -1;
        const bRating = b.averageRating ?? -1;
        if (aRating !== bRating) return bRating - aRating;
        if (a.reviewsCount !== b.reviewsCount) {
          return b.reviewsCount - a.reviewsCount;
        }
        return a.name.localeCompare(b.name, 'fr');
      }
    }
  });

  return {
    establishments: sorted,
    availableCities,
    totalActiveCount: allCards.length,
  };
}

export interface PublicEstablishmentProfile {
  establishment: {
    id: string;
    slug: string;
    name: string;
    type: EstablishmentType;
    plan: SubscriptionPlan;
    city: string;
    country: string;
    address: string | null;
    description: string | null;
    tagline: string | null;
    primaryColor: string | null;
    accentColor: string | null;
    hideQuantisBranding: boolean;
    coverImageUrl: string | null;
  };
  primaryTour: PublishedTourDetailView | null;
  immersiveSpaces: ImmersiveSpaceDetailView[];
  menu: {
    categories: MenuCategoryView[];
    items: MenuItemView[];
  } | null;
  bookingResources: BookableResourceView[];
  reviewsSummary: PublicReviewsSummary;
  minPriceMinor: number | null;
  maxPriceMinor: number | null;
  currency: CurrencyCode;
}

export async function getPublicEstablishmentProfileBySlug(
  slug: string
): Promise<PublicEstablishmentProfile | null> {
  const cleanSlug = slug.trim();
  if (!cleanSlug || cleanSlug.length > 120) {
    return null;
  }

  const storage = getStorageAdapter();

  const est = await withPublicReadContext(async (tx) => {
    const rows = await tx
      .select({
        id: establishments.id,
        slug: establishments.slug,
        name: establishments.name,
        type: establishments.type,
        plan: establishments.plan,
        city: establishments.city,
        country: establishments.country,
        address: establishments.address,
        description: establishments.description,
        coverImageKey: establishments.coverImageKey,
        brandingJson: establishments.brandingJson,
      })
      .from(establishments)
      .where(
        and(
          eq(establishments.slug, cleanSlug),
          eq(establishments.status, 'active')
        )
      )
      .limit(1);

    return rows[0] ?? null;
  });

  if (!est) {
    return null;
  }

  const [
    primaryTour,
    publicSpatialCatalog,
    publicMenu,
    bookingCatalog,
    reviewsSummary,
  ] = await Promise.all([
    getPublishedPrimaryTourByEstablishmentSlug(cleanSlug, storage),
    listPublicImmersiveSpacesByEstablishmentSlug(cleanSlug),
    getPublicMenuByEstablishmentSlug(cleanSlug),
    getPublicBookingCatalogBySlug(cleanSlug),
    listPublicReviewsByEstablishmentId(est.id),
  ]);

  const coverImageUrl = est.coverImageKey
    ? storage.getMediaUrl(est.coverImageKey)
    : (primaryTour?.scenes.find((s) => s.id === primaryTour.tour.initialSceneId)
        ?.previewUrl ??
      primaryTour?.scenes[0]?.previewUrl ??
      primaryTour?.tour.coverThumbnailUrl ??
      null);

  const menuItemsList = publicMenu?.items ?? [];
  const resourcesList = bookingCatalog?.resources ?? [];

  const positivePrices = [
    ...menuItemsList.filter((i) => i.priceMinor > 0).map((i) => i.priceMinor),
    ...resourcesList
      .filter((r) => r.basePriceMinor > 0)
      .map((r) => r.basePriceMinor),
  ];

  const currency: CurrencyCode =
    menuItemsList[0]?.currency ?? resourcesList[0]?.currency ?? 'XOF';

  return {
    establishment: {
      id: est.id,
      slug: est.slug,
      name: est.name,
      type: est.type,
      plan: est.plan,
      city: est.city,
      country: est.country,
      address: est.address,
      description: est.description,
      tagline: est.brandingJson?.tagline ?? null,
      primaryColor: est.brandingJson?.primaryColor ?? null,
      accentColor: est.brandingJson?.accentColor ?? null,
      hideQuantisBranding: Boolean(est.brandingJson?.hideQuantisBranding),
      coverImageUrl,
    },
    primaryTour,
    immersiveSpaces: publicSpatialCatalog?.spaces ?? [],
    menu: publicMenu
      ? {
          categories: publicMenu.categories,
          items: publicMenu.items,
        }
      : null,
    bookingResources: resourcesList,
    reviewsSummary,
    minPriceMinor:
      positivePrices.length > 0 ? Math.min(...positivePrices) : null,
    maxPriceMinor:
      positivePrices.length > 0 ? Math.max(...positivePrices) : null,
    currency,
  };
}

