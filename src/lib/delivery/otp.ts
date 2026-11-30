import crypto from 'node:crypto';

/**
 * Génère un code OTP numérique aléatoire à 4 chiffres côté serveur uniquement.
 */
export function generateDeliveryOtpCode(): string {
  return String(crypto.randomInt(1000, 10000));
}

