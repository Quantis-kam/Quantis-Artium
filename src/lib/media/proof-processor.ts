import sharp, { type Metadata } from 'sharp';
import { AppError } from '@/lib/errors';

export const MAX_PROOF_IMAGE_BYTES = 15 * 1024 * 1024;

const ALLOWED_PROOF_FORMATS = new Set([
  'jpeg',
  'png',
  'webp',
  'avif',
  'heif',
  'tiff',
]);

export async function processDeliveryProofImage(
  inputBuffer: Buffer
): Promise<Buffer> {
  if (inputBuffer.length === 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'La photo preuve est vide.');
  }
  if (inputBuffer.length > MAX_PROOF_IMAGE_BYTES) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'La photo preuve dépasse la taille maximale autorisée (15 Mo).'
    );
  }

  const pipeline = sharp(inputBuffer, { limitInputPixels: 4096 * 4096 });
  let metadata: Metadata;
  try {
    metadata = await pipeline.metadata();
  } catch {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'Format image invalide pour la preuve de livraison.'
    );
  }

  if (!metadata.format || !ALLOWED_PROOF_FORMATS.has(metadata.format)) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'Format image non pris en charge (JPEG, PNG, WebP ou AVIF requis).'
    );
  }

  return sharp(inputBuffer, { limitInputPixels: 4096 * 4096 })
    .rotate()
    .resize(1280, 1280, { fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 82 })
    .toBuffer();
}
