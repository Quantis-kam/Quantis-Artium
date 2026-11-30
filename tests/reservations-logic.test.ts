import { describe, expect, it } from 'vitest';
import { createPublicReservationSchema } from '@/lib/reservations/schemas';
import {
  canTransitionReservationStatus,
  getNextReservationActionStatus,
  intervalsOverlap,
} from '@/lib/reservations/state-machine';
import {
  signReservationTrackingToken,
  verifyReservationTrackingToken,
} from '@/lib/reservations/tracking';

describe('Logique métier Réservations & Disponibilités (Module 2.3)', () => {
  it('détecte les chevauchements horaires tout en autorisant les créneaux enchaînés', () => {
    const t19 = new Date('2026-11-20T19:00:00Z');
    const t20 = new Date('2026-11-20T20:00:00Z');
    const t21 = new Date('2026-11-20T21:00:00Z');
    const t22 = new Date('2026-11-20T22:00:00Z');
    const t23 = new Date('2026-11-20T23:00:00Z');

    // Chevauchement partiel
    expect(intervalsOverlap(t19, t21, t20, t22)).toBe(true);
    // Inclusion complète
    expect(intervalsOverlap(t19, t23, t20, t22)).toBe(true);
    // Enchaînement exact sans conflit [19h, 21h) puis [21h, 23h)
    expect(intervalsOverlap(t19, t21, t21, t23)).toBe(false);
  });

  it('applique la machine à états des réservations', () => {
    expect(canTransitionReservationStatus('pending', 'confirmed')).toBe(true);
    expect(
      canTransitionReservationStatus('confirmed', 'seated_or_checked_in')
    ).toBe(true);
    expect(
      canTransitionReservationStatus('seated_or_checked_in', 'completed')
    ).toBe(true);
    expect(canTransitionReservationStatus('confirmed', 'no_show')).toBe(true);
    expect(canTransitionReservationStatus('confirmed', 'cancelled')).toBe(true);

    expect(canTransitionReservationStatus('completed', 'confirmed')).toBe(
      false
    );
    expect(canTransitionReservationStatus('cancelled', 'pending')).toBe(false);
    expect(canTransitionReservationStatus('confirmed', 'confirmed')).toBe(
      false
    );

    expect(getNextReservationActionStatus('pending')).toBe('confirmed');
    expect(getNextReservationActionStatus('confirmed')).toBe(
      'seated_or_checked_in'
    );
    expect(getNextReservationActionStatus('seated_or_checked_in')).toBe(
      'completed'
    );
    expect(getNextReservationActionStatus('completed')).toBeNull();
    expect(getNextReservationActionStatus('no_show')).toBeNull();
  });

  it('signe et vérifie les jetons HMAC de suivi de réservation', () => {
    const estId = '11111111-1111-4111-8111-111111111101';
    const rsvId = 'aaaa7777-1111-4777-8777-111111111101';
    const code = 'RSV-20261120-F1A2';

    const token = signReservationTrackingToken(estId, rsvId, code);
    expect(verifyReservationTrackingToken(token, estId, rsvId, code)).toBe(
      true
    );
    expect(
      verifyReservationTrackingToken(token, estId, rsvId, 'RSV-20261120-0000')
    ).toBe(false);
    expect(
      verifyReservationTrackingToken('bad-token', estId, rsvId, code)
    ).toBe(false);
  });

  it('valide les fenêtres temporelles des réservations en ligne', () => {
    const start = new Date(Date.now() + 24 * 3600_000);
    const shortEnd = new Date(start.getTime() + 10 * 60_000);
    const validEnd = new Date(start.getTime() + 2 * 3600_000);

    const tooShort = createPublicReservationSchema.safeParse({
      kind: 'table',
      guestName: 'Amina Diallo',
      guestPhone: '+225 07 11 22 33 44',
      partySize: 2,
      startsAt: start.toISOString(),
      endsAt: shortEnd.toISOString(),
    });
    expect(tooShort.success).toBe(false);

    const valid = createPublicReservationSchema.safeParse({
      kind: 'table',
      guestName: 'Amina Diallo',
      guestPhone: '+225 07 11 22 33 44',
      partySize: 2,
      startsAt: start.toISOString(),
      endsAt: validEnd.toISOString(),
    });
    expect(valid.success).toBe(true);
  });
});

