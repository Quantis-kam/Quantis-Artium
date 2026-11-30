import { describe, expect, it } from 'vitest';
import { maskEmail, maskPhoneNumber } from '@/lib/notifications/mask';
import {
  renderOrderConfirmedMessage,
  renderOrderReadyMessage,
  renderPaymentSucceededMessage,
  renderReservationConfirmedMessage,
  renderReservationReceivedMessage,
} from '@/lib/notifications/templates';
import {
  signPaymentCheckoutToken,
  signPaymentWebhookBody,
  verifyPaymentCheckoutToken,
  verifyPaymentWebhookSignature,
} from '@/lib/payments/adapter';
import { computePlatformFeeMinor } from '@/lib/payments/fees';

describe('Logique métier Paiements agrégateur & Notifications FR (Module 2.4)', () => {
  it('masque les numéros de téléphone et e-mails avant journalisation', () => {
    const maskedPhone = maskPhoneNumber('+225 07 11 22 33 44');
    expect(maskedPhone).toBe('+225 •• •• •• 33 44');
    expect(maskedPhone).not.toContain('07 11 22');
    expect(maskedPhone).not.toContain('071122');

    expect(maskPhoneNumber('0701020304')).toBe('•• •• •• 03 04');
    expect(maskEmail('aminata.kone@palmierdor.example')).toBe(
      'am••••@palmierdor.example'
    );
  });

  it('génère les messages SMS / WhatsApp en français sans exposer de données bancaires', () => {
    const orderMsg = renderOrderConfirmedMessage({
      establishmentName: "Hôtel Le Palmier d'Or",
      orderNumber: 'CMD-20261117-A1B2',
      totalMinor: 21500,
      currency: 'XOF',
    });
    expect(orderMsg.templateKey).toBe('order_confirmed_fr');
    expect(orderMsg.message).toContain('21 500 FCFA');
    expect(orderMsg.message).toContain('CMD-20261117-A1B2');

    const readyMsg = renderOrderReadyMessage({
      establishmentName: "Hôtel Le Palmier d'Or",
      orderNumber: 'CMD-20261117-A1B2',
    });
    expect(readyMsg.message).toContain('est prête');

    const rsvRec = renderReservationReceivedMessage({
      establishmentName: "Hôtel Le Palmier d'Or",
      reservationCode: 'RSV-101',
      startsAtIso: '2026-11-20T19:30:00Z',
      endsAtIso: '2026-11-20T21:30:00Z',
    });
    expect(rsvRec.message).toContain('RSV-101');

    const rsvConf = renderReservationConfirmedMessage({
      establishmentName: "Hôtel Le Palmier d'Or",
      reservationCode: 'RSV-101',
      startsAtIso: '2026-11-20T19:30:00Z',
      endsAtIso: '2026-11-20T21:30:00Z',
    });
    expect(rsvConf.message).toContain('est confirmée');

    const payMsg = renderPaymentSucceededMessage({
      establishmentName: "Hôtel Le Palmier d'Or",
      amountMinor: 75000,
      currency: 'XOF',
      provider: 'orange_money',
      providerReference: 'QA-OM-9988',
    });
    expect(payMsg.message).toContain('Orange Money');
    expect(payMsg.message).toContain('75 000 FCFA');
  });

  it('calcule les commissions agrégateur en unités mineures et vérifie les signatures HMAC', () => {
    expect(computePlatformFeeMinor(21500, 'wave')).toBe(430);
    expect(computePlatformFeeMinor(75000, 'orange_money')).toBe(1500);
    expect(computePlatformFeeMinor(21500, 'cash_on_site')).toBe(0);

    const estId = '11111111-1111-4111-8111-111111111101';
    const txId = 'cccc7777-1111-4ccc-8ccc-111111111101';
    const ref = 'QA-WAVE-DEMO-101';

    const token = signPaymentCheckoutToken(estId, txId, ref);
    expect(verifyPaymentCheckoutToken(token, estId, txId, ref)).toBe(true);
    expect(verifyPaymentCheckoutToken('wrong-token', estId, txId, ref)).toBe(
      false
    );

    const rawBody = JSON.stringify({
      eventId: 'evt_1234',
      establishmentId: estId,
      providerReference: ref,
      outcome: 'succeeded',
    });
    const sig = signPaymentWebhookBody(rawBody);
    expect(verifyPaymentWebhookSignature(rawBody, sig)).toBe(true);
    expect(verifyPaymentWebhookSignature(`${rawBody} `, sig)).toBe(false);
    expect(verifyPaymentWebhookSignature(rawBody, null)).toBe(false);
  });
});

