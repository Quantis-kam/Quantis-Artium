import sharp, { type Metadata } from 'sharp';
import { AppError } from '@/lib/errors';
import type { StorageAdapter } from '@/lib/storage/adapter';

export const MAX_PANORAMA_UPLOAD_BYTES = 40 * 1024 * 1024;
export const MIN_SOURCE_DIMENSION = 160;
export const MAX_PANORAMA_PIXELS = 16384 * 8192;
const DIRECT_FIT_MIN_RATIO = 1.75;
const DIRECT_FIT_MAX_RATIO = 2.25;

const ALLOWED_IMAGE_FORMATS = new Set([
  'jpeg',
  'png',
  'webp',
  'avif',
  'heif',
  'tiff',
]);

export interface PanoramaStorageKeys {
  fallbackKey: string;
  thumbnailKey: string;
  previewKey: string;
  fullKey: string;
}

export interface ProcessedPanoramaResult {
  widthPx: number;
  heightPx: number;
  fallbackSizeBytes: number;
  thumbnailSizeBytes: number;
  previewSizeBytes: number;
  fullSizeBytes: number;
  adaptedAspectRatio: boolean;
}

function clampEven(value: number): number {
  const rounded = Math.round(value);
  return rounded % 2 === 0 ? rounded : rounded + 1;
}

/**
 * Normalise automatiquement n'importe quelle photo ou panorama valide
 * sur une toile équirectangulaire 2:1 sans rejet technique pour l'utilisateur.
 */
async function buildEquirectangularMaster(
  inputBuffer: Buffer,
  sourceWidth: number,
  sourceHeight: number
): Promise<{
  masterBuffer: Buffer;
  targetWidth: number;
  targetHeight: number;
  adaptedAspectRatio: boolean;
}> {
  const ratio = sourceWidth / sourceHeight;
  const targetWidth = clampEven(
    Math.min(Math.max(sourceWidth, 1024), 8192)
  );
  const targetHeight = targetWidth / 2;

  const orientedBase = () =>
    sharp(inputBuffer, { limitInputPixels: MAX_PANORAMA_PIXELS }).rotate();

  if (ratio >= DIRECT_FIT_MIN_RATIO && ratio <= DIRECT_FIT_MAX_RATIO) {
    const masterBuffer = await orientedBase()
      .resize(targetWidth, targetHeight, { fit: 'fill' })
      .png()
      .toBuffer();

    return {
      masterBuffer,
      targetWidth,
      targetHeight,
      adaptedAspectRatio: Math.abs(ratio - 2) > 0.08,
    };
  }

  // Pour les ratios atypiques (4:3, portrait, pano téléphone ultra-large),
  // composition centrée sur fond flouté harmonieux en 2:1 afin de ne rien couper.
  const workWidth = Math.min(targetWidth, 4096);
  const workHeight = workWidth / 2;

  const [ambientBg, sharpFg] = await Promise.all([
    orientedBase()
      .resize(workWidth, workHeight, { fit: 'cover' })
      .blur(32)
      .modulate({ brightness: 0.72 })
      .toBuffer(),
    orientedBase()
      .resize(workWidth, workHeight, {
        fit: 'contain',
        background: { r: 0, g: 0, b: 0, alpha: 0 },
      })
      .png()
      .toBuffer(),
  ]);

  const masterBuffer = await sharp(ambientBg)
    .composite([{ input: sharpFg, gravity: 'center' }])
    .png()
    .toBuffer();

  return {
    masterBuffer,
    targetWidth: workWidth,
    targetHeight: workHeight,
    adaptedAspectRatio: true,
  };
}

export async function processAndStorePanorama(
  inputBuffer: Buffer,
  keys: PanoramaStorageKeys,
  storage: StorageAdapter
): Promise<ProcessedPanoramaResult> {
  if (inputBuffer.byteLength === 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Le fichier sélectionné est vide.');
  }
  if (inputBuffer.byteLength > MAX_PANORAMA_UPLOAD_BYTES) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'Le fichier dépasse la limite de 40 Mo.'
    );
  }

  let metadata: Metadata;
  try {
    metadata = await sharp(inputBuffer, {
      limitInputPixels: MAX_PANORAMA_PIXELS,
    }).metadata();
  } catch {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      "Ce fichier n'est pas une image lisible."
    );
  }

  if (!metadata.format || !ALLOWED_IMAGE_FORMATS.has(metadata.format)) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'Format non pris en charge. Choisissez une photo JPEG, PNG ou WebP.'
    );
  }

  const rawWidth = metadata.width ?? 0;
  const rawHeight = metadata.height ?? 0;
  const swapsAxes =
    metadata.orientation !== undefined && metadata.orientation >= 5;
  const width = swapsAxes ? rawHeight : rawWidth;
  const height = swapsAxes ? rawWidth : rawHeight;

  if (width < MIN_SOURCE_DIMENSION || height < MIN_SOURCE_DIMENSION) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'Cette image est trop petite pour être affichée en plein écran.'
    );
  }

  const { masterBuffer, targetWidth, targetHeight, adaptedAspectRatio } =
    await buildEquirectangularMaster(inputBuffer, width, height);

  const previewTargetWidth = Math.min(targetWidth, 2048);
  const previewTargetHeight = Math.round(previewTargetWidth / 2);

  const [fallbackBuffer, thumbnailBuffer, previewBuffer, fullResult] =
    await Promise.all([
      sharp(masterBuffer)
        .resize(512, 256, { fit: 'fill' })
        .blur(4)
        .webp({ quality: 45 })
        .toBuffer(),
      sharp(masterBuffer)
        .resize(400, 200, { fit: 'cover' })
        .webp({ quality: 78 })
        .toBuffer(),
      sharp(masterBuffer)
        .resize(previewTargetWidth, previewTargetHeight, { fit: 'fill' })
        .webp({ quality: 80 })
        .toBuffer(),
      sharp(masterBuffer)
        .resize(targetWidth, targetHeight, { fit: 'fill' })
        .webp({ quality: 84 })
        .toBuffer({ resolveWithObject: true }),
    ]);

  const uploadedKeys: string[] = [];
  const uploads: Array<{ key: string; body: Buffer }> = [
    { key: keys.fallbackKey, body: fallbackBuffer },
    { key: keys.thumbnailKey, body: thumbnailBuffer },
    { key: keys.previewKey, body: previewBuffer },
    { key: keys.fullKey, body: fullResult.data },
  ];

  try {
    await Promise.all(
      uploads.map(async (item) => {
        await storage.putObject({
          key: item.key,
          body: item.body,
          contentType: 'image/webp',
          cacheControl: 'public, max-age=31536000, immutable',
        });
        uploadedKeys.push(item.key);
      })
    );
  } catch (error) {
    await Promise.all(
      uploadedKeys.map((key) => storage.deleteObject(key).catch(() => {}))
    );
    throw error;
  }

  return {
    widthPx: fullResult.info.width,
    heightPx: fullResult.info.height,
    fallbackSizeBytes: fallbackBuffer.byteLength,
    thumbnailSizeBytes: thumbnailBuffer.byteLength,
    previewSizeBytes: previewBuffer.byteLength,
    fullSizeBytes: fullResult.data.byteLength,
    adaptedAspectRatio,
  };
}

export async function generateSyntheticEquirectangularImage(options: {
  width?: number;
  height?: number;
  skyColor: string;
  accentColor: string;
  floorColor: string;
}): Promise<Buffer> {
  const width = options.width ?? 2048;
  const height = options.height ?? 1024;
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
      <defs>
        <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="${options.skyColor}" />
          <stop offset="48%" stop-color="${options.accentColor}" />
          <stop offset="52%" stop-color="${options.floorColor}" />
          <stop offset="100%" stop-color="#14181f" />
        </linearGradient>
      </defs>
      <rect width="${width}" height="${height}" fill="url(#bg)" />
      <line x1="0" y1="${height / 2}" x2="${width}" y2="${height / 2}" stroke="#ffffff" stroke-opacity="0.35" stroke-width="3" />
      <circle cx="${width * 0.25}" cy="${height * 0.45}" r="42" fill="#ffffff" fill-opacity="0.22" />
      <circle cx="${width * 0.75}" cy="${height * 0.45}" r="42" fill="#ffffff" fill-opacity="0.22" />
    </svg>
  `.trim();

  return sharp(Buffer.from(svg)).png().toBuffer();
}
