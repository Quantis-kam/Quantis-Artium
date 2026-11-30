import { NextResponse } from 'next/server';
import { AppError } from '@/lib/errors';
import { getStorageAdapter } from '@/lib/storage';

export async function buildProofPhotoResponse(
  proofPhotoKey: string | null
): Promise<NextResponse> {
  if (!proofPhotoKey) {
    throw new AppError(404, 'NOT_FOUND', 'Photo preuve de livraison introuvable.');
  }

  const stored = await getStorageAdapter().getObject(proofPhotoKey);
  if (!stored) {
    throw new AppError(404, 'NOT_FOUND', 'Fichier preuve introuvable.');
  }

  return new NextResponse(new Uint8Array(stored.body), {
    status: 200,
    headers: {
      'Content-Type': stored.contentType,
      'Cache-Control': 'private, max-age=300',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

