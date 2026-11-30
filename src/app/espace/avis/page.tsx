import { redirect } from 'next/navigation';
import {
  ReviewsManager,
  type SerializedWorkspaceReview,
} from '@/components/reviews/ReviewsManager';
import { listEstablishmentReviews } from '@/db/repositories/reviews';
import { getDictionary } from '@/i18n';
import { hasPermission } from '@/lib/auth/permissions';
import { getServerSession } from '@/lib/auth/session';

export const dynamic = 'force-dynamic';

export default async function WorkspaceReviewsPage() {
  const session = await getServerSession();
  if (!session) {
    redirect('/connexion');
  }

  const active = session.activeMembership;
  if (!active || !hasPermission(active.role, 'reviews:read')) {
    redirect('/espace');
  }

  const dict = getDictionary('fr');
  const canModerate = hasPermission(active.role, 'reviews:moderate');
  const { reviews } = await listEstablishmentReviews(active.establishmentId);

  const serializedReviews: SerializedWorkspaceReview[] = reviews.map((r) => ({
    ...r,
    ownerRepliedAt: r.ownerRepliedAt ? r.ownerRepliedAt.toISOString() : null,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  }));

  return (
    <ReviewsManager
      establishmentId={active.establishmentId}
      establishmentName={active.establishmentName}
      canModerate={canModerate}
      initialReviews={serializedReviews}
      labels={dict.reviewsWorkspace}
      contextLabels={dict.establishmentProfile.contextLabels}
    />
  );
}

