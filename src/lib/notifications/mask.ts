export function maskPhoneNumber(rawPhone: string): string {
  const clean = rawPhone.trim();
  const digits = clean.replace(/\D+/g, '');
  if (digits.length <= 4) {
    return '••••';
  }
  const suffix = digits.slice(-4);
  const formattedSuffix = `${suffix.slice(0, 2)} ${suffix.slice(2)}`;
  const prefixMatch = clean.match(/^\+\d{1,3}/);
  const prefix = prefixMatch ? `${prefixMatch[0]} ` : '';
  return `${prefix}•• •• •• ${formattedSuffix}`;
}

export function maskEmail(rawEmail: string): string {
  const trimmed = rawEmail.trim();
  const atIndex = trimmed.indexOf('@');
  if (atIndex <= 1) {
    return '••••';
  }
  const local = trimmed.slice(0, atIndex);
  const domain = trimmed.slice(atIndex + 1);
  return `${local.slice(0, 2)}••••@${domain}`;
}

