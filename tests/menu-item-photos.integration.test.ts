import { eq } from 'drizzle-orm';
import { NextRequest } from 'next/server';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { closeDbConnections, getAdminDb } from '@/db/index';
import { runMigrations } from '@/db/migrate';
import { getPublicMenuByEstablishmentSlug } from '@/db/repositories/menu';
import { menuItems } from '@/db/schema';
import { runSeed, SEED_IDS } from '@/db/seed';
import { SESSION_COOKIE_NAME } from '@/lib/auth/session';
import {
  MENU_IMAGE_HEIGHT,
  MENU_IMAGE_WIDTH,
  processMenuItemImage,
} from '@/lib/media/menu-image-processor';
import { getStorageAdapter } from '@/lib/storage';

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
import {
  DELETE as imageDelete,
  POST as imagePost,
} from '@/app/api/establishments/[establishmentId]/menu/items/[itemId]/image/route';
import { GET as mediaGet } from '@/app/api/media/[...key]/route';

const DEMO_PASSWORD = process.env.SEED_DEMO_PASSWORD ?? 'QuantisDemo2026!';
const PALMIER = SEED_IDS.establishments.palmier;
const ITEM = SEED_IDS.menuItems.palmierPouletBraise;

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

function uploadRequest(establishmentId: string, itemId: string, file: Buffer, type = 'image/jpeg') {
  const form = new FormData();
  form.append('file', new Blob([new Uint8Array(file)], { type }), 'plat.jpg');
  return imagePost(
    new NextRequest(
      `http://localhost:3000/api/establishments/${establishmentId}/menu/items/${itemId}/image`,
      { method: 'POST', body: form }
    ),
    { params: Promise.resolve({ establishmentId, itemId }) }
  );
}

async function photo(width: number, height: number): Promise<Buffer> {
  return sharp({
    create: { width, height, channels: 3, background: '#c97b4b' },
  })
    .jpeg()
    .toBuffer();
}

describe('Photos des plats de la carte', () => {
  beforeAll(async () => {
    await runMigrations();
    await runSeed();
  });

  afterAll(async () => {
    const { db } = getAdminDb();
    const [row] = await db
      .select({ imageKey: menuItems.imageKey })
      .from(menuItems)
      .where(eq(menuItems.id, ITEM));
    if (row?.imageKey) {
      await getStorageAdapter().deleteObject(row.imageKey);
      await db.update(menuItems).set({ imageKey: null }).where(eq(menuItems.id, ITEM));
    }
    currentCookieToken = undefined;
    await closeDbConnections();
  });

  it('recadre toute photo en WebP 4:3 sans métadonnées', async () => {
    const out = await processMenuItemImage(await photo(1600, 2400));
    const meta = await sharp(out).metadata();
    expect(meta.format).toBe('webp');
    expect(meta.width).toBe(MENU_IMAGE_WIDTH);
    expect(meta.height).toBe(MENU_IMAGE_HEIGHT);
    expect(meta.exif).toBeUndefined();
  });

  it('refuse un fichier qui n’est pas une image ou trop petit', async () => {
    await expect(processMenuItemImage(Buffer.from('pas une image'))).rejects.toMatchObject({ status: 400 });
    await expect(processMenuItemImage(await photo(200, 150))).rejects.toMatchObject({ status: 400 });
  });

  it('exige une session et la permission menu:write du bon établissement', async () => {
    currentCookieToken = undefined;
    const anonymous = await uploadRequest(PALMIER, ITEM, await photo(800, 600));
    expect(anonymous.status).toBe(401);

    // Un responsable d'un autre établissement ne peut pas modifier la carte du Palmier
    await loginAs('moussa.ndiaye@escalelagune.example');
    const foreign = await uploadRequest(PALMIER, ITEM, await photo(800, 600));
    expect(foreign.status).toBe(403);
  });

  it('enregistre, sert publiquement, remplace puis retire la photo d’un plat', async () => {
    await loginAs('aminata.kone@palmierdor.example');
    const first = await uploadRequest(PALMIER, ITEM, await photo(1200, 900));
    expect(first.status).toBe(200);
    const firstBody = (await first.json()) as { item: { imageKey: string; imageUrl: string } };
    expect(firstBody.item.imageKey.startsWith(`${PALMIER}/menu/${ITEM}/`)).toBe(true);
    expect(firstBody.item.imageUrl).toContain(firstBody.item.imageKey);

    // Visible sur la carte publique et servi sans session
    const publicMenu = await getPublicMenuByEstablishmentSlug('hotel-le-palmier-dor');
    expect(publicMenu?.items.find((i) => i.id === ITEM)?.imageUrl).toBe(firstBody.item.imageUrl);
    currentCookieToken = undefined;
    const media = await mediaGet(new NextRequest(`http://localhost:3000${firstBody.item.imageUrl}`), {
      params: Promise.resolve({ key: firstBody.item.imageKey.split('/') }),
    });
    expect(media.status).toBe(200);
    expect(media.headers.get('content-type')).toBe('image/webp');
    expect(media.headers.get('cache-control')).toContain('public');

    // Remplacement : l'ancien fichier est supprimé
    await loginAs('aminata.kone@palmierdor.example');
    const second = await uploadRequest(PALMIER, ITEM, await photo(1000, 1000));
    const secondBody = (await second.json()) as { item: { imageKey: string } };
    expect(secondBody.item.imageKey).not.toBe(firstBody.item.imageKey);
    expect(await getStorageAdapter().exists(firstBody.item.imageKey)).toBe(false);

    // Retrait
    const removed = await imageDelete(
      new NextRequest(`http://localhost:3000/api/establishments/${PALMIER}/menu/items/${ITEM}/image`, {
        method: 'DELETE',
      }),
      { params: Promise.resolve({ establishmentId: PALMIER, itemId: ITEM }) }
    );
    expect(removed.status).toBe(200);
    const removedBody = (await removed.json()) as { item: { imageKey: string | null; imageUrl: string | null } };
    expect(removedBody.item.imageKey).toBeNull();
    expect(removedBody.item.imageUrl).toBeNull();
    expect(await getStorageAdapter().exists(secondBody.item.imageKey)).toBe(false);
  });
});
