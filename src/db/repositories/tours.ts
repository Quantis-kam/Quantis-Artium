import crypto from 'node:crypto';
import { and, asc, desc, eq, inArray, ne, or } from 'drizzle-orm';
import { z } from 'zod';
import {
  withEstablishmentContext,
  withPublicReadContext,
} from '@/db/context';
import {
  auditLogs,
  establishments,
  hotspots,
  menuItems,
  scenes,
  tours,
  type EstablishmentBranding,
} from '@/db/schema';
import type {
  EstablishmentType,
  HotspotKind,
  MemberRole,
  ProcessingStatus,
  RoomCategory,
  TourLevel,
} from '@/db/schema/enums';
import { hasPermission } from '@/lib/auth/permissions';
import type { AuthenticatedSession } from '@/lib/auth/session';
import { AppError } from '@/lib/errors';
import { processAndStorePanorama } from '@/lib/media/panorama-processor';
import {
  assertSafeStorageKey,
  getStorageAdapter,
  type StorageAdapter,
} from '@/lib/storage';
import type {
  CreateHotspotInput,
  CreateSceneMetadataInput,
  CreateTourInput,
  UpdateHotspotInput,
  UpdateSceneInput,
  UpdateTourInput,
} from '@/lib/tours/schemas';

export interface TourSummaryView {
  id: string;
  establishmentId: string;
  slug: string;
  title: string;
  description: string | null;
  level: TourLevel;
  isPublished: boolean;
  qrCodeSlug: string;
  initialSceneId: string | null;
  scenesCount: number;
  coverThumbnailUrl: string | null;
  createdAt: Date;
}

export interface SceneView {
  id: string;
  establishmentId: string;
  tourId: string;
  title: string;
  roomCategory: RoomCategory;
  sortOrder: number;
  initialYaw: number;
  initialPitch: number;
  initialFov: number;
  widthPx: number | null;
  heightPx: number | null;
  fileSizeBytes: number | null;
  processingStatus: ProcessingStatus;
  hotspotsCount: number;
  fallbackUrl: string | null;
  thumbnailUrl: string | null;
  previewUrl: string | null;
  fullUrl: string | null;
  createdAt: Date;
}

export interface HotspotView {
  id: string;
  establishmentId: string;
  sceneId: string;
  targetSceneId: string | null;
  kind: HotspotKind;
  label: string;
  description: string | null;
  yaw: number;
  pitch: number;
  sortOrder: number;
  createdAt: Date;
}

export interface TourWithScenesView {
  tour: TourSummaryView;
  scenes: SceneView[];
  hotspots: HotspotView[];
}

function slugifyTourTitle(title: string): string {
  const normalized = title
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 42);
  return normalized.length > 0 ? normalized : 'visite';
}

function mapSceneRowToView(
  row: typeof scenes.$inferSelect,
  hotspotsCount: number,
  storage: StorageAdapter
): SceneView {
  return {
    id: row.id,
    establishmentId: row.establishmentId,
    tourId: row.tourId,
    title: row.title,
    roomCategory: row.roomCategory,
    sortOrder: row.sortOrder,
    initialYaw: row.initialYaw,
    initialPitch: row.initialPitch,
    initialFov: row.initialFov,
    widthPx: row.widthPx,
    heightPx: row.heightPx,
    fileSizeBytes: row.fileSizeBytes,
    processingStatus: row.processingStatus,
    hotspotsCount,
    fallbackUrl: row.fallbackImageKey
      ? storage.getMediaUrl(row.fallbackImageKey)
      : null,
    thumbnailUrl: row.thumbnailKey
      ? storage.getMediaUrl(row.thumbnailKey)
      : null,
    previewUrl: row.previewImageKey
      ? storage.getMediaUrl(row.previewImageKey)
      : null,
    fullUrl: row.fullImageKey ? storage.getMediaUrl(row.fullImageKey) : null,
    createdAt: row.createdAt,
  };
}

function mapHotspotRowToView(row: typeof hotspots.$inferSelect): HotspotView {
  return {
    id: row.id,
    establishmentId: row.establishmentId,
    sceneId: row.sceneId,
    targetSceneId: row.targetSceneId,
    kind: row.kind,
    label: row.label,
    description: row.description,
    yaw: row.yaw,
    pitch: row.pitch,
    sortOrder: row.sortOrder,
    createdAt: row.createdAt,
  };
}

export async function listEstablishmentTours(
  establishmentId: string,
  storage: StorageAdapter = getStorageAdapter()
): Promise<TourSummaryView[]> {
  return withEstablishmentContext(establishmentId, async (tx) => {
    const tourRows = await tx
      .select()
      .from(tours)
      .where(eq(tours.establishmentId, establishmentId))
      .orderBy(desc(tours.createdAt));

    const sceneRows = await tx
      .select({
        id: scenes.id,
        tourId: scenes.tourId,
        thumbnailKey: scenes.thumbnailKey,
        sortOrder: scenes.sortOrder,
      })
      .from(scenes)
      .where(eq(scenes.establishmentId, establishmentId))
      .orderBy(asc(scenes.sortOrder), asc(scenes.createdAt));

    const scenesByTour = new Map<
      string,
      Array<{ id: string; thumbnailKey: string | null }>
    >();
    for (const s of sceneRows) {
      const list = scenesByTour.get(s.tourId) ?? [];
      list.push({ id: s.id, thumbnailKey: s.thumbnailKey });
      scenesByTour.set(s.tourId, list);
    }

    return tourRows.map((tour): TourSummaryView => {
      const tourScenes = scenesByTour.get(tour.id) ?? [];
      const preferredScene =
        tourScenes.find((s) => s.id === tour.initialSceneId) ??
        tourScenes[0] ??
        null;
      return {
        id: tour.id,
        establishmentId: tour.establishmentId,
        slug: tour.slug,
        title: tour.title,
        description: tour.description,
        level: tour.level,
        isPublished: tour.isPublished,
        qrCodeSlug: tour.qrCodeSlug,
        initialSceneId: tour.initialSceneId,
        scenesCount: tourScenes.length,
        coverThumbnailUrl: preferredScene?.thumbnailKey
          ? storage.getMediaUrl(preferredScene.thumbnailKey)
          : null,
        createdAt: tour.createdAt,
      };
    });
  });
}

export async function createEstablishmentTour(
  establishmentId: string,
  actorUserId: string,
  input: CreateTourInput
): Promise<TourSummaryView> {
  const baseSlug = slugifyTourTitle(input.title);
  const randomSuffix = () => crypto.randomBytes(2).toString('hex');

  const insertAttempt = async (slug: string, qrCodeSlug: string) => {
    return withEstablishmentContext(
      establishmentId,
      async (tx) => {
        const [created] = await tx
          .insert(tours)
          .values({
            establishmentId,
            slug,
            title: input.title,
            description: input.description ?? null,
            level: 'panorama_360',
            isPublished: false,
            qrCodeSlug,
          })
          .returning();

        if (!created) {
          throw new AppError(
            500,
            'INTERNAL_ERROR',
            'Impossible de créer la visite.'
          );
        }

        await tx.insert(auditLogs).values({
          establishmentId,
          actorUserId,
          action: 'tour.created',
          targetType: 'tour',
          targetId: created.id,
          metadataJson: { slug: created.slug },
        });

        return {
          id: created.id,
          establishmentId: created.establishmentId,
          slug: created.slug,
          title: created.title,
          description: created.description,
          level: created.level,
          isPublished: created.isPublished,
          qrCodeSlug: created.qrCodeSlug,
          initialSceneId: created.initialSceneId,
          scenesCount: 0,
          coverThumbnailUrl: null,
          createdAt: created.createdAt,
        };
      },
      { userId: actorUserId }
    );
  };

  try {
    return await insertAttempt(baseSlug, `${baseSlug.slice(0, 24)}-${randomSuffix()}`);
  } catch (error) {
    const code =
      error && typeof error === 'object' && 'code' in error
        ? error.code
        : undefined;
    if (code === '23505') {
      const suffix = randomSuffix();
      return insertAttempt(
        `${baseSlug}-${suffix}`,
        `${baseSlug.slice(0, 20)}-${randomSuffix()}-${suffix}`
      );
    }
    throw error;
  }
}

export async function getEstablishmentTourWithScenes(
  establishmentId: string,
  tourId: string,
  storage: StorageAdapter = getStorageAdapter()
): Promise<TourWithScenesView> {
  return withEstablishmentContext(establishmentId, async (tx) => {
    const tourRows = await tx
      .select()
      .from(tours)
      .where(
        and(eq(tours.id, tourId), eq(tours.establishmentId, establishmentId))
      )
      .limit(1);

    const tour = tourRows[0];
    if (!tour) {
      throw new AppError(404, 'NOT_FOUND', 'Visite 360° introuvable.');
    }

    const sceneRows = await tx
      .select()
      .from(scenes)
      .where(
        and(
          eq(scenes.tourId, tourId),
          eq(scenes.establishmentId, establishmentId)
        )
      )
      .orderBy(asc(scenes.sortOrder), asc(scenes.createdAt));

    const sceneIds = sceneRows.map((s) => s.id);
    const hotspotRows =
      sceneIds.length > 0
        ? await tx
            .select()
            .from(hotspots)
            .where(
              and(
                eq(hotspots.establishmentId, establishmentId),
                inArray(hotspots.sceneId, sceneIds)
              )
            )
            .orderBy(asc(hotspots.sortOrder), asc(hotspots.createdAt))
        : [];

    const hotspotCounts = new Map<string, number>();
    for (const h of hotspotRows) {
      hotspotCounts.set(h.sceneId, (hotspotCounts.get(h.sceneId) ?? 0) + 1);
    }

    const mappedScenes = sceneRows.map((row) =>
      mapSceneRowToView(row, hotspotCounts.get(row.id) ?? 0, storage)
    );

    const coverScene =
      mappedScenes.find((s) => s.id === tour.initialSceneId) ??
      mappedScenes[0] ??
      null;

    return {
      tour: {
        id: tour.id,
        establishmentId: tour.establishmentId,
        slug: tour.slug,
        title: tour.title,
        description: tour.description,
        level: tour.level,
        isPublished: tour.isPublished,
        qrCodeSlug: tour.qrCodeSlug,
        initialSceneId: tour.initialSceneId,
        scenesCount: mappedScenes.length,
        coverThumbnailUrl: coverScene?.thumbnailUrl ?? null,
        createdAt: tour.createdAt,
      },
      scenes: mappedScenes,
      hotspots: hotspotRows.map(mapHotspotRowToView),
    };
  });
}

export async function createSceneWithUploadedPanorama(
  establishmentId: string,
  tourId: string,
  actorUserId: string,
  metadata: CreateSceneMetadataInput,
  imageBuffer: Buffer,
  storage: StorageAdapter = getStorageAdapter()
): Promise<SceneView> {
  const precheck = await withEstablishmentContext(establishmentId, async (tx) => {
    const tourRows = await tx
      .select({ id: tours.id, initialSceneId: tours.initialSceneId })
      .from(tours)
      .where(
        and(eq(tours.id, tourId), eq(tours.establishmentId, establishmentId))
      )
      .limit(1);

    const tour = tourRows[0];
    if (!tour) {
      throw new AppError(404, 'NOT_FOUND', 'Visite 360° introuvable.');
    }

    const existingScenes = await tx
      .select({ sortOrder: scenes.sortOrder })
      .from(scenes)
      .where(
        and(
          eq(scenes.tourId, tourId),
          eq(scenes.establishmentId, establishmentId)
        )
      )
      .orderBy(desc(scenes.sortOrder))
      .limit(1);

    const nextSortOrder = (existingScenes[0]?.sortOrder ?? 0) + 1;
    return {
      hasInitialScene: tour.initialSceneId !== null,
      nextSortOrder,
    };
  });

  const sceneId = crypto.randomUUID();
  const prefix = `${establishmentId}/${tourId}/${sceneId}`;
  const keys = {
    fallbackKey: `${prefix}/fallback.webp`,
    thumbnailKey: `${prefix}/thumb.webp`,
    previewKey: `${prefix}/preview-2k.webp`,
    fullKey: `${prefix}/full.webp`,
  };

  const processed = await processAndStorePanorama(imageBuffer, keys, storage);

  try {
    return await withEstablishmentContext(
      establishmentId,
      async (tx) => {
        const [inserted] = await tx
          .insert(scenes)
          .values({
            id: sceneId,
            establishmentId,
            tourId,
            title: metadata.title,
            roomCategory: metadata.roomCategory,
            sortOrder: precheck.nextSortOrder,
            initialYaw: metadata.initialYaw,
            initialPitch: metadata.initialPitch,
            initialFov: metadata.initialFov,
            fallbackImageKey: keys.fallbackKey,
            thumbnailKey: keys.thumbnailKey,
            previewImageKey: keys.previewKey,
            fullImageKey: keys.fullKey,
            widthPx: processed.widthPx,
            heightPx: processed.heightPx,
            fileSizeBytes: processed.fullSizeBytes,
            processingStatus: 'ready',
          })
          .returning();

        if (!inserted) {
          throw new AppError(
            500,
            'INTERNAL_ERROR',
            'Échec lors de la création de la scène.'
          );
        }

        if (!precheck.hasInitialScene) {
          await tx
            .update(tours)
            .set({ initialSceneId: sceneId })
            .where(
              and(
                eq(tours.id, tourId),
                eq(tours.establishmentId, establishmentId)
              )
            );
        }

        await tx.insert(auditLogs).values({
          establishmentId,
          actorUserId,
          action: 'scene.created',
          targetType: 'scene',
          targetId: sceneId,
          metadataJson: {
            tourId,
            widthPx: processed.widthPx,
            heightPx: processed.heightPx,
            fullSizeBytes: processed.fullSizeBytes,
          },
        });

        return mapSceneRowToView(inserted, 0, storage);
      },
      { userId: actorUserId }
    );
  } catch (error) {
    await storage.deletePrefix(prefix).catch(() => {});
    throw error;
  }
}

export async function deleteEstablishmentScene(
  establishmentId: string,
  tourId: string,
  sceneId: string,
  actorUserId: string,
  storage: StorageAdapter = getStorageAdapter()
): Promise<void> {
  const keysToDelete = await withEstablishmentContext(
    establishmentId,
    async (tx) => {
      const targetRows = await tx
        .select()
        .from(scenes)
        .where(
          and(
            eq(scenes.id, sceneId),
            eq(scenes.tourId, tourId),
            eq(scenes.establishmentId, establishmentId)
          )
        )
        .limit(1);

      const target = targetRows[0];
      if (!target) {
        throw new AppError(404, 'NOT_FOUND', 'Scène introuvable.');
      }

      const [tour] = await tx
        .select({ initialSceneId: tours.initialSceneId })
        .from(tours)
        .where(
          and(eq(tours.id, tourId), eq(tours.establishmentId, establishmentId))
        )
        .limit(1);

      if (tour?.initialSceneId === sceneId) {
        const [replacement] = await tx
          .select({ id: scenes.id })
          .from(scenes)
          .where(
            and(
              eq(scenes.tourId, tourId),
              eq(scenes.establishmentId, establishmentId),
              ne(scenes.id, sceneId)
            )
          )
          .orderBy(asc(scenes.sortOrder), asc(scenes.createdAt))
          .limit(1);

        await tx
          .update(tours)
          .set({ initialSceneId: replacement?.id ?? null })
          .where(
            and(
              eq(tours.id, tourId),
              eq(tours.establishmentId, establishmentId)
            )
          );
      }

      await tx
        .delete(scenes)
        .where(
          and(
            eq(scenes.id, sceneId),
            eq(scenes.tourId, tourId),
            eq(scenes.establishmentId, establishmentId)
          )
        );

      await tx.insert(auditLogs).values({
        establishmentId,
        actorUserId,
        action: 'scene.deleted',
        targetType: 'scene',
        targetId: sceneId,
        metadataJson: { tourId },
      });

      return [
        target.fallbackImageKey,
        target.thumbnailKey,
        target.previewImageKey,
        target.fullImageKey,
      ].filter((k): k is string => Boolean(k));
    },
    { userId: actorUserId }
  );

  await Promise.all(
    keysToDelete.map((k) => storage.deleteObject(k).catch(() => {}))
  );
  await storage.deletePrefix(`${establishmentId}/${tourId}/${sceneId}`).catch(() => {});
}

const uuidRegex = z.string().uuid();

export async function authorizeMediaKeyAccess(
  rawKey: string,
  session: AuthenticatedSession | null
): Promise<{ safeKey: string; isPublic: boolean }> {
  const safeKey = assertSafeStorageKey(rawKey);

  // 1. Si la scène appartient à une visite publiée d'un établissement actif : lecture publique autorisée
  const publicMatch = await withPublicReadContext(async (tx) => {
    const rows = await tx
      .select({ id: scenes.id })
      .from(scenes)
      .where(
        or(
          eq(scenes.fallbackImageKey, safeKey),
          eq(scenes.thumbnailKey, safeKey),
          eq(scenes.previewImageKey, safeKey),
          eq(scenes.fullImageKey, safeKey)
        )
      )
      .limit(1);
    return rows.length > 0;
  });

  if (publicMatch) {
    return { safeKey, isPublic: true };
  }

  // 1 bis. Photos de plats et couvertures : publiques pour les établissements actifs
  const publicMenuOrCover = await withPublicReadContext(async (tx) => {
    const itemRows = await tx
      .select({ id: menuItems.id })
      .from(menuItems)
      .where(eq(menuItems.imageKey, safeKey))
      .limit(1);
    if (itemRows.length > 0) {
      return true;
    }
    const coverRows = await tx
      .select({ id: establishments.id })
      .from(establishments)
      .where(eq(establishments.coverImageKey, safeKey))
      .limit(1);
    return coverRows.length > 0;
  });

  if (publicMenuOrCover) {
    return { safeKey, isPublic: true };
  }

  // 2. Sinon (brouillon), contrôle strict par session et appartenance à l'établissement
  if (!session) {
    throw new AppError(401, 'UNAUTHORIZED', 'Authentification requise.');
  }

  const candidateEstablishmentId = safeKey.split('/')[0];
  if (
    !candidateEstablishmentId ||
    !uuidRegex.safeParse(candidateEstablishmentId).success
  ) {
    throw new AppError(404, 'NOT_FOUND', 'Média introuvable.');
  }

  const membership = session.memberships.find(
    (m) => m.establishmentId === candidateEstablishmentId
  );
  if (!membership || !hasPermission(membership.role, 'tours:read_draft')) {
    throw new AppError(
      403,
      'FORBIDDEN',
      "Vous n'avez pas accès aux médias brouillons de cet établissement."
    );
  }

  const tenantMatch = await withEstablishmentContext(
    candidateEstablishmentId,
    async (tx) => {
      const rows = await tx
        .select({ id: scenes.id })
        .from(scenes)
        .where(
          and(
            eq(scenes.establishmentId, candidateEstablishmentId),
            or(
              eq(scenes.fallbackImageKey, safeKey),
              eq(scenes.thumbnailKey, safeKey),
              eq(scenes.previewImageKey, safeKey),
              eq(scenes.fullImageKey, safeKey)
            )
          )
        )
        .limit(1);
      return rows.length > 0;
    }
  );

  if (!tenantMatch) {
    throw new AppError(404, 'NOT_FOUND', 'Média introuvable.');
  }

  return { safeKey, isPublic: false };
}

export async function updateEstablishmentTour(
  establishmentId: string,
  tourId: string,
  actorUserId: string,
  actorRole: MemberRole,
  input: UpdateTourInput,
  storage: StorageAdapter = getStorageAdapter()
): Promise<TourSummaryView> {
  if (
    input.isPublished !== undefined &&
    !hasPermission(actorRole, 'tours:publish')
  ) {
    throw new AppError(
      403,
      'FORBIDDEN',
      'Seuls le propriétaire et le gérant peuvent publier ou dépublier une visite.'
    );
  }

  return withEstablishmentContext(
    establishmentId,
    async (tx) => {
      const existingRows = await tx
        .select()
        .from(tours)
        .where(
          and(eq(tours.id, tourId), eq(tours.establishmentId, establishmentId))
        )
        .limit(1);

      const existing = existingRows[0];
      if (!existing) {
        throw new AppError(404, 'NOT_FOUND', 'Visite 360° introuvable.');
      }

      const tourScenes = await tx
        .select({
          id: scenes.id,
          processingStatus: scenes.processingStatus,
          thumbnailKey: scenes.thumbnailKey,
        })
        .from(scenes)
        .where(
          and(
            eq(scenes.tourId, tourId),
            eq(scenes.establishmentId, establishmentId)
          )
        )
        .orderBy(asc(scenes.sortOrder), asc(scenes.createdAt));

      if (input.initialSceneId !== undefined) {
        const match = tourScenes.some((s) => s.id === input.initialSceneId);
        if (!match) {
          throw new AppError(
            400,
            'VALIDATION_ERROR',
            'La scène initiale choisie n’appartient pas à cette visite.'
          );
        }
      }

      if (input.isPublished === true) {
        const hasReadyScene = tourScenes.some(
          (s) => s.processingStatus === 'ready'
        );
        if (!hasReadyScene) {
          throw new AppError(
            400,
            'VALIDATION_ERROR',
            'Ajoutez au moins une scène prête avant de publier la visite.'
          );
        }

        // Active automatiquement la fiche de l'établissement si elle était encore en brouillon
        await tx
          .update(establishments)
          .set({ status: 'active' })
          .where(
            and(
              eq(establishments.id, establishmentId),
              eq(establishments.status, 'draft')
            )
          );
      }

      const nextPublished = input.isPublished ?? existing.isPublished;
      const nextPublishedAt =
        input.isPublished === true
          ? (existing.publishedAt ?? new Date())
          : existing.publishedAt;

      const [updated] = await tx
        .update(tours)
        .set({
          title: input.title ?? existing.title,
          description:
            input.description !== undefined
              ? input.description
              : existing.description,
          initialSceneId:
            input.initialSceneId !== undefined
              ? input.initialSceneId
              : existing.initialSceneId,
          isPublished: nextPublished,
          publishedAt: nextPublishedAt,
        })
        .where(
          and(eq(tours.id, tourId), eq(tours.establishmentId, establishmentId))
        )
        .returning();

      if (!updated) {
        throw new AppError(
          500,
          'INTERNAL_ERROR',
          'Impossible de mettre à jour la visite.'
        );
      }

      const action =
        input.isPublished !== undefined &&
        input.isPublished !== existing.isPublished
          ? input.isPublished
            ? 'tour.published'
            : 'tour.unpublished'
          : 'tour.updated';

      await tx.insert(auditLogs).values({
        establishmentId,
        actorUserId,
        action,
        targetType: 'tour',
        targetId: tourId,
        metadataJson: {
          isPublished: updated.isPublished,
          initialSceneId: updated.initialSceneId,
        },
      });

      const coverScene =
        tourScenes.find((s) => s.id === updated.initialSceneId) ??
        tourScenes[0] ??
        null;

      return {
        id: updated.id,
        establishmentId: updated.establishmentId,
        slug: updated.slug,
        title: updated.title,
        description: updated.description,
        level: updated.level,
        isPublished: updated.isPublished,
        qrCodeSlug: updated.qrCodeSlug,
        initialSceneId: updated.initialSceneId,
        scenesCount: tourScenes.length,
        coverThumbnailUrl: coverScene?.thumbnailKey
          ? storage.getMediaUrl(coverScene.thumbnailKey)
          : null,
        createdAt: updated.createdAt,
      };
    },
    { userId: actorUserId }
  );
}

export async function deleteEstablishmentTour(
  establishmentId: string,
  tourId: string,
  actorUserId: string,
  storage: StorageAdapter = getStorageAdapter()
): Promise<void> {
  const keysToDelete = await withEstablishmentContext(
    establishmentId,
    async (tx) => {
      const existing = await tx
        .select({ id: tours.id, slug: tours.slug })
        .from(tours)
        .where(
          and(eq(tours.id, tourId), eq(tours.establishmentId, establishmentId))
        )
        .limit(1);

      if (existing.length === 0) {
        throw new AppError(404, 'NOT_FOUND', 'Visite 360° introuvable.');
      }

      const tourScenes = await tx
        .select({
          fallbackImageKey: scenes.fallbackImageKey,
          thumbnailKey: scenes.thumbnailKey,
          previewImageKey: scenes.previewImageKey,
          fullImageKey: scenes.fullImageKey,
        })
        .from(scenes)
        .where(
          and(
            eq(scenes.tourId, tourId),
            eq(scenes.establishmentId, establishmentId)
          )
        );

      await tx
        .delete(tours)
        .where(
          and(eq(tours.id, tourId), eq(tours.establishmentId, establishmentId))
        );

      await tx.insert(auditLogs).values({
        establishmentId,
        actorUserId,
        action: 'tour.deleted',
        targetType: 'tour',
        targetId: tourId,
        metadataJson: { slug: existing[0]?.slug ?? null },
      });

      return tourScenes.flatMap((s) =>
        [
          s.fallbackImageKey,
          s.thumbnailKey,
          s.previewImageKey,
          s.fullImageKey,
        ].filter((k): k is string => Boolean(k))
      );
    },
    { userId: actorUserId }
  );

  await Promise.all(
    keysToDelete.map((k) => storage.deleteObject(k).catch(() => {}))
  );
  await storage.deletePrefix(`${establishmentId}/${tourId}`).catch(() => {});
}

export async function updateEstablishmentScene(
  establishmentId: string,
  tourId: string,
  sceneId: string,
  actorUserId: string,
  input: UpdateSceneInput,
  storage: StorageAdapter = getStorageAdapter()
): Promise<SceneView> {
  return withEstablishmentContext(
    establishmentId,
    async (tx) => {
      const existingRows = await tx
        .select()
        .from(scenes)
        .where(
          and(
            eq(scenes.id, sceneId),
            eq(scenes.tourId, tourId),
            eq(scenes.establishmentId, establishmentId)
          )
        )
        .limit(1);

      const existing = existingRows[0];
      if (!existing) {
        throw new AppError(404, 'NOT_FOUND', 'Scène introuvable.');
      }

      const [updated] = await tx
        .update(scenes)
        .set({
          title: input.title ?? existing.title,
          roomCategory: input.roomCategory ?? existing.roomCategory,
          initialYaw: input.initialYaw ?? existing.initialYaw,
          initialPitch: input.initialPitch ?? existing.initialPitch,
          initialFov: input.initialFov ?? existing.initialFov,
          sortOrder: input.sortOrder ?? existing.sortOrder,
        })
        .where(
          and(
            eq(scenes.id, sceneId),
            eq(scenes.tourId, tourId),
            eq(scenes.establishmentId, establishmentId)
          )
        )
        .returning();

      if (!updated) {
        throw new AppError(
          500,
          'INTERNAL_ERROR',
          'Impossible de mettre à jour la scène.'
        );
      }

      const hotspotRows = await tx
        .select({ id: hotspots.id })
        .from(hotspots)
        .where(
          and(
            eq(hotspots.sceneId, sceneId),
            eq(hotspots.establishmentId, establishmentId)
          )
        );

      await tx.insert(auditLogs).values({
        establishmentId,
        actorUserId,
        action: 'scene.updated',
        targetType: 'scene',
        targetId: sceneId,
        metadataJson: { tourId },
      });

      return mapSceneRowToView(updated, hotspotRows.length, storage);
    },
    { userId: actorUserId }
  );
}

export async function listSceneHotspots(
  establishmentId: string,
  tourId: string,
  sceneId: string
): Promise<HotspotView[]> {
  return withEstablishmentContext(establishmentId, async (tx) => {
    const sceneRows = await tx
      .select({ id: scenes.id })
      .from(scenes)
      .where(
        and(
          eq(scenes.id, sceneId),
          eq(scenes.tourId, tourId),
          eq(scenes.establishmentId, establishmentId)
        )
      )
      .limit(1);

    if (sceneRows.length === 0) {
      throw new AppError(404, 'NOT_FOUND', 'Scène introuvable.');
    }

    const rows = await tx
      .select()
      .from(hotspots)
      .where(
        and(
          eq(hotspots.sceneId, sceneId),
          eq(hotspots.establishmentId, establishmentId)
        )
      )
      .orderBy(asc(hotspots.sortOrder), asc(hotspots.createdAt));

    return rows.map(mapHotspotRowToView);
  });
}

export async function createSceneHotspot(
  establishmentId: string,
  tourId: string,
  sceneId: string,
  actorUserId: string,
  input: CreateHotspotInput
): Promise<HotspotView> {
  return withEstablishmentContext(
    establishmentId,
    async (tx) => {
      const sceneRows = await tx
        .select({ id: scenes.id })
        .from(scenes)
        .where(
          and(
            eq(scenes.id, sceneId),
            eq(scenes.tourId, tourId),
            eq(scenes.establishmentId, establishmentId)
          )
        )
        .limit(1);

      if (sceneRows.length === 0) {
        throw new AppError(404, 'NOT_FOUND', 'Scène introuvable.');
      }

      const resolvedTargetId =
        input.kind === 'navigation' ? input.targetSceneId : null;

      if (resolvedTargetId) {
        if (resolvedTargetId === sceneId) {
          throw new AppError(
            400,
            'VALIDATION_ERROR',
            'Un point de navigation doit mener vers une autre pièce.'
          );
        }
        const targetRows = await tx
          .select({ id: scenes.id })
          .from(scenes)
          .where(
            and(
              eq(scenes.id, resolvedTargetId),
              eq(scenes.tourId, tourId),
              eq(scenes.establishmentId, establishmentId)
            )
          )
          .limit(1);

        if (targetRows.length === 0) {
          throw new AppError(
            400,
            'VALIDATION_ERROR',
            'La scène de destination est introuvable dans cette visite.'
          );
        }
      }

      const existing = await tx
        .select({ sortOrder: hotspots.sortOrder })
        .from(hotspots)
        .where(
          and(
            eq(hotspots.sceneId, sceneId),
            eq(hotspots.establishmentId, establishmentId)
          )
        )
        .orderBy(desc(hotspots.sortOrder))
        .limit(1);

      const nextSortOrder = (existing[0]?.sortOrder ?? 0) + 1;

      const [created] = await tx
        .insert(hotspots)
        .values({
          establishmentId,
          sceneId,
          targetSceneId: resolvedTargetId,
          kind: input.kind,
          label: input.label,
          description: input.description ?? null,
          yaw: input.yaw,
          pitch: input.pitch,
          sortOrder: nextSortOrder,
        })
        .returning();

      if (!created) {
        throw new AppError(
          500,
          'INTERNAL_ERROR',
          'Impossible de créer le point cliquable.'
        );
      }

      await tx.insert(auditLogs).values({
        establishmentId,
        actorUserId,
        action: 'hotspot.created',
        targetType: 'hotspot',
        targetId: created.id,
        metadataJson: {
          tourId,
          sceneId,
          kind: created.kind,
          targetSceneId: created.targetSceneId,
        },
      });

      return mapHotspotRowToView(created);
    },
    { userId: actorUserId }
  );
}

export async function updateSceneHotspot(
  establishmentId: string,
  tourId: string,
  sceneId: string,
  hotspotId: string,
  actorUserId: string,
  patch: UpdateHotspotInput
): Promise<HotspotView> {
  return withEstablishmentContext(
    establishmentId,
    async (tx) => {
      const sceneRows = await tx
        .select({ id: scenes.id })
        .from(scenes)
        .where(
          and(
            eq(scenes.id, sceneId),
            eq(scenes.tourId, tourId),
            eq(scenes.establishmentId, establishmentId)
          )
        )
        .limit(1);

      if (sceneRows.length === 0) {
        throw new AppError(404, 'NOT_FOUND', 'Scène introuvable.');
      }

      const existingRows = await tx
        .select()
        .from(hotspots)
        .where(
          and(
            eq(hotspots.id, hotspotId),
            eq(hotspots.sceneId, sceneId),
            eq(hotspots.establishmentId, establishmentId)
          )
        )
        .limit(1);

      const existing = existingRows[0];
      if (!existing) {
        throw new AppError(404, 'NOT_FOUND', 'Point cliquable introuvable.');
      }

      const nextKind = patch.kind ?? existing.kind;
      const candidateTarget =
        patch.targetSceneId !== undefined
          ? patch.targetSceneId
          : existing.targetSceneId;
      const nextTargetId = nextKind === 'navigation' ? candidateTarget : null;

      if (nextKind === 'navigation' && !nextTargetId) {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          'Veuillez choisir la pièce de destination.'
        );
      }

      if (nextTargetId) {
        if (nextTargetId === sceneId) {
          throw new AppError(
            400,
            'VALIDATION_ERROR',
            'Un point de navigation doit mener vers une autre pièce.'
          );
        }
        const targetRows = await tx
          .select({ id: scenes.id })
          .from(scenes)
          .where(
            and(
              eq(scenes.id, nextTargetId),
              eq(scenes.tourId, tourId),
              eq(scenes.establishmentId, establishmentId)
            )
          )
          .limit(1);

        if (targetRows.length === 0) {
          throw new AppError(
            400,
            'VALIDATION_ERROR',
            'La scène de destination est introuvable dans cette visite.'
          );
        }
      }

      const [updated] = await tx
        .update(hotspots)
        .set({
          kind: nextKind,
          targetSceneId: nextTargetId,
          label: patch.label ?? existing.label,
          description:
            patch.description !== undefined
              ? patch.description
              : existing.description,
          yaw: patch.yaw ?? existing.yaw,
          pitch: patch.pitch ?? existing.pitch,
        })
        .where(
          and(
            eq(hotspots.id, hotspotId),
            eq(hotspots.sceneId, sceneId),
            eq(hotspots.establishmentId, establishmentId)
          )
        )
        .returning();

      if (!updated) {
        throw new AppError(
          500,
          'INTERNAL_ERROR',
          'Impossible de mettre à jour le point cliquable.'
        );
      }

      await tx.insert(auditLogs).values({
        establishmentId,
        actorUserId,
        action: 'hotspot.updated',
        targetType: 'hotspot',
        targetId: hotspotId,
        metadataJson: { tourId, sceneId },
      });

      return mapHotspotRowToView(updated);
    },
    { userId: actorUserId }
  );
}

export async function deleteSceneHotspot(
  establishmentId: string,
  tourId: string,
  sceneId: string,
  hotspotId: string,
  actorUserId: string
): Promise<void> {
  await withEstablishmentContext(
    establishmentId,
    async (tx) => {
      const sceneRows = await tx
        .select({ id: scenes.id })
        .from(scenes)
        .where(
          and(
            eq(scenes.id, sceneId),
            eq(scenes.tourId, tourId),
            eq(scenes.establishmentId, establishmentId)
          )
        )
        .limit(1);

      if (sceneRows.length === 0) {
        throw new AppError(404, 'NOT_FOUND', 'Scène introuvable.');
      }

      const deleted = await tx
        .delete(hotspots)
        .where(
          and(
            eq(hotspots.id, hotspotId),
            eq(hotspots.sceneId, sceneId),
            eq(hotspots.establishmentId, establishmentId)
          )
        )
        .returning({ id: hotspots.id });

      if (deleted.length === 0) {
        throw new AppError(404, 'NOT_FOUND', 'Point cliquable introuvable.');
      }

      await tx.insert(auditLogs).values({
        establishmentId,
        actorUserId,
        action: 'hotspot.deleted',
        targetType: 'hotspot',
        targetId: hotspotId,
        metadataJson: { tourId, sceneId },
      });
    },
    { userId: actorUserId }
  );
}

export interface PublishedEstablishmentInfo {
  id: string;
  slug: string;
  name: string;
  type: EstablishmentType;
  city: string;
  country: string;
  address: string | null;
  phone: string | null;
  description: string | null;
  brandingJson: EstablishmentBranding | null;
}

export interface PublishedTourDetailView {
  establishment: PublishedEstablishmentInfo;
  tour: TourSummaryView;
  scenes: SceneView[];
  hotspots: HotspotView[];
}

async function hydratePublishedTour(
  tx: Parameters<Parameters<typeof withPublicReadContext>[0]>[0],
  establishment: PublishedEstablishmentInfo,
  tourRow: typeof tours.$inferSelect,
  storage: StorageAdapter
): Promise<PublishedTourDetailView> {
  const sceneRows = await tx
    .select()
    .from(scenes)
    .where(
      and(
        eq(scenes.tourId, tourRow.id),
        eq(scenes.establishmentId, tourRow.establishmentId),
        eq(scenes.processingStatus, 'ready')
      )
    )
    .orderBy(asc(scenes.sortOrder), asc(scenes.createdAt));

  const sceneIds = sceneRows.map((s) => s.id);
  const hotspotRows =
    sceneIds.length > 0
      ? await tx
          .select()
          .from(hotspots)
          .where(
            and(
              eq(hotspots.establishmentId, tourRow.establishmentId),
              inArray(hotspots.sceneId, sceneIds)
            )
          )
          .orderBy(asc(hotspots.sortOrder), asc(hotspots.createdAt))
      : [];

  const hotspotCounts = new Map<string, number>();
  for (const h of hotspotRows) {
    hotspotCounts.set(h.sceneId, (hotspotCounts.get(h.sceneId) ?? 0) + 1);
  }

  const mappedScenes = sceneRows.map((s) =>
    mapSceneRowToView(s, hotspotCounts.get(s.id) ?? 0, storage)
  );
  const coverScene =
    mappedScenes.find((s) => s.id === tourRow.initialSceneId) ??
    mappedScenes[0] ??
    null;

  return {
    establishment,
    tour: {
      id: tourRow.id,
      establishmentId: tourRow.establishmentId,
      slug: tourRow.slug,
      title: tourRow.title,
      description: tourRow.description,
      level: tourRow.level,
      isPublished: tourRow.isPublished,
      qrCodeSlug: tourRow.qrCodeSlug,
      initialSceneId: tourRow.initialSceneId,
      scenesCount: mappedScenes.length,
      coverThumbnailUrl: coverScene?.thumbnailUrl ?? null,
      createdAt: tourRow.createdAt,
    },
    scenes: mappedScenes,
    hotspots: hotspotRows.map(mapHotspotRowToView),
  };
}

export async function getPublishedTourByQrSlug(
  qrCodeSlug: string,
  storage: StorageAdapter = getStorageAdapter()
): Promise<PublishedTourDetailView | null> {
  const cleanSlug = qrCodeSlug.trim();
  if (cleanSlug.length === 0 || cleanSlug.length > 120) {
    return null;
  }

  return withPublicReadContext(async (tx) => {
    const rows = await tx
      .select({
        tour: tours,
        establishment: {
          id: establishments.id,
          slug: establishments.slug,
          name: establishments.name,
          type: establishments.type,
          city: establishments.city,
          country: establishments.country,
          address: establishments.address,
          phone: establishments.phone,
          description: establishments.description,
          brandingJson: establishments.brandingJson,
        },
      })
      .from(tours)
      .innerJoin(establishments, eq(tours.establishmentId, establishments.id))
      .where(
        and(
          eq(tours.qrCodeSlug, cleanSlug),
          eq(tours.isPublished, true),
          eq(establishments.status, 'active')
        )
      )
      .limit(1);

    const match = rows[0];
    if (!match) {
      return null;
    }

    return hydratePublishedTour(tx, match.establishment, match.tour, storage);
  });
}

export async function getPublishedPrimaryTourByEstablishmentSlug(
  establishmentSlug: string,
  storage: StorageAdapter = getStorageAdapter()
): Promise<PublishedTourDetailView | null> {
  const cleanSlug = establishmentSlug.trim();
  if (cleanSlug.length === 0 || cleanSlug.length > 120) {
    return null;
  }

  return withPublicReadContext(async (tx) => {
    const rows = await tx
      .select({
        tour: tours,
        establishment: {
          id: establishments.id,
          slug: establishments.slug,
          name: establishments.name,
          type: establishments.type,
          city: establishments.city,
          country: establishments.country,
          address: establishments.address,
          phone: establishments.phone,
          description: establishments.description,
          brandingJson: establishments.brandingJson,
        },
      })
      .from(tours)
      .innerJoin(establishments, eq(tours.establishmentId, establishments.id))
      .where(
        and(
          eq(establishments.slug, cleanSlug),
          eq(establishments.status, 'active'),
          eq(tours.isPublished, true)
        )
      )
      .orderBy(desc(tours.publishedAt), asc(tours.createdAt))
      .limit(1);

    const match = rows[0];
    if (!match) {
      return null;
    }

    return hydratePublishedTour(tx, match.establishment, match.tour, storage);
  });
}

export async function canAccessQrCodeSlug(
  qrCodeSlug: string,
  session: AuthenticatedSession | null
): Promise<boolean> {
  const cleanSlug = qrCodeSlug.trim();
  if (cleanSlug.length === 0 || cleanSlug.length > 120) {
    return false;
  }

  const publicFound = await withPublicReadContext(async (tx) => {
    const rows = await tx
      .select({ id: tours.id })
      .from(tours)
      .where(and(eq(tours.qrCodeSlug, cleanSlug), eq(tours.isPublished, true)))
      .limit(1);
    return rows.length > 0;
  });

  if (publicFound) {
    return true;
  }

  if (!session) {
    return false;
  }

  for (const membership of session.memberships) {
    if (!hasPermission(membership.role, 'tours:read_draft')) {
      continue;
    }
    const foundInTenant = await withEstablishmentContext(
      membership.establishmentId,
      async (tx) => {
        const rows = await tx
          .select({ id: tours.id })
          .from(tours)
          .where(
            and(
              eq(tours.establishmentId, membership.establishmentId),
              eq(tours.qrCodeSlug, cleanSlug)
            )
          )
          .limit(1);
        return rows.length > 0;
      }
    );
    if (foundInTenant) {
      return true;
    }
  }

  return false;
}

