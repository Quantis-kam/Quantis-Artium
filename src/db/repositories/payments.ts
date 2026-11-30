import crypto from 'node:crypto';
import { and, desc, eq } from 'drizzle-orm';
import type { DatabaseTransaction } from '@/db/index';
import {
  withEstablishmentContext,
  withPublicReadContext,
} from '@/db/context';
import { dispatchAndLogNotificationTx } from '@/db/repositories/notifications';
import {
  auditLogs,
  establishments,
  orders,
  paymentTransactions,
  reservations,
} from '@/db/schema';
import type {
  CurrencyCode,
  PaymentProvider,
  PaymentStatus,
} from '@/db/schema/enums';
import { AppError } from '@/lib/errors';
import { formatMoney } from '@/lib/money';
import {
  renderOrderConfirmedMessage,
  renderPaymentSucceededMessage,
  renderReservationConfirmedMessage,
} from '@/lib/notifications/templates';
import { verifyOrderTrackingToken } from '@/lib/orders/tracking';
import {
  getPaymentGatewayAdapter,
  verifyPaymentCheckoutToken,
} from '@/lib/payments/adapter';
import { computePlatformFeeMinor } from '@/lib/payments/fees';
import type {
  InitiateCheckoutInput,
  PaymentWebhookPayload,
} from '@/lib/payments/schemas';
import { getPublicBookingPath, getPublicMenuPath } from '@/lib/qr';
import { emitKitchenEvent } from '@/lib/realtime/kitchen-bus';
import { verifyReservationTrackingToken } from '@/lib/reservations/tracking';

export interface PaymentTransactionView {
  id: string;
  establishmentId: string;
  orderId: string | null;
  reservationId: string | null;
  orderNumber: string | null;
  reservationCode: string | null;
  provider: PaymentProvider;
  status: PaymentStatus;
  amountMinor: number;
  currency: CurrencyCode;
  platformFeeMinor: number;
  providerReference: string | null;
  checkoutUrl: string | null;
  webhookEventId: string | null;
  paidAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface PublicPaymentSummaryView {
  id: string;
  establishmentId: string;
  establishmentSlug: string;
  establishmentName: string;
  targetType: 'order' | 'reservation';
  targetCode: string;
  returnPath: string;
  provider: PaymentProvider;
  status: PaymentStatus;
  amountMinor: number;
  currency: CurrencyCode;
  providerReference: string;
  paidAt: Date | null;
  createdAt: Date;
}

export interface PaymentSummaryStats {
  succeededCount: number;
  pendingCount: number;
  refundedCount: number;
  succeededNetMinorByCurrency: Array<{
    currency: CurrencyCode;
    grossMinor: number;
    feeMinor: number;
  }>;
}

function mapPaymentRow(
  row: typeof paymentTransactions.$inferSelect,
  links: { orderNumber: string | null; reservationCode: string | null }
): PaymentTransactionView {
  return {
    id: row.id,
    establishmentId: row.establishmentId,
    orderId: row.orderId,
    reservationId: row.reservationId,
    orderNumber: links.orderNumber,
    reservationCode: links.reservationCode,
    provider: row.provider,
    status: row.status,
    amountMinor: row.amountMinor,
    currency: row.currency,
    platformFeeMinor: row.platformFeeMinor,
    providerReference: row.providerReference,
    checkoutUrl: row.checkoutUrl,
    webhookEventId: row.webhookEventId,
    paidAt: row.paidAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export async function createPaymentTxInTransaction(
  tx: DatabaseTransaction,
  params: {
    establishmentId: string;
    orderId?: string | null;
    reservationId?: string | null;
    provider: Exclude<PaymentProvider, 'cash_on_site'>;
    amountMinor: number;
    currency: CurrencyCode;
    description: string;
    actorUserId?: string | null;
  }
): Promise<typeof paymentTransactions.$inferSelect> {
  if (params.amountMinor <= 0) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'Le montant du paiement en ligne doit être strictement positif.'
    );
  }

  const txId = crypto.randomUUID();
  const gateway = getPaymentGatewayAdapter();
  const checkout = await gateway.initiateCheckout({
    transactionId: txId,
    establishmentId: params.establishmentId,
    provider: params.provider,
    amountMinor: params.amountMinor,
    currency: params.currency,
    description: params.description,
  });

  const platformFeeMinor = computePlatformFeeMinor(
    params.amountMinor,
    params.provider
  );

  const [created] = await tx
    .insert(paymentTransactions)
    .values({
      id: txId,
      establishmentId: params.establishmentId,
      orderId: params.orderId ?? null,
      reservationId: params.reservationId ?? null,
      provider: params.provider,
      status: 'pending',
      amountMinor: params.amountMinor,
      currency: params.currency,
      platformFeeMinor,
      providerReference: checkout.providerReference,
      checkoutUrl: checkout.checkoutUrl,
    })
    .returning();

  if (!created) {
    throw new AppError(
      500,
      'INTERNAL_ERROR',
      'Impossible d’initialiser la transaction de paiement.'
    );
  }

  await tx.insert(auditLogs).values({
    establishmentId: params.establishmentId,
    actorUserId: params.actorUserId ?? null,
    action: 'payment.initiated',
    targetType: 'payment_transaction',
    targetId: created.id,
    metadataJson: {
      provider: created.provider,
      amountMinor: created.amountMinor,
      currency: created.currency,
      platformFeeMinor: created.platformFeeMinor,
      providerReference: created.providerReference,
      orderId: created.orderId,
      reservationId: created.reservationId,
    },
  });

  return created;
}

export async function initiatePublicPaymentBySlug(
  slug: string,
  input: InitiateCheckoutInput,
  customerUserId?: string
): Promise<PaymentTransactionView> {
  const cleanSlug = slug.trim();
  const establishment = await withPublicReadContext(async (tx) => {
    const rows = await tx
      .select({ id: establishments.id, name: establishments.name })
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
    throw new AppError(404, 'NOT_FOUND', 'Établissement introuvable.');
  }

  return withEstablishmentContext(
    establishment.id,
    async (tx) => {
      if (input.targetType === 'order') {
        const [order] = await tx
          .select()
          .from(orders)
          .where(
            and(
              eq(orders.id, input.targetId),
              eq(orders.establishmentId, establishment.id)
            )
          )
          .limit(1);

        if (
          !order ||
          !verifyOrderTrackingToken(
            input.trackingToken,
            establishment.id,
            order.id,
            order.orderNumber
          )
        ) {
          throw new AppError(404, 'NOT_FOUND', 'Commande introuvable.');
        }

        if (order.status === 'cancelled' || order.status === 'served') {
          throw new AppError(
            409,
            'CONFLICT',
            'Cette commande ne peut plus être réglée en ligne.'
          );
        }

        const existingSucceeded = await tx
          .select({ id: paymentTransactions.id })
          .from(paymentTransactions)
          .where(
            and(
              eq(paymentTransactions.establishmentId, establishment.id),
              eq(paymentTransactions.orderId, order.id),
              eq(paymentTransactions.status, 'succeeded')
            )
          )
          .limit(1);

        if (existingSucceeded.length > 0) {
          throw new AppError(
            409,
            'CONFLICT',
            'Cette commande a déjà été payée.'
          );
        }

        const created = await createPaymentTxInTransaction(tx, {
          establishmentId: establishment.id,
          orderId: order.id,
          provider: input.provider,
          amountMinor: order.totalMinor,
          currency: order.currency,
          description: `Commande ${order.orderNumber} — ${establishment.name}`,
          actorUserId: customerUserId ?? null,
        });

        return mapPaymentRow(created, {
          orderNumber: order.orderNumber,
          reservationCode: null,
        });
      }

      const [reservation] = await tx
        .select()
        .from(reservations)
        .where(
          and(
            eq(reservations.id, input.targetId),
            eq(reservations.establishmentId, establishment.id)
          )
        )
        .limit(1);

      if (
        !reservation ||
        !verifyReservationTrackingToken(
          input.trackingToken,
          establishment.id,
          reservation.id,
          reservation.reservationCode
        )
      ) {
        throw new AppError(404, 'NOT_FOUND', 'Réservation introuvable.');
      }

      if (reservation.depositMinor <= 0) {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          'Aucun acompte en ligne n’est requis pour cette réservation.'
        );
      }

      if (
        reservation.status === 'cancelled' ||
        reservation.status === 'completed' ||
        reservation.status === 'no_show'
      ) {
        throw new AppError(
          409,
          'CONFLICT',
          'Cette réservation ne peut plus être réglée en ligne.'
        );
      }

      const created = await createPaymentTxInTransaction(tx, {
        establishmentId: establishment.id,
        reservationId: reservation.id,
        provider: input.provider,
        amountMinor: reservation.depositMinor,
        currency: reservation.currency,
        description: `Réservation ${reservation.reservationCode} — ${establishment.name}`,
        actorUserId: customerUserId ?? null,
      });

      return mapPaymentRow(created, {
        orderNumber: null,
        reservationCode: reservation.reservationCode,
      });
    },
    customerUserId ? { userId: customerUserId } : {}
  );
}

export async function getPublicPaymentSummary(
  transactionId: string,
  establishmentId: string,
  token: string
): Promise<PublicPaymentSummaryView | null> {
  return withEstablishmentContext(establishmentId, async (tx) => {
    const rows = await tx
      .select({
        payment: paymentTransactions,
        estSlug: establishments.slug,
        estName: establishments.name,
        orderNumber: orders.orderNumber,
        reservationCode: reservations.reservationCode,
      })
      .from(paymentTransactions)
      .innerJoin(
        establishments,
        eq(establishments.id, paymentTransactions.establishmentId)
      )
      .leftJoin(
        orders,
        and(
          eq(orders.id, paymentTransactions.orderId),
          eq(orders.establishmentId, paymentTransactions.establishmentId)
        )
      )
      .leftJoin(
        reservations,
        and(
          eq(reservations.id, paymentTransactions.reservationId),
          eq(reservations.establishmentId, paymentTransactions.establishmentId)
        )
      )
      .where(
        and(
          eq(paymentTransactions.id, transactionId),
          eq(paymentTransactions.establishmentId, establishmentId)
        )
      )
      .limit(1);

    const row = rows[0];
    if (!row || !row.payment.providerReference) {
      return null;
    }

    if (
      !verifyPaymentCheckoutToken(
        token,
        establishmentId,
        row.payment.id,
        row.payment.providerReference
      )
    ) {
      return null;
    }

    const targetType = row.payment.orderId ? 'order' : 'reservation';
    const targetCode =
      row.orderNumber ?? row.reservationCode ?? row.payment.providerReference;
    const returnPath =
      targetType === 'order'
        ? getPublicMenuPath(row.estSlug)
        : getPublicBookingPath(row.estSlug);

    return {
      id: row.payment.id,
      establishmentId: row.payment.establishmentId,
      establishmentSlug: row.estSlug,
      establishmentName: row.estName,
      targetType,
      targetCode,
      returnPath,
      provider: row.payment.provider,
      status: row.payment.status,
      amountMinor: row.payment.amountMinor,
      currency: row.payment.currency,
      providerReference: row.payment.providerReference,
      paidAt: row.payment.paidAt,
      createdAt: row.payment.createdAt,
    };
  });
}

export async function processSignedPaymentWebhook(
  payload: PaymentWebhookPayload
): Promise<{
  idempotent: boolean;
  transaction: PaymentTransactionView;
}> {
  let kitchenNotificationEvent: {
    type: 'order.created' | 'order.updated';
    establishmentId: string;
    orderId: string;
    orderNumber: string;
    status: 'confirmed' | 'cancelled';
    timestamp: string;
  } | null = null;

  const result = await withEstablishmentContext(
    payload.establishmentId,
    async (tx) => {
      // Vérifie d'abord l'idempotence via webhookEventId
      const existingByEvent = await tx
        .select()
        .from(paymentTransactions)
        .where(
          and(
            eq(paymentTransactions.establishmentId, payload.establishmentId),
            eq(paymentTransactions.webhookEventId, payload.eventId)
          )
        )
        .limit(1);

      if (existingByEvent[0]) {
        return {
          idempotent: true,
          transaction: mapPaymentRow(existingByEvent[0], {
            orderNumber: null,
            reservationCode: null,
          }),
        };
      }

      const lockedRows = await tx
        .select()
        .from(paymentTransactions)
        .where(
          and(
            eq(paymentTransactions.establishmentId, payload.establishmentId),
            eq(
              paymentTransactions.providerReference,
              payload.providerReference
            )
          )
        )
        .for('update');

      const txRow = lockedRows[0];
      if (!txRow) {
        throw new AppError(
          404,
          'NOT_FOUND',
          'Transaction de paiement introuvable pour cet établissement.'
        );
      }

      if (
        txRow.status === 'succeeded' ||
        txRow.status === 'refunded'
      ) {
        return {
          idempotent: true,
          transaction: mapPaymentRow(txRow, {
            orderNumber: null,
            reservationCode: null,
          }),
        };
      }

      const [estRow] = await tx
        .select({ name: establishments.name })
        .from(establishments)
        .where(eq(establishments.id, payload.establishmentId))
        .limit(1);
      const establishmentName = estRow?.name ?? 'Quantis Atrium';

      const now = new Date();
      const [updatedTx] = await tx
        .update(paymentTransactions)
        .set({
          status: payload.outcome,
          webhookEventId: payload.eventId,
          paidAt: payload.outcome === 'succeeded' ? now : null,
        })
        .where(
          and(
            eq(paymentTransactions.id, txRow.id),
            eq(paymentTransactions.establishmentId, payload.establishmentId)
          )
        )
        .returning();

      if (!updatedTx) {
        throw new AppError(404, 'NOT_FOUND', 'Transaction introuvable.');
      }

      let orderNumber: string | null = null;
      let reservationCode: string | null = null;

      if (updatedTx.orderId) {
        const [orderRow] = await tx
          .select()
          .from(orders)
          .where(
            and(
              eq(orders.id, updatedTx.orderId),
              eq(orders.establishmentId, payload.establishmentId)
            )
          )
          .for('update');

        if (orderRow) {
          orderNumber = orderRow.orderNumber;
          if (
            payload.outcome === 'succeeded' &&
            orderRow.status === 'pending_payment'
          ) {
            await tx
              .update(orders)
              .set({ status: 'confirmed', confirmedAt: now })
              .where(
                and(
                  eq(orders.id, orderRow.id),
                  eq(orders.establishmentId, payload.establishmentId)
                )
              );

            kitchenNotificationEvent = {
              type: 'order.updated',
              establishmentId: payload.establishmentId,
              orderId: orderRow.id,
              orderNumber: orderRow.orderNumber,
              status: 'confirmed',
              timestamp: now.toISOString(),
            };

            const orderMsg = renderOrderConfirmedMessage({
              establishmentName,
              orderNumber: orderRow.orderNumber,
              totalMinor: orderRow.totalMinor,
              currency: orderRow.currency,
            });
            await dispatchAndLogNotificationTx(tx, {
              establishmentId: payload.establishmentId,
              orderId: orderRow.id,
              channel: 'whatsapp',
              rawRecipient: orderRow.customerPhone,
              templateKey: orderMsg.templateKey,
              messagePreview: orderMsg.message,
            });
          } else if (
            payload.outcome === 'cancelled' &&
            orderRow.status === 'pending_payment'
          ) {
            await tx
              .update(orders)
              .set({ status: 'cancelled' })
              .where(
                and(
                  eq(orders.id, orderRow.id),
                  eq(orders.establishmentId, payload.establishmentId)
                )
              );

            kitchenNotificationEvent = {
              type: 'order.updated',
              establishmentId: payload.establishmentId,
              orderId: orderRow.id,
              orderNumber: orderRow.orderNumber,
              status: 'cancelled',
              timestamp: now.toISOString(),
            };
          }

          if (payload.outcome === 'succeeded') {
            const payMsg = renderPaymentSucceededMessage({
              establishmentName,
              amountMinor: updatedTx.amountMinor,
              currency: updatedTx.currency,
              provider: updatedTx.provider,
              providerReference:
                updatedTx.providerReference ?? updatedTx.id.slice(0, 8),
            });
            await dispatchAndLogNotificationTx(tx, {
              establishmentId: payload.establishmentId,
              orderId: orderRow.id,
              channel: 'sms',
              rawRecipient: orderRow.customerPhone,
              templateKey: payMsg.templateKey,
              messagePreview: payMsg.message,
            });
          }
        }
      } else if (updatedTx.reservationId) {
        const [rsvRow] = await tx
          .select()
          .from(reservations)
          .where(
            and(
              eq(reservations.id, updatedTx.reservationId),
              eq(reservations.establishmentId, payload.establishmentId)
            )
          )
          .for('update');

        if (rsvRow) {
          reservationCode = rsvRow.reservationCode;
          if (
            payload.outcome === 'succeeded' &&
            rsvRow.status === 'pending'
          ) {
            await tx
              .update(reservations)
              .set({ status: 'confirmed' })
              .where(
                and(
                  eq(reservations.id, rsvRow.id),
                  eq(reservations.establishmentId, payload.establishmentId)
                )
              );

            const rsvMsg = renderReservationConfirmedMessage({
              establishmentName,
              reservationCode: rsvRow.reservationCode,
              startsAtIso: rsvRow.startsAt.toISOString(),
              endsAtIso: rsvRow.endsAt.toISOString(),
            });
            await dispatchAndLogNotificationTx(tx, {
              establishmentId: payload.establishmentId,
              reservationId: rsvRow.id,
              channel: 'whatsapp',
              rawRecipient: rsvRow.guestPhone,
              templateKey: rsvMsg.templateKey,
              messagePreview: rsvMsg.message,
            });
          }

          if (payload.outcome === 'succeeded') {
            const payMsg = renderPaymentSucceededMessage({
              establishmentName,
              amountMinor: updatedTx.amountMinor,
              currency: updatedTx.currency,
              provider: updatedTx.provider,
              providerReference:
                updatedTx.providerReference ?? updatedTx.id.slice(0, 8),
            });
            await dispatchAndLogNotificationTx(tx, {
              establishmentId: payload.establishmentId,
              reservationId: rsvRow.id,
              channel: 'sms',
              rawRecipient: rsvRow.guestPhone,
              templateKey: payMsg.templateKey,
              messagePreview: payMsg.message,
            });
          }
        }
      }

      await tx.insert(auditLogs).values({
        establishmentId: payload.establishmentId,
        actorUserId: null,
        action: `payment.webhook_${payload.outcome}`,
        targetType: 'payment_transaction',
        targetId: updatedTx.id,
        metadataJson: {
          webhookEventId: payload.eventId,
          providerReference: payload.providerReference,
          amountMinor: updatedTx.amountMinor,
          currency: updatedTx.currency,
        },
      });

      return {
        idempotent: false,
        transaction: mapPaymentRow(updatedTx, { orderNumber, reservationCode }),
      };
    }
  );

  if (kitchenNotificationEvent) {
    emitKitchenEvent(kitchenNotificationEvent);
  }

  return result;
}

export async function listEstablishmentPayments(
  establishmentId: string,
  filters?: { status?: PaymentStatus; provider?: PaymentProvider; limit?: number }
): Promise<PaymentTransactionView[]> {
  return withEstablishmentContext(establishmentId, async (tx) => {
    const conditions = [
      eq(paymentTransactions.establishmentId, establishmentId),
    ];
    if (filters?.status) {
      conditions.push(eq(paymentTransactions.status, filters.status));
    }
    if (filters?.provider) {
      conditions.push(eq(paymentTransactions.provider, filters.provider));
    }

    const rows = await tx
      .select({
        payment: paymentTransactions,
        orderNumber: orders.orderNumber,
        reservationCode: reservations.reservationCode,
      })
      .from(paymentTransactions)
      .leftJoin(
        orders,
        and(
          eq(orders.id, paymentTransactions.orderId),
          eq(orders.establishmentId, paymentTransactions.establishmentId)
        )
      )
      .leftJoin(
        reservations,
        and(
          eq(reservations.id, paymentTransactions.reservationId),
          eq(reservations.establishmentId, paymentTransactions.establishmentId)
        )
      )
      .where(and(...conditions))
      .orderBy(desc(paymentTransactions.createdAt))
      .limit(filters?.limit ?? 120);

    return rows.map((row) =>
      mapPaymentRow(row.payment, {
        orderNumber: row.orderNumber,
        reservationCode: row.reservationCode,
      })
    );
  });
}

export function computePaymentStatsFromList(
  transactions: PaymentTransactionView[]
): PaymentSummaryStats {
  let succeededCount = 0;
  let pendingCount = 0;
  let refundedCount = 0;
  const totalsByCurrency = new Map<
    CurrencyCode,
    { grossMinor: number; feeMinor: number }
  >();

  for (const tx of transactions) {
    if (tx.status === 'succeeded') {
      succeededCount += 1;
      const existing = totalsByCurrency.get(tx.currency) ?? {
        grossMinor: 0,
        feeMinor: 0,
      };
      totalsByCurrency.set(tx.currency, {
        grossMinor: existing.grossMinor + tx.amountMinor,
        feeMinor: existing.feeMinor + tx.platformFeeMinor,
      });
    } else if (tx.status === 'pending' || tx.status === 'processing') {
      pendingCount += 1;
    } else if (tx.status === 'refunded') {
      refundedCount += 1;
    }
  }

  return {
    succeededCount,
    pendingCount,
    refundedCount,
    succeededNetMinorByCurrency: Array.from(totalsByCurrency.entries()).map(
      ([currency, totals]) => ({
        currency,
        grossMinor: totals.grossMinor,
        feeMinor: totals.feeMinor,
      })
    ),
  };
}

export async function refundEstablishmentPayment(
  establishmentId: string,
  actorUserId: string,
  transactionId: string
): Promise<PaymentTransactionView> {
  return withEstablishmentContext(
    establishmentId,
    async (tx) => {
      const locked = await tx
        .select()
        .from(paymentTransactions)
        .where(
          and(
            eq(paymentTransactions.id, transactionId),
            eq(paymentTransactions.establishmentId, establishmentId)
          )
        )
        .for('update');

      const existing = locked[0];
      if (!existing) {
        throw new AppError(404, 'NOT_FOUND', 'Transaction introuvable.');
      }

      if (existing.status !== 'succeeded') {
        throw new AppError(
          409,
          'CONFLICT',
          'Seule une transaction réussie peut être remboursée.'
        );
      }

      if (existing.provider === 'cash_on_site') {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          'Les règlements sur place ne passent pas par un remboursement agrégateur.'
        );
      }

      const gateway = getPaymentGatewayAdapter();
      const refundResult = await gateway.refund({
        providerReference: existing.providerReference ?? existing.id,
        amountMinor: existing.amountMinor,
        currency: existing.currency,
      });

      const [updated] = await tx
        .update(paymentTransactions)
        .set({ status: 'refunded' })
        .where(
          and(
            eq(paymentTransactions.id, existing.id),
            eq(paymentTransactions.establishmentId, establishmentId)
          )
        )
        .returning();

      if (!updated) {
        throw new AppError(404, 'NOT_FOUND', 'Transaction introuvable.');
      }

      await tx.insert(auditLogs).values({
        establishmentId,
        actorUserId,
        action: 'payment.refunded',
        targetType: 'payment_transaction',
        targetId: updated.id,
        metadataJson: {
          provider: updated.provider,
          amountMinor: updated.amountMinor,
          currency: updated.currency,
          refundReference: refundResult.refundReference,
        },
      });

      // Notification SMS de remboursement optionnelle (via commande / réservation si liée)
      if (updated.orderId) {
        const [orderRow] = await tx
          .select({
            orderNumber: orders.orderNumber,
            customerPhone: orders.customerPhone,
          })
          .from(orders)
          .where(
            and(
              eq(orders.id, updated.orderId),
              eq(orders.establishmentId, establishmentId)
            )
          )
          .limit(1);

        if (orderRow) {
          await dispatchAndLogNotificationTx(tx, {
            establishmentId,
            orderId: updated.orderId,
            channel: 'sms',
            rawRecipient: orderRow.customerPhone,
            templateKey: 'payment_refunded_fr',
            messagePreview: `Quantis Atrium : Remboursement de ${formatMoney(
              updated.amountMinor,
              updated.currency
            )} émis pour votre commande ${orderRow.orderNumber}.`,
          });
        }
      }

      return mapPaymentRow(updated, {
        orderNumber: null,
        reservationCode: null,
      });
    },
    { userId: actorUserId }
  );
}

