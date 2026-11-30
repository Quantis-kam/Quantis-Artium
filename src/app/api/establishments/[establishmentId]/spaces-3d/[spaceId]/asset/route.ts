import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import {
  getEstablishmentImmersiveSpaceAssetObject,
  uploadImmersiveSpaceAsset,
} from '@/db/repositories/spatial';
import {
  assertSessionEstablishmentPermission,
  requireServerSession,
} from '@/lib/auth/session';
import { AppError, handleApiError } from '@/lib/errors';
import { MAX_SPATIAL_ASSET_BYTES } from '@/lib/spatial/asset-validator';

const paramsSchema = z.object({
  establishmentId: z.string().uuid('Identifiant établissement invalide.'),
  spaceId: z.string().uuid("Identifiant d'espace 3D invalide."),
});

const variantSchema = z.enum(['primary', 'mobile']).default('primary');

export async function GET(
  request: NextRequest,
  context: {
    params: Promise<{ establishmentId: string; spaceId: string }>;
  }
): Promise<NextResponse> {
  try {
    const session = await requireServerSession();
    const { establishmentId, spaceId } = paramsSchema.parse(
      await context.params
    );
    assertSessionEstablishmentPermission(
      session,
      establishmentId,
      'spatial:read'
    );

    const variant = variantSchema.parse(
      request.nextUrl.searchParams.get('variant') ?? undefined
    );

    const asset = await getEstablishmentImmersiveSpaceAssetObject(
      establishmentId,
      spaceId,
      variant
    );

    return new NextResponse(new Uint8Array(asset.body), {
      status: 200,
      headers: {
        'Content-Type': asset.contentType,
        'Cache-Control': 'private, max-age=120',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(
  request: NextRequest,
  context: {
    params: Promise<{ establishmentId: string; spaceId: string }>;
  }
): Promise<NextResponse> {
  try {
    const session = await requireServerSession();
    const { establishmentId, spaceId } = paramsSchema.parse(
      await context.params
    );
    assertSessionEstablishmentPermission(
      session,
      establishmentId,
      'spatial:write'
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

    const rawVariant =
      typeof formData.get('variant') === 'string'
        ? (formData.get('variant') as string)
        : (request.nextUrl.searchParams.get('variant') ?? undefined);
    const variant = variantSchema.parse(rawVariant);

    const fileEntry = formData.get('file');
    if (
      !fileEntry ||
      typeof fileEntry !== 'object' ||
      !('arrayBuffer' in fileEntry)
    ) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        'Veuillez sélectionner un fichier 3D (.glb, .gltf, .ply ou .splat).'
      );
    }

    const blob = fileEntry as Blob & { name?: string };
    if (blob.size > MAX_SPATIAL_ASSET_BYTES) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        'Le fichier 3D dépasse la taille maximale autorisée (25 Mo).'
      );
    }

    const filename =
      typeof blob.name === 'string' && blob.name.trim().length > 0
        ? blob.name.trim()
        : 'model.glb';
    const buffer = Buffer.from(await blob.arrayBuffer());

    const result = await uploadImmersiveSpaceAsset(
      establishmentId,
      session.user.id,
      spaceId,
      variant,
      filename,
      buffer
    );

    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}

