import type { CurrencyCode } from "@/db/schema/enums";

const CURRENCY_DECIMALS: Record<CurrencyCode, number> = {
  XOF: 0,
  XAF: 0,
  EUR: 2,
};

export function getCurrencyDecimals(currency: CurrencyCode): number {
  return CURRENCY_DECIMALS[currency];
}

export function formatMoney(amountMinor: number, currency: CurrencyCode): string {
  const safeMinor = Number.isFinite(amountMinor) ? Math.round(amountMinor) : 0;

  if (currency === "XOF" || currency === "XAF") {
    const formatted = new Intl.NumberFormat("fr-FR", {
      maximumFractionDigits: 0,
    })
      .format(safeMinor)
      .replace(/\u202f|\u00a0/g, " ");
    return `${formatted} FCFA`;
  }

  return new Intl.NumberFormat("fr-FR", {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
    .format(safeMinor / 100)
    .replace(/\u202f|\u00a0/g, " ");
}

export function formatMinorForInput(
  amountMinor: number,
  currency: CurrencyCode,
): string {
  const decimals = getCurrencyDecimals(currency);
  if (decimals === 0) {
    return String(Math.round(amountMinor));
  }
  return (amountMinor / 10 ** decimals).toFixed(decimals).replace(".", ",");
}

export function parseDisplayAmountToMinor(
  rawValue: string | number,
  currency: CurrencyCode,
): number | null {
  const decimals = getCurrencyDecimals(currency);

  if (typeof rawValue === "number") {
    if (!Number.isFinite(rawValue) || rawValue < 0) {
      return null;
    }
    const factor = 10 ** decimals;
    const minor = Math.round(rawValue * factor);
    return Number.isSafeInteger(minor) && minor >= 0 ? minor : null;
  }

  const normalized = rawValue
    .trim()
    .replace(/\s+/g, "")
    .replace(/fcfa|xof|xaf|eur|€/gi, "")
    .replace(",", ".");

  if (!normalized) {
    return null;
  }

  if (decimals === 0) {
    if (!/^\d+$/.test(normalized)) {
      return null;
    }
    const minor = Number.parseInt(normalized, 10);
    return Number.isSafeInteger(minor) && minor >= 0 ? minor : null;
  }

  if (!/^\d+(?:\.\d{1,2})?$/.test(normalized)) {
    return null;
  }

  const [wholePart = "0", fractionalPart = ""] = normalized.split(".");
  const paddedFraction = fractionalPart.padEnd(decimals, "0");
  const minor =
    Number.parseInt(wholePart, 10) * 10 ** decimals +
    Number.parseInt(paddedFraction, 10);
  return Number.isSafeInteger(minor) && minor >= 0 ? minor : null;
}
