import type { SerializedSceneView } from '@/components/tours/SceneUploadManager';

interface NavigatorWithConnection extends Navigator {
  connection?: {
    saveData?: boolean;
    effectiveType?: string;
  };
}

let cachedMaxTextureSize: number | null = null;

function isVerySlowNetwork(): boolean {
  if (typeof navigator === 'undefined') {
    return false;
  }
  const conn = (navigator as NavigatorWithConnection).connection;
  return (
    Boolean(conn?.saveData) ||
    conn?.effectiveType === 'slow-2g' ||
    conn?.effectiveType === '2g'
  );
}

export function isMobileViewport(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  return (
    window.innerWidth < 768 ||
    window.matchMedia('(pointer: coarse)').matches
  );
}

export function isPortraitMobileViewport(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  return (
    window.innerWidth < 640 && window.innerHeight > window.innerWidth
  );
}

/**
 * URL chargée immédiatement à l'ouverture d'une scène :
 * - sur mobile ou réseau très lent : aperçu 2K léger (~200 Ko) pour un affichage rapide et fiable,
 *   suivi d'une montée silencieuse en HD (4K/6K) en arrière-plan ;
 * - sur ordinateur : pleine définition directement (avec repli automatique en 2K en cas d'erreur).
 */
export function getInitialPanoramaUrl(
  scene: SerializedSceneView
): string | null {
  if (typeof window === 'undefined') {
    return scene.previewUrl ?? scene.fullUrl ?? scene.fallbackUrl;
  }
  if (isVerySlowNetwork() || isMobileViewport()) {
    return scene.previewUrl ?? scene.fullUrl ?? scene.fallbackUrl;
  }
  return scene.fullUrl ?? scene.previewUrl ?? scene.fallbackUrl;
}

/** URLs de secours si l'image principale échoue (réseau instable, limite GPU mobile). */
export function getFallbackPanoramaUrls(
  scene: SerializedSceneView,
  failedUrl: string
): string[] {
  const candidates = [scene.previewUrl, scene.fallbackUrl].filter(
    (u): u is string => Boolean(u) && u !== failedUrl
  );
  return Array.from(new Set(candidates));
}

export function shouldUpgradeToFullHd(
  scene: SerializedSceneView,
  initialUrl: string
): boolean {
  if (!scene.fullUrl || scene.fullUrl === initialUrl) {
    return false;
  }
  return !isVerySlowNetwork();
}

function getWebGlMaxTextureSize(): number {
  if (cachedMaxTextureSize !== null) {
    return cachedMaxTextureSize;
  }
  if (typeof document === 'undefined') {
    return 4096;
  }
  try {
    const canvas = document.createElement('canvas');
    const gl =
      canvas.getContext('webgl2') ??
      canvas.getContext('webgl') ??
      canvas.getContext('experimental-webgl');
    if (gl && 'getParameter' in gl && 'MAX_TEXTURE_SIZE' in gl) {
      const size = Number(
        (gl as WebGLRenderingContext).getParameter(
          (gl as WebGLRenderingContext).MAX_TEXTURE_SIZE
        )
      );
      if (Number.isFinite(size) && size >= 1024) {
        cachedMaxTextureSize = size;
        return size;
      }
    }
  } catch {
    // Repli conservateur
  }
  cachedMaxTextureSize = 4096;
  return 4096;
}

function decodeImage(url: string, signal: AbortSignal): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }
    const img = new Image();
    img.decoding = 'async';
    const onAbort = () => {
      img.src = '';
      reject(new DOMException('Aborted', 'AbortError'));
    };
    signal.addEventListener('abort', onAbort, { once: true });
    img.onload = () => {
      signal.removeEventListener('abort', onAbort);
      resolve(img);
    };
    img.onerror = () => {
      signal.removeEventListener('abort', onAbort);
      reject(new Error('Image decode failed'));
    };
    img.src = url;
  });
}

function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob(
      (webpBlob) => {
        if (webpBlob) {
          resolve(webpBlob);
          return;
        }
        canvas.toBlob((jpegBlob) => resolve(jpegBlob), 'image/jpeg', 0.9);
      },
      'image/webp',
      0.9
    );
  });
}

export interface PreparedPanoramaHandle {
  url: string;
  revoke: () => void;
}

/**
 * Télécharge et prépare la texture HD en arrière-plan de manière sûre pour les
 * navigateurs mobiles (Firefox Android, Safari iOS) : si la texture 6K dépasse
 * la limite GPU ou le plafond mobile 4K, elle est redimensionnée sur un `<canvas>`
 * standard (évitant les échecs d'OffscreenCanvas / OOM) tout en offrant 4× plus
 * de pixels que l'aperçu 2K.
 */
export async function prepareSafeHdPanorama(
  fullUrl: string,
  signal: AbortSignal
): Promise<PreparedPanoramaHandle | null> {
  const response = await fetch(fullUrl, { signal, cache: 'force-cache' });
  if (!response.ok || signal.aborted) {
    return null;
  }
  const blob = await response.blob();
  if (signal.aborted || blob.size === 0) {
    return null;
  }

  const rawObjectUrl = URL.createObjectURL(blob);
  try {
    const img = await decodeImage(rawObjectUrl, signal);
    if (signal.aborted) {
      URL.revokeObjectURL(rawObjectUrl);
      return null;
    }

    const gpuMax = getWebGlMaxTextureSize();
    // Sur mobile : plafond 4096px (4K net, 4× plus fin que 2K, sans saturer la RAM mobile).
    const safeMaxWidth = isMobileViewport() ? Math.min(gpuMax, 4096) : gpuMax;

    if (img.naturalWidth <= safeMaxWidth) {
      return {
        url: rawObjectUrl,
        revoke: () => URL.revokeObjectURL(rawObjectUrl),
      };
    }

    const scale = safeMaxWidth / img.naturalWidth;
    const targetWidth = Math.max(2048, Math.round(img.naturalWidth * scale));
    const targetHeight = Math.max(1024, Math.round(img.naturalHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = targetHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      URL.revokeObjectURL(rawObjectUrl);
      return null;
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, targetWidth, targetHeight);
    URL.revokeObjectURL(rawObjectUrl);

    if (signal.aborted) {
      return null;
    }

    const scaledBlob = await canvasToBlob(canvas);
    canvas.width = 0;
    canvas.height = 0;
    if (!scaledBlob || signal.aborted) {
      return null;
    }
    const scaledUrl = URL.createObjectURL(scaledBlob);
    return {
      url: scaledUrl,
      revoke: () => URL.revokeObjectURL(scaledUrl),
    };
  } catch {
    URL.revokeObjectURL(rawObjectUrl);
    return null;
  }
}

