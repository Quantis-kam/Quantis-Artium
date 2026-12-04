import QRCode from 'qrcode';

export function getPublicTourPath(qrCodeSlug: string): string {
  return `/visite/${encodeURIComponent(qrCodeSlug)}`;
}

export function resolvePublicTourUrl(
  qrCodeSlug: string,
  origin?: string
): string {
  const baseOrigin =
    origin?.replace(/\/+$/, '') ??
    process.env.NEXT_PUBLIC_APP_URL?.replace(/\/+$/, '') ??
    'http://localhost:3000';
  return `${baseOrigin}${getPublicTourPath(qrCodeSlug)}`;
}

export function getPublicMenuPath(
  establishmentSlug: string,
  tableLabel?: string | null
): string {
  const basePath = `/menu/${encodeURIComponent(establishmentSlug)}`;
  const cleanTable = tableLabel?.trim();
  if (!cleanTable) {
    return basePath;
  }
  return `${basePath}?table=${encodeURIComponent(cleanTable)}`;
}

export function resolvePublicMenuUrl(
  establishmentSlug: string,
  origin?: string,
  tableLabel?: string | null
): string {
  const baseOrigin =
    origin?.replace(/\/+$/, '') ??
    process.env.NEXT_PUBLIC_APP_URL?.replace(/\/+$/, '') ??
    'http://localhost:3000';
  return `${baseOrigin}${getPublicMenuPath(establishmentSlug, tableLabel)}`;
}

export function getPublicBookingPath(
  establishmentSlug: string,
  resourceId?: string | null
): string {
  const basePath = `/reserver/${encodeURIComponent(establishmentSlug)}`;
  const cleanResource = resourceId?.trim();
  if (!cleanResource) {
    return basePath;
  }
  return `${basePath}?resourceId=${encodeURIComponent(cleanResource)}`;
}

export function getPublic3DSpacePath(
  establishmentSlug: string,
  spaceSlug: string
): string {
  return `/3d/${encodeURIComponent(establishmentSlug)}/${encodeURIComponent(spaceSlug)}`;
}

export async function generateQrPngBuffer(url: string): Promise<Buffer> {
  return QRCode.toBuffer(url, {
    type: 'png',
    width: 512,
    margin: 2,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#14181f',
      light: '#ffffff',
    },
  });
}

export async function generateQrSvg(url: string): Promise<string> {
  return QRCode.toString(url, {
    type: 'svg',
    width: 320,
    margin: 2,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#14181f',
      light: '#ffffff',
    },
  });
}


/** Page publique de suivi illustré d'une commande (jeton secret requis). */
export function getPublicOrderTrackingPath(
  establishmentSlug: string,
  orderId: string,
  trackingToken: string
): string {
  return `/suivi/${encodeURIComponent(establishmentSlug)}/${encodeURIComponent(
    orderId
  )}?token=${encodeURIComponent(trackingToken)}`;
}
