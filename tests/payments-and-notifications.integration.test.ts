import crypto from 'node:crypto';
import { and, eq, inArray } from 'drizzle-orm';
import { NextRequest } from 'next/server';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { withEstablishmentContext } from '@/db/context';
import { closeDbConnections, getAdminDb } from '@/db/index';
import { runMigrations } from '@/db/migrate';
import {
  auditLogs,
  establishments,
  notificationLogs,
  orders,
  paymentTransactions,
  reservations,
} from '@/db/schema';
import { runSeed, SEED_IDS } from '@/db/seed';
import { SESSION_COOKIE_NAME } from '@/lib/auth/session';
import { signPaymentWebhookBody } from '@/lib/payments/adapter';

let currentCookieToken: string | undefined;

vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === SESSION_COOKIE_NAME && currentCookieToken
        ? { name, value: currentCookieToken }
        : undefined,
  }),
}));

import { POST as loginPost } from '@/app/api/auth/login/route';
import { POST as logoutPost } from '@/app/api/auth/logout/route';
import { GET as listNotificationsRoute } from '@/app/api/establishments/[establishmentId]/notifications/route';
import { PATCH as patchOrderRoute } from '@/app/api/establishments/[establishmentId]/orders/[orderId]/route';
import { POST as refundPaymentRoute } from '@/app/api/establishments/[establishmentId]/payments/[transactionId]/refund/route';
import { GET as listPaymentsRoute } from '@/app/api/establishments/[establishmentId]/payments/route';
import { POST as createPublicOrderRoute } from '@/app/api/public/establishments/[slug]/orders/route';
import { POST as createPublicReservationRoute } from '@/app/api/public/establishments/[slug]/reservations/route';
import { POST as sandboxCompleteRoute } from '@/app/api/public/payments/[transactionId]/sandbox-complete/route';
import { POST as paymentWebhookRoute } from '@/app/api/webhooks/payments/route';

const DEMO_PASSWORD = process.env.SEED_DEMO_PASSWORD ?? 'QuantisDemo2026!';

async function loginAs(email: string): Promise<void> {
  const res = await loginPost(
    new NextRequest('http://localhost:3000/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password: DEMO_PASSWORD }),
    })
  );
  expect(res.status).toBe(200);
  currentCookieToken = res.cookies.get(SESSION_COOKIE_NAME)?.value;
}

async function logoutCurrent(): Promise<void> {
  if (currentCookieToken) {
    await logoutPost();
    currentCookieToken = undefined;
  }
}

describe('Phase 2 Module 2.4 — Paiements Mobile Money, Webhooks HMAC, Remboursements & Notifications FR', () => {
  const createdOrderIds: string[] = [];
  const createdReservationIds: string[] = [];
  const createdPaymentIds: string[] = [];
  let palmierSlug = '';

  beforeAll(async () => {
    await runMigrations();
    await runSeed();

    const estRows = await withEstablishmentContext(
      SEED_IDS.establishments.palmier,
      async (tx) =>
        tx
          .select({ slug: establishments.slug })
          .from(establishments)
          .where(eq(establishments.id, SEED_IDS.establishments.palmier))
          .limit(1)
    );
    palmierSlug = estRows[0]?.slug ?? '';
    expect(palmierSlug.length).toBeGreaterThan(0);
  });

  afterAll(async () => {
    await logoutCurrent();
    const { db: adminDb } = getAdminDb();

    if (createdOrderIds.length > 0) {
      await adminDb
        .delete(notificationLogs)
        .where(inArray(notificationLogs.orderId, createdOrderIds));
      await adminDb
        .delete(paymentTransactions)
        .where(inArray(paymentTransactions.orderId, createdOrderIds));
      await adminDb.delete(orders).where(inArray(orders.id, createdOrderIds));
    }

    if (createdReservationIds.length > 0) {
      await adminDb
        .delete(notificationLogs)
        .where(inArray(notificationLogs.reservationId, createdReservationIds));
      await adminDb
        .delete(paymentTransactions)
        .where(inArray(paymentTransactions.reservationId, createdReservationIds));
      await adminDb
        .delete(reservations)
        .where(inArray(reservations.id, createdReservationIds));
    }

    if (createdPaymentIds.length > 0) {
      await adminDb
        .delete(paymentTransactions)
        .where(inArray(paymentTransactions.id, createdPaymentIds));
    }

    await closeDbConnections();
  });

  it('gère le cycle commande Wave -> webhook HMAC idempotent -> cuisine -> notifications masquées FR -> remboursement propriétaire', async () => {
    currentCookieToken = undefined;
    const rawCustomerPhone = '+225 07 88 99 11 22';

    // 1. Création commande en ligne avec Wave (démarre en pending_payment)
    const createOrderRes = await createPublicOrderRoute(
      new NextRequest(
        `http://localhost:3000/api/public/establishments/${palmierSlug}/orders`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            serviceMode: 'dine_in',
            tableLabel: 'Table Wave 12',
            customerName: 'Jean-Baptiste Koné',
            customerPhone: rawCustomerPhone,
            paymentProvider: 'wave',
            items: [
              {
                menuItemId: SEED_IDS.menuItems.palmierGarbaRoyal,
                quantity: 2,
              },
              {
                menuItemId: SEED_IDS.menuItems.palmierBissapFrais,
                quantity: 1,
              },
            ],
          }),
        }
      ),
      { params: Promise.resolve({ slug: palmierSlug }) }
    );
    expect(createOrderRes.status).toBe(201);
    const createdJson = (await createOrderRes.json()) as {
      order: {
        id: string;
        orderNumber: string;
        status: string;
        totalMinor: number;
        payment: {
          id: string;
          provider: string;
          status: string;
          amountMinor: number;
          providerReference: string;
          checkoutUrl: string;
        } | null;
      };
    };
    createdOrderIds.push(createdJson.order.id);
    expect(createdJson.order.status).toBe('pending_payment');
    expect(createdJson.order.totalMinor).toBe(21500);
    expect(createdJson.order.payment).not.toBeNull();
    expect(createdJson.order.payment?.provider).toBe('wave');
    expect(createdJson.order.payment?.status).toBe('pending');
    expect(createdJson.order.payment?.providerReference).toMatch(/^QA-WAVE-/);
    createdPaymentIds.push(createdJson.order.payment!.id);

    // 2. Webhook sans signature HMAC valide -> 401 UNAUTHORIZED
    const webhookPayloadStr = JSON.stringify({
      eventId: `wh_test_${crypto.randomUUID()}`,
      establishmentId: SEED_IDS.establishments.palmier,
      providerReference: createdJson.order.payment!.providerReference,
      outcome: 'succeeded',
    });

    const badSigRes = await paymentWebhookRoute(
      new NextRequest('http://localhost:3000/api/webhooks/payments', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-quantis-signature': '0'.repeat(64),
        },
        body: webhookPayloadStr,
      })
    );
    expect(badSigRes.status).toBe(401);

    // 3. Webhook signé HMAC valide -> passe la transaction en succeeded, confirme la commande & envoie WhatsApp + SMS
    const validSig = signPaymentWebhookBody(webhookPayloadStr);
    const webhookRes = await paymentWebhookRoute(
      new NextRequest('http://localhost:3000/api/webhooks/payments', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-quantis-signature': validSig,
        },
        body: webhookPayloadStr,
      })
    );
    expect(webhookRes.status).toBe(200);
    const webhookJson = (await webhookRes.json()) as {
      ok: boolean;
      idempotent: boolean;
      transaction: { status: string; platformFeeMinor: number };
    };
    expect(webhookJson.ok).toBe(true);
    expect(webhookJson.idempotent).toBe(false);
    expect(webhookJson.transaction.status).toBe('succeeded');
    expect(webhookJson.transaction.platformFeeMinor).toBe(430);

    // 4. Rejeu idempotent du même eventId -> 200 idempotent: true sans doublonner
    const replayRes = await paymentWebhookRoute(
      new NextRequest('http://localhost:3000/api/webhooks/payments', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-quantis-signature': validSig,
        },
        body: webhookPayloadStr,
      })
    );
    expect(replayRes.status).toBe(200);
    const replayJson = (await replayRes.json()) as { idempotent: boolean };
    expect(replayJson.idempotent).toBe(true);

    // 5. Passage en cuisine -> 'preparing' -> 'ready' déclenche notification WhatsApp FR
    await loginAs('nadia.bamba@palmierdor.example');
    await patchOrderRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${SEED_IDS.establishments.palmier}/orders/${createdJson.order.id}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: 'preparing' }),
        }
      ),
      {
        params: Promise.resolve({
          establishmentId: SEED_IDS.establishments.palmier,
          orderId: createdJson.order.id,
        }),
      }
    );
    const markReadyRes = await patchOrderRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${SEED_IDS.establishments.palmier}/orders/${createdJson.order.id}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: 'ready' }),
        }
      ),
      {
        params: Promise.resolve({
          establishmentId: SEED_IDS.establishments.palmier,
          orderId: createdJson.order.id,
        }),
      }
    );
    expect(markReadyRes.status).toBe(200);

    // Staff interdit d'accéder aux paiements / notifications / remboursements (403)
    const staffPayRes = await listPaymentsRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${SEED_IDS.establishments.palmier}/payments`
      ),
      { params: Promise.resolve({ establishmentId: SEED_IDS.establishments.palmier }) }
    );
    expect(staffPayRes.status).toBe(403);
    const staffNotifRes = await listNotificationsRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${SEED_IDS.establishments.palmier}/notifications`
      ),
      { params: Promise.resolve({ establishmentId: SEED_IDS.establishments.palmier }) }
    );
    expect(staffNotifRes.status).toBe(403);
    await logoutCurrent();

    // 6. Gérant (Karim) peut lire paiements + notifications (destinataire masqué!), mais NE PEUT PAS rembourser (403)
    await loginAs('karim.diallo@palmierdor.example');
    const mgrPayRes = await listPaymentsRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${SEED_IDS.establishments.palmier}/payments`
      ),
      { params: Promise.resolve({ establishmentId: SEED_IDS.establishments.palmier }) }
    );
    expect(mgrPayRes.status).toBe(200);

    const mgrNotifRes = await listNotificationsRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${SEED_IDS.establishments.palmier}/notifications`
      ),
      { params: Promise.resolve({ establishmentId: SEED_IDS.establishments.palmier }) }
    );
    expect(mgrNotifRes.status).toBe(200);
    const notifJson = (await mgrNotifRes.json()) as {
      notifications: Array<{
        orderId: string | null;
        recipientMasked: string;
        templateKey: string;
        messagePreview: string;
      }>;
    };
    const orderNotifs = notifJson.notifications.filter(
      (n) => n.orderId === createdJson.order.id
    );
    expect(orderNotifs).toHaveLength(3); // order_confirmed_fr + payment_succeeded_fr + order_ready_fr
    for (const n of orderNotifs) {
      expect(n.recipientMasked).toBe('+225 •• •• •• 11 22');
      expect(n.recipientMasked).not.toContain('07 88 99');
    }

    const mgrRefundRes = await refundPaymentRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${SEED_IDS.establishments.palmier}/payments/${createdJson.order.payment!.id}/refund`,
        { method: 'POST' }
      ),
      {
        params: Promise.resolve({
          establishmentId: SEED_IDS.establishments.palmier,
          transactionId: createdJson.order.payment!.id,
        }),
      }
    );
    expect(mgrRefundRes.status).toBe(403);
    await logoutCurrent();

    // 7. Cross-tenant (Moussa d'Escale) bloqué -> 403
    await loginAs('moussa.ndiaye@escalelagune.example');
    const crossRefundRes = await refundPaymentRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${SEED_IDS.establishments.palmier}/payments/${createdJson.order.payment!.id}/refund`,
        { method: 'POST' }
      ),
      {
        params: Promise.resolve({
          establishmentId: SEED_IDS.establishments.palmier,
          transactionId: createdJson.order.payment!.id,
        }),
      }
    );
    expect(crossRefundRes.status).toBe(403);
    await logoutCurrent();

    // 8. Propriétaire (Aminata) rembourse la transaction Wave -> 200, second essai -> 409 CONFLICT
    await loginAs('aminata.kone@palmierdor.example');
    const ownerRefundRes = await refundPaymentRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${SEED_IDS.establishments.palmier}/payments/${createdJson.order.payment!.id}/refund`,
        { method: 'POST' }
      ),
      {
        params: Promise.resolve({
          establishmentId: SEED_IDS.establishments.palmier,
          transactionId: createdJson.order.payment!.id,
        }),
      }
    );
    expect(ownerRefundRes.status).toBe(200);
    const refundJson = (await ownerRefundRes.json()) as {
      transaction: { status: string };
    };
    expect(refundJson.transaction.status).toBe('refunded');

    const doubleRefundRes = await refundPaymentRoute(
      new NextRequest(
        `http://localhost:3000/api/establishments/${SEED_IDS.establishments.palmier}/payments/${createdJson.order.payment!.id}/refund`,
        { method: 'POST' }
      ),
      {
        params: Promise.resolve({
          establishmentId: SEED_IDS.establishments.palmier,
          transactionId: createdJson.order.payment!.id,
        }),
      }
    );
    expect(doubleRefundRes.status).toBe(409);

    const logs = await withEstablishmentContext(
      SEED_IDS.establishments.palmier,
      async (tx) =>
        tx
          .select({ action: auditLogs.action })
          .from(auditLogs)
          .where(
            and(
              eq(auditLogs.establishmentId, SEED_IDS.establishments.palmier),
              eq(auditLogs.targetId, createdJson.order.payment!.id)
            )
          )
    );
    expect(logs.some((l) => l.action === 'payment.initiated')).toBe(true);
    expect(logs.some((l) => l.action === 'payment.webhook_succeeded')).toBe(
      true
    );
    expect(logs.some((l) => l.action === 'payment.refunded')).toBe(true);
    await logoutCurrent();
  });

  it('valide le règlement Orange Money d’une réservation via le simulateur signé et confirme automatiquement le séjour', async () => {
    currentCookieToken = undefined;

    const start = new Date(Date.now() + 20 * 24 * 3600_000);
    start.setUTCHours(14, 0, 0, 0);
    const end = new Date(start.getTime() + 24 * 3600_000);

    const createRsvRes = await createPublicReservationRoute(
      new NextRequest(
        `http://localhost:3000/api/public/establishments/${palmierSlug}/reservations`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            kind: 'room',
            resourceId: SEED_IDS.resources.palmierRoomDeluxe,
            guestName: 'Bintou Cissé',
            guestPhone: '+225 05 77 66 55 44',
            partySize: 2,
            startsAt: start.toISOString(),
            endsAt: end.toISOString(),
            paymentProvider: 'orange_money',
          }),
        }
      ),
      { params: Promise.resolve({ slug: palmierSlug }) }
    );
    expect(createRsvRes.status).toBe(201);
    const rsvJson = (await createRsvRes.json()) as {
      reservation: {
        id: string;
        status: string;
        depositMinor: number;
        payment: {
          id: string;
          amountMinor: number;
          checkoutUrl: string;
        } | null;
      };
    };
    createdReservationIds.push(rsvJson.reservation.id);
    expect(rsvJson.reservation.depositMinor).toBe(75000);
    expect(rsvJson.reservation.payment).not.toBeNull();
    createdPaymentIds.push(rsvJson.reservation.payment!.id);

    const parsedCheckoutUrl = new URL(
      rsvJson.reservation.payment!.checkoutUrl,
      'http://localhost:3000'
    );
    const checkoutToken = parsedCheckoutUrl.searchParams.get('token') ?? '';
    expect(checkoutToken.length).toBeGreaterThan(16);

    // Mauvais jeton -> 404
    const badCompleteRes = await sandboxCompleteRoute(
      new NextRequest(
        `http://localhost:3000/api/public/payments/${rsvJson.reservation.payment!.id}/sandbox-complete`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            establishmentId: SEED_IDS.establishments.palmier,
            token: 'wrong-checkout-token-1234',
            outcome: 'succeeded',
          }),
        }
      ),
      {
        params: Promise.resolve({
          transactionId: rsvJson.reservation.payment!.id,
        }),
      }
    );
    expect(badCompleteRes.status).toBe(404);

    // Validation sandbox valide -> confirme réservation & journalise WhatsApp + SMS
    const okCompleteRes = await sandboxCompleteRoute(
      new NextRequest(
        `http://localhost:3000/api/public/payments/${rsvJson.reservation.payment!.id}/sandbox-complete`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            establishmentId: SEED_IDS.establishments.palmier,
            token: checkoutToken,
            outcome: 'succeeded',
          }),
        }
      ),
      {
        params: Promise.resolve({
          transactionId: rsvJson.reservation.payment!.id,
        }),
      }
    );
    expect(okCompleteRes.status).toBe(200);
    const completeJson = (await okCompleteRes.json()) as {
      transaction: { status: string };
      returnPath: string;
    };
    expect(completeJson.transaction.status).toBe('succeeded');
    expect(completeJson.returnPath).toBe(`/reserver/${palmierSlug}`);

    const updatedRsv = await withEstablishmentContext(
      SEED_IDS.establishments.palmier,
      async (tx) => {
        const rows = await tx
          .select({ status: reservations.status })
          .from(reservations)
          .where(eq(reservations.id, rsvJson.reservation.id))
          .limit(1);
        return rows[0];
      }
    );
    expect(updatedRsv?.status).toBe('confirmed');
  });
});

