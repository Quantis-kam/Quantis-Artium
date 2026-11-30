'use client';

import {
  CheckCircle2,
  Loader2,
  MessageSquareQuote,
  Send,
  Star,
} from 'lucide-react';
import { type FormEvent, useState } from 'react';
import type { ReviewContext } from '@/db/schema/enums';
import type { Dictionary } from '@/i18n';
import { formatShortDateFr } from '@/lib/date';
import { REVIEW_CONTEXTS } from '@/lib/reviews/schemas';

export interface SerializedPublicReview {
  id: string;
  authorName: string;
  rating: number;
  comment: string;
  visitContext: ReviewContext;
  ownerReply: string | null;
  ownerRepliedAt: string | null;
  createdAt: string;
}

export interface SerializedPublicReviewsSummary {
  reviews: SerializedPublicReview[];
  averageRating: number | null;
  reviewsCount: number;
  ratingDistribution: Record<1 | 2 | 3 | 4 | 5, number>;
}

interface PublicReviewsSectionProps {
  establishmentSlug: string;
  initialSummary: SerializedPublicReviewsSummary;
  initialAuthorName?: string | null;
  identityLabels?: Dictionary['guestIdentity'];
  labels: Dictionary['establishmentProfile'];
  reviewSingular: string;
  reviewPlural: string;
}

export function PublicReviewsSection({
  establishmentSlug,
  initialSummary,
  initialAuthorName,
  identityLabels,
  labels,
  reviewSingular,
  reviewPlural,
}: PublicReviewsSectionProps) {
  const [summary, setSummary] =
    useState<SerializedPublicReviewsSummary>(initialSummary);
  const [authorName, setAuthorName] = useState<string>(
    initialAuthorName ?? ''
  );
  const [editingAuthor, setEditingAuthor] = useState<boolean>(
    !Boolean(initialAuthorName && initialAuthorName.trim().length >= 2)
  );
  const [rating, setRating] = useState<number>(5);
  const [visitContext, setVisitContext] = useState<ReviewContext>('dining');
  const [comment, setComment] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [submitSuccess, setSubmitSuccess] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsSubmitting(true);
    setSubmitSuccess(null);
    setSubmitError(null);

    try {
      const res = await fetch(
        `/api/public/establishments/${encodeURIComponent(establishmentSlug)}/reviews`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            authorName: authorName.trim(),
            rating,
            visitContext,
            comment: comment.trim(),
          }),
        }
      );

      const data = (await res.json()) as {
        summary?: SerializedPublicReviewsSummary;
        error?: { message?: string };
      };

      if (!res.ok || !data.summary) {
        setSubmitError(data.error?.message ?? labels.submitError);
        return;
      }

      setSummary(data.summary);
      setComment('');
      setSubmitSuccess(labels.submitSuccess);
    } catch {
      setSubmitError(labels.submitError);
    } finally {
      setIsSubmitting(false);
    }
  }

  const starLevels: Array<5 | 4 | 3 | 2 | 1> = [5, 4, 3, 2, 1];

  return (
    <section
      id="avis"
      className="scroll-mt-8 space-y-6 rounded-3xl border border-[#e7dfd1] bg-white p-6 shadow-sm sm:p-8"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-[#14181f]">
            {labels.reviewsSectionTitle}
          </h2>
          <p className="mt-1 text-sm text-[#5a6270]">
            {labels.reviewsSectionSubtitle}
          </p>
        </div>

        {summary.averageRating !== null ? (
          <div className="flex items-center gap-3 rounded-2xl border border-[#e7dfd1] bg-[#faf7f2] px-4 py-2.5">
            <Star className="h-6 w-6 fill-[#d9b26f] text-[#d9b26f]" />
            <div>
              <p className="text-xl font-bold text-[#14181f]">
                {summary.averageRating.toFixed(1).replace('.', ',')}{' '}
                <span className="text-xs font-normal text-[#5a6270]">
                  {labels.ratingOutOfFive}
                </span>
              </p>
              <p className="text-xs text-[#5a6270]">
                {summary.reviewsCount}{' '}
                {summary.reviewsCount <= 1 ? reviewSingular : reviewPlural}
              </p>
            </div>
          </div>
        ) : null}
      </div>

      <div className="grid gap-8 lg:grid-cols-5">
        {/* Liste & répartition */}
        <div className="space-y-6 lg:col-span-3">
          {summary.reviewsCount > 0 ? (
            <div className="space-y-2 rounded-2xl border border-[#efe8da] bg-[#fcfaf6] p-4">
              {starLevels.map((level) => {
                const count = summary.ratingDistribution[level] ?? 0;
                const percent =
                  summary.reviewsCount > 0
                    ? Math.round((count / summary.reviewsCount) * 100)
                    : 0;
                return (
                  <div key={level} className="flex items-center gap-3 text-xs">
                    <span className="inline-flex w-10 items-center justify-end gap-1 font-medium text-[#14181f]">
                      {level}
                      <Star className="h-3 w-3 fill-[#d9b26f] text-[#d9b26f]" />
                    </span>
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-[#e7dfd1]">
                      <div
                        className="h-full rounded-full bg-[#b88a44] transition-all"
                        style={{ width: `${percent}%` }}
                      />
                    </div>
                    <span className="w-8 text-right text-[#5a6270]">
                      {count}
                    </span>
                  </div>
                );
              })}
            </div>
          ) : null}

          {summary.reviews.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#e7dfd1] bg-[#faf7f2] p-6 text-center">
              <MessageSquareQuote className="mx-auto h-7 w-7 text-[#8b6429]" />
              <p className="mt-2 text-sm font-semibold text-[#14181f]">
                {labels.noReviewsYetTitle}
              </p>
              <p className="mt-1 text-xs text-[#5a6270]">
                {labels.noReviewsYetSubtitle}
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {summary.reviews.map((review) => (
                <article
                  key={review.id}
                  className="rounded-2xl border border-[#e7dfd1] bg-[#fcfaf6] p-5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-[#14181f]">
                        {review.authorName}
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#5a6270]">
                        <span className="rounded-full border border-[#e7dfd1] bg-white px-2.5 py-0.5 font-medium text-[#8b6429]">
                          {labels.contextLabels[review.visitContext]}
                        </span>
                        <span>{formatShortDateFr(review.createdAt)}</span>
                      </div>
                    </div>

                    <div
                      className="flex items-center gap-0.5"
                      aria-label={`${review.rating}/5`}
                    >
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

                  {review.ownerReply ? (
                    <div className="mt-4 rounded-xl border-l-2 border-[#b88a44] bg-white p-3.5 text-xs">
                      <p className="font-semibold text-[#8b6429]">
                        {labels.ownerReplyBadge}
                        {review.ownerRepliedAt
                          ? ` · ${formatShortDateFr(review.ownerRepliedAt)}`
                          : ''}
                      </p>
                      <p className="mt-1 leading-relaxed text-[#5a6270]">
                        {review.ownerReply}
                      </p>
                    </div>
                  ) : null}
                </article>
              ))}
            </div>
          )}
        </div>

        {/* Formulaire dépôt d'avis */}
        <div className="lg:col-span-2">
          <form
            onSubmit={handleSubmit}
            className="space-y-4 rounded-2xl border border-[#e7dfd1] bg-[#faf7f2] p-5"
          >
            <div>
              <h3 className="text-base font-semibold text-[#14181f]">
                {labels.formTitle}
              </h3>
              <p className="mt-0.5 text-xs text-[#5a6270]">
                {labels.formSubtitle}
              </p>
            </div>

            {submitSuccess ? (
              <div className="flex items-center gap-2 rounded-xl border border-[#b5dfd1] bg-[#e6f4ef] px-3.5 py-2.5 text-xs font-medium text-[#176b54]">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>{submitSuccess}</span>
              </div>
            ) : null}

            {submitError ? (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
                {submitError}
              </div>
            ) : null}

            {!editingAuthor &&
            initialAuthorName &&
            identityLabels &&
            authorName.trim().length >= 2 ? (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-[#dfc084]/45 bg-white px-3.5 py-2.5 text-xs">
                <span className="inline-flex items-center gap-1.5 font-medium text-[#14181f]">
                  <CheckCircle2 className="h-3.5 w-3.5 text-[#176b54]" />
                  {identityLabels.reviewSignedAsPrefix}{' '}
                  <strong>{authorName}</strong>
                </span>
                <button
                  type="button"
                  onClick={() => setEditingAuthor(true)}
                  className="font-semibold text-[#8b6429] hover:underline"
                >
                  {identityLabels.reviewEditAuthorButton}
                </button>
              </div>
            ) : (
              <div>
                <label
                  htmlFor="review-author-name"
                  className="mb-1 block text-xs font-medium text-[#5a6270]"
                >
                  {labels.authorNameLabel}
                </label>
                <input
                  id="review-author-name"
                  type="text"
                  required
                  minLength={2}
                  maxLength={80}
                  value={authorName}
                  onChange={(e) => setAuthorName(e.target.value)}
                  placeholder={labels.authorNamePlaceholder}
                  className="w-full rounded-xl border border-[#e7dfd1] bg-white px-3.5 py-2.5 text-sm text-[#14181f] focus:border-[#b88a44] focus:outline-none"
                />
              </div>
            )}

            <div>
              <span className="mb-1.5 block text-xs font-medium text-[#5a6270]">
                {labels.ratingLabel}
              </span>
              <div className="flex items-center gap-1.5">
                {[1, 2, 3, 4, 5].map((value) => (
                  <button
                    key={value}
                    type="button"
                    aria-label={`${value} ${
                      value === 1 ? labels.starSingular : labels.starPlural
                    }`}
                    onClick={() => setRating(value)}
                    className={`flex h-9 w-9 items-center justify-center rounded-xl border transition ${
                      value <= rating
                        ? 'border-[#b88a44] bg-white text-[#d9b26f] shadow-xs'
                        : 'border-[#e7dfd1] bg-white/70 text-[#c9c0b0]'
                    }`}
                  >
                    <Star
                      className={`h-4 w-4 ${
                        value <= rating ? 'fill-[#d9b26f]' : ''
                      }`}
                    />
                  </button>
                ))}
                <span className="ml-2 text-xs font-semibold text-[#14181f]">
                  {rating}/5
                </span>
              </div>
            </div>

            <div>
              <label
                htmlFor="review-visit-context"
                className="mb-1 block text-xs font-medium text-[#5a6270]"
              >
                {labels.visitContextLabel}
              </label>
              <select
                id="review-visit-context"
                value={visitContext}
                onChange={(e) =>
                  setVisitContext(e.target.value as ReviewContext)
                }
                className="w-full rounded-xl border border-[#e7dfd1] bg-white px-3.5 py-2.5 text-sm text-[#14181f] focus:border-[#b88a44] focus:outline-none"
              >
                {REVIEW_CONTEXTS.map((ctx) => (
                  <option key={ctx} value={ctx}>
                    {labels.contextLabels[ctx]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="review-comment"
                className="mb-1 block text-xs font-medium text-[#5a6270]"
              >
                {labels.commentLabel}
              </label>
              <textarea
                id="review-comment"
                required
                minLength={10}
                maxLength={1500}
                rows={4}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder={labels.commentPlaceholder}
                className="w-full rounded-xl border border-[#e7dfd1] bg-white px-3.5 py-2.5 text-sm text-[#14181f] focus:border-[#b88a44] focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#14181f] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#232a36] disabled:opacity-60"
            >
              {isSubmitting ? (
                <Loader2 className="h-4 w-4 animate-spin text-[#d9b26f]" />
              ) : (
                <Send className="h-4 w-4 text-[#d9b26f]" />
              )}
              {isSubmitting ? labels.submittingButton : labels.submitButton}
            </button>
          </form>
        </div>
      </div>
    </section>
  );
}

