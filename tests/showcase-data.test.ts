import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  allShowcasePhotos,
  GRILL_MENU,
  LODGE_MENU,
} from '@/db/showcase/burkina-menus';

describe('Données des démos burkinabè', () => {
  const menus = [...LODGE_MENU, ...GRILL_MENU];
  const dishes = menus.flatMap((c) => c.dishes);

  it('utilise des identifiants UUID uniques', () => {
    const ids = [...menus.map((c) => c.id), ...dishes.map((d) => d.id)];
    expect(new Set(ids).size).toBe(ids.length);
    for (const value of ids) {
      expect(z.string().uuid().safeParse(value).success).toBe(true);
    }
  });

  it('a des prix et temps de préparation réalistes en FCFA', () => {
    for (const dish of dishes) {
      expect(dish.priceMinor).toBeGreaterThanOrEqual(500);
      expect(dish.priceMinor).toBeLessThanOrEqual(20000);
      expect(dish.prepTimeMinutes).toBeGreaterThan(0);
    }
  });

  it('crédite chaque photo avec son auteur et une licence libre', () => {
    const photos = allShowcasePhotos();
    expect(photos.length).toBeGreaterThan(20);
    for (const photo of photos) {
      expect(photo.author.length).toBeGreaterThan(1);
      expect(['CC0', 'CC BY-SA 4.0']).toContain(photo.license);
    }
  });
});
