import { describe, expect, it } from 'vitest';
import { createPublicOrderSchema } from '@/lib/orders/schemas';
import {
  canTransitionOrderStatus,
  getNextKitchenActionStatus,
} from '@/lib/orders/state-machine';
import {
  signOrderTrackingToken,
  verifyOrderTrackingToken,
} from '@/lib/orders/tracking';
import { getPublicMenuPath, resolvePublicMenuUrl } from '@/lib/qr';

describe('Logique métier Commandes & Cuisine (Module 2.2)', () => {
  it('applique la machine à états des commandes en cuisine', () => {
    expect(canTransitionOrderStatus('confirmed', 'preparing')).toBe(true);
    expect(canTransitionOrderStatus('preparing', 'ready')).toBe(true);
    expect(canTransitionOrderStatus('ready', 'served')).toBe(true);
    expect(canTransitionOrderStatus('confirmed', 'cancelled')).toBe(true);

    expect(canTransitionOrderStatus('confirmed', 'confirmed')).toBe(false);
    expect(canTransitionOrderStatus('confirmed', 'ready')).toBe(false);
    expect(canTransitionOrderStatus('served', 'preparing')).toBe(false);
    expect(canTransitionOrderStatus('cancelled', 'confirmed')).toBe(false);

    expect(getNextKitchenActionStatus('pending_payment')).toBe('confirmed');
    expect(getNextKitchenActionStatus('confirmed')).toBe('preparing');
    expect(getNextKitchenActionStatus('preparing')).toBe('ready');
    expect(getNextKitchenActionStatus('ready')).toBe('served');
    expect(getNextKitchenActionStatus('served')).toBeNull();
    expect(getNextKitchenActionStatus('cancelled')).toBeNull();
  });

  it('signe et vérifie les jetons HMAC de suivi de commande en temps constant', () => {
    const estId = '11111111-1111-4111-8111-111111111101';
    const orderId = '99991111-1111-4999-8999-111111111101';
    const orderNumber = 'CMD-20261117-AB12';

    const token = signOrderTrackingToken(estId, orderId, orderNumber);
    expect(verifyOrderTrackingToken(token, estId, orderId, orderNumber)).toBe(
      true
    );
    expect(
      verifyOrderTrackingToken(token, estId, orderId, 'CMD-20261117-FFFF')
    ).toBe(false);
    expect(
      verifyOrderTrackingToken('invalid-token', estId, orderId, orderNumber)
    ).toBe(false);
  });

  it('valide les entrées de commande (table obligatoire sur place, facultative à emporter)', () => {
    const itemUuid = '5555aaaa-1111-4555-8555-111111111101';

    const missingTable = createPublicOrderSchema.safeParse({
      serviceMode: 'dine_in',
      tableLabel: '   ',
      customerName: 'Aminata',
      customerPhone: '+225 07 00 00 00',
      items: [{ menuItemId: itemUuid, quantity: 2 }],
    });
    expect(missingTable.success).toBe(false);

    const validDineIn = createPublicOrderSchema.safeParse({
      serviceMode: 'dine_in',
      tableLabel: 'Table 04',
      customerName: 'Aminata',
      customerPhone: '+225 07 00 00 00',
      items: [{ menuItemId: itemUuid, quantity: 2 }],
    });
    expect(validDineIn.success).toBe(true);

    const validTakeaway = createPublicOrderSchema.safeParse({
      serviceMode: 'takeaway',
      customerName: 'Seydou',
      customerPhone: '+225 05 11 22 33',
      items: [{ menuItemId: itemUuid, quantity: 1 }],
    });
    expect(validTakeaway.success).toBe(true);
  });

  it('construit les chemins et URLs de QR code avec paramètre de table optionnel', () => {
    expect(getPublicMenuPath('hotel-le-palmier-dor')).toBe(
      '/menu/hotel-le-palmier-dor'
    );
    expect(getPublicMenuPath('hotel-le-palmier-dor', 'Table 04')).toBe(
      '/menu/hotel-le-palmier-dor?table=Table%2004'
    );
    expect(
      resolvePublicMenuUrl(
        'hotel-le-palmier-dor',
        'https://quantis.example/',
        'T-07'
      )
    ).toBe('https://quantis.example/menu/hotel-le-palmier-dor?table=T-07');
  });
});

