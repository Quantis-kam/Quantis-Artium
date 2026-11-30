import { beforeAll, describe, expect, it } from 'vitest';
import {
  registerClientAccount,
  updateUserOwnProfile,
} from '@/db/repositories/auth';
import {
  getClientConciergeOverview,
  getClientContextForEstablishment,
} from '@/db/repositories/client-concierge';
import { getPublicMenuByEstablishmentSlug } from '@/db/repositories/menu';
import { createPublicOrderBySlug } from '@/db/repositories/orders';
import {
  createPublicReservationBySlug,
  getPublicBookingCatalogBySlug,
} from '@/db/repositories/reservations';
import { runMigrations } from '@/db/migrate';
import { runSeed, SEED_IDS } from '@/db/seed';
import { getSessionContextFromToken } from '@/lib/auth/session';

describe('Expérience client connecté 1-clic & Conciergerie RLS', () => {
  beforeAll(async () => {
    await runMigrations();
    await runSeed();
  });

  it("mémorise automatiquement le téléphone lors de la 1re réservation, pré-remplit la table sur le menu et isole l'espace client sous RLS", async () => {
    const uniqueEmail = `moussa.ux.${Date.now()}@quantis-test.example`;

    // 1. Inscription client simple SANS numéro de téléphone initial
    const registered = await registerClientAccount({
      mode: 'client',
      fullName: 'Moussa Client',
      email: uniqueEmail,
      password: 'Password123!',
    });

    expect(registered.session.user.phone).toBeNull();

    // 2. Récupération d'une table réservable sur Restaurant L'Escale Lagune
    const catalog = await getPublicBookingCatalogBySlug(
      'restaurant-lescale-lagune'
    );
    expect(catalog).not.toBeNull();
    const targetTable = catalog!.resources.find((r) => r.kind === 'table');
    expect(targetTable).toBeDefined();

    const futureOffsetHours = 240 + Math.floor((Date.now() / 1000) % 5000) * 3;
    const startsAt = new Date(Date.now() + futureOffsetHours * 3600_000);
    startsAt.setMinutes(0, 0, 0);
    const endsAt = new Date(startsAt.getTime() + 2 * 3600_000);

    // 3. Réservation effectuée par le client connecté (fournit son téléphone une seule fois)
    const createdRsv = await createPublicReservationBySlug(
      'restaurant-lescale-lagune',
      {
        kind: 'table',
        resourceId: targetTable!.id,
        guestName: registered.session.user.fullName,
        guestPhone: '+221 77 888 99 00',
        guestEmail: registered.session.user.email,
        partySize: 2,
        startsAt,
        endsAt,
        notes: null,
        paymentProvider: 'cash_on_site',
      },
      registered.session.user.id
    );

    expect(createdRsv.reservationCode).toBeTruthy();

    // 4. Le téléphone est désormais automatiquement enregistré sur users.phone
    const refreshedSession = await getSessionContextFromToken(
      registered.rawToken
    );
    expect(refreshedSession?.user.phone).toBe('+221 77 888 99 00');

    // 5. En ouvrant /menu/restaurant-lescale-lagune, la table réservée est automatiquement détectée
    const menuContext = await getClientContextForEstablishment(
      registered.session.user.id,
      SEED_IDS.establishments.escale
    );
    expect(menuContext.activeReservation).not.toBeNull();
    expect(menuContext.activeReservation?.reservationCode).toBe(
      createdRsv.reservationCode
    );
    expect(menuContext.activeReservation?.suggestedTableLabel).toContain(
      targetTable!.code
    );

    // 6. Commande en 1 clic sans ressaisie
    const menu = await getPublicMenuByEstablishmentSlug(
      'restaurant-lescale-lagune'
    );
    expect(menu).not.toBeNull();
    const firstDish = menu!.items.find((i) => i.isAvailable)!;

    const createdOrder = await createPublicOrderBySlug(
      'restaurant-lescale-lagune',
      {
        serviceMode: 'dine_in',
        tableLabel: menuContext.activeReservation!.suggestedTableLabel,
        deliveryZoneId: null,
        deliveryAddress: null,
        deliveryLandmarks: null,
        customerLat: null,
        customerLng: null,
        customerName: refreshedSession!.user.fullName,
        customerPhone: refreshedSession!.user.phone!,
        notes: null,
        paymentProvider: 'cash_on_site',
        items: [{ menuItemId: firstDish.id, quantity: 1, notes: null }],
      },
      registered.session.user.id
    );
    expect(createdOrder.orderNumber).toBeTruthy();

    // 7. L'espace conciergerie client ne remonte sous RLS QUE ses propres réservations et commandes
    const overview = await getClientConciergeOverview(
      registered.session.user.id
    );
    expect(overview.reservations.length).toBe(1);
    expect(overview.reservations[0]?.id).toBe(createdRsv.id);
    expect(overview.orders.length).toBe(1);
    expect(overview.orders[0]?.id).toBe(createdOrder.id);

    // 8. Mise à jour directe de ses coordonnées express
    const updatedProfile = await updateUserOwnProfile(
      registered.session.user.id,
      {
        fullName: 'Moussa Diop',
        phone: '+221 77 111 22 33',
      }
    );
    expect(updatedProfile.fullName).toBe('Moussa Diop');
    expect(updatedProfile.phone).toBe('+221 77 111 22 33');
  });
});
