import sharp, { type Metadata } from 'sharp';
import { AppError } from '@/lib/errors';

export const MAX_MENU_IMAGE_UPLOAD_BYTES = 15 * 1024 * 1024;
const MIN_MENU_IMAGE_DIMENSION = 320;
const ALLOWED_FORMATS = new Set(['jpeg', 'png', 'webp', 'avif', 'heif']);

/** Format unique des photos de plats : 4:3, recadrage intelligent sur le sujet. */
export const MENU_IMAGE_WIDTH = 1200;
export const MENU_IMAGE_HEIGHT = 900;

/**
 * Normalise une photo de plat (orientation EXIF, recadrage 4:3 centré sur
 * la zone la plus intéressante, WebP) et retire toutes les métadonnées.
 */
export async function processMenuItemImage(input: Buffer): Promise<Buffer> {
  if (input.byteLength === 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Le fichier image est vide.');
  }
  if (input.byteLength > MAX_MENU_IMAGE_UPLOAD_BYTES) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'La photo dépasse la taille maximale de 15 Mo.'
    );
  }

  let metadata: Metadata;
  try {
    metadata = await sharp(input).metadata();
  } catch {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'Le fichier envoyé n’est pas une image lisible.'
    );
  }

  if (!metadata.format || !ALLOWED_FORMATS.has(metadata.format)) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'Format non pris en charge (JPEG, PNG, WebP, AVIF ou HEIC).'
    );
  }
  if (
    !metadata.width ||
    !metadata.height ||
    Math.min(metadata.width, metadata.height) < MIN_MENU_IMAGE_DIMENSION
  ) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'La photo est trop petite (320 px minimum de côté).'
    );
  }

  return sharp(input)
    .rotate()
    .resize(MENU_IMAGE_WIDTH, MENU_IMAGE_HEIGHT, {
      fit: 'cover',
      position: sharp.strategy.attention,
      withoutEnlargement: false,
    })
    .webp({ quality: 82 })
    .toBuffer();
}
