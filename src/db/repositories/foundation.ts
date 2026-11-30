import { eq, sql } from 'drizzle-orm';
import { withPublicReadContext } from '../context';
import { getDb } from '../index';
import { establishments, hotspots, scenes, tours } from '../schema';
import type {
  EstablishmentType,
  SubscriptionPlan,
  TourLevel,
} from '../schema/enums';

export interface PublicTourSummary {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  level: TourLevel;
  qrCodeSlug: string;
  scenesCount: number;
  hotspotsCount: number;
  sceneTitles: string[];
}

export interface PublicEstablishmentSummary {
  id: string;
  slug: string;
  name: string;
  type: EstablishmentType;
  plan: SubscriptionPlan;
  city: string;
  country: string;
  description: string | null;
  tagline: string | null;
  tours: PublicTourSummary[];
}

export interface FoundationSnapshot {
  dbHealthy: boolean;
  rlsEnforcedTablesCount: number;
  unscopedAccessibleToursCount: number;
  publicEstablishments: PublicEstablishmentSummary[];
  publishedToursCount: number;
}

export async function getFoundationSnapshot(): Promise<FoundationSnapshot> {
  try {
    const db = getDb();

    // 1. Vérifier que RLS + FORCE RLS sont bien activés sur les tables du schéma public
    const rlsResult = await db.execute<{ count: number }>(
      sql`SELECT count(*)::int AS count
          FROM pg_class c
          JOIN pg_namespace n ON n.oid = c.relnamespace
          WHERE n.nspname = 'public'
            AND c.relkind = 'r'
            AND c.relrowsecurity = true
            AND c.relforcerowsecurity = true`
    );
    const rlsEnforcedTablesCount = Number(rlsResult[0]?.count ?? 0);

    // 2. Vérifier le comportement fail-closed sans contexte tenant
    const unscopedTours = await db.select({ id: tours.id }).from(tours);

    // 3. Charger uniquement les données publiques autorisées via withPublicReadContext
    const publicEstablishments = await withPublicReadContext(async (tx) => {
      const estRows = await tx
        .select({
          id: establishments.id,
          slug: establishments.slug,
          name: establishments.name,
          type: establishments.type,
          plan: establishments.plan,
          city: establishments.city,
          country: establishments.country,
          description: establishments.description,
          brandingJson: establishments.brandingJson,
        })
        .from(establishments)
        .orderBy(establishments.name);

      const tourRows = await tx
        .select({
          id: tours.id,
          establishmentId: tours.establishmentId,
          slug: tours.slug,
          title: tours.title,
          description: tours.description,
          level: tours.level,
          qrCodeSlug: tours.qrCodeSlug,
        })
        .from(tours)
        .where(eq(tours.isPublished, true));

      const sceneRows = await tx
        .select({
          id: scenes.id,
          tourId: scenes.tourId,
          title: scenes.title,
          sortOrder: scenes.sortOrder,
        })
        .from(scenes)
        .orderBy(scenes.sortOrder);

      const hotspotRows = await tx
        .select({
          id: hotspots.id,
          sceneId: hotspots.sceneId,
        })
        .from(hotspots);

      const hotspotsByScene = new Map<string, number>();
      for (const h of hotspotRows) {
        hotspotsByScene.set(
          h.sceneId,
          (hotspotsByScene.get(h.sceneId) ?? 0) + 1
        );
      }

      const scenesByTour = new Map<
        string,
        Array<{ id: string; title: string }>
      >();
      for (const s of sceneRows) {
        const list = scenesByTour.get(s.tourId) ?? [];
        list.push({ id: s.id, title: s.title });
        scenesByTour.set(s.tourId, list);
      }

      return estRows.map((est): PublicEstablishmentSummary => {
        const estTours = tourRows
          .filter((t) => t.establishmentId === est.id)
          .map((t): PublicTourSummary => {
            const tourScenes = scenesByTour.get(t.id) ?? [];
            const hotspotsCount = tourScenes.reduce(
              (acc, sc) => acc + (hotspotsByScene.get(sc.id) ?? 0),
              0
            );
            return {
              id: t.id,
              slug: t.slug,
              title: t.title,
              description: t.description,
              level: t.level,
              qrCodeSlug: t.qrCodeSlug,
              scenesCount: tourScenes.length,
              hotspotsCount,
              sceneTitles: tourScenes.map((sc) => sc.title),
            };
          });

        return {
          id: est.id,
          slug: est.slug,
          name: est.name,
          type: est.type,
          plan: est.plan,
          city: est.city,
          country: est.country,
          description: est.description,
          tagline: est.brandingJson?.tagline ?? null,
          tours: estTours,
        };
      });
    });

    const publishedToursCount = publicEstablishments.reduce(
      (acc, est) => acc + est.tours.length,
      0
    );

    return {
      dbHealthy: true,
      rlsEnforcedTablesCount,
      unscopedAccessibleToursCount: unscopedTours.length,
      publicEstablishments,
      publishedToursCount,
    };
  } catch {
    return {
      dbHealthy: false,
      rlsEnforcedTablesCount: 0,
      unscopedAccessibleToursCount: 0,
      publicEstablishments: [],
      publishedToursCount: 0,
    };
  }
}

