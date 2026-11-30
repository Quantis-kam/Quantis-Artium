import crypto from 'node:crypto';
import { and, asc, desc, eq } from 'drizzle-orm';
import {
  withAuthContext,
  withEstablishmentContext,
} from '@/db/context';
import type { DatabaseTransaction } from '@/db/index';
import {
  apiKeys,
  auditLogs,
  bookableResources,
  establishments,
  immersiveSpaces,
  menuCategories,
  menuItems,
  spatialPins,
  subscriptions,
  tours,
} from '@/db/schema';
import type {
  CurrencyCode,
  EstablishmentType,
  ResourceKind,
  SpatialFileFormat,
  SubscriptionBillingCycle,
  SubscriptionPlan,
  SubscriptionStatus,
  TourLevel,
} from '@/db/schema/enums';
import type { EstablishmentBranding } from '@/db/schema/establishments';
import { AppError } from '@/lib/errors';
import {
  computePlanChargeMinor,
  getPlanEntitlements,
} from '@/lib/platform/plans';
import type {
  ApiKeyScope,
  ChangeSubscriptionInput,
  CreateApiKeyInput,
  UpdateBrandingInput,
} from '@/lib/platform/schemas';

export interface ApiKeyView {
  id: string;
  establishmentId: string;
  createdByUserId: string | null;
  name: string;
  keyPrefix: string;
  scopesJson: string[];
  isActive: boolean;
  lastUsedAt: Date | null;
  expiresAt: Date | null;
  revokedAt: Date | null;
  createdAt: Date;
}

export interface SubscriptionView {
  id: string;
  establishmentId: string;
  plan: SubscriptionPlan;
  billingCycle: SubscriptionBillingCycle;
  status: SubscriptionStatus;
  monthlyPriceMinor: number;
  annualPriceMinor: number;
  effectivePeriodPriceMinor: number;
  currency: CurrencyCode;
  billingEmail: string | null;
  whiteLabelEnabled: boolean;
  publicApiEnabled: boolean;
  maxApiKeys: number;
  currentPeriodStart: Date;
  currentPeriodEnd: Date;
  cancelAtPeriodEnd: boolean;
}

export interface NormalizedBrandingView {
  primaryColor: string;
  accentColor: string;
  tagline: string;
  customDomain: string | null;
  supportEmail: string | null;
  hideQuantisBranding: boolean;
}

export interface PlatformOverviewView {
  establishmentId: string;
  establishmentSlug: string;
  establishmentName: string;
  branding: NormalizedBrandingView;
  subscription: SubscriptionView;
  apiKeys: ApiKeyView[];
  activeApiKeysCount: number;
}

export interface PlatformSummaryCounts {
  plan: SubscriptionPlan;
  whiteLabelEnabled: boolean;
  publicApiEnabled: boolean;
  activeApiKeysCount: number;
  hideQuantisBranding: boolean;
}

export interface AuthenticatedPublicApiClient {
  establishmentId: string;
  establishmentSlug: string;
  establishmentName: string;
  plan: SubscriptionPlan;
  keyId: string;
  keyName: string;
  scopes: string[];
}

export interface PublicApiEstablishmentSnapshot {
  establishment: {
    id: string;
    slug: string;
    name: string;
    type: EstablishmentType;
    description: string | null;
    city: string;
    country: string;
    address: string | null;
    phone: string | null;
    email: string | null;
    websiteUrl: string | null;
    branding: NormalizedBrandingView;
  };
  stats: {
    publishedToursCount: number;
    publishedSpaces3dCount: number;
    activeMenuItemsCount: number;
    activeResourcesCount: number;
  };
  urls: {
    publicPagePath: string;
    menuPath: string;
    bookingPath: string;
    apiCatalogPath: string;
  };
}

export interface PublicApiCatalogPayload {
  establishment: {
    id: string;
    slug: string;
    name: string;
    type: EstablishmentType;
    city: string;
    country: string;
    branding: NormalizedBrandingView;
  };
  tours: Array<{
    id: string;
    slug: string;
    title: string;
    description: string | null;
    level: TourLevel;
    publicPath: string;
  }>;
  spaces3d: Array<{
    id: string;
    slug: string;
    title: string;
    description: string | null;
    level: TourLevel;
    fileFormat: SpatialFileFormat;
    publicPath: string;
    pinsCount: number;
  }>;
  menu: {
    categories: Array<{
      id: string;
      name: string;
      description: string | null;
      items: Array<{
        id: string;
        name: string;
        description: string | null;
        priceMinor: number;
        currency: CurrencyCode;
        isFeatured: boolean;
      }>;
    }>;
  };
  resources: Array<{
    id: string;
    kind: ResourceKind;
    code: string;
    name: string;
    capacity: number;
    basePriceMinor: number;
    currency: CurrencyCode;
  }>;
}

export function hashPublicApiKey(rawKey: string): string {
  return crypto.createHash('sha256').update(rawKey).digest('hex');
}

export function normalizeBranding(
  branding: EstablishmentBranding | null | undefined
): NormalizedBrandingView {
  return {
    primaryColor: branding?.primaryColor ?? '#14181f',
    accentColor: branding?.accentColor ?? '#b88a44',
    tagline: branding?.tagline ?? '',
    customDomain: branding?.customDomain ?? null,
    supportEmail: branding?.supportEmail ?? null,
    hideQuantisBranding: Boolean(branding?.hideQuantisBranding),
  };
}

function toSubscriptionView(
  row: typeof subscriptions.$inferSelect
): SubscriptionView {
  const entitlements = getPlanEntitlements(row.plan);
  return {
    id: row.id,
    establishmentId: row.establishmentId,
    plan: row.plan,
    billingCycle: row.billingCycle,
    status: row.status,
    monthlyPriceMinor: entitlements.monthlyPriceMinor,
    annualPriceMinor: entitlements.annualPriceMinor,
    effectivePeriodPriceMinor: computePlanChargeMinor(
      row.plan,
      row.billingCycle
    ),
    currency: row.currency,
    billingEmail: row.billingEmail,
    whiteLabelEnabled: entitlements.whiteLabelEnabled,
    publicApiEnabled: entitlements.publicApiEnabled,
    maxApiKeys: entitlements.maxApiKeys,
    currentPeriodStart: row.currentPeriodStart,
    currentPeriodEnd: row.currentPeriodEnd,
    cancelAtPeriodEnd: row.cancelAtPeriodEnd,
  };
}

function toApiKeyView(row: typeof apiKeys.$inferSelect): ApiKeyView {
  return {
    id: row.id,
    establishmentId: row.establishmentId,
    createdByUserId: row.createdByUserId,
    name: row.name,
    keyPrefix: row.keyPrefix,
    scopesJson: row.scopesJson,
    isActive: row.isActive,
    lastUsedAt: row.lastUsedAt,
    expiresAt: row.expiresAt,
    revokedAt: row.revokedAt,
    createdAt: row.createdAt,
  };
}

async function ensureSubscriptionRowTx(
  tx: DatabaseTransaction,
  establishmentRow: {
    id: string;
    plan: SubscriptionPlan;
    email: string | null;
  }
): Promise<typeof subscriptions.$inferSelect> {
  const [existing] = await tx
    .select()
    .from(subscriptions)
    .where(eq(subscriptions.establishmentId, establishmentRow.id))
    .limit(1);

  if (existing) {
    return existing;
  }

  const entitlements = getPlanEntitlements(establishmentRow.plan);
  const now = new Date();
  const periodEnd = new Date(now.getTime() + 30 * 24 * 3600_000);

  const [created] = await tx
    .insert(subscriptions)
    .values({
      establishmentId: establishmentRow.id,
      plan: establishmentRow.plan,
      billingCycle: 'monthly',
      status: 'active',
      monthlyPriceMinor: entitlements.monthlyPriceMinor,
      currency: entitlements.currency,
      billingEmail: establishmentRow.email,
      whiteLabelEnabled: entitlements.whiteLabelEnabled,
      publicApiEnabled: entitlements.publicApiEnabled,
      currentPeriodStart: now,
      currentPeriodEnd: periodEnd,
      cancelAtPeriodEnd: false,
    })
    .returning();

  if (!created) {
    throw new AppError(
      500,
      'INTERNAL_ERROR',
      "Impossible d'initialiser l'abonnement de l'établissement."
    );
  }

  return created;
}

export async function countEstablishmentPlatformSummary(
  establishmentId: string
): Promise<PlatformSummaryCounts> {
  return withEstablishmentContext(establishmentId, async (tx) => {
    const [est] = await tx
      .select({
        plan: establishments.plan,
        brandingJson: establishments.brandingJson,
      })
      .from(establishments)
      .where(eq(establishments.id, establishmentId))
      .limit(1);

    if (!est) {
      throw new AppError(404, 'NOT_FOUND', 'Établissement introuvable.');
    }

    const [sub] = await tx
      .select({
        plan: subscriptions.plan,
        whiteLabelEnabled: subscriptions.whiteLabelEnabled,
        publicApiEnabled: subscriptions.publicApiEnabled,
      })
      .from(subscriptions)
      .where(eq(subscriptions.establishmentId, establishmentId))
      .limit(1);

    const activeKeyRows = await tx
      .select({ id: apiKeys.id })
      .from(apiKeys)
      .where(
        and(
          eq(apiKeys.establishmentId, establishmentId),
          eq(apiKeys.isActive, true)
        )
      );

    const activePlan = sub?.plan ?? est.plan;
    const entitlements = getPlanEntitlements(activePlan);

    return {
      plan: activePlan,
      whiteLabelEnabled:
        sub?.whiteLabelEnabled ?? entitlements.whiteLabelEnabled,
      publicApiEnabled: sub?.publicApiEnabled ?? entitlements.publicApiEnabled,
      activeApiKeysCount: activeKeyRows.length,
      hideQuantisBranding: Boolean(est.brandingJson?.hideQuantisBranding),
    };
  });
}

export async function getEstablishmentPlatformOverview(
  establishmentId: string
): Promise<PlatformOverviewView> {
  return withEstablishmentContext(establishmentId, async (tx) => {
    const [est] = await tx
      .select({
        id: establishments.id,
        slug: establishments.slug,
        name: establishments.name,
        plan: establishments.plan,
        email: establishments.email,
        brandingJson: establishments.brandingJson,
      })
      .from(establishments)
      .where(eq(establishments.id, establishmentId))
      .limit(1);

    if (!est) {
      throw new AppError(404, 'NOT_FOUND', 'Établissement introuvable.');
    }

    const subRow = await ensureSubscriptionRowTx(tx, est);

    const keyRows = await tx
      .select()
      .from(apiKeys)
      .where(eq(apiKeys.establishmentId, establishmentId))
      .orderBy(desc(apiKeys.createdAt));

    const apiKeyViews = keyRows.map(toApiKeyView);

    return {
      establishmentId: est.id,
      establishmentSlug: est.slug,
      establishmentName: est.name,
      branding: normalizeBranding(est.brandingJson),
      subscription: toSubscriptionView(subRow),
      apiKeys: apiKeyViews,
      activeApiKeysCount: apiKeyViews.filter((k) => k.isActive).length,
    };
  });
}

export async function updateWhiteLabelBranding(
  establishmentId: string,
  actorUserId: string,
  input: UpdateBrandingInput
): Promise<NormalizedBrandingView> {
  return withEstablishmentContext(
    establishmentId,
    async (tx) => {
      const [est] = await tx
        .select({
          id: establishments.id,
          plan: establishments.plan,
          email: establishments.email,
          brandingJson: establishments.brandingJson,
        })
        .from(establishments)
        .where(eq(establishments.id, establishmentId))
        .limit(1);

      if (!est) {
        throw new AppError(404, 'NOT_FOUND', 'Établissement introuvable.');
      }

      const subRow = await ensureSubscriptionRowTx(tx, est);
      const entitlements = getPlanEntitlements(subRow.plan);

      if (
        (input.hideQuantisBranding || input.customDomain) &&
        !entitlements.whiteLabelEnabled
      ) {
        throw new AppError(
          403,
          'FORBIDDEN',
          'Le domaine personnalisé et le retrait du badge Quantis Atrium nécessitent le plan Premium 3D ou Groupe.'
        );
      }

      const nextBranding: EstablishmentBranding = {
        ...est.brandingJson,
        primaryColor: input.primaryColor,
        accentColor: input.accentColor,
        tagline: input.tagline,
        customDomain: entitlements.whiteLabelEnabled ? input.customDomain : null,
        supportEmail: input.supportEmail,
        hideQuantisBranding: entitlements.whiteLabelEnabled
          ? input.hideQuantisBranding
          : false,
      };

      const [updated] = await tx
        .update(establishments)
        .set({ brandingJson: nextBranding })
        .where(eq(establishments.id, establishmentId))
        .returning({ brandingJson: establishments.brandingJson });

      await tx.insert(auditLogs).values({
        establishmentId,
        actorUserId,
        action: 'establishment.branding_updated',
        targetType: 'establishment',
        targetId: establishmentId,
        metadataJson: {
          primaryColor: nextBranding.primaryColor,
          accentColor: nextBranding.accentColor,
          customDomain: nextBranding.customDomain,
          hideQuantisBranding: nextBranding.hideQuantisBranding,
        },
      });

      return normalizeBranding(updated?.brandingJson ?? nextBranding);
    },
    { userId: actorUserId }
  );
}

export async function changeEstablishmentSubscription(
  establishmentId: string,
  actorUserId: string,
  input: ChangeSubscriptionInput
): Promise<SubscriptionView> {
  return withEstablishmentContext(
    establishmentId,
    async (tx) => {
      const [est] = await tx
        .select({
          id: establishments.id,
          plan: establishments.plan,
          email: establishments.email,
          brandingJson: establishments.brandingJson,
        })
        .from(establishments)
        .where(eq(establishments.id, establishmentId))
        .limit(1);

      if (!est) {
        throw new AppError(404, 'NOT_FOUND', 'Établissement introuvable.');
      }

      const existingSub = await ensureSubscriptionRowTx(tx, est);
      const entitlements = getPlanEntitlements(input.plan);
      const now = new Date();
      const periodDays = input.billingCycle === 'annual' ? 365 : 30;
      const periodEnd = new Date(now.getTime() + periodDays * 24 * 3600_000);

      const [updatedSub] = await tx
        .update(subscriptions)
        .set({
          plan: input.plan,
          billingCycle: input.billingCycle,
          status: 'active',
          monthlyPriceMinor: entitlements.monthlyPriceMinor,
          currency: entitlements.currency,
          billingEmail: input.billingEmail ?? existingSub.billingEmail,
          whiteLabelEnabled: entitlements.whiteLabelEnabled,
          publicApiEnabled: entitlements.publicApiEnabled,
          currentPeriodStart: now,
          currentPeriodEnd: periodEnd,
          cancelAtPeriodEnd: input.cancelAtPeriodEnd ?? false,
        })
        .where(eq(subscriptions.id, existingSub.id))
        .returning();

      if (!updatedSub) {
        throw new AppError(
          500,
          'INTERNAL_ERROR',
          "Impossible de mettre à jour l'abonnement."
        );
      }

      // Synchronise également le plan porté par la fiche établissement (et désactive
      // la marque blanche si l'établissement repasse sous Essentiel / Pro).
      const downgradedBranding: EstablishmentBranding | undefined =
        !entitlements.whiteLabelEnabled && est.brandingJson
          ? {
              ...est.brandingJson,
              hideQuantisBranding: false,
              customDomain: null,
            }
          : undefined;

      await tx
        .update(establishments)
        .set({
          plan: input.plan,
          ...(downgradedBranding ? { brandingJson: downgradedBranding } : {}),
        })
        .where(eq(establishments.id, establishmentId));

      await tx.insert(auditLogs).values({
        establishmentId,
        actorUserId,
        action: 'subscription.updated',
        targetType: 'subscription',
        targetId: updatedSub.id,
        metadataJson: {
          previousPlan: existingSub.plan,
          nextPlan: updatedSub.plan,
          billingCycle: updatedSub.billingCycle,
          monthlyPriceMinor: entitlements.monthlyPriceMinor,
        },
      });

      return toSubscriptionView(updatedSub);
    },
    { userId: actorUserId }
  );
}

export async function createEstablishmentApiKey(
  establishmentId: string,
  actorUserId: string,
  input: CreateApiKeyInput
): Promise<{ apiKey: ApiKeyView; plainTextKey: string }> {
  return withEstablishmentContext(
    establishmentId,
    async (tx) => {
      const [est] = await tx
        .select({
          id: establishments.id,
          plan: establishments.plan,
          email: establishments.email,
        })
        .from(establishments)
        .where(eq(establishments.id, establishmentId))
        .limit(1);

      if (!est) {
        throw new AppError(404, 'NOT_FOUND', 'Établissement introuvable.');
      }

      const subRow = await ensureSubscriptionRowTx(tx, est);
      const entitlements = getPlanEntitlements(subRow.plan);

      if (!entitlements.publicApiEnabled) {
        throw new AppError(
          403,
          'FORBIDDEN',
          "L'API publique développeurs est réservée aux plans Premium 3D et Groupe."
        );
      }

      const activeKeys = await tx
        .select({ id: apiKeys.id })
        .from(apiKeys)
        .where(
          and(
            eq(apiKeys.establishmentId, establishmentId),
            eq(apiKeys.isActive, true)
          )
        );

      if (activeKeys.length >= entitlements.maxApiKeys) {
        throw new AppError(
          409,
          'CONFLICT',
          `Nombre maximal de clés API actives atteint (${entitlements.maxApiKeys}) pour ce plan.`
        );
      }

      const plainTextKey = `qa_live_${crypto.randomBytes(24).toString('hex')}`;
      const keyPrefix = plainTextKey.slice(0, 14);
      const keyHash = hashPublicApiKey(plainTextKey);
      const uniqueScopes = Array.from(new Set(input.scopes));
      const expiresAt =
        typeof input.expiresInDays === 'number'
          ? new Date(Date.now() + input.expiresInDays * 24 * 3600_000)
          : null;

      const [created] = await tx
        .insert(apiKeys)
        .values({
          establishmentId,
          createdByUserId: actorUserId,
          name: input.name,
          keyPrefix,
          keyHash,
          scopesJson: uniqueScopes,
          isActive: true,
          expiresAt,
        })
        .returning();

      if (!created) {
        throw new AppError(
          500,
          'INTERNAL_ERROR',
          'Impossible de générer la clé API.'
        );
      }

      await tx.insert(auditLogs).values({
        establishmentId,
        actorUserId,
        action: 'api_key.created',
        targetType: 'api_key',
        targetId: created.id,
        metadataJson: {
          name: created.name,
          keyPrefix: created.keyPrefix,
          scopes: uniqueScopes,
        },
      });

      return {
        apiKey: toApiKeyView(created),
        plainTextKey,
      };
    },
    { userId: actorUserId }
  );
}

export async function revokeEstablishmentApiKey(
  establishmentId: string,
  actorUserId: string,
  keyId: string
): Promise<ApiKeyView> {
  return withEstablishmentContext(
    establishmentId,
    async (tx) => {
      const [existing] = await tx
        .select()
        .from(apiKeys)
        .where(
          and(
            eq(apiKeys.id, keyId),
            eq(apiKeys.establishmentId, establishmentId)
          )
        )
        .limit(1);

      if (!existing) {
        throw new AppError(404, 'NOT_FOUND', 'Clé API introuvable.');
      }

      if (!existing.isActive) {
        return toApiKeyView(existing);
      }

      const [updated] = await tx
        .update(apiKeys)
        .set({
          isActive: false,
          revokedAt: new Date(),
        })
        .where(eq(apiKeys.id, keyId))
        .returning();

      if (!updated) {
        throw new AppError(404, 'NOT_FOUND', 'Clé API introuvable.');
      }

      await tx.insert(auditLogs).values({
        establishmentId,
        actorUserId,
        action: 'api_key.revoked',
        targetType: 'api_key',
        targetId: updated.id,
        metadataJson: { keyPrefix: updated.keyPrefix, name: updated.name },
      });

      return toApiKeyView(updated);
    },
    { userId: actorUserId }
  );
}

function extractBearerToken(authorizationHeader: string | null): string {
  if (!authorizationHeader) {
    throw new AppError(
      401,
      'UNAUTHORIZED',
      'En-tête Authorization Bearer requis.'
    );
  }
  const match = /^Bearer\s+(.+)$/i.exec(authorizationHeader.trim());
  const token = match?.[1]?.trim();
  if (!token || !token.startsWith('qa_live_') || token.length < 20) {
    throw new AppError(401, 'UNAUTHORIZED', 'Clé API invalide.');
  }
  return token;
}

export async function authenticatePublicApiKey(
  authorizationHeader: string | null,
  requiredScope: ApiKeyScope = 'catalog:read'
): Promise<AuthenticatedPublicApiClient> {
  const rawToken = extractBearerToken(authorizationHeader);
  const keyHash = hashPublicApiKey(rawToken);

  // Étape 1 : résolution du hachage SHA-256 sous contexte auth_lookup minimal (RLS)
  const keyMeta = await withAuthContext(async (tx) => {
    const [row] = await tx
      .select({
        id: apiKeys.id,
        establishmentId: apiKeys.establishmentId,
        name: apiKeys.name,
        scopesJson: apiKeys.scopesJson,
        isActive: apiKeys.isActive,
        expiresAt: apiKeys.expiresAt,
        revokedAt: apiKeys.revokedAt,
      })
      .from(apiKeys)
      .where(eq(apiKeys.keyHash, keyHash))
      .limit(1);

    return row ?? null;
  });

  if (
    !keyMeta ||
    !keyMeta.isActive ||
    keyMeta.revokedAt !== null ||
    (keyMeta.expiresAt && keyMeta.expiresAt.getTime() <= Date.now())
  ) {
    throw new AppError(401, 'UNAUTHORIZED', 'Clé API révoquée ou expirée.');
  }

  if (!keyMeta.scopesJson.includes(requiredScope)) {
    throw new AppError(
      403,
      'FORBIDDEN',
      `Portée API manquante : ${requiredScope}.`
    );
  }

  // Étape 2 : bascule stricte dans le contexte RLS du locataire propriétaire de la clé
  return withEstablishmentContext(keyMeta.establishmentId, async (tx) => {
    const [est] = await tx
      .select({
        id: establishments.id,
        slug: establishments.slug,
        name: establishments.name,
        plan: establishments.plan,
        status: establishments.status,
      })
      .from(establishments)
      .where(eq(establishments.id, keyMeta.establishmentId))
      .limit(1);

    if (!est || est.status !== 'active') {
      throw new AppError(
        403,
        'FORBIDDEN',
        'Établissement inactif ou inaccessible via API.'
      );
    }

    const [sub] = await tx
      .select({ plan: subscriptions.plan })
      .from(subscriptions)
      .where(eq(subscriptions.establishmentId, est.id))
      .limit(1);

    const activePlan = sub?.plan ?? est.plan;
    const entitlements = getPlanEntitlements(activePlan);

    if (!entitlements.publicApiEnabled) {
      throw new AppError(
        403,
        'FORBIDDEN',
        "L'API publique est désactivée pour le plan actuel de l'établissement."
      );
    }

    await tx
      .update(apiKeys)
      .set({ lastUsedAt: new Date() })
      .where(eq(apiKeys.id, keyMeta.id));

    return {
      establishmentId: est.id,
      establishmentSlug: est.slug,
      establishmentName: est.name,
      plan: activePlan,
      keyId: keyMeta.id,
      keyName: keyMeta.name,
      scopes: [...keyMeta.scopesJson],
    };
  });
}

export async function getPublicApiEstablishmentSnapshot(
  establishmentId: string
): Promise<PublicApiEstablishmentSnapshot> {
  return withEstablishmentContext(establishmentId, async (tx) => {
    const [est] = await tx
      .select({
        id: establishments.id,
        slug: establishments.slug,
        name: establishments.name,
        type: establishments.type,
        description: establishments.description,
        city: establishments.city,
        country: establishments.country,
        address: establishments.address,
        phone: establishments.phone,
        email: establishments.email,
        websiteUrl: establishments.websiteUrl,
        brandingJson: establishments.brandingJson,
      })
      .from(establishments)
      .where(eq(establishments.id, establishmentId))
      .limit(1);

    if (!est) {
      throw new AppError(404, 'NOT_FOUND', 'Établissement introuvable.');
    }

    const [publishedTours, publishedSpaces, availableItems, activeResources] =
      await Promise.all([
        tx
          .select({ id: tours.id })
          .from(tours)
          .where(
            and(
              eq(tours.establishmentId, establishmentId),
              eq(tours.isPublished, true)
            )
          ),
        tx
          .select({ id: immersiveSpaces.id })
          .from(immersiveSpaces)
          .where(
            and(
              eq(immersiveSpaces.establishmentId, establishmentId),
              eq(immersiveSpaces.isPublished, true)
            )
          ),
        tx
          .select({ id: menuItems.id })
          .from(menuItems)
          .where(
            and(
              eq(menuItems.establishmentId, establishmentId),
              eq(menuItems.isAvailable, true)
            )
          ),
        tx
          .select({ id: bookableResources.id })
          .from(bookableResources)
          .where(
            and(
              eq(bookableResources.establishmentId, establishmentId),
              eq(bookableResources.isActive, true)
            )
          ),
      ]);

    return {
      establishment: {
        id: est.id,
        slug: est.slug,
        name: est.name,
        type: est.type,
        description: est.description,
        city: est.city,
        country: est.country,
        address: est.address,
        phone: est.phone,
        email: est.email,
        websiteUrl: est.websiteUrl,
        branding: normalizeBranding(est.brandingJson),
      },
      stats: {
        publishedToursCount: publishedTours.length,
        publishedSpaces3dCount: publishedSpaces.length,
        activeMenuItemsCount: availableItems.length,
        activeResourcesCount: activeResources.length,
      },
      urls: {
        publicPagePath: `/etablissements/${est.slug}`,
        menuPath: `/menu/${est.slug}`,
        bookingPath: `/reserver/${est.slug}`,
        apiCatalogPath: '/api/v1/catalog',
      },
    };
  });
}

export async function getPublicApiCatalog(
  establishmentId: string,
  scopes: readonly string[]
): Promise<PublicApiCatalogPayload> {
  return withEstablishmentContext(establishmentId, async (tx) => {
    const [est] = await tx
      .select({
        id: establishments.id,
        slug: establishments.slug,
        name: establishments.name,
        type: establishments.type,
        city: establishments.city,
        country: establishments.country,
        brandingJson: establishments.brandingJson,
      })
      .from(establishments)
      .where(eq(establishments.id, establishmentId))
      .limit(1);

    if (!est) {
      throw new AppError(404, 'NOT_FOUND', 'Établissement introuvable.');
    }

    const canReadSpatial = scopes.includes('spatial:read');

    const [
      categoryRows,
      itemRows,
      resourceRows,
      publishedTourRows,
      publishedSpaceRows,
      pinRows,
    ] = await Promise.all([
      tx
        .select()
        .from(menuCategories)
        .where(
          and(
            eq(menuCategories.establishmentId, establishmentId),
            eq(menuCategories.isActive, true)
          )
        )
        .orderBy(asc(menuCategories.sortOrder)),
      tx
        .select()
        .from(menuItems)
        .where(
          and(
            eq(menuItems.establishmentId, establishmentId),
            eq(menuItems.isAvailable, true)
          )
        )
        .orderBy(asc(menuItems.sortOrder)),
      tx
        .select()
        .from(bookableResources)
        .where(
          and(
            eq(bookableResources.establishmentId, establishmentId),
            eq(bookableResources.isActive, true)
          )
        )
        .orderBy(asc(bookableResources.code)),
      canReadSpatial
        ? tx
            .select()
            .from(tours)
            .where(
              and(
                eq(tours.establishmentId, establishmentId),
                eq(tours.isPublished, true)
              )
            )
            .orderBy(asc(tours.createdAt))
        : Promise.resolve([]),
      canReadSpatial
        ? tx
            .select()
            .from(immersiveSpaces)
            .where(
              and(
                eq(immersiveSpaces.establishmentId, establishmentId),
                eq(immersiveSpaces.isPublished, true)
              )
            )
            .orderBy(asc(immersiveSpaces.sortOrder))
        : Promise.resolve([]),
      canReadSpatial
        ? tx
            .select({ id: spatialPins.id, spaceId: spatialPins.spaceId })
            .from(spatialPins)
            .where(eq(spatialPins.establishmentId, establishmentId))
        : Promise.resolve([]),
    ]);

    const pinsCountBySpace = new Map<string, number>();
    for (const pin of pinRows) {
      pinsCountBySpace.set(
        pin.spaceId,
        (pinsCountBySpace.get(pin.spaceId) ?? 0) + 1
      );
    }

    const itemsByCategory = new Map<string, typeof itemRows>();
    for (const item of itemRows) {
      const bucket = itemsByCategory.get(item.categoryId);
      if (bucket) {
        bucket.push(item);
      } else {
        itemsByCategory.set(item.categoryId, [item]);
      }
    }

    return {
      establishment: {
        id: est.id,
        slug: est.slug,
        name: est.name,
        type: est.type,
        city: est.city,
        country: est.country,
        branding: normalizeBranding(est.brandingJson),
      },
      tours: publishedTourRows.map((tour) => ({
        id: tour.id,
        slug: tour.slug,
        title: tour.title,
        description: tour.description,
        level: tour.level,
        publicPath: `/visite/${tour.slug}`,
      })),
      spaces3d: publishedSpaceRows.map((space) => ({
        id: space.id,
        slug: space.slug,
        title: space.title,
        description: space.description,
        level: space.level,
        fileFormat: space.fileFormat,
        publicPath: `/3d/${est.slug}/${space.slug}`,
        pinsCount: pinsCountBySpace.get(space.id) ?? 0,
      })),
      menu: {
        categories: categoryRows.map((cat) => ({
          id: cat.id,
          name: cat.name,
          description: cat.description,
          items: (itemsByCategory.get(cat.id) ?? []).map((item) => ({
            id: item.id,
            name: item.name,
            description: item.description,
            priceMinor: item.priceMinor,
            currency: item.currency,
            isFeatured: item.isFeatured,
          })),
        })),
      },
      resources: resourceRows.map((res) => ({
        id: res.id,
        kind: res.kind,
        code: res.code,
        name: res.name,
        capacity: res.capacity,
        basePriceMinor: res.basePriceMinor,
        currency: res.currency,
      })),
    };
  });
}
