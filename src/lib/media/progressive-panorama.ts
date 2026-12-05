import type { Viewer } from '@photo-sphere-viewer/core';
import type { SerializedSceneView } from '@/components/tours/SceneUploadManager';

interface NavigatorWithConnection extends Navigator {
  connection?: {
    saveData?: boolean;
    effectiveType?: string;
  };
}

let cachedMaxTextureSize: number | null = null;
const prefetchedUrls = new Set<string>();

function getConnectionInfo(): NavigatorWithConnection['connection'] | undefined {
  if (typeof navigator === 'undefined') {
    return undefined;
  }
  return (navigator as NavigatorWithConnection).connection;
}

export function isVerySlowNetwork(): boolean {
  const conn = getConnectionInfo();
  return (
    Boolean(conn?.saveData) ||
    conn?.effectiveType === 'slow-2g' ||
    conn?.effectiveType === '2g'
  );
}

function isModerateNetwork(): boolean {
  const conn = getConnectionInfo();
  return conn?.effectiveType === '3g';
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

export function getWebGlMaxTextureSize(): number {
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

function appendResizeWidth(url: string, width: 3072 | 4096): string {
  if (!url.startsWith('/api/media/')) {
    return url;
  }
  const sep = url.includes('?') ? '&' : '?';
  return `${url}${sep}w=${width}`;
}

/**
 * URL chargée immédiatement à l'ouverture d'une scène :
 * - sur mobile ou réseau lent : aperçu 2K très léger (~100–300 Ko) pour un affichage
 *   quasi instantané et des transitions fluides entre pièces ;
 * - sur ordinateur : pleine définition directement (avec repli auto vers 2K / fallback).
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

/**
 * Retourne l'URL HD optimisée côté serveur (3K ou 4K selon le GPU et le réseau)
 * afin d'obtenir une netteté HD sur mobile sans aucun redimensionnement `<canvas>`
 * côté téléphone ni téléchargement 6K massif.
 */
export function getHdUpgradeUrl(
  scene: SerializedSceneView,
  initialUrl: string
): string | null {
  if (!scene.fullUrl || scene.fullUrl === initialUrl || isVerySlowNetwork()) {
    return null;
  }

  if (!isMobileViewport()) {
    return scene.fullUrl;
  }

  const gpuMax = getWebGlMaxTextureSize();
  if (gpuMax < 3072) {
    return null;
  }

  // Sur 3G ou GPU < 4096 : 3K ultra-léger (~145–555 Ko). Sur 4G/Wi-Fi : 4K net (~197–808 Ko).
  const targetWidth: 3072 | 4096 =
    isModerateNetwork() || gpuMax < 4096 ? 3072 : 4096;

  // Ne pas redemander un fichier déjà identique ou non-média
  if (!scene.fullUrl.startsWith('/api/media/')) {
    return null;
  }

  return appendResizeWidth(scene.fullUrl, targetWidth);
}

/**
 * Plafonne le pixelRatio WebGL sur mobile à 1,5 afin de diviser jusqu'à 4×
 * la charge GPU par image (3× DPR -> 1,5×) tout en restant parfaitement net.
 */
export function applyMobileWebGlOptimizations(viewer: Viewer): void {
  if (typeof window === 'undefined' || !isMobileViewport()) {
    return;
  }
  try {
    const internal = viewer as unknown as {
      renderer?: {
        renderer?: {
          setPixelRatio?: (ratio: number) => void;
        };
      };
    };
    const safeRatio = Math.min(window.devicePixelRatio || 1, 1.5);
    internal.renderer?.renderer?.setPixelRatio?.(safeRatio);
  } catch {
    // Optionnel : ne jamais bloquer le rendu si l'API interne change
  }
}

/**
 * Précharge discrètement dans le cache navigateur une URL de panorama (ex. pièces voisines)
 * afin que le changement de pièce soit quasi instantané.
 */
export function prefetchPanoramaUrl(
  url: string | null | undefined,
  signal?: AbortSignal
): void {
  if (!url || typeof window === 'undefined' || isVerySlowNetwork()) {
    return;
  }
  if (prefetchedUrls.has(url)) {
    return;
  }
  prefetchedUrls.add(url);

  void fetch(url, {
    signal,
    cache: 'force-cache',
    credentials: 'same-origin',
  })
    .then((res) => {
      if (!res.ok) {
        prefetchedUrls.delete(url);
        return;
      }
      return res.blob();
    })
    .catch(() => {
      prefetchedUrls.delete(url);
    });
}

export interface PreparedPanoramaHandle {
  url: string;
  revoke: () => void;
}

/**
 * Télécharge une URL HD en arrière-plan sous forme de Blob prêt à l'emploi
 * (sans aucun `<canvas>` ni ré-encodage sur le CPU du téléphone) afin que
 * `viewer.setPanorama` bascule instantanément sans double requête réseau.
 */
export async function fetchPanoramaBlob(
  url: string,
  signal: AbortSignal
): Promise<PreparedPanoramaHandle | null> {
  try {
    const response = await fetch(url, {
      signal,
      cache: 'force-cache',
      credentials: 'same-origin',
    });
    if (!response.ok || signal.aborted) {
      return null;
    }
    const blob = await response.blob();
    if (signal.aborted || blob.size === 0) {
      return null;
    }
    prefetchedUrls.add(url);
    const objectUrl = URL.createObjectURL(blob);
    return {
      url: objectUrl,
      revoke: () => URL.revokeObjectURL(objectUrl),
    };
  } catch {
    return null;
  }
}

export function sleepAbortable(ms: number, signal: AbortSignal): Promise<boolean> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve(false);
      return;
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve(true);
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      resolve(false);
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });
}
