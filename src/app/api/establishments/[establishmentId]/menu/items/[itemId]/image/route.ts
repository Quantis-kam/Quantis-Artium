import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { removeMenuItemImage, setMenuItemImage } from '@/db/repositories/menu';
import {
  assertSessionEstablishmentPermission,
  requireServerSession,
} from '@/lib/auth/session';
import { AppError, handleApiError } from '@/lib/errors';
import { MAX_MENU_IMAGE_UPLOAD_BYTES } from '@/lib/media/menu-image-processor';

const paramsSchema = z.object({
  establishmentId: z.string().uuid('Identifiant établissement invalide.'),
  itemId: z.string().uuid("Identifiant d'article invalide."),
});

/** Envoi (multipart, champ « file ») ou remplacement de la photo d'un plat. */
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ establishmentId: string; itemId: string }> }
): Promise<NextResponse> {
  try {
    const session = await requireServerSession();
    const { establishmentId, itemId } = paramsSchema.parse(
      await context.params
    );
    assertSessionEstablishmentPermission(session, establishmentId, 'menu:write');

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

    const file = formData.get('file');
    if (!(file instanceof File)) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Aucune photo reçue.');
    }
    if (file.size > MAX_MENU_IMAGE_UPLOAD_BYTES) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        'La photo dépasse la taille maximale de 15 Mo.'
      );
    }

    const item = await setMenuItemImage(
      establishmentId,
      session.user.id,
      itemId,
      Buffer.from(await file.arrayBuffer())
    );
    return NextResponse.json({ item }, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ establishmentId: string; itemId: string }> }
): Promise<NextResponse> {
  try {
    const session = await requireServerSession();
    const { establishmentId, itemId } = paramsSchema.parse(
      await context.params
    );
    assertSessionEstablishmentPermission(session, establishmentId, 'menu:write');

    const item = await removeMenuItemImage(
      establishmentId,
      session.user.id,
      itemId
    );
    return NextResponse.json({ item }, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}
