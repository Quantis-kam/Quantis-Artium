import crypto from 'node:crypto';
import {
  and,
  asc,
  desc,
  eq,
  gt,
  inArray,
  lt,
  ne,
  sql,
} from 'drizzle-orm';
import {
  withEstablishmentContext,
  withPublicReadContext,
} from '@/db/context';
import { dispatchAndLogNotificationTx } from '@/db/repositories/notifications';
import type { PublicPaymentRefView } from '@/db/repositories/orders';
import { createPaymentTxInTransaction } from '@/db/repositories/payments';
import {
  auditLogs,
  bookableResources,
  establishments,
  paymentTransactions,
  reservations,
  scenes,
  tours,
  users,
} from '@/db/schema';
import type {
  CurrencyCode,
  EstablishmentType,
  ReservationStatus,
  ResourceKind,
  RoomCategory,
} from '@/db/schema/enums';
import { AppError } from '@/lib/errors';
import {
  renderReservationConfirmedMessage,
  renderReservationReceivedMessage,
} from '@/lib/notifications/templates';
import type {
  AvailabilityQueryInput,
  CreateBackofficeReservationInput,
  CreatePublicReservationInput,
  CreateResourceInput,
  UpdateReservationInput,
  UpdateResourceInput,
} from '@/lib/reservations/schemas';
import {
  BLOCKING_RESERVATION_STATUSES,
  canTransitionReservationStatus,
} from '@/lib/reservations/state-machine';
import {
  signReservationTrackingToken,
  verifyReservationTrackingToken,
} from '@/lib/reservations/tracking';

export interface BookableResourceView {
  id: string;
  establishmentId: string;
  kind: ResourceKind;
  code: string;
  name: string;
  capacity: number;
  basePriceMinor: number;
  currency: CurrencyCode;
  sceneId: string | null;
  sceneTitle: string | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface ResourceAvailabilityView extends BookableResourceView {
  available: boolean;
  capacityMatch: boolean;
  conflictingCount: number;
}

export interface ReservationView {
  id: string;
  establishmentId: string;
  resourceId: string | null;
  resourceCode: string | null;
  resourceName: string | null;
  customerUserId: string | null;
  reservationCode: string;
  kind: ResourceKind;
  guestName: string;
  guestPhone: string;
  guestEmail: string | null;
  partySize: number;
  startsAt: Date;
  endsAt: Date;
  status: ReservationStatus;
  depositMinor: number;
  currency: CurrencyCode;
  notes: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface PublicReservationReceiptView {
  id: string;
  establishmentId: string;
  establishmentSlug: string;
  establishmentName: string;
  reservationCode: string;
  kind: ResourceKind;
  resourceId: string | null;
  resourceName: string | null;
  partySize: number;
  startsAt: Date;
  endsAt: Date;
  status: ReservationStatus;
  depositMinor: number;
  currency: CurrencyCode;
  notes: string | null;
  createdAt: Date;
  trackingToken: string;
  payment: PublicPaymentRefView | null;
}

export interface PublicBookingCatalogView {
  establishment: {
    id: string;
    slug: string;
    name: string;
    type: EstablishmentType;
    city: string;
    country: string;
    description: string | null;
    tagline: string | null;
  };
  publishedTourQrSlug: string | null;
  resources: BookableResourceView[];
}

export interface EstablishmentSceneOption {
  id: string;
  title: string;
  roomCategory: RoomCategory;
}

function getPgErrorCode(error: unknown): string | undefined {
  if (!error || typeof error !== 'object') {
    return undefined;
  }
  const record = error as { code?: unknown; cause?: { code?: unknown } };
  if (typeof record.code === 'string') {
    return record.code;
  }
  if (record.cause && typeof record.cause.code === 'string') {
    return record.cause.code;
  }
  return undefined;
}

function generateReservationCode(): string {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  const d = String(now.getUTCDate()).padStart(2, '0');
  const suffix = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `RSV-${y}${m}${d}-${suffix}`;
}

function mapResourceRow(
  row: typeof bookableResources.$inferSelect,
  sceneTitle: string | null
): BookableResourceView {
  return {
    id: row.id,
    establishmentId: row.establishmentId,
    kind: row.kind,
    code: row.code,
    name: row.name,
    capacity: row.capacity,
    basePriceMinor: row.basePriceMinor,
    currency: row.currency,
    sceneId: row.sceneId,
    sceneTitle,
    isActive: row.isActive,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function mapReservationRow(
  row: typeof reservations.$inferSelect,
  resourceMeta: { code: string; name: string } | null
): ReservationView {
  return {
    id: row.id,
    establishmentId: row.establishmentId,
    resourceId: row.resourceId,
    resourceCode: resourceMeta?.code ?? null,
    resourceName: resourceMeta?.name ?? null,
    customerUserId: row.customerUserId,
    reservationCode: row.reservationCode,
    kind: row.kind,
    guestName: row.guestName,
    guestPhone: row.guestPhone,
    guestEmail: row.guestEmail,
    partySize: row.partySize,
    startsAt: row.startsAt,
    endsAt: row.endsAt,
    status: row.status,
    depositMinor: row.depositMinor,
    currency: row.currency,
    notes: row.notes,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export async function listEstablishmentScenesShort(
  establishmentId: string
): Promise<EstablishmentSceneOption[]> {
  return withEstablishmentContext(establishmentId, async (tx) => {
    return tx
      .select({
        id: scenes.id,
        title: scenes.title,
        roomCategory: scenes.roomCategory,
      })
      .from(scenes)
      .where(eq(scenes.establishmentId, establishmentId))
      .orderBy(asc(scenes.sortOrder), asc(scenes.title));
  });
}

export async function listEstablishmentResources(
  establishmentId: string
): Promise<BookableResourceView[]> {
  return withEstablishmentContext(establishmentId, async (tx) => {
    const rows = await tx
      .select({
        resource: bookableResources,
        sceneTitle: scenes.title,
      })
      .from(bookableResources)
      .leftJoin(
        scenes,
        and(
          eq(scenes.id, bookableResources.sceneId),
          eq(scenes.establishmentId, bookableResources.establishmentId)
        )
      )
      .where(eq(bookableResources.establishmentId, establishmentId))
      .orderBy(
        asc(bookableResources.kind),
        asc(bookableResources.code),
        asc(bookableResources.createdAt)
      );

    return rows.map((row) => mapResourceRow(row.resource, row.sceneTitle));
  });
}

export async function createEstablishmentResource(
  establishmentId: string,
  actorUserId: string,
  input: CreateResourceInput
): Promise<BookableResourceView> {
  try {
    return await withEstablishmentContext(
      establishmentId,
      async (tx) => {
        let sceneTitle: string | null = null;
        if (input.sceneId) {
          const [sceneRow] = await tx
            .select({ id: scenes.id, title: scenes.title })
            .from(scenes)
            .where(
              and(
                eq(scenes.id, input.sceneId),
                eq(scenes.establishmentId, establishmentId)
              )
            )
            .limit(1);
          if (!sceneRow) {
            throw new AppError(
              404,
              'NOT_FOUND',
              'Scène 360° introuvable dans cet établissement.'
            );
          }
          sceneTitle = sceneRow.title;
        }

        const [created] = await tx
          .insert(bookableResources)
          .values({
            establishmentId,
            kind: input.kind,
            code: input.code,
            name: input.name,
            capacity: input.capacity,
            basePriceMinor: input.basePriceMinor,
            currency: input.currency,
            sceneId: input.sceneId ?? null,
            isActive: input.isActive,
          })
          .returning();

        if (!created) {
          throw new AppError(
            500,
            'INTERNAL_ERROR',
            'Impossible de créer la ressource réservable.'
          );
        }

        await tx.insert(auditLogs).values({
          establishmentId,
          actorUserId,
          action: 'resource.created',
          targetType: 'bookable_resource',
          targetId: created.id,
          metadataJson: {
            code: created.code,
            kind: created.kind,
            capacity: created.capacity,
          },
        });

        return mapResourceRow(created, sceneTitle);
      },
      { userId: actorUserId }
    );
  } catch (error) {
    if (getPgErrorCode(error) === '23505') {
      throw new AppError(
        409,
        'CONFLICT',
        'Ce code de ressource existe déjà dans cet établissement.'
      );
    }
    throw error;
  }
}

export async function updateEstablishmentResource(
  establishmentId: string,
  actorUserId: string,
  resourceId: string,
  input: UpdateResourceInput
): Promise<BookableResourceView> {
  try {
    return await withEstablishmentContext(
      establishmentId,
      async (tx) => {
        if (input.sceneId) {
          const [sceneRow] = await tx
            .select({ id: scenes.id })
            .from(scenes)
            .where(
              and(
                eq(scenes.id, input.sceneId),
                eq(scenes.establishmentId, establishmentId)
              )
            )
            .limit(1);
          if (!sceneRow) {
            throw new AppError(
              404,
              'NOT_FOUND',
              'Scène 360° introuvable dans cet établissement.'
            );
          }
        }

        const updates: Partial<typeof bookableResources.$inferInsert> = {};
        if (input.kind !== undefined) updates.kind = input.kind;
        if (input.code !== undefined) updates.code = input.code;
        if (input.name !== undefined) updates.name = input.name;
        if (input.capacity !== undefined) updates.capacity = input.capacity;
        if (input.basePriceMinor !== undefined)
          updates.basePriceMinor = input.basePriceMinor;
        if (input.currency !== undefined) updates.currency = input.currency;
        if (input.sceneId !== undefined) updates.sceneId = input.sceneId;
        if (input.isActive !== undefined) updates.isActive = input.isActive;

        const [updated] = await tx
          .update(bookableResources)
          .set(updates)
          .where(
            and(
              eq(bookableResources.id, resourceId),
              eq(bookableResources.establishmentId, establishmentId)
            )
          )
          .returning();

        if (!updated) {
          throw new AppError(
            404,
            'NOT_FOUND',
            'Ressource réservable introuvable.'
          );
        }

        let sceneTitle: string | null = null;
        if (updated.sceneId) {
          const [s] = await tx
            .select({ title: scenes.title })
            .from(scenes)
            .where(
              and(
                eq(scenes.id, updated.sceneId),
                eq(scenes.establishmentId, establishmentId)
              )
            )
            .limit(1);
          sceneTitle = s?.title ?? null;
        }

        await tx.insert(auditLogs).values({
          establishmentId,
          actorUserId,
          action: 'resource.updated',
          targetType: 'bookable_resource',
          targetId: updated.id,
          metadataJson: {
            code: updated.code,
            isActive: updated.isActive,
          },
        });

        return mapResourceRow(updated, sceneTitle);
      },
      { userId: actorUserId }
    );
  } catch (error) {
    if (getPgErrorCode(error) === '23505') {
      throw new AppError(
        409,
        'CONFLICT',
        'Ce code de ressource est déjà utilisé dans cet établissement.'
      );
    }
    throw error;
  }
}

export async function deleteEstablishmentResource(
  establishmentId: string,
  actorUserId: string,
  resourceId: string
): Promise<{ deletedId: string }> {
  return withEstablishmentContext(
    establishmentId,
    async (tx) => {
      const [deleted] = await tx
        .delete(bookableResources)
        .where(
          and(
            eq(bookableResources.id, resourceId),
            eq(bookableResources.establishmentId, establishmentId)
          )
        )
        .returning({
          id: bookableResources.id,
          code: bookableResources.code,
        });

      if (!deleted) {
        throw new AppError(
          404,
          'NOT_FOUND',
          'Ressource réservable introuvable.'
        );
      }

      await tx.insert(auditLogs).values({
        establishmentId,
        actorUserId,
        action: 'resource.deleted',
        targetType: 'bookable_resource',
        targetId: deleted.id,
        metadataJson: { code: deleted.code },
      });

      return { deletedId: deleted.id };
    },
    { userId: actorUserId }
  );
}

export async function getPublicBookingCatalogBySlug(
  slug: string
): Promise<PublicBookingCatalogView | null> {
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

    const resourceRows = await tx
      .select()
      .from(bookableResources)
      .where(
        and(
          eq(bookableResources.establishmentId, est.id),
          eq(bookableResources.isActive, true)
        )
      )
      .orderBy(asc(bookableResources.kind), asc(bookableResources.code));

    const publishedTours = await tx
      .select({ qrCodeSlug: tours.qrCodeSlug })
      .from(tours)
      .where(
        and(eq(tours.establishmentId, est.id), eq(tours.isPublished, true))
      )
      .limit(1);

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
      },
      publishedTourQrSlug: publishedTours[0]?.qrCodeSlug ?? null,
      resources: resourceRows.map((row) => mapResourceRow(row, null)),
    };
  });
}

export async function checkPublicAvailabilityBySlug(
  slug: string,
  query: AvailabilityQueryInput
): Promise<ResourceAvailabilityView[] | null> {
  const cleanSlug = slug.trim();
  if (!cleanSlug || cleanSlug.length > 120) {
    return null;
  }

  const establishment = await withPublicReadContext(async (tx) => {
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
    return rows[0] ?? null;
  });

  if (!establishment) {
    return null;
  }

  return withEstablishmentContext(establishment.id, async (tx) => {
    const resourceConditions = [
      eq(bookableResources.establishmentId, establishment.id),
      eq(bookableResources.isActive, true),
    ];
    if (query.kind) {
      resourceConditions.push(eq(bookableResources.kind, query.kind));
    }

    const resourceRows = await tx
      .select()
      .from(bookableResources)
      .where(and(...resourceConditions))
      .orderBy(asc(bookableResources.kind), asc(bookableResources.code));

    if (resourceRows.length === 0) {
      return [];
    }

    const overlapping = await tx
      .select({
        resourceId: reservations.resourceId,
      })
      .from(reservations)
      .where(
        and(
          eq(reservations.establishmentId, establishment.id),
          inArray(reservations.status, [...BLOCKING_RESERVATION_STATUSES]),
          lt(reservations.startsAt, query.endsAt),
          gt(reservations.endsAt, query.startsAt)
        )
      );

    const conflictCounts = new Map<string, number>();
    for (const row of overlapping) {
      if (!row.resourceId) continue;
      conflictCounts.set(
        row.resourceId,
        (conflictCounts.get(row.resourceId) ?? 0) + 1
      );
    }

    return resourceRows.map((row) => {
      const conflicts = conflictCounts.get(row.id) ?? 0;
      const capacityMatch =
        query.partySize === undefined || row.capacity >= query.partySize;
      return {
        ...mapResourceRow(row, null),
        conflictingCount: conflicts,
        capacityMatch,
        available: conflicts === 0 && capacityMatch,
      };
    });
  });
}

async function lockAndVerifyResourceForBooking(
  tx: Parameters<Parameters<typeof withEstablishmentContext>[1]>[0],
  params: {
    establishmentId: string;
    resourceId: string;
    expectedKind: ResourceKind;
    partySize: number;
    startsAt: Date;
    endsAt: Date;
    excludeReservationId?: string;
    requireActive?: boolean;
  }
): Promise<typeof bookableResources.$inferSelect> {
  const lockedRows = await tx
    .select()
    .from(bookableResources)
    .where(
      and(
        eq(bookableResources.id, params.resourceId),
        eq(bookableResources.establishmentId, params.establishmentId)
      )
    )
    .for('update');

  const resource = lockedRows[0];
  if (!resource) {
    throw new AppError(
      404,
      'NOT_FOUND',
      'Table ou chambre introuvable dans cet établissement.'
    );
  }

  if (params.requireActive && !resource.isActive) {
    throw new AppError(
      409,
      'CONFLICT',
      `La ressource « ${resource.name} » n'est pas ouverte aux réservations.`
    );
  }

  if (resource.kind !== params.expectedKind) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      `La ressource « ${resource.name} » ne correspond pas au type sélectionné.`
    );
  }

  if (resource.capacity < params.partySize) {
    throw new AppError(
      409,
      'CONFLICT',
      `La capacité de « ${resource.name} » (${resource.capacity} pers.) est insuffisante pour ${params.partySize} personnes.`
    );
  }

  const conflictConditions = [
    eq(reservations.establishmentId, params.establishmentId),
    eq(reservations.resourceId, resource.id),
    inArray(reservations.status, [...BLOCKING_RESERVATION_STATUSES]),
    lt(reservations.startsAt, params.endsAt),
    gt(reservations.endsAt, params.startsAt),
  ];

  if (params.excludeReservationId) {
    conflictConditions.push(ne(reservations.id, params.excludeReservationId));
  }

  const conflicts = await tx
    .select({ id: reservations.id })
    .from(reservations)
    .where(and(...conflictConditions))
    .limit(1);

  if (conflicts.length > 0) {
    throw new AppError(
      409,
      'CONFLICT',
      `« ${resource.name} » est déjà réservée sur ce créneau horaire.`
    );
  }

  return resource;
}

export async function createPublicReservationBySlug(
  slug: string,
  input: CreatePublicReservationInput,
  customerUserId?: string
): Promise<PublicReservationReceiptView> {
  const cleanSlug = slug.trim();
  if (!cleanSlug || cleanSlug.length > 120) {
    throw new AppError(404, 'NOT_FOUND', 'Établissement introuvable.');
  }

  const establishment = await withPublicReadContext(async (tx) => {
    const rows = await tx
      .select({
        id: establishments.id,
        slug: establishments.slug,
        name: establishments.name,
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

  if (!establishment) {
    throw new AppError(
      404,
      'NOT_FOUND',
      'Établissement introuvable ou indisponible.'
    );
  }

  const attemptInsert = async (reservationCode: string) => {
    return withEstablishmentContext(
      establishment.id,
      async (tx) => {
        let lockedResource: typeof bookableResources.$inferSelect | null = null;

        if (input.resourceId) {
          lockedResource = await lockAndVerifyResourceForBooking(tx, {
            establishmentId: establishment.id,
            resourceId: input.resourceId,
            expectedKind: input.kind,
            partySize: input.partySize,
            startsAt: input.startsAt,
            endsAt: input.endsAt,
            requireActive: true,
          });
        }

        const currency: CurrencyCode = lockedResource?.currency ?? 'XOF';
        const isOnlinePrepay = input.paymentProvider !== 'cash_on_site';
        const depositMinor =
          isOnlinePrepay && lockedResource ? lockedResource.basePriceMinor : 0;

        if (isOnlinePrepay && depositMinor <= 0) {
          throw new AppError(
            400,
            'VALIDATION_ERROR',
            "Sélectionnez une chambre, suite ou table tarifée pour régler l'acompte en ligne."
          );
        }

        const [created] = await tx
          .insert(reservations)
          .values({
            establishmentId: establishment.id,
            resourceId: lockedResource?.id ?? null,
            customerUserId: customerUserId ?? null,
            reservationCode,
            kind: input.kind,
            guestName: input.guestName,
            guestPhone: input.guestPhone,
            guestEmail: input.guestEmail ?? null,
            partySize: input.partySize,
            startsAt: input.startsAt,
            endsAt: input.endsAt,
            status: 'pending',
            depositMinor,
            currency,
            notes: input.notes ?? null,
          })
          .returning();

        if (!created) {
          throw new AppError(
            500,
            'INTERNAL_ERROR',
            'Impossible d’enregistrer la réservation.'
          );
        }

        if (customerUserId && input.guestPhone.trim().length > 0) {
          await tx
            .update(users)
            .set({ phone: input.guestPhone.trim() })
            .where(
              and(
                eq(users.id, customerUserId),
                sql`(${users.phone} IS NULL OR btrim(${users.phone}) = '')`
              )
            );
        }

        let paymentRef: PublicPaymentRefView | null = null;
        if (
          isOnlinePrepay &&
          depositMinor > 0 &&
          input.paymentProvider !== 'cash_on_site'
        ) {
          const createdPay = await createPaymentTxInTransaction(tx, {
            establishmentId: establishment.id,
            reservationId: created.id,
            provider: input.paymentProvider,
            amountMinor: depositMinor,
            currency,
            description: `Réservation ${created.reservationCode} — ${establishment.name}`,
            actorUserId: customerUserId ?? null,
          });
          paymentRef = {
            id: createdPay.id,
            provider: createdPay.provider,
            status: createdPay.status,
            amountMinor: createdPay.amountMinor,
            currency: createdPay.currency,
            providerReference: createdPay.providerReference,
            checkoutUrl: createdPay.checkoutUrl,
          };
        } else {
          const rsvMsg = renderReservationReceivedMessage({
            establishmentName: establishment.name,
            reservationCode: created.reservationCode,
            startsAtIso: created.startsAt.toISOString(),
            endsAtIso: created.endsAt.toISOString(),
          });
          await dispatchAndLogNotificationTx(tx, {
            establishmentId: establishment.id,
            reservationId: created.id,
            channel: 'whatsapp',
            rawRecipient: created.guestPhone,
            templateKey: rsvMsg.templateKey,
            messagePreview: rsvMsg.message,
          });
        }

        await tx.insert(auditLogs).values({
          establishmentId: establishment.id,
          actorUserId: customerUserId ?? null,
          action: 'reservation.created',
          targetType: 'reservation',
          targetId: created.id,
          metadataJson: {
            reservationCode: created.reservationCode,
            kind: created.kind,
            resourceId: created.resourceId,
            partySize: created.partySize,
            paymentProvider: input.paymentProvider,
          },
        });

        const trackingToken = signReservationTrackingToken(
          establishment.id,
          created.id,
          created.reservationCode
        );

        return {
          id: created.id,
          establishmentId: establishment.id,
          establishmentSlug: establishment.slug,
          establishmentName: establishment.name,
          reservationCode: created.reservationCode,
          kind: created.kind,
          resourceId: created.resourceId,
          resourceName: lockedResource?.name ?? null,
          partySize: created.partySize,
          startsAt: created.startsAt,
          endsAt: created.endsAt,
          status: created.status,
          depositMinor: created.depositMinor,
          currency: created.currency,
          notes: created.notes,
          createdAt: created.createdAt,
          trackingToken,
          payment: paymentRef,
        } satisfies PublicReservationReceiptView;
      },
      customerUserId ? { userId: customerUserId } : {}
    );
  };

  try {
    return await attemptInsert(generateReservationCode());
  } catch (error) {
    if (getPgErrorCode(error) === '23505') {
      return attemptInsert(generateReservationCode());
    }
    throw error;
  }
}

export async function getPublicReservationByTrackingToken(
  slug: string,
  reservationId: string,
  token: string
): Promise<PublicReservationReceiptView | null> {
  const cleanSlug = slug.trim();
  if (!cleanSlug || cleanSlug.length > 120) {
    return null;
  }

  const establishment = await withPublicReadContext(async (tx) => {
    const rows = await tx
      .select({
        id: establishments.id,
        slug: establishments.slug,
        name: establishments.name,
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

  if (!establishment) {
    return null;
  }

  return withEstablishmentContext(establishment.id, async (tx) => {
    const rows = await tx
      .select({
        reservation: reservations,
        resourceName: bookableResources.name,
      })
      .from(reservations)
      .leftJoin(
        bookableResources,
        and(
          eq(bookableResources.id, reservations.resourceId),
          eq(bookableResources.establishmentId, reservations.establishmentId)
        )
      )
      .where(
        and(
          eq(reservations.id, reservationId),
          eq(reservations.establishmentId, establishment.id)
        )
      )
      .limit(1);

    const row = rows[0];
    if (!row) {
      return null;
    }

    if (
      !verifyReservationTrackingToken(
        token,
        establishment.id,
        row.reservation.id,
        row.reservation.reservationCode
      )
    ) {
      return null;
    }

    const payRows = await tx
      .select()
      .from(paymentTransactions)
      .where(
        and(
          eq(paymentTransactions.establishmentId, establishment.id),
          eq(paymentTransactions.reservationId, row.reservation.id)
        )
      )
      .orderBy(desc(paymentTransactions.createdAt))
      .limit(1);

    const latestPay = payRows[0];

    return {
      id: row.reservation.id,
      establishmentId: establishment.id,
      establishmentSlug: establishment.slug,
      establishmentName: establishment.name,
      reservationCode: row.reservation.reservationCode,
      kind: row.reservation.kind,
      resourceId: row.reservation.resourceId,
      resourceName: row.resourceName,
      partySize: row.reservation.partySize,
      startsAt: row.reservation.startsAt,
      endsAt: row.reservation.endsAt,
      status: row.reservation.status,
      depositMinor: row.reservation.depositMinor,
      currency: row.reservation.currency,
      notes: row.reservation.notes,
      createdAt: row.reservation.createdAt,
      trackingToken: token.trim(),
      payment: latestPay
        ? {
            id: latestPay.id,
            provider: latestPay.provider,
            status: latestPay.status,
            amountMinor: latestPay.amountMinor,
            currency: latestPay.currency,
            providerReference: latestPay.providerReference,
            checkoutUrl: latestPay.checkoutUrl,
          }
        : null,
    };
  });
}

export async function listEstablishmentReservations(
  establishmentId: string,
  filters?: {
    status?: ReservationStatus;
    kind?: ResourceKind;
  }
): Promise<ReservationView[]> {
  return withEstablishmentContext(establishmentId, async (tx) => {
    const conditions = [eq(reservations.establishmentId, establishmentId)];
    if (filters?.status) {
      conditions.push(eq(reservations.status, filters.status));
    }
    if (filters?.kind) {
      conditions.push(eq(reservations.kind, filters.kind));
    }

    const rows = await tx
      .select({
        reservation: reservations,
        resourceCode: bookableResources.code,
        resourceName: bookableResources.name,
      })
      .from(reservations)
      .leftJoin(
        bookableResources,
        and(
          eq(bookableResources.id, reservations.resourceId),
          eq(bookableResources.establishmentId, reservations.establishmentId)
        )
      )
      .where(and(...conditions))
      .orderBy(asc(reservations.startsAt), desc(reservations.createdAt))
      .limit(150);

    return rows.map((row) =>
      mapReservationRow(
        row.reservation,
        row.resourceCode && row.resourceName
          ? { code: row.resourceCode, name: row.resourceName }
          : null
      )
    );
  });
}

export async function countUpcomingReservations(
  establishmentId: string
): Promise<number> {
  return withEstablishmentContext(establishmentId, async (tx) => {
    const result = await tx
      .select({ count: sql<number>`count(*)::int` })
      .from(reservations)
      .where(
        and(
          eq(reservations.establishmentId, establishmentId),
          inArray(reservations.status, [...BLOCKING_RESERVATION_STATUSES])
        )
      );
    return Number(result[0]?.count ?? 0);
  });
}

export async function createEstablishmentReservation(
  establishmentId: string,
  actorUserId: string,
  input: CreateBackofficeReservationInput
): Promise<ReservationView> {
  const attemptInsert = async (reservationCode: string) => {
    return withEstablishmentContext(
      establishmentId,
      async (tx) => {
        let lockedResource: typeof bookableResources.$inferSelect | null = null;
        if (input.resourceId) {
          lockedResource = await lockAndVerifyResourceForBooking(tx, {
            establishmentId,
            resourceId: input.resourceId,
            expectedKind: input.kind,
            partySize: input.partySize,
            startsAt: input.startsAt,
            endsAt: input.endsAt,
            requireActive: false,
          });
        }

        const [created] = await tx
          .insert(reservations)
          .values({
            establishmentId,
            resourceId: lockedResource?.id ?? null,
            customerUserId: null,
            reservationCode,
            kind: input.kind,
            guestName: input.guestName,
            guestPhone: input.guestPhone,
            guestEmail: input.guestEmail ?? null,
            partySize: input.partySize,
            startsAt: input.startsAt,
            endsAt: input.endsAt,
            status: input.status,
            depositMinor: 0,
            currency: lockedResource?.currency ?? 'XOF',
            notes: input.notes ?? null,
          })
          .returning();

        if (!created) {
          throw new AppError(
            500,
            'INTERNAL_ERROR',
            'Impossible de créer la réservation.'
          );
        }

        await tx.insert(auditLogs).values({
          establishmentId,
          actorUserId,
          action: 'reservation.created_backoffice',
          targetType: 'reservation',
          targetId: created.id,
          metadataJson: {
            reservationCode: created.reservationCode,
            kind: created.kind,
            resourceId: created.resourceId,
          },
        });

        return mapReservationRow(
          created,
          lockedResource
            ? { code: lockedResource.code, name: lockedResource.name }
            : null
        );
      },
      { userId: actorUserId }
    );
  };

  try {
    return await attemptInsert(generateReservationCode());
  } catch (error) {
    if (getPgErrorCode(error) === '23505') {
      return attemptInsert(generateReservationCode());
    }
    throw error;
  }
}

export async function updateEstablishmentReservation(
  establishmentId: string,
  actorUserId: string,
  reservationId: string,
  input: UpdateReservationInput
): Promise<ReservationView> {
  return withEstablishmentContext(
    establishmentId,
    async (tx) => {
      const existingRows = await tx
        .select()
        .from(reservations)
        .where(
          and(
            eq(reservations.id, reservationId),
            eq(reservations.establishmentId, establishmentId)
          )
        )
        .limit(1);

      const existing = existingRows[0];
      if (!existing) {
        throw new AppError(404, 'NOT_FOUND', 'Réservation introuvable.');
      }

      if (
        input.status !== undefined &&
        !canTransitionReservationStatus(existing.status, input.status)
      ) {
        throw new AppError(
          409,
          'CONFLICT',
          'Changement de statut impossible pour cette réservation.'
        );
      }

      const targetStatus = input.status ?? existing.status;
      const targetResourceId =
        input.resourceId !== undefined ? input.resourceId : existing.resourceId;

      let lockedResource: typeof bookableResources.$inferSelect | null = null;
      if (
        targetResourceId &&
        BLOCKING_RESERVATION_STATUSES.includes(targetStatus) &&
        input.resourceId !== undefined
      ) {
        lockedResource = await lockAndVerifyResourceForBooking(tx, {
          establishmentId,
          resourceId: targetResourceId,
          expectedKind: existing.kind,
          partySize: existing.partySize,
          startsAt: existing.startsAt,
          endsAt: existing.endsAt,
          excludeReservationId: existing.id,
          requireActive: false,
        });
      }

      const updates: Partial<typeof reservations.$inferInsert> = {};
      if (input.status !== undefined) updates.status = input.status;
      if (input.resourceId !== undefined) updates.resourceId = input.resourceId;
      if (input.notes !== undefined) updates.notes = input.notes;

      const [updated] = await tx
        .update(reservations)
        .set(updates)
        .where(
          and(
            eq(reservations.id, reservationId),
            eq(reservations.establishmentId, establishmentId)
          )
        )
        .returning();

      if (!updated) {
        throw new AppError(404, 'NOT_FOUND', 'Réservation introuvable.');
      }

      await tx.insert(auditLogs).values({
        establishmentId,
        actorUserId,
        action: 'reservation.updated',
        targetType: 'reservation',
        targetId: updated.id,
        metadataJson: {
          reservationCode: updated.reservationCode,
          fromStatus: existing.status,
          toStatus: updated.status,
          resourceId: updated.resourceId,
        },
      });

      if (existing.status === 'pending' && updated.status === 'confirmed') {
        const [estRow] = await tx
          .select({ name: establishments.name })
          .from(establishments)
          .where(eq(establishments.id, establishmentId))
          .limit(1);
        const rsvMsg = renderReservationConfirmedMessage({
          establishmentName: estRow?.name ?? 'Quantis Atrium',
          reservationCode: updated.reservationCode,
          startsAtIso: updated.startsAt.toISOString(),
          endsAtIso: updated.endsAt.toISOString(),
        });
        await dispatchAndLogNotificationTx(tx, {
          establishmentId,
          reservationId: updated.id,
          channel: 'sms',
          rawRecipient: updated.guestPhone,
          templateKey: rsvMsg.templateKey,
          messagePreview: rsvMsg.message,
        });
      }

      let resourceMeta: { code: string; name: string } | null = null;
      if (lockedResource) {
        resourceMeta = {
          code: lockedResource.code,
          name: lockedResource.name,
        };
      } else if (updated.resourceId) {
        const [r] = await tx
          .select({ code: bookableResources.code, name: bookableResources.name })
          .from(bookableResources)
          .where(
            and(
              eq(bookableResources.id, updated.resourceId),
              eq(bookableResources.establishmentId, establishmentId)
            )
          )
          .limit(1);
        if (r) resourceMeta = r;
      }

      return mapReservationRow(updated, resourceMeta);
    },
    { userId: actorUserId }
  );
}

