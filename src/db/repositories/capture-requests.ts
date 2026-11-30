import crypto from 'node:crypto';
import { desc, eq } from 'drizzle-orm';
import {
  withAuthContext,
  withEstablishmentContext,
  withPublicReadContext,
} from '@/db/context';
import { auditLogs, captureRequests } from '@/db/schema';
import type {
  CaptureRequestStatus,
  EstablishmentType,
} from '@/db/schema/enums';
import type { CreateCaptureRequestInput } from '@/lib/capture/schemas';

export interface CaptureRequestView {
  id: string;
  establishmentId: string | null;
  establishmentName: string;
  establishmentType: EstablishmentType;
  city: string;
  address: string | null;
  contactName: string;
  contactPhone: string;
  contactEmail: string | null;
  estimatedRoomsCount: number | null;
  preferredDate: string | null;
  notes: string | null;
  status: CaptureRequestStatus;
  createdAt: Date;
}

export async function createCaptureRequest(
  input: CreateCaptureRequestInput,
  context: {
    userId?: string;
    establishmentId?: string;
  } = {}
): Promise<{ id: string; status: CaptureRequestStatus }> {
  const id = crypto.randomUUID();
  const values = {
    id,
    establishmentId: context.establishmentId ?? null,
    requesterUserId: context.userId ?? null,
    establishmentName: input.establishmentName,
    establishmentType: input.establishmentType,
    city: input.city,
    address: input.address ?? null,
    contactName: input.contactName,
    contactPhone: input.contactPhone,
    contactEmail: input.contactEmail ?? null,
    estimatedRoomsCount: input.estimatedRoomsCount ?? null,
    preferredDate: input.preferredDate ?? null,
    notes: input.notes ?? null,
    status: 'pending' as const,
  };

  if (context.establishmentId) {
    await withEstablishmentContext(
      context.establishmentId,
      async (tx) => {
        await tx.insert(captureRequests).values(values);
        await tx.insert(auditLogs).values({
          establishmentId: context.establishmentId!,
          actorUserId: context.userId ?? null,
          action: 'capture_request.created',
          targetType: 'capture_request',
          targetId: id,
          metadataJson: {
            city: input.city,
            estimatedRoomsCount: input.estimatedRoomsCount ?? null,
          },
        });
      },
      { userId: context.userId }
    );
  } else {
    // Insertion sans .returning() pour préserver le fail-closed RLS sur SELECT public
    await withPublicReadContext(async (tx) => {
      await tx.insert(captureRequests).values(values);
    }, context.userId);
  }

  return { id, status: 'pending' };
}

export async function listEstablishmentCaptureRequests(
  establishmentId: string
): Promise<CaptureRequestView[]> {
  return withEstablishmentContext(establishmentId, async (tx) => {
    const rows = await tx
      .select()
      .from(captureRequests)
      .where(eq(captureRequests.establishmentId, establishmentId))
      .orderBy(desc(captureRequests.createdAt));

    return rows.map((r) => ({
      id: r.id,
      establishmentId: r.establishmentId,
      establishmentName: r.establishmentName,
      establishmentType: r.establishmentType,
      city: r.city,
      address: r.address,
      contactName: r.contactName,
      contactPhone: r.contactPhone,
      contactEmail: r.contactEmail,
      estimatedRoomsCount: r.estimatedRoomsCount,
      preferredDate: r.preferredDate,
      notes: r.notes,
      status: r.status,
      createdAt: r.createdAt,
    }));
  });
}

export async function listUserCaptureRequests(
  userId: string
): Promise<CaptureRequestView[]> {
  return withAuthContext(async (tx) => {
    const rows = await tx
      .select()
      .from(captureRequests)
      .where(eq(captureRequests.requesterUserId, userId))
      .orderBy(desc(captureRequests.createdAt));

    return rows.map((r) => ({
      id: r.id,
      establishmentId: r.establishmentId,
      establishmentName: r.establishmentName,
      establishmentType: r.establishmentType,
      city: r.city,
      address: r.address,
      contactName: r.contactName,
      contactPhone: r.contactPhone,
      contactEmail: r.contactEmail,
      estimatedRoomsCount: r.estimatedRoomsCount,
      preferredDate: r.preferredDate,
      notes: r.notes,
      status: r.status,
      createdAt: r.createdAt,
    }));
  }, userId);
}

