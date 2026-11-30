import crypto from 'node:crypto';
import { and, asc, desc, eq, inArray } from 'drizzle-orm';
import {
  withEstablishmentContext,
  withPublicReadContext,
} from '@/db/context';
import {
  auditLogs,
  bookableResources,
  establishments,
  immersiveSpaces,
  menuItems,
  spatialPins,
  tours,
  type CameraPreset3D,
  type EstablishmentBranding,
  type FloorplanConfig3D,
  type SpatialPinMetadata,
} from '@/db/schema';
import type {
  CurrencyCode,
  EstablishmentType,
  MemberRole,
  ResourceKind,
  SpatialFileFormat,
  SpatialPinKind,
} from '@/db/schema/enums';
import { hasPermission } from '@/lib/auth/permissions';
import { AppError } from '@/lib/errors';
import {
  getSpatialAssetContentType,
  validateSpatialAssetBuffer,
  type ValidatedSpatialAsset,
} from '@/lib/spatial/asset-validator';
import type {
  CreateImmersiveSpaceInput,
  CreateSpatialPinInput,
  ImmersiveLevel,
  UpdateImmersiveSpaceInput,
  UpdateSpatialPinInput,
} from '@/lib/spatial/schemas';
import {
  assertSafeStorageKey,
  getStorageAdapter,
  type StorageAdapter,
} from '@/lib/storage';

export interface SpatialPinResourceInfo {
  id: string;
  code: string;
  name: string;
  kind: ResourceKind;
  capacity: number;
  basePriceMinor: number;
  currency: CurrencyCode;
  isActive: boolean;
}

export interface SpatialPinMenuItemInfo {
  id: string;
  name: string;
  priceMinor: number;
  currency: CurrencyCode;
  isAvailable: boolean;
}

export interface SpatialPinView {
  id: string;
  establishmentId: string;
  spaceId: string;
  resourceId: string | null;
  menuItemId: string | null;
  kind: SpatialPinKind;
  label: string;
  description: string | null;
  posX: number;
  posY: number;
  posZ: number;
  color: string;
  metadataJson: SpatialPinMetadata | null;
  sortOrder: number;
  createdAt: Date;
  resource: SpatialPinResourceInfo | null;
  menuItem: SpatialPinMenuItemInfo | null;
}

export interface ImmersiveSpaceView {
  id: string;
  establishmentId: string;
  tourId: string | null;
  slug: string;
  title: string;
  description: string | null;
  level: ImmersiveLevel;
  fileFormat: SpatialFileFormat;
  hasPrimaryAsset: boolean;
  hasMobileAsset: boolean;
  fileSizeBytes: number;
  mobileFileSizeBytes: number;
  primaryAssetUrl: string | null;
  mobileAssetUrl: string | null;
  defaultCameraJson: CameraPreset3D | null;
  floorplanConfigJson: FloorplanConfig3D | null;
  isPublished: boolean;
  publishedAt: Date | null;
  sortOrder: number;
  pinsCount: number;
  createdAt: Date;
}

export interface PublicSpatialEstablishmentInfo {
  id: string;
  slug: string;
  name: string;
  type: EstablishmentType;
  city: string;
  brandingJson: EstablishmentBranding | null;
}

export interface ImmersiveSpaceDetailView {
  space: ImmersiveSpaceView;
  pins: SpatialPinView[];
}

export interface PublicImmersiveSpaceDetailView extends ImmersiveSpaceDetailView {
  establishment: PublicSpatialEstablishmentInfo;
}

type AssetUrlMode =
  | { type: 'workspace' }
  | { type: 'public'; establishmentSlug: string };

type SpaceRow = typeof immersiveSpaces.$inferSelect;
type PinRow = typeof spatialPins.$inferSelect;
type DbTransaction = Parameters<Parameters<typeof withEstablishmentContext>[1]>[0];

const DEFAULT_FLOORPLAN_CONFIG: FloorplanConfig3D = {
  widthMeters: 16,
  depthMeters: 12,
  wallHeightMeters: 3.0,
  floorColor: '#1f2824',
  wallColor: '#e8e0d2',
  zones: [],
};

function slugifySpaceTitle(title: string): string {
  const normalized = title
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return normalized.length > 0 ? normalized : 'espace-3d';
}

function resolveSpatialAssetUrl(
  row: SpaceRow,
  variant: 'primary' | 'mobile',
  mode: AssetUrlMode
): string | null {
  const key = variant === 'primary' ? row.modelAssetKey : row.mobileAssetKey;
  if (!key) {
    return null;
  }
  if (mode.type === 'workspace') {
    return `/api/establishments/${row.establishmentId}/spaces-3d/${row.id}/asset?variant=${variant}`;
  }
  return `/api/public/establishments/${mode.establishmentSlug}/spaces-3d/${row.slug}/asset?variant=${variant}`;
}

function mapSpaceRowToView(
  row: SpaceRow,
  pinsCount: number,
  mode: AssetUrlMode
): ImmersiveSpaceView {
  const level: ImmersiveLevel = row.level === 'scan_3d' ? 'scan_3d' : 'model_3d';
  return {
    id: row.id,
    establishmentId: row.establishmentId,
    tourId: row.tourId,
    slug: row.slug,
    title: row.title,
    description: row.description,
    level,
    fileFormat: row.fileFormat,
    hasPrimaryAsset: Boolean(row.modelAssetKey),
    hasMobileAsset: Boolean(row.mobileAssetKey),
    fileSizeBytes: row.fileSizeBytes,
    mobileFileSizeBytes: row.mobileFileSizeBytes,
    primaryAssetUrl: resolveSpatialAssetUrl(row, 'primary', mode),
    mobileAssetUrl: resolveSpatialAssetUrl(row, 'mobile', mode),
    defaultCameraJson: row.defaultCameraJson,
    floorplanConfigJson: row.floorplanConfigJson,
    isPublished: row.isPublished,
    publishedAt: row.publishedAt,
    sortOrder: row.sortOrder,
    pinsCount,
    createdAt: row.createdAt,
  };
}

function getContentTypeForSpatialKey(key: string): string {
  const lower = key.toLowerCase();
  if (lower.endsWith('.glb')) return getSpatialAssetContentType('glb');
  if (lower.endsWith('.gltf')) return getSpatialAssetContentType('gltf');
  if (lower.endsWith('.ply')) return getSpatialAssetContentType('ply');
  if (lower.endsWith('.splat')) return getSpatialAssetContentType('splat');
  return 'application/octet-stream';
}

async function hydrateSpatialPins(
  tx: DbTransaction,
  establishmentId: string,
  pinRows: PinRow[]
): Promise<SpatialPinView[]> {
  if (pinRows.length === 0) {
    return [];
  }

  const resourceIds = Array.from(
    new Set(pinRows.map((p) => p.resourceId).filter((id): id is string => Boolean(id)))
  );
  const menuItemIds = Array.from(
    new Set(pinRows.map((p) => p.menuItemId).filter((id): id is string => Boolean(id)))
  );

  const resourceMap = new Map<string, SpatialPinResourceInfo>();
  if (resourceIds.length > 0) {
    const resourceRows = await tx
      .select({
        id: bookableResources.id,
        code: bookableResources.code,
        name: bookableResources.name,
        kind: bookableResources.kind,
        capacity: bookableResources.capacity,
        basePriceMinor: bookableResources.basePriceMinor,
        currency: bookableResources.currency,
        isActive: bookableResources.isActive,
      })
      .from(bookableResources)
      .where(
        and(
          eq(bookableResources.establishmentId, establishmentId),
          inArray(bookableResources.id, resourceIds)
        )
      );
    for (const r of resourceRows) {
      resourceMap.set(r.id, r);
    }
  }

  const menuItemMap = new Map<string, SpatialPinMenuItemInfo>();
  if (menuItemIds.length > 0) {
    const menuRows = await tx
      .select({
        id: menuItems.id,
        name: menuItems.name,
        priceMinor: menuItems.priceMinor,
        currency: menuItems.currency,
        isAvailable: menuItems.isAvailable,
      })
      .from(menuItems)
      .where(
        and(
          eq(menuItems.establishmentId, establishmentId),
          inArray(menuItems.id, menuItemIds)
        )
      );
    for (const m of menuRows) {
      menuItemMap.set(m.id, m);
    }
  }

  return pinRows.map((row): SpatialPinView => ({
    id: row.id,
    establishmentId: row.establishmentId,
    spaceId: row.spaceId,
    resourceId: row.resourceId,
    menuItemId: row.menuItemId,
    kind: row.kind,
    label: row.label,
    description: row.description,
    posX: row.posX,
    posY: row.posY,
    posZ: row.posZ,
    color: row.color,
    metadataJson: row.metadataJson,
    sortOrder: row.sortOrder,
    createdAt: row.createdAt,
    resource: row.resourceId ? (resourceMap.get(row.resourceId) ?? null) : null,
    menuItem: row.menuItemId ? (menuItemMap.get(row.menuItemId) ?? null) : null,
  }));
}

async function assertTourBelongsToEstablishment(
  tx: DbTransaction,
  establishmentId: string,
  tourId: string
): Promise<void> {
  const rows = await tx
    .select({ id: tours.id })
    .from(tours)
    .where(and(eq(tours.id, tourId), eq(tours.establishmentId, establishmentId)))
    .limit(1);
  if (rows.length === 0) {
    throw new AppError(
      404,
      'NOT_FOUND',
      'Visite 360° introuvable pour cet établissement.'
    );
  }
}

async function assertPinLinksBelongToEstablishment(
  tx: DbTransaction,
  establishmentId: string,
  resourceId: string | null | undefined,
  menuItemId: string | null | undefined
): Promise<void> {
  if (resourceId) {
    const resourceRows = await tx
      .select({ id: bookableResources.id })
      .from(bookableResources)
      .where(
        and(
          eq(bookableResources.id, resourceId),
          eq(bookableResources.establishmentId, establishmentId)
        )
      )
      .limit(1);
    if (resourceRows.length === 0) {
      throw new AppError(
        404,
        'NOT_FOUND',
        'Ressource réservable introuvable dans cet établissement.'
      );
    }
  }

  if (menuItemId) {
    const itemRows = await tx
      .select({ id: menuItems.id })
      .from(menuItems)
      .where(
        and(
          eq(menuItems.id, menuItemId),
          eq(menuItems.establishmentId, establishmentId)
        )
      )
      .limit(1);
    if (itemRows.length === 0) {
      throw new AppError(
        404,
        'NOT_FOUND',
        'Article du menu introuvable dans cet établissement.'
      );
    }
  }
}

export async function countEstablishmentSpatialSummary(
  establishmentId: string
): Promise<{
  totalSpacesCount: number;
  publishedSpacesCount: number;
  totalPinsCount: number;
}> {
  return withEstablishmentContext(establishmentId, async (tx) => {
    const [spaceRows, pinRows] = await Promise.all([
      tx
        .select({
          id: immersiveSpaces.id,
          isPublished: immersiveSpaces.isPublished,
        })
        .from(immersiveSpaces)
        .where(eq(immersiveSpaces.establishmentId, establishmentId)),
      tx
        .select({ id: spatialPins.id })
        .from(spatialPins)
        .where(eq(spatialPins.establishmentId, establishmentId)),
    ]);

    return {
      totalSpacesCount: spaceRows.length,
      publishedSpacesCount: spaceRows.filter((s) => s.isPublished).length,
      totalPinsCount: pinRows.length,
    };
  });
}

export async function listEstablishmentImmersiveSpaces(
  establishmentId: string
): Promise<ImmersiveSpaceView[]> {
  return withEstablishmentContext(establishmentId, async (tx) => {
    const rows = await tx
      .select()
      .from(immersiveSpaces)
      .where(eq(immersiveSpaces.establishmentId, establishmentId))
      .orderBy(asc(immersiveSpaces.sortOrder), desc(immersiveSpaces.createdAt));

    const pinRows = await tx
      .select({ spaceId: spatialPins.spaceId })
      .from(spatialPins)
      .where(eq(spatialPins.establishmentId, establishmentId));

    const countBySpace = new Map<string, number>();
    for (const p of pinRows) {
      countBySpace.set(p.spaceId, (countBySpace.get(p.spaceId) ?? 0) + 1);
    }

    return rows.map((row) =>
      mapSpaceRowToView(row, countBySpace.get(row.id) ?? 0, {
        type: 'workspace',
      })
    );
  });
}

export async function getEstablishmentImmersiveSpaceById(
  establishmentId: string,
  spaceId: string
): Promise<ImmersiveSpaceDetailView> {
  return withEstablishmentContext(establishmentId, async (tx) => {
    const rows = await tx
      .select()
      .from(immersiveSpaces)
      .where(
        and(
          eq(immersiveSpaces.id, spaceId),
          eq(immersiveSpaces.establishmentId, establishmentId)
        )
      )
      .limit(1);

    const space = rows[0];
    if (!space) {
      throw new AppError(404, 'NOT_FOUND', 'Espace 3D introuvable.');
    }

    const pinRows = await tx
      .select()
      .from(spatialPins)
      .where(
        and(
          eq(spatialPins.spaceId, spaceId),
          eq(spatialPins.establishmentId, establishmentId)
        )
      )
      .orderBy(asc(spatialPins.sortOrder), asc(spatialPins.createdAt));

    const pins = await hydrateSpatialPins(tx, establishmentId, pinRows);

    return {
      space: mapSpaceRowToView(space, pins.length, { type: 'workspace' }),
      pins,
    };
  });
}

export async function createImmersiveSpace(
  establishmentId: string,
  actorUserId: string,
  input: CreateImmersiveSpaceInput
): Promise<ImmersiveSpaceView> {
  const baseSlug = slugifySpaceTitle(input.title);
  const randomSuffix = () => crypto.randomBytes(2).toString('hex');

  const insertAttempt = async (slug: string): Promise<ImmersiveSpaceView> => {
    return withEstablishmentContext(
      establishmentId,
      async (tx) => {
        if (input.tourId) {
          await assertTourBelongsToEstablishment(tx, establishmentId, input.tourId);
        }

        const floorplanConfig =
          input.floorplanConfigJson !== undefined
            ? input.floorplanConfigJson
            : input.level === 'model_3d'
              ? DEFAULT_FLOORPLAN_CONFIG
              : null;

        const [created] = await tx
          .insert(immersiveSpaces)
          .values({
            establishmentId,
            tourId: input.tourId ?? null,
            slug,
            title: input.title,
            description: input.description ?? null,
            level: input.level,
            fileFormat: 'procedural_plan',
            defaultCameraJson: input.defaultCameraJson ?? null,
            floorplanConfigJson: floorplanConfig,
            sortOrder: input.sortOrder ?? 0,
            isPublished: false,
          })
          .returning();

        if (!created) {
          throw new AppError(
            500,
            'INTERNAL_ERROR',
            "Impossible de créer l'espace 3D."
          );
        }

        await tx.insert(auditLogs).values({
          establishmentId,
          actorUserId,
          action: 'spatial_space.created',
          targetType: 'immersive_space',
          targetId: created.id,
          metadataJson: { slug: created.slug, level: created.level },
        });

        return mapSpaceRowToView(created, 0, { type: 'workspace' });
      },
      { userId: actorUserId }
    );
  };

  try {
    return await insertAttempt(baseSlug);
  } catch (error) {
    const code =
      error && typeof error === 'object' && 'code' in error
        ? error.code
        : undefined;
    if (code === '23505') {
      return insertAttempt(`${baseSlug.slice(0, 42)}-${randomSuffix()}`);
    }
    throw error;
  }
}

export async function updateImmersiveSpace(
  establishmentId: string,
  actorUserId: string,
  actorRole: MemberRole,
  spaceId: string,
  input: UpdateImmersiveSpaceInput
): Promise<ImmersiveSpaceView> {
  if (
    input.isPublished !== undefined &&
    !hasPermission(actorRole, 'spatial:publish')
  ) {
    throw new AppError(
      403,
      'FORBIDDEN',
      'Seul un propriétaire ou gérant peut publier ou dépublier un espace 3D.'
    );
  }

  return withEstablishmentContext(
    establishmentId,
    async (tx) => {
      const existingRows = await tx
        .select()
        .from(immersiveSpaces)
        .where(
          and(
            eq(immersiveSpaces.id, spaceId),
            eq(immersiveSpaces.establishmentId, establishmentId)
          )
        )
        .limit(1);

      const existing = existingRows[0];
      if (!existing) {
        throw new AppError(404, 'NOT_FOUND', 'Espace 3D introuvable.');
      }

      if (input.tourId) {
        await assertTourBelongsToEstablishment(tx, establishmentId, input.tourId);
      }

      const nextFloorplan =
        input.floorplanConfigJson !== undefined
          ? input.floorplanConfigJson
          : existing.floorplanConfigJson;

      if (input.isPublished === true) {
        const ready =
          existing.fileFormat === 'procedural_plan'
            ? Boolean(nextFloorplan || existing.modelAssetKey)
            : Boolean(existing.modelAssetKey);

        if (!ready) {
          throw new AppError(
            400,
            'VALIDATION_ERROR',
            'Importez un fichier 3D (.glb, .gltf, .ply ou .splat) ou configurez le plan avant de publier.'
          );
        }
      }

      const nextIsPublished = input.isPublished ?? existing.isPublished;
      const publishedAt =
        input.isPublished === undefined
          ? existing.publishedAt
          : input.isPublished
            ? existing.publishedAt ?? new Date()
            : null;

      const [updated] = await tx
        .update(immersiveSpaces)
        .set({
          title: input.title ?? existing.title,
          description:
            input.description !== undefined
              ? input.description
              : existing.description,
          level: input.level ?? existing.level,
          tourId: input.tourId !== undefined ? input.tourId : existing.tourId,
          defaultCameraJson:
            input.defaultCameraJson !== undefined
              ? input.defaultCameraJson
              : existing.defaultCameraJson,
          floorplanConfigJson: nextFloorplan,
          sortOrder: input.sortOrder ?? existing.sortOrder,
          isPublished: nextIsPublished,
          publishedAt,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(immersiveSpaces.id, spaceId),
            eq(immersiveSpaces.establishmentId, establishmentId)
          )
        )
        .returning();

      if (!updated) {
        throw new AppError(404, 'NOT_FOUND', 'Espace 3D introuvable.');
      }

      const pinRows = await tx
        .select({ id: spatialPins.id })
        .from(spatialPins)
        .where(
          and(
            eq(spatialPins.spaceId, spaceId),
            eq(spatialPins.establishmentId, establishmentId)
          )
        );

      const action =
        input.isPublished === true
          ? 'spatial_space.published'
          : input.isPublished === false
            ? 'spatial_space.unpublished'
            : 'spatial_space.updated';

      await tx.insert(auditLogs).values({
        establishmentId,
        actorUserId,
        action,
        targetType: 'immersive_space',
        targetId: updated.id,
        metadataJson: { isPublished: updated.isPublished },
      });

      return mapSpaceRowToView(updated, pinRows.length, { type: 'workspace' });
    },
    { userId: actorUserId }
  );
}

export async function deleteImmersiveSpace(
  establishmentId: string,
  actorUserId: string,
  spaceId: string,
  storage: StorageAdapter = getStorageAdapter()
): Promise<void> {
  await withEstablishmentContext(
    establishmentId,
    async (tx) => {
      const [deleted] = await tx
        .delete(immersiveSpaces)
        .where(
          and(
            eq(immersiveSpaces.id, spaceId),
            eq(immersiveSpaces.establishmentId, establishmentId)
          )
        )
        .returning({ id: immersiveSpaces.id, slug: immersiveSpaces.slug });

      if (!deleted) {
        throw new AppError(404, 'NOT_FOUND', 'Espace 3D introuvable.');
      }

      await tx.insert(auditLogs).values({
        establishmentId,
        actorUserId,
        action: 'spatial_space.deleted',
        targetType: 'immersive_space',
        targetId: deleted.id,
        metadataJson: { slug: deleted.slug },
      });
    },
    { userId: actorUserId }
  );

  await storage.deletePrefix(`${establishmentId}/spaces-3d/${spaceId}/`);
}

export async function uploadImmersiveSpaceAsset(
  establishmentId: string,
  actorUserId: string,
  spaceId: string,
  variant: 'primary' | 'mobile',
  filename: string,
  buffer: Buffer,
  storage: StorageAdapter = getStorageAdapter()
): Promise<{ space: ImmersiveSpaceView; asset: ValidatedSpatialAsset }> {
  const validated = validateSpatialAssetBuffer(filename, buffer);
  const newKey = assertSafeStorageKey(
    `${establishmentId}/spaces-3d/${spaceId}/${variant}.${validated.extension}`
  );

  let previousKeyToDelete: string | null = null;

  await storage.putObject({
    key: newKey,
    body: buffer,
    contentType: validated.contentType,
    cacheControl: 'private, max-age=300',
  });

  try {
    const spaceView = await withEstablishmentContext(
      establishmentId,
      async (tx) => {
        const existingRows = await tx
          .select()
          .from(immersiveSpaces)
          .where(
            and(
              eq(immersiveSpaces.id, spaceId),
              eq(immersiveSpaces.establishmentId, establishmentId)
            )
          )
          .limit(1);

        const existing = existingRows[0];
        if (!existing) {
          throw new AppError(404, 'NOT_FOUND', 'Espace 3D introuvable.');
        }

        const prevKey =
          variant === 'primary' ? existing.modelAssetKey : existing.mobileAssetKey;
        if (
          prevKey &&
          prevKey !== newKey &&
          prevKey.startsWith(`${establishmentId}/spaces-3d/${spaceId}/`)
        ) {
          previousKeyToDelete = prevKey;
        }

        const patch =
          variant === 'primary'
            ? {
                fileFormat: validated.format,
                modelAssetKey: newKey,
                fileSizeBytes: validated.sizeBytes,
                updatedAt: new Date(),
              }
            : {
                mobileAssetKey: newKey,
                mobileFileSizeBytes: validated.sizeBytes,
                updatedAt: new Date(),
              };

        const [updated] = await tx
          .update(immersiveSpaces)
          .set(patch)
          .where(
            and(
              eq(immersiveSpaces.id, spaceId),
              eq(immersiveSpaces.establishmentId, establishmentId)
            )
          )
          .returning();

        if (!updated) {
          throw new AppError(404, 'NOT_FOUND', 'Espace 3D introuvable.');
        }

        const pinRows = await tx
          .select({ id: spatialPins.id })
          .from(spatialPins)
          .where(
            and(
              eq(spatialPins.spaceId, spaceId),
              eq(spatialPins.establishmentId, establishmentId)
            )
          );

        await tx.insert(auditLogs).values({
          establishmentId,
          actorUserId,
          action: 'spatial_space.asset_uploaded',
          targetType: 'immersive_space',
          targetId: spaceId,
          metadataJson: {
            variant,
            format: validated.format,
            sizeBytes: validated.sizeBytes,
          },
        });

        return mapSpaceRowToView(updated, pinRows.length, { type: 'workspace' });
      },
      { userId: actorUserId }
    );

    if (previousKeyToDelete) {
      await storage.deleteObject(previousKeyToDelete);
    }

    return { space: spaceView, asset: validated };
  } catch (error) {
    await storage.deleteObject(newKey);
    throw error;
  }
}

export async function createSpatialPin(
  establishmentId: string,
  actorUserId: string,
  spaceId: string,
  input: CreateSpatialPinInput
): Promise<SpatialPinView> {
  return withEstablishmentContext(
    establishmentId,
    async (tx) => {
      const spaceRows = await tx
        .select({ id: immersiveSpaces.id })
        .from(immersiveSpaces)
        .where(
          and(
            eq(immersiveSpaces.id, spaceId),
            eq(immersiveSpaces.establishmentId, establishmentId)
          )
        )
        .limit(1);

      if (spaceRows.length === 0) {
        throw new AppError(404, 'NOT_FOUND', 'Espace 3D introuvable.');
      }

      await assertPinLinksBelongToEstablishment(
        tx,
        establishmentId,
        input.resourceId,
        input.menuItemId
      );

      const [created] = await tx
        .insert(spatialPins)
        .values({
          establishmentId,
          spaceId,
          resourceId: input.resourceId ?? null,
          menuItemId: input.menuItemId ?? null,
          kind: input.kind,
          label: input.label,
          description: input.description ?? null,
          posX: input.posX,
          posY: input.posY,
          posZ: input.posZ,
          color: input.color,
          metadataJson: input.metadataJson ?? null,
          sortOrder: input.sortOrder ?? 0,
        })
        .returning();

      if (!created) {
        throw new AppError(
          500,
          'INTERNAL_ERROR',
          'Impossible de créer le repère 3D.'
        );
      }

      await tx.insert(auditLogs).values({
        establishmentId,
        actorUserId,
        action: 'spatial_pin.created',
        targetType: 'spatial_pin',
        targetId: created.id,
        metadataJson: { spaceId, kind: created.kind, label: created.label },
      });

      const hydrated = await hydrateSpatialPins(tx, establishmentId, [created]);
      return hydrated[0]!;
    },
    { userId: actorUserId }
  );
}

export async function updateSpatialPin(
  establishmentId: string,
  actorUserId: string,
  spaceId: string,
  pinId: string,
  input: UpdateSpatialPinInput
): Promise<SpatialPinView> {
  return withEstablishmentContext(
    establishmentId,
    async (tx) => {
      const existingRows = await tx
        .select()
        .from(spatialPins)
        .where(
          and(
            eq(spatialPins.id, pinId),
            eq(spatialPins.spaceId, spaceId),
            eq(spatialPins.establishmentId, establishmentId)
          )
        )
        .limit(1);

      const existing = existingRows[0];
      if (!existing) {
        throw new AppError(404, 'NOT_FOUND', 'Repère 3D introuvable.');
      }

      await assertPinLinksBelongToEstablishment(
        tx,
        establishmentId,
        input.resourceId,
        input.menuItemId
      );

      const [updated] = await tx
        .update(spatialPins)
        .set({
          kind: input.kind ?? existing.kind,
          label: input.label ?? existing.label,
          description:
            input.description !== undefined
              ? input.description
              : existing.description,
          resourceId:
            input.resourceId !== undefined
              ? input.resourceId
              : existing.resourceId,
          menuItemId:
            input.menuItemId !== undefined
              ? input.menuItemId
              : existing.menuItemId,
          posX: input.posX ?? existing.posX,
          posY: input.posY ?? existing.posY,
          posZ: input.posZ ?? existing.posZ,
          color: input.color ?? existing.color,
          metadataJson:
            input.metadataJson !== undefined
              ? input.metadataJson
              : existing.metadataJson,
          sortOrder: input.sortOrder ?? existing.sortOrder,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(spatialPins.id, pinId),
            eq(spatialPins.spaceId, spaceId),
            eq(spatialPins.establishmentId, establishmentId)
          )
        )
        .returning();

      if (!updated) {
        throw new AppError(404, 'NOT_FOUND', 'Repère 3D introuvable.');
      }

      await tx.insert(auditLogs).values({
        establishmentId,
        actorUserId,
        action: 'spatial_pin.updated',
        targetType: 'spatial_pin',
        targetId: updated.id,
        metadataJson: { spaceId },
      });

      const hydrated = await hydrateSpatialPins(tx, establishmentId, [updated]);
      return hydrated[0]!;
    },
    { userId: actorUserId }
  );
}

export async function deleteSpatialPin(
  establishmentId: string,
  actorUserId: string,
  spaceId: string,
  pinId: string
): Promise<void> {
  await withEstablishmentContext(
    establishmentId,
    async (tx) => {
      const [deleted] = await tx
        .delete(spatialPins)
        .where(
          and(
            eq(spatialPins.id, pinId),
            eq(spatialPins.spaceId, spaceId),
            eq(spatialPins.establishmentId, establishmentId)
          )
        )
        .returning({ id: spatialPins.id });

      if (!deleted) {
        throw new AppError(404, 'NOT_FOUND', 'Repère 3D introuvable.');
      }

      await tx.insert(auditLogs).values({
        establishmentId,
        actorUserId,
        action: 'spatial_pin.deleted',
        targetType: 'spatial_pin',
        targetId: deleted.id,
        metadataJson: { spaceId },
      });
    },
    { userId: actorUserId }
  );
}

export async function getEstablishmentImmersiveSpaceAssetObject(
  establishmentId: string,
  spaceId: string,
  variant: 'primary' | 'mobile',
  storage: StorageAdapter = getStorageAdapter()
): Promise<{ body: Buffer; contentType: string }> {
  const assetKey = await withEstablishmentContext(establishmentId, async (tx) => {
    const rows = await tx
      .select({
        modelAssetKey: immersiveSpaces.modelAssetKey,
        mobileAssetKey: immersiveSpaces.mobileAssetKey,
      })
      .from(immersiveSpaces)
      .where(
        and(
          eq(immersiveSpaces.id, spaceId),
          eq(immersiveSpaces.establishmentId, establishmentId)
        )
      )
      .limit(1);

    const row = rows[0];
    if (!row) {
      throw new AppError(404, 'NOT_FOUND', 'Espace 3D introuvable.');
    }

    const chosen =
      variant === 'mobile'
        ? (row.mobileAssetKey ?? row.modelAssetKey)
        : row.modelAssetKey;

    if (!chosen) {
      throw new AppError(
        404,
        'NOT_FOUND',
        'Aucun fichier 3D n’est associé à cet espace.'
      );
    }

    return assertSafeStorageKey(chosen);
  });

  const stored = await storage.getObject(assetKey);
  if (!stored) {
    throw new AppError(404, 'NOT_FOUND', 'Fichier 3D introuvable dans le stockage.');
  }

  return {
    body: stored.body,
    contentType: getContentTypeForSpatialKey(assetKey),
  };
}

export async function listPublicImmersiveSpacesByEstablishmentSlug(
  establishmentSlug: string
): Promise<{
  establishment: PublicSpatialEstablishmentInfo;
  spaces: ImmersiveSpaceDetailView[];
} | null> {
  return withPublicReadContext(async (tx) => {
    const estRows = await tx
      .select({
        id: establishments.id,
        slug: establishments.slug,
        name: establishments.name,
        type: establishments.type,
        city: establishments.city,
        brandingJson: establishments.brandingJson,
      })
      .from(establishments)
      .where(
        and(
          eq(establishments.slug, establishmentSlug),
          eq(establishments.status, 'active')
        )
      )
      .limit(1);

    const establishment = estRows[0];
    if (!establishment) {
      return null;
    }

    const spaceRows = await tx
      .select()
      .from(immersiveSpaces)
      .where(
        and(
          eq(immersiveSpaces.establishmentId, establishment.id),
          eq(immersiveSpaces.isPublished, true)
        )
      )
      .orderBy(asc(immersiveSpaces.sortOrder), desc(immersiveSpaces.createdAt));

    if (spaceRows.length === 0) {
      return { establishment, spaces: [] };
    }

    const allPinRows = await tx
      .select()
      .from(spatialPins)
      .where(
        and(
          eq(spatialPins.establishmentId, establishment.id),
          inArray(
            spatialPins.spaceId,
            spaceRows.map((s) => s.id)
          )
        )
      )
      .orderBy(asc(spatialPins.sortOrder), asc(spatialPins.createdAt));

    const hydratedPins = await hydrateSpatialPins(
      tx,
      establishment.id,
      allPinRows
    );
    const pinsBySpace = new Map<string, SpatialPinView[]>();
    for (const pin of hydratedPins) {
      const list = pinsBySpace.get(pin.spaceId) ?? [];
      list.push(pin);
      pinsBySpace.set(pin.spaceId, list);
    }

    const spaces = spaceRows.map((row): ImmersiveSpaceDetailView => {
      const pins = pinsBySpace.get(row.id) ?? [];
      return {
        space: mapSpaceRowToView(row, pins.length, {
          type: 'public',
          establishmentSlug: establishment.slug,
        }),
        pins,
      };
    });

    return { establishment, spaces };
  });
}

export async function getPublicImmersiveSpaceBySlug(
  establishmentSlug: string,
  spaceSlug: string
): Promise<PublicImmersiveSpaceDetailView | null> {
  const result = await listPublicImmersiveSpacesByEstablishmentSlug(
    establishmentSlug
  );
  if (!result) {
    return null;
  }

  const matched = result.spaces.find((item) => item.space.slug === spaceSlug);
  if (!matched) {
    return null;
  }

  return {
    establishment: result.establishment,
    space: matched.space,
    pins: matched.pins,
  };
}

export async function getPublicImmersiveSpaceAssetObject(
  establishmentSlug: string,
  spaceSlug: string,
  variant: 'primary' | 'mobile',
  storage: StorageAdapter = getStorageAdapter()
): Promise<{ body: Buffer; contentType: string }> {
  const assetKey = await withPublicReadContext(async (tx) => {
    const rows = await tx
      .select({
        modelAssetKey: immersiveSpaces.modelAssetKey,
        mobileAssetKey: immersiveSpaces.mobileAssetKey,
      })
      .from(immersiveSpaces)
      .innerJoin(
        establishments,
        eq(establishments.id, immersiveSpaces.establishmentId)
      )
      .where(
        and(
          eq(establishments.slug, establishmentSlug),
          eq(establishments.status, 'active'),
          eq(immersiveSpaces.slug, spaceSlug),
          eq(immersiveSpaces.isPublished, true)
        )
      )
      .limit(1);

    const row = rows[0];
    if (!row) {
      throw new AppError(
        404,
        'NOT_FOUND',
        'Modèle 3D introuvable ou non publié.'
      );
    }

    const chosen =
      variant === 'mobile'
        ? (row.mobileAssetKey ?? row.modelAssetKey)
        : row.modelAssetKey;

    if (!chosen) {
      throw new AppError(
        404,
        'NOT_FOUND',
        'Aucun actif 3D disponible pour cet espace.'
      );
    }

    return assertSafeStorageKey(chosen);
  });

  const stored = await storage.getObject(assetKey);
  if (!stored) {
    throw new AppError(404, 'NOT_FOUND', 'Fichier 3D introuvable.');
  }

  return {
    body: stored.body,
    contentType: getContentTypeForSpatialKey(assetKey),
  };
}

