import { notFound } from 'next/navigation';
import { z } from 'zod';
import {
  HostedCheckoutClient,
  type SerializedPublicPaymentSummary,
} from '@/components/payments/HostedCheckoutClient';
import { getPublicPaymentSummary } from '@/db/repositories/payments';
import { getDictionary } from '@/i18n';

export const dynamic = 'force-dynamic';

const paramsSchema = z.object({
  transactionId: z.string().uuid(),
  est: z.string().uuid(),
  token: z.string().trim().min(16).max(128),
});

export default async function PublicPaymentPage({
  params,
  searchParams,
}: {
  params: Promise<{ transactionId: string }>;
  searchParams: Promise<{ est?: string; token?: string }>;
}) {
  const resolvedParams = await params;
  const resolvedQuery = await searchParams;

  const parsed = paramsSchema.safeParse({
    transactionId: resolvedParams.transactionId,
    est: resolvedQuery.est,
    token: resolvedQuery.token,
  });

  if (!parsed.success) {
    notFound();
  }

  const summary = await getPublicPaymentSummary(
    parsed.data.transactionId,
    parsed.data.est,
    parsed.data.token
  );

  if (!summary) {
    notFound();
  }

  const dict = getDictionary('fr');

  const serialized: SerializedPublicPaymentSummary = {
    ...summary,
    paidAt: summary.paidAt ? summary.paidAt.toISOString() : null,
    createdAt: summary.createdAt.toISOString(),
  };

  return (
    <HostedCheckoutClient
      initialPayment={serialized}
      checkoutToken={parsed.data.token}
      labels={dict.paymentsCheckout}
    />
  );
}

