import crypto from 'node:crypto';
import type { NotificationChannel } from '@/db/schema/enums';

export interface NotificationDispatchRequest {
  channel: NotificationChannel;
  recipientPhoneOrEmail: string;
  message: string;
}

export interface NotificationDispatchResult {
  status: 'sent' | 'failed';
  providerMessageId: string;
}

export interface NotificationGatewayAdapter {
  send(req: NotificationDispatchRequest): Promise<NotificationDispatchResult>;
}

class SandboxNotificationAdapter implements NotificationGatewayAdapter {
  async send(
    req: NotificationDispatchRequest
  ): Promise<NotificationDispatchResult> {
    const prefix =
      req.channel === 'whatsapp'
        ? 'wa'
        : req.channel === 'sms'
          ? 'sms'
          : 'mail';
    const providerMessageId = `${prefix}_sbx_${crypto
      .randomBytes(6)
      .toString('hex')}`;
    return {
      status: 'sent',
      providerMessageId,
    };
  }
}

const defaultAdapter: NotificationGatewayAdapter =
  new SandboxNotificationAdapter();

export function getNotificationAdapter(): NotificationGatewayAdapter {
  return defaultAdapter;
}

