import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import {
  createSceneWithUploadedPanorama,
  getEstablishmentTourWithScenes,
} from '@/db/repositories/tours';
import {
  assertSessionEstablishmentPermission,
  requireServerSession,
} from '@/lib/auth/session';
import { AppError, handleApiError } from '@/lib/errors';
import { MAX_PANORAMA_UPLOAD_BYTES } from '@/lib/media/panorama-processor';
import { createSceneMetadataSchema } from '@/lib/tours/schemas';

const paramsSchema = z.object({
  establishmentId: z.string().uuid('Identifiant établissement invalide.'),
  tourId: z.string().uuid('Identifiant visite invalide.'),
});

function readOptionalString(
  formData: FormData,
  field: string
): string | undefined {
  const value = formData.get(field);
  if (typeof value !== 'string') {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ establishmentId: string; tourId: string }> }
): Promise<NextResponse> {
  try {
    const session = await requireServerSession();
    const { establishmentId, tourId } = paramsSchema.parse(
      await context.params
    );
    assertSessionEstablishmentPermission(
      session,
      establishmentId,
      'tours:read_draft'
    );

    const data = await getEstablishmentTourWithScenes(establishmentId, tourId);
    return NextResponse.json({ scenes: data.scenes }, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ establishmentId: string; tourId: string }> }
): Promise<NextResponse> {
  try {
    const session = await requireServerSession();
    const { establishmentId, tourId } = paramsSchema.parse(
      await context.params
    );
    assertSessionEstablishmentPermission(
      session,
      establishmentId,
      'tours:write'
    );

    let formData: FormData;
    try {
      formData = await request.formData();
    } catch {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        'Requête multipart/form-data invalide.'
      );
    }

    const fileEntry = formData.get('file');
    if (
      !fileEntry ||
      typeof fileEntry !== 'object' ||
      !('arrayBuffer' in fileEntry)
    ) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        'Veuillez sélectionner un fichier panorama 360°.'
      );
    }

    const blob = fileEntry as Blob;
    if (blob.size > MAX_PANORAMA_UPLOAD_BYTES) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        'Le fichier dépasse la limite de 40 Mo.'
      );
    }

    const metadata = createSceneMetadataSchema.parse({
      title: readOptionalString(formData, 'title') ?? '',
      roomCategory: readOptionalString(formData, 'roomCategory'),
      initialYaw: readOptionalString(formData, 'initialYaw'),
      initialPitch: readOptionalString(formData, 'initialPitch'),
      initialFov: readOptionalString(formData, 'initialFov'),
    });

    const imageBuffer = Buffer.from(await blob.arrayBuffer());
    const scene = await createSceneWithUploadedPanorama(
      establishmentId,
      tourId,
      session.user.id,
      metadata,
      imageBuffer
    );

    return NextResponse.json({ scene }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

