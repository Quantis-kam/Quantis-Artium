'use client';

import {
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  MessageSquareReply,
  ShieldAlert,
  Star,
} from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import type { ReviewContext } from '@/db/schema/enums';
import type { Dictionary } from '@/i18n';
import { formatShortDateFr } from '@/lib/date';

export interface SerializedWorkspaceReview {
  id: string;
  establishmentId: string;
  authorUserId: string | null;
  authorName: string;
  rating: number;
  comment: string;
  visitContext: ReviewContext;
  isPublished: boolean;
  ownerReply: string | null;
  ownerRepliedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

interface ReviewsManagerProps {
  establishmentId: string;
  establishmentName: string;
  canModerate: boolean;
  initialReviews: SerializedWorkspaceReview[];
  labels: Dictionary['reviewsWorkspace'];
  contextLabels: Dictionary['establishmentProfile']['contextLabels'];
}

type ReviewFilter = 'all' | 'published' | 'pending_reply' | 'hidden';

export function ReviewsManager({
  establishmentId,
  establishmentName,
  canModerate,
  initialReviews,
  labels,
  contextLabels,
}: ReviewsManagerProps) {
  const [reviewsList, setReviewsList] =
    useState<SerializedWorkspaceReview[]>(initialReviews);
  const [filter, setFilter] = useState<ReviewFilter>('all');
  const [editingReviewId, setEditingReviewId] = useState<string | null>(null);
  const [replyDraft, setReplyDraft] = useState<string>('');
  const [busyReviewId, setBusyReviewId] = useState<string | null>(null);
  const [feedbackSuccess, setFeedbackSuccess] = useState<string | null>(null);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);

  const stats = useMemo(() => {
    const published = reviewsList.filter((r) => r.isPublished);
    const sum = published.reduce((acc, r) => acc + r.rating, 0);
    return {
      averageRating:
        published.length > 0
          ? Math.round((sum / published.length) * 10) / 10
          : null,
      publishedCount: published.length,
      pendingReplyCount: published.filter((r) => !r.ownerReply).length,
      hiddenCount: reviewsList.length - published.length,
    };
  }, [reviewsList]);

  const filteredReviews = useMemo(() => {
    switch (filter) {
      case 'published':
        return reviewsList.filter((r) => r.isPublished);
      case 'pending_reply':
        return reviewsList.filter((r) => r.isPublished && !r.ownerReply);
      case 'hidden':
        return reviewsList.filter((r) => !r.isPublished);
      case 'all':
      default:
        return reviewsList;
    }
  }, [reviewsList, filter]);

  async function patchReview(
    reviewId: string,
    payload: { isPublished?: boolean; ownerReply?: string | null }
  ) {
    setBusyReviewId(reviewId);
    setFeedbackSuccess(null);
    setFeedbackError(null);

    try {
      const res = await fetch(
        `/api/establishments/${encodeURIComponent(establishmentId)}/reviews/${encodeURIComponent(reviewId)}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        }
      );

      const data = (await res.json()) as {
        review?: SerializedWorkspaceReview;
        error?: { message?: string };
      };

      if (!res.ok || !data.review) {
        setFeedbackError(data.error?.message ?? labels.updateError);
        return;
      }

      const updated = data.review;
      setReviewsList((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item))
      );
      setEditingReviewId(null);
      setReplyDraft('');
      setFeedbackSuccess(labels.updateSuccess);
    } catch {
      setFeedbackError(labels.updateError);
    } finally {
      setBusyReviewId(null);
    }
  }

  function startEditingReply(review: SerializedWorkspaceReview) {
    setEditingReviewId(review.id);
    setReplyDraft(review.ownerReply ?? '');
    setFeedbackSuccess(null);
    setFeedbackError(null);
  }

  return (
    <div className="space-y-6">
      <div className="qa-obsidian-stage rounded-[2rem] p-6 text-white shadow-xl sm:p-8">
        <div className="relative z-10">
          <Link
            href="/espace"
            className="text-xs font-semibold text-[#dfc084] transition hover:text-white"
          >
            {labels.backToWorkspace}
          </Link>

          <div className="mt-3 flex flex-wrap items-start justify-between gap-4">
            <div>
              <h1 className="font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
                {labels.pageTitle}
              </h1>
              <p className="mt-1 text-sm text-[#c4cddb]">{establishmentName}</p>
            </div>
          </div>

          {!canModerate ? (
            <div className="mt-4 flex items-center gap-2 rounded-2xl border border-white/12 bg-white/[0.06] px-4 py-3 text-xs text-[#ead098]">
              <ShieldAlert className="h-4 w-4 shrink-0" />
              <span>{labels.readOnlyNotice}</span>
            </div>
          ) : null}

          <div className="mt-6 grid gap-3 sm:grid-cols-4">
            <div className="rounded-2xl border border-white/10 bg-white/[0.06] p-4">
              <p className="text-xs text-[#9ca7b8]">{labels.statsAverage}</p>
              <p className="font-display mt-1 flex items-center gap-1.5 text-2xl font-bold text-white">
                <Star className="h-5 w-5 fill-[#dfc084] text-[#dfc084]" />
                {stats.averageRating !== null
                  ? stats.averageRating.toFixed(1).replace('.', ',')
                  : '—'}
              </p>
            </div>

            <div className="rounded-2xl border border-white/10 bg-white/[0.06] p-4">
              <p className="text-xs text-[#9ca7b8]">{labels.statsPublished}</p>
              <p className="font-display mt-1 text-2xl font-bold text-emerald-300">
                {stats.publishedCount}
              </p>
            </div>

            <div className="rounded-2xl border border-white/10 bg-white/[0.06] p-4">
              <p className="text-xs text-[#9ca7b8]">{labels.statsPendingReply}</p>
              <p className="font-display mt-1 text-2xl font-bold text-[#dfc084]">
                {stats.pendingReplyCount}
              </p>
            </div>

            <div className="rounded-2xl border border-white/10 bg-white/[0.06] p-4">
              <p className="text-xs text-[#9ca7b8]">{labels.statsHidden}</p>
              <p className="font-display mt-1 text-2xl font-bold text-[#c4cddb]">
                {stats.hiddenCount}
              </p>
            </div>
          </div>
        </div>
      </div>

      {feedbackSuccess ? (
        <div className="flex items-center gap-2 rounded-2xl border border-[#b5dfd1] bg-[#e6f4ef] px-4 py-3 text-xs font-medium text-[#176b54]">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{feedbackSuccess}</span>
        </div>
      ) : null}

      {feedbackError ? (
        <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
          {feedbackError}
        </div>
      ) : null}

      {/* Filtres */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            ['all', labels.filterAll],
            ['published', labels.filterPublished],
            ['pending_reply', labels.filterPendingReply],
            ['hidden', labels.filterHidden],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setFilter(key)}
            className={`rounded-xl px-3.5 py-2 text-xs font-medium transition ${
              filter === key
                ? 'bg-[#14181f] text-white'
                : 'border border-[#e7dfd1] bg-white text-[#5a6270] hover:border-[#b88a44] hover:text-[#14181f]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Liste des avis */}
      {filteredReviews.length === 0 ? (
        <div className="rounded-3xl border border-[#e7dfd1] bg-white p-8 text-center text-sm text-[#5a6270]">
          {labels.emptyFiltered}
        </div>
      ) : (
        <div className="space-y-4">
          {filteredReviews.map((review) => {
            const isBusy = busyReviewId === review.id;
            const isEditing = editingReviewId === review.id;

            return (
              <article
                key={review.id}
                className="rounded-3xl border border-[#e7dfd1] bg-white p-6 shadow-sm"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-base font-semibold text-[#14181f]">
                        {review.authorName}
                      </p>
                      <span className="rounded-full border border-[#e7dfd1] bg-[#faf7f2] px-2.5 py-0.5 text-xs font-medium text-[#8b6429]">
                        {contextLabels[review.visitContext]}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                          review.isPublished
                            ? 'bg-[#e6f4ef] text-[#176b54]'
                            : 'bg-red-100 text-red-700'
                        }`}
                      >
                        {review.isPublished
                          ? labels.statusPublished
                          : labels.statusHidden}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-[#5a6270]">
                      {formatShortDateFr(review.createdAt)}
                    </p>
                  </div>

                  <div className="flex items-center gap-0.5">
                    {[1, 2, 3, 4, 5].map((starIndex) => (
                      <Star
                        key={starIndex}
                        className={`h-4 w-4 ${
                          starIndex <= review.rating
                            ? 'fill-[#d9b26f] text-[#d9b26f]'
                            : 'text-[#d8d0c2]'
                        }`}
                      />
                    ))}
                  </div>
                </div>

                <p className="mt-3 text-sm leading-relaxed text-[#14181f]">
                  {review.comment}
                </p>

                {review.ownerReply && !isEditing ? (
                  <div className="mt-4 rounded-2xl border border-[#e7dfd1] bg-[#faf7f2] p-4 text-xs">
                    <p className="font-semibold text-[#8b6429]">
                      {labels.replyLabel}
                      {review.ownerRepliedAt
                        ? ` · ${formatShortDateFr(review.ownerRepliedAt)}`
                        : ''}
                    </p>
                    <p className="mt-1 leading-relaxed text-[#14181f]">
                      {review.ownerReply}
                    </p>
                  </div>
                ) : null}

                {isEditing && canModerate ? (
                  <div className="mt-4 space-y-2.5 rounded-2xl border border-[#e7dfd1] bg-[#faf7f2] p-4">
                    <label
                      htmlFor={`reply-${review.id}`}
                      className="block text-xs font-medium text-[#5a6270]"
                    >
                      {labels.replyLabel}
                    </label>
                    <textarea
                      id={`reply-${review.id}`}
                      rows={3}
                      maxLength={1500}
                      value={replyDraft}
                      onChange={(e) => setReplyDraft(e.target.value)}
                      placeholder={labels.replyPlaceholder}
                      className="w-full rounded-xl border border-[#e7dfd1] bg-white px-3.5 py-2 text-sm text-[#14181f] focus:border-[#b88a44] focus:outline-none"
                    />
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          void patchReview(review.id, {
                            ownerReply: replyDraft.trim() || null,
                          })
                        }
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[#14181f] px-3.5 py-2 text-xs font-medium text-white transition hover:bg-[#232a36] disabled:opacity-60"
                      >
                        {isBusy ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin text-[#d9b26f]" />
                        ) : null}
                        {isBusy ? labels.savingLabel : labels.saveReplyButton}
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setEditingReviewId(null);
                          setReplyDraft('');
                        }}
                        className="rounded-xl border border-[#e7dfd1] bg-white px-3.5 py-2 text-xs font-medium text-[#5a6270] transition hover:text-[#14181f]"
                      >
                        {labels.cancelButton}
                      </button>
                    </div>
                  </div>
                ) : null}

                {canModerate && !isEditing ? (
                  <div className="mt-4 flex flex-wrap gap-2.5 border-t border-[#efe8da] pt-4">
                    <button
                      type="button"
                      onClick={() => startEditingReply(review)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[#e7dfd1] bg-[#faf7f2] px-3.5 py-2 text-xs font-medium text-[#14181f] transition hover:border-[#b88a44]"
                    >
                      <MessageSquareReply className="h-3.5 w-3.5 text-[#8b6429]" />
                      {labels.editReplyButton}
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        void patchReview(review.id, {
                          isPublished: !review.isPublished,
                        })
                      }
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[#e7dfd1] bg-white px-3.5 py-2 text-xs font-medium text-[#5a6270] transition hover:border-[#b88a44] hover:text-[#14181f] disabled:opacity-60"
                    >
                      {review.isPublished ? (
                        <>
                          <EyeOff className="h-3.5 w-3.5 text-red-600" />
                          {labels.hideButton}
                        </>
                      ) : (
                        <>
                          <Eye className="h-3.5 w-3.5 text-[#176b54]" />
                          {labels.publishButton}
                        </>
                      )}
                    </button>
                  </div>
                ) : null}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

