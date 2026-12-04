import crypto from 'node:crypto';
import { and, asc, eq, inArray } from 'drizzle-orm';
import {
  withEstablishmentContext,
  withPublicReadContext,
} from '@/db/context';
import {
  auditLogs,
  deliveryZones,
  establishments,
  menuCategories,
  menuItems,
  tours,
} from '@/db/schema';
import {
  mapDeliveryZoneRow,
  type DeliveryZoneView,
} from './delivery';
import type { CurrencyCode, EstablishmentType } from '@/db/schema/enums';
import { hasPermission } from '@/lib/auth/permissions';
import type { AuthenticatedSession } from '@/lib/auth/session';
import { AppError } from '@/lib/errors';
import { processMenuItemImage } from '@/lib/media/menu-image-processor';
import { getStorageAdapter, type StorageAdapter } from '@/lib/storage';
import type {
  CreateMenuCategoryInput,
  CreateMenuItemInput,
  UpdateMenuCategoryInput,
  UpdateMenuItemInput,
} from '@/lib/menu/schemas';

export interface MenuCategoryView {
  id: string;
  establishmentId: string;
  name: string;
  description: string | null;
  sortOrder: number;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface MenuItemView {
  id: string;
  establishmentId: string;
  categoryId: string;
  name: string;
  description: string | null;
  priceMinor: number;
  currency: CurrencyCode;
  imageKey: string | null;
  /** URL servie de la photo du plat (null : illustration par défaut). */
  imageUrl: string | null;
  prepTimeMinutes: number | null;
  isAvailable: boolean;
  isFeatured: boolean;
  sortOrder: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface EstablishmentMenuView {
  establishment: {
    id: string;
    slug: string;
    name: string;
    type: EstablishmentType;
    city: string;
    country: string;
    defaultCurrency: CurrencyCode;
  };
  categories: MenuCategoryView[];
  items: MenuItemView[];
}

export interface PublicMenuView {
  establishment: {
    id: string;
    slug: string;
    name: string;
    type: EstablishmentType;
    city: string;
    country: string;
    description: string | null;
    tagline: string | null;
    coverImageUrl: string | null;
  };
  publishedTourQrSlug: string | null;
  categories: MenuCategoryView[];
  items: MenuItemView[];
  deliveryZones: DeliveryZoneView[];
}

function mapCategoryRow(
  row: typeof menuCategories.$inferSelect
): MenuCategoryView {
  return {
    id: row.id,
    establishmentId: row.establishmentId,
    name: row.name,
    description: row.description,
    sortOrder: row.sortOrder,
    isActive: row.isActive,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function mapItemRow(row: typeof menuItems.$inferSelect): MenuItemView {
  return {
    id: row.id,
    establishmentId: row.establishmentId,
    categoryId: row.categoryId,
    name: row.name,
    description: row.description,
    priceMinor: row.priceMinor,
    currency: row.currency,
    imageKey: row.imageKey,
    imageUrl: row.imageKey ? getStorageAdapter().getMediaUrl(row.imageKey) : null,
    prepTimeMinutes: row.prepTimeMinutes,
    isAvailable: row.isAvailable,
    isFeatured: row.isFeatured,
    sortOrder: row.sortOrder,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export async function listEstablishmentMenu(
  establishmentId: string
): Promise<EstablishmentMenuView> {
  return withEstablishmentContext(establishmentId, async (tx) => {
    const estRows = await tx
      .select({
        id: establishments.id,
        slug: establishments.slug,
        name: establishments.name,
        type: establishments.type,
        city: establishments.city,
        country: establishments.country,
      })
      .from(establishments)
      .where(eq(establishments.id, establishmentId))
      .limit(1);

    const est = estRows[0];
    if (!est) {
      throw new AppError(404, 'NOT_FOUND', 'Établissement introuvable.');
    }

    const categoryRows = await tx
      .select()
      .from(menuCategories)
      .where(eq(menuCategories.establishmentId, establishmentId))
      .orderBy(asc(menuCategories.sortOrder), asc(menuCategories.createdAt));

    const itemRows = await tx
      .select()
      .from(menuItems)
      .where(eq(menuItems.establishmentId, establishmentId))
      .orderBy(asc(menuItems.sortOrder), asc(menuItems.createdAt));

    const defaultCurrency: CurrencyCode = itemRows[0]?.currency ?? 'XOF';

    return {
      establishment: {
        ...est,
        defaultCurrency,
      },
      categories: categoryRows.map(mapCategoryRow),
      items: itemRows.map(mapItemRow),
    };
  });
}

export async function createMenuCategory(
  establishmentId: string,
  actorUserId: string,
  input: CreateMenuCategoryInput
): Promise<MenuCategoryView> {
  return withEstablishmentContext(
    establishmentId,
    async (tx) => {
      const [created] = await tx
        .insert(menuCategories)
        .values({
          establishmentId,
          name: input.name,
          description: input.description ?? null,
          sortOrder: input.sortOrder,
          isActive: input.isActive,
        })
        .returning();

      if (!created) {
        throw new AppError(
          500,
          'INTERNAL_ERROR',
          'Impossible de créer la catégorie du menu.'
        );
      }

      await tx.insert(auditLogs).values({
        establishmentId,
        actorUserId,
        action: 'menu.category_created',
        targetType: 'menu_category',
        targetId: created.id,
        metadataJson: {
          name: created.name,
          sortOrder: created.sortOrder,
          isActive: created.isActive,
        },
      });

      return mapCategoryRow(created);
    },
    { userId: actorUserId }
  );
}

export async function updateMenuCategory(
  establishmentId: string,
  actorUserId: string,
  categoryId: string,
  input: UpdateMenuCategoryInput
): Promise<MenuCategoryView> {
  return withEstablishmentContext(
    establishmentId,
    async (tx) => {
      const updates: Partial<typeof menuCategories.$inferInsert> = {};
      if (input.name !== undefined) {
        updates.name = input.name;
      }
      if (input.description !== undefined) {
        updates.description = input.description;
      }
      if (input.sortOrder !== undefined) {
        updates.sortOrder = input.sortOrder;
      }
      if (input.isActive !== undefined) {
        updates.isActive = input.isActive;
      }

      const [updated] = await tx
        .update(menuCategories)
        .set(updates)
        .where(
          and(
            eq(menuCategories.id, categoryId),
            eq(menuCategories.establishmentId, establishmentId)
          )
        )
        .returning();

      if (!updated) {
        throw new AppError(404, 'NOT_FOUND', 'Catégorie du menu introuvable.');
      }

      await tx.insert(auditLogs).values({
        establishmentId,
        actorUserId,
        action: 'menu.category_updated',
        targetType: 'menu_category',
        targetId: updated.id,
        metadataJson: {
          name: updated.name,
          isActive: updated.isActive,
          sortOrder: updated.sortOrder,
        },
      });

      return mapCategoryRow(updated);
    },
    { userId: actorUserId }
  );
}

export async function deleteMenuCategory(
  establishmentId: string,
  actorUserId: string,
  categoryId: string
): Promise<{ deletedId: string }> {
  return withEstablishmentContext(
    establishmentId,
    async (tx) => {
      const [deleted] = await tx
        .delete(menuCategories)
        .where(
          and(
            eq(menuCategories.id, categoryId),
            eq(menuCategories.establishmentId, establishmentId)
          )
        )
        .returning({
          id: menuCategories.id,
          name: menuCategories.name,
        });

      if (!deleted) {
        throw new AppError(404, 'NOT_FOUND', 'Catégorie du menu introuvable.');
      }

      await tx.insert(auditLogs).values({
        establishmentId,
        actorUserId,
        action: 'menu.category_deleted',
        targetType: 'menu_category',
        targetId: deleted.id,
        metadataJson: { name: deleted.name },
      });

      return { deletedId: deleted.id };
    },
    { userId: actorUserId }
  );
}

export async function createMenuItem(
  establishmentId: string,
  actorUserId: string,
  input: CreateMenuItemInput
): Promise<MenuItemView> {
  return withEstablishmentContext(
    establishmentId,
    async (tx) => {
      const parentCategory = await tx
        .select({ id: menuCategories.id })
        .from(menuCategories)
        .where(
          and(
            eq(menuCategories.id, input.categoryId),
            eq(menuCategories.establishmentId, establishmentId)
          )
        )
        .limit(1);

      if (!parentCategory[0]) {
        throw new AppError(
          404,
          'NOT_FOUND',
          'Catégorie parente introuvable dans cet établissement.'
        );
      }

      const [created] = await tx
        .insert(menuItems)
        .values({
          establishmentId,
          categoryId: input.categoryId,
          name: input.name,
          description: input.description ?? null,
          priceMinor: input.priceMinor,
          currency: input.currency,
          prepTimeMinutes: input.prepTimeMinutes,
          isAvailable: input.isAvailable,
          isFeatured: input.isFeatured,
          sortOrder: input.sortOrder,
        })
        .returning();

      if (!created) {
        throw new AppError(
          500,
          'INTERNAL_ERROR',
          "Impossible de créer l'article du menu."
        );
      }

      await tx.insert(auditLogs).values({
        establishmentId,
        actorUserId,
        action: 'menu.item_created',
        targetType: 'menu_item',
        targetId: created.id,
        metadataJson: {
          name: created.name,
          categoryId: created.categoryId,
          priceMinor: created.priceMinor,
          currency: created.currency,
        },
      });

      return mapItemRow(created);
    },
    { userId: actorUserId }
  );
}

export async function updateMenuItem(
  establishmentId: string,
  actorUserId: string,
  itemId: string,
  input: UpdateMenuItemInput
): Promise<MenuItemView> {
  return withEstablishmentContext(
    establishmentId,
    async (tx) => {
      if (input.categoryId !== undefined) {
        const parentCategory = await tx
          .select({ id: menuCategories.id })
          .from(menuCategories)
          .where(
            and(
              eq(menuCategories.id, input.categoryId),
              eq(menuCategories.establishmentId, establishmentId)
            )
          )
          .limit(1);

        if (!parentCategory[0]) {
          throw new AppError(
            404,
            'NOT_FOUND',
            'Catégorie cible introuvable dans cet établissement.'
          );
        }
      }

      const updates: Partial<typeof menuItems.$inferInsert> = {};
      if (input.categoryId !== undefined) {
        updates.categoryId = input.categoryId;
      }
      if (input.name !== undefined) {
        updates.name = input.name;
      }
      if (input.description !== undefined) {
        updates.description = input.description;
      }
      if (input.priceMinor !== undefined) {
        updates.priceMinor = input.priceMinor;
      }
      if (input.currency !== undefined) {
        updates.currency = input.currency;
      }
      if (input.prepTimeMinutes !== undefined) {
        updates.prepTimeMinutes = input.prepTimeMinutes;
      }
      if (input.isAvailable !== undefined) {
        updates.isAvailable = input.isAvailable;
      }
      if (input.isFeatured !== undefined) {
        updates.isFeatured = input.isFeatured;
      }
      if (input.sortOrder !== undefined) {
        updates.sortOrder = input.sortOrder;
      }

      const [updated] = await tx
        .update(menuItems)
        .set(updates)
        .where(
          and(
            eq(menuItems.id, itemId),
            eq(menuItems.establishmentId, establishmentId)
          )
        )
        .returning();

      if (!updated) {
        throw new AppError(404, 'NOT_FOUND', 'Article du menu introuvable.');
      }

      await tx.insert(auditLogs).values({
        establishmentId,
        actorUserId,
        action: 'menu.item_updated',
        targetType: 'menu_item',
        targetId: updated.id,
        metadataJson: {
          name: updated.name,
          isAvailable: updated.isAvailable,
          isFeatured: updated.isFeatured,
          priceMinor: updated.priceMinor,
          currency: updated.currency,
        },
      });

      return mapItemRow(updated);
    },
    { userId: actorUserId }
  );
}

export async function deleteMenuItem(
  establishmentId: string,
  actorUserId: string,
  itemId: string
): Promise<{ deletedId: string }> {
  return withEstablishmentContext(
    establishmentId,
    async (tx) => {
      const [deleted] = await tx
        .delete(menuItems)
        .where(
          and(
            eq(menuItems.id, itemId),
            eq(menuItems.establishmentId, establishmentId)
          )
        )
        .returning({
          id: menuItems.id,
          name: menuItems.name,
        });

      if (!deleted) {
        throw new AppError(404, 'NOT_FOUND', 'Article du menu introuvable.');
      }

      await tx.insert(auditLogs).values({
        establishmentId,
        actorUserId,
        action: 'menu.item_deleted',
        targetType: 'menu_item',
        targetId: deleted.id,
        metadataJson: { name: deleted.name },
      });

      return { deletedId: deleted.id };
    },
    { userId: actorUserId }
  );
}

/**
 * Remplace (ou ajoute) la photo d'un plat. L'ancien fichier est supprimé
 * après la mise à jour réussie de la base.
 */
export async function setMenuItemImage(
  establishmentId: string,
  actorUserId: string,
  itemId: string,
  fileBuffer: Buffer,
  storage: StorageAdapter = getStorageAdapter()
): Promise<MenuItemView> {
  const processed = await processMenuItemImage(fileBuffer);
  const newKey = `${establishmentId}/menu/${itemId}/${crypto.randomUUID()}.webp`;
  await storage.putObject({
    key: newKey,
    body: processed,
    contentType: 'image/webp',
    cacheControl: 'public, max-age=31536000, immutable',
  });

  let previousKey: string | null = null;
  try {
    const item = await withEstablishmentContext(
      establishmentId,
      async (tx) => {
        const [current] = await tx
          .select({ imageKey: menuItems.imageKey })
          .from(menuItems)
          .where(
            and(
              eq(menuItems.id, itemId),
              eq(menuItems.establishmentId, establishmentId)
            )
          )
          .limit(1);
        if (!current) {
          throw new AppError(404, 'NOT_FOUND', 'Article du menu introuvable.');
        }
        previousKey = current.imageKey;

        const [updated] = await tx
          .update(menuItems)
          .set({ imageKey: newKey })
          .where(
            and(
              eq(menuItems.id, itemId),
              eq(menuItems.establishmentId, establishmentId)
            )
          )
          .returning();

        await tx.insert(auditLogs).values({
          establishmentId,
          actorUserId,
          action: 'menu.item_image_updated',
          targetType: 'menu_item',
          targetId: itemId,
          metadataJson: { name: updated!.name },
        });
        return mapItemRow(updated!);
      },
      { userId: actorUserId }
    );
    if (previousKey) {
      await storage.deleteObject(previousKey).catch(() => undefined);
    }
    return item;
  } catch (error) {
    await storage.deleteObject(newKey).catch(() => undefined);
    throw error;
  }
}

export async function removeMenuItemImage(
  establishmentId: string,
  actorUserId: string,
  itemId: string,
  storage: StorageAdapter = getStorageAdapter()
): Promise<MenuItemView> {
  let previousKey: string | null = null;
  const item = await withEstablishmentContext(
    establishmentId,
    async (tx) => {
      const [current] = await tx
        .select({ imageKey: menuItems.imageKey })
        .from(menuItems)
        .where(
          and(
            eq(menuItems.id, itemId),
            eq(menuItems.establishmentId, establishmentId)
          )
        )
        .limit(1);
      if (!current) {
        throw new AppError(404, 'NOT_FOUND', 'Article du menu introuvable.');
      }
      previousKey = current.imageKey;
      const [updated] = await tx
        .update(menuItems)
        .set({ imageKey: null })
        .where(
          and(
            eq(menuItems.id, itemId),
            eq(menuItems.establishmentId, establishmentId)
          )
        )
        .returning();
      await tx.insert(auditLogs).values({
        establishmentId,
        actorUserId,
        action: 'menu.item_image_removed',
        targetType: 'menu_item',
        targetId: itemId,
        metadataJson: { name: updated!.name },
      });
      return mapItemRow(updated!);
    },
    { userId: actorUserId }
  );
  if (previousKey) {
    await storage.deleteObject(previousKey).catch(() => undefined);
  }
  return item;
}

export async function getPublicMenuByEstablishmentSlug(
  slug: string
): Promise<PublicMenuView | null> {
  const cleanSlug = slug.trim();
  if (!cleanSlug || cleanSlug.length > 120) {
    return null;
  }

  return withPublicReadContext(async (tx) => {
    const estRows = await tx
      .select({
        id: establishments.id,
        slug: establishments.slug,
        name: establishments.name,
        type: establishments.type,
        city: establishments.city,
        country: establishments.country,
        description: establishments.description,
        brandingJson: establishments.brandingJson,
        coverImageKey: establishments.coverImageKey,
      })
      .from(establishments)
      .where(
        and(
          eq(establishments.slug, cleanSlug),
          eq(establishments.status, 'active')
        )
      )
      .limit(1);

    const est = estRows[0];
    if (!est) {
      return null;
    }

    const categoryRows = await tx
      .select()
      .from(menuCategories)
      .where(
        and(
          eq(menuCategories.establishmentId, est.id),
          eq(menuCategories.isActive, true)
        )
      )
      .orderBy(asc(menuCategories.sortOrder), asc(menuCategories.createdAt));

    const activeCategoryIds = categoryRows.map((c) => c.id);

    const itemRows =
      activeCategoryIds.length > 0
        ? await tx
            .select()
            .from(menuItems)
            .where(
              and(
                eq(menuItems.establishmentId, est.id),
                inArray(menuItems.categoryId, activeCategoryIds)
              )
            )
            .orderBy(asc(menuItems.sortOrder), asc(menuItems.createdAt))
        : [];

    const [publishedTours, zoneRows] = await Promise.all([
      tx
        .select({ qrCodeSlug: tours.qrCodeSlug })
        .from(tours)
        .where(
          and(eq(tours.establishmentId, est.id), eq(tours.isPublished, true))
        )
        .limit(1),
      tx
        .select()
        .from(deliveryZones)
        .where(
          and(
            eq(deliveryZones.establishmentId, est.id),
            eq(deliveryZones.isActive, true)
          )
        )
        .orderBy(asc(deliveryZones.sortOrder), asc(deliveryZones.name)),
    ]);

    return {
      establishment: {
        id: est.id,
        slug: est.slug,
        name: est.name,
        type: est.type,
        city: est.city,
        country: est.country,
        description: est.description,
        tagline: est.brandingJson?.tagline ?? null,
        coverImageUrl: est.coverImageKey
          ? getStorageAdapter().getMediaUrl(est.coverImageKey)
          : null,
      },
      publishedTourQrSlug: publishedTours[0]?.qrCodeSlug ?? null,
      categories: categoryRows.map(mapCategoryRow),
      items: itemRows.map(mapItemRow),
      deliveryZones: zoneRows.map(mapDeliveryZoneRow),
    };
  });
}

export async function canAccessMenuSlug(
  slug: string,
  session: AuthenticatedSession | null
): Promise<boolean> {
  const cleanSlug = slug.trim();
  if (!cleanSlug || cleanSlug.length > 120) {
    return false;
  }

  const publicFound = await withPublicReadContext(async (tx) => {
    const rows = await tx
      .select({ id: establishments.id })
      .from(establishments)
      .where(
        and(
          eq(establishments.slug, cleanSlug),
          eq(establishments.status, 'active')
        )
      )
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
    if (!hasPermission(membership.role, 'menu:read')) {
      continue;
    }
    const foundInTenant = await withEstablishmentContext(
      membership.establishmentId,
      async (tx) => {
        const rows = await tx
          .select({ id: establishments.id })
          .from(establishments)
          .where(
            and(
              eq(establishments.id, membership.establishmentId),
              eq(establishments.slug, cleanSlug)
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

