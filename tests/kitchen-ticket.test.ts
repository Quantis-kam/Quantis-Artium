import { describe, expect, it } from 'vitest';
import type { SerializedOrderView } from '@/components/kitchen/KitchenBoard';
import { ticketTargetMinutes } from '@/components/kitchen/KitchenTicket';

function orderWith(menuItemIds: Array<string | null>): SerializedOrderView {
  return {
    id: 'o1',
    establishmentId: 'e1',
    customerUserId: null,
    orderNumber: 'CMD-1',
    serviceMode: 'dine_in',
    tableLabel: '4',
    customerName: 'Awa',
    customerPhone: '+226',
    notes: null,
    status: 'preparing',
    totalMinor: 1000,
    currency: 'XOF',
    confirmedAt: null,
    readyAt: null,
    servedAt: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    items: menuItemIds.map((menuItemId, i) => ({
      id: `l${i}`,
      orderId: 'o1',
      menuItemId,
      itemName: 'Plat',
      unitPriceMinor: 1000,
      quantity: 1,
      lineTotalMinor: 1000,
      notes: null,
    })),
  };
}

describe('Objectif de préparation des tickets cuisine', () => {
  it('prend le plat le plus long du ticket, plus 5 minutes de marge', () => {
    const info = {
      a: { imageUrl: null, prepTimeMinutes: 10 },
      b: { imageUrl: null, prepTimeMinutes: 30 },
    };
    expect(ticketTargetMinutes(orderWith(['a', 'b']), info)).toBe(35);
  });

  it('utilise 20 minutes quand aucun temps de préparation n’est connu', () => {
    expect(ticketTargetMinutes(orderWith([null, 'inconnu']), {})).toBe(20);
  });
});
