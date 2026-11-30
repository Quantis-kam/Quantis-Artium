import { and, desc, eq, sql } from 'drizzle-orm';
import type { DatabaseTransaction } from '@/db/index';
import { withEstablishmentContext } from '@/db/context';
import { notificationLogs } from '@/db/schema';
import type {
  NotificationChannel,
  NotificationStatus,
} from '@/db/schema/enums';
import { getNotificationAdapter } from '@/lib/notifications/adapter';
import { maskEmail, maskPhoneNumber } from '@/lib/notifications/mask';

export interface NotificationLogView {
  id: string;
  establishmentId: string;
  orderId: string | null;
  reservationId: string | null;
  channel: NotificationChannel;
  recipientMasked: string;
  templateKey: string;
  messagePreview: string;
  status: NotificationStatus;
  providerMessageId: string | null;
  sentAt: Date | null;
  createdAt: Date;
}

function mapNotificationRow(
  row: typeof notificationLogs.$inferSelect
): NotificationLogView {
  return {
    id: row.id,
    establishmentId: row.establishmentId,
    orderId: row.orderId,
    reservationId: row.reservationId,
    channel: row.channel,
    recipientMasked: row.recipientMasked,
    templateKey: row.templateKey,
    messagePreview: row.messagePreview,
    status: row.status,
    providerMessageId: row.providerMessageId,
    sentAt: row.sentAt,
    createdAt: row.createdAt,
  };
}

export async function dispatchAndLogNotificationTx(
  tx: DatabaseTransaction,
  params: {
    establishmentId: string;
    orderId?: string | null;
    reservationId?: string | null;
    channel: NotificationChannel;
    rawRecipient: string;
    templateKey: string;
    messagePreview: string;
  }
): Promise<NotificationLogView> {
  const recipientMasked =
    params.channel === 'email'
      ? maskEmail(params.rawRecipient)
      : maskPhoneNumber(params.rawRecipient);

  const adapter = getNotificationAdapter();
  let status: NotificationStatus = 'sent';
  let providerMessageId: string | null = null;
  let sentAt: Date | null = new Date();

  try {
    const result = await adapter.send({
      channel: params.channel,
      recipientPhoneOrEmail: params.rawRecipient,
      message: params.messagePreview,
    });
    status = result.status;
    providerMessageId = result.providerMessageId;
    if (status !== 'sent') {
      sentAt = null;
    }
  } catch {
    status = 'failed';
    sentAt = null;
  }

  const [created] = await tx
    .insert(notificationLogs)
    .values({
      establishmentId: params.establishmentId,
      orderId: params.orderId ?? null,
      reservationId: params.reservationId ?? null,
      channel: params.channel,
      recipientMasked,
      templateKey: params.templateKey,
      messagePreview: params.messagePreview,
      status,
      providerMessageId,
      sentAt,
    })
    .returning();

  if (!created) {
    throw new Error("Impossible d'enregistrer le journal de notification.");
  }

  return mapNotificationRow(created);
}

export async function listEstablishmentNotifications(
  establishmentId: string,
  filters?: { channel?: NotificationChannel; limit?: number }
): Promise<NotificationLogView[]> {
  return withEstablishmentContext(establishmentId, async (tx) => {
    const conditions = [eq(notificationLogs.establishmentId, establishmentId)];
    if (filters?.channel) {
      conditions.push(eq(notificationLogs.channel, filters.channel));
    }

    const rows = await tx
      .select()
      .from(notificationLogs)
      .where(and(...conditions))
      .orderBy(desc(notificationLogs.createdAt))
      .limit(filters?.limit ?? 100);

    return rows.map(mapNotificationRow);
  });
}

export async function countEstablishmentNotifications(
  establishmentId: string
): Promise<number> {
  return withEstablishmentContext(establishmentId, async (tx) => {
    const res = await tx
      .select({ count: sql<number>`count(*)::int` })
      .from(notificationLogs)
      .where(eq(notificationLogs.establishmentId, establishmentId));
    return Number(res[0]?.count ?? 0);
  });
}

