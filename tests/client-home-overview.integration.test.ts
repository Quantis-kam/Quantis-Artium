import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { closeDbConnections } from '@/db/index';
import { runMigrations } from '@/db/migrate';
import { getClientConciergeOverview } from '@/db/repositories/client-concierge';
import { runSeed, SEED_IDS } from '@/db/seed';

describe('Espace client : données illustrées', () => {
  beforeAll(async () => {
    await runMigrations();
    await runSeed();
  });

  afterAll(async () => {
    await closeDbConnections();
  });

  it('détaille les plats de chaque commande pour les afficher en photo et recommander', async () => {
    const overview = await getClientConciergeOverview(SEED_IDS.users.clientDemo);
    expect(overview.orders.length).toBeGreaterThan(0);
    for (const order of overview.orders) {
      expect(order.lines.length).toBeGreaterThan(0);
      expect(order.lines.reduce((n, l) => n + l.quantity, 0)).toBe(order.itemsCount);
      for (const line of order.lines) {
        expect(line).toHaveProperty('imageUrl');
        expect(line).toHaveProperty('menuItemId');
      }
    }
  });

  it('relie une réservation à la scène 360° publiée de sa table', async () => {
    const overview = await getClientConciergeOverview(SEED_IDS.users.clientDemo);
    const withScene = overview.reservations.filter((r) => r.scene);
    expect(withScene.length).toBeGreaterThan(0);
    const scene = withScene[0]!.scene!;
    expect(scene.id).toBe(SEED_IDS.scenes.palmierLobby);
    expect(scene.tourQrSlug.length).toBeGreaterThan(0);
  });

  it('ne montre rien à un autre utilisateur', async () => {
    const claire = await getClientConciergeOverview(SEED_IDS.users.clientDemo);
    const other = await getClientConciergeOverview(SEED_IDS.users.palmierOwner);
    const claireOrderIds = new Set(claire.orders.map((o) => o.id));
    const claireRsvIds = new Set(claire.reservations.map((r) => r.id));
    expect(other.orders.some((o) => claireOrderIds.has(o.id))).toBe(false);
    expect(other.reservations.some((r) => claireRsvIds.has(r.id))).toBe(false);
  });
});
