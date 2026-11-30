import { describe, expect, it } from 'vitest';
import {
  formatMinorForInput,
  formatMoney,
  parseDisplayAmountToMinor,
} from '@/lib/money';

describe('Utilitaires monétaires (XOF, XAF, EUR)', () => {
  it('formate correctement les montants sans décimales pour FCFA et avec 2 décimales pour EUR', () => {
    expect(formatMoney(9500, 'XOF')).toBe('9 500 FCFA');
    expect(formatMoney(0, 'XAF')).toBe('0 FCFA');
    expect(formatMoney(1250, 'EUR')).toBe('12,50 €');
    expect(formatMoney(500, 'EUR')).toBe('5,00 €');
  });

  it('prépare les valeurs de formulaire et parse les saisies utilisateur', () => {
    expect(formatMinorForInput(9500, 'XOF')).toBe('9500');
    expect(formatMinorForInput(1250, 'EUR')).toBe('12,50');

    expect(parseDisplayAmountToMinor('9 500 FCFA', 'XOF')).toBe(9500);
    expect(parseDisplayAmountToMinor('12500', 'XAF')).toBe(12500);
    expect(parseDisplayAmountToMinor('12,50 €', 'EUR')).toBe(1250);
    expect(parseDisplayAmountToMinor('12.5', 'EUR')).toBe(1250);
    expect(parseDisplayAmountToMinor(18, 'EUR')).toBe(1800);

    expect(parseDisplayAmountToMinor('12.50', 'XOF')).toBeNull();
    expect(parseDisplayAmountToMinor('-500', 'XOF')).toBeNull();
    expect(parseDisplayAmountToMinor('12.345', 'EUR')).toBeNull();
    expect(parseDisplayAmountToMinor('', 'XOF')).toBeNull();
  });
});

