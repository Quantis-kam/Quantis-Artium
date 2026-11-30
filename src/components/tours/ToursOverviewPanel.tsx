'use client';

import {
  ArrowRight,
  Compass,
  ExternalLink,
  FolderPlus,
  ImageIcon,
  QrCode,
} from 'lucide-react';
import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import type { TourLevel } from '@/db/schema/enums';
import type { Dictionary } from '@/i18n';

export interface SerializedTourSummary {
  id: string;
  establishmentId: string;
  slug: string;
  title: string;
  description: string | null;
  level: TourLevel;
  isPublished: boolean;
  qrCodeSlug: string;
  initialSceneId: string | null;
  scenesCount: number;
  coverThumbnailUrl: string | null;
  createdAt: string;
}

interface ToursOverviewPanelProps {
  establishmentId: string;
  canWriteTours: boolean;
  initialTours: SerializedTourSummary[];
  labels: Dictionary['workspace']['tours'];
}

export function ToursOverviewPanel({
  establishmentId,
  canWriteTours,
  initialTours,
  labels,
}: ToursOverviewPanelProps) {
  const [tours, setTours] = useState<SerializedTourSummary[]>(initialTours);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);

  async function handleCreateTour(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback(null);
    setSubmitting(true);

    try {
      const response = await fetch(
        `/api/establishments/${establishmentId}/tours`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title,
            description: description.trim().length > 0 ? description : undefined,
          }),
        }
      );

      const data = (await response.json()) as {
        tour?: SerializedTourSummary;
        error?: { message?: string };
      };

      if (!response.ok || !data.tour) {
        setFeedback({
          kind: 'error',
          text: data.error?.message ?? labels.genericError,
        });
        return;
      }

      setTours((prev) => [data.tour!, ...prev]);
      setTitle('');
      setDescription('');
      setFeedback({ kind: 'success', text: labels.createdSuccess });
    } catch {
      setFeedback({ kind: 'error', text: labels.genericError });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="rounded-3xl border border-[#e7dfd1] bg-white p-6 shadow-sm sm:p-8">
      <div>
        <h2 className="text-xl font-semibold tracking-tight text-[#14181f]">
          {labels.title}
        </h2>
        <p className="mt-1 text-sm text-[#5a6270]">{labels.subtitle}</p>
      </div>

      {feedback ? (
        <div
          role={feedback.kind === 'error' ? 'alert' : 'status'}
          className={`mt-4 rounded-xl border px-4 py-3 text-sm ${
            feedback.kind === 'error'
              ? 'border-red-200 bg-red-50 text-red-700'
              : 'border-emerald-200 bg-[#e6f4ef] text-[#176b54]'
          }`}
        >
          {feedback.text}
        </div>
      ) : null}

      <div className="mt-6 grid gap-4 md:grid-cols-2">
        {tours.length === 0 ? (
          <p className="text-sm text-[#5a6270]">{labels.emptyTours}</p>
        ) : (
          tours.map((tour) => (
            <article
              key={tour.id}
              className="flex flex-col justify-between overflow-hidden rounded-2xl border border-[#e7dfd1] bg-[#faf7f2]/50"
            >
              <div className="relative h-40 w-full bg-[#14181f]/5">
                {tour.coverThumbnailUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={tour.coverThumbnailUrl}
                    alt={tour.title}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-[#5a6270]">
                    <ImageIcon className="h-8 w-8 opacity-40" />
                  </div>
                )}
                <span
                  className={`absolute top-3 right-3 rounded-full px-2.5 py-0.5 text-xs font-medium shadow-sm ${
                    tour.isPublished
                      ? 'bg-[#e6f4ef] text-[#176b54]'
                      : 'bg-white text-[#8b6429]'
                  }`}
                >
                  {tour.isPublished ? labels.statusPublished : labels.statusDraft}
                </span>
              </div>

              <div className="flex flex-1 flex-col justify-between p-4">
                <div>
                  <h3 className="text-base font-semibold text-[#14181f]">
                    {tour.title}
                  </h3>
                  {tour.description ? (
                    <p className="mt-1 line-clamp-2 text-xs text-[#5a6270]">
                      {tour.description}
                    </p>
                  ) : null}
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#e7dfd1] pt-3">
                  <div className="flex items-center gap-3 text-xs text-[#5a6270]">
                    <span className="inline-flex items-center gap-1">
                      <Compass className="h-3.5 w-3.5 text-[#b88a44]" />
                      {tour.scenesCount} {labels.scenesCountUnit}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <QrCode className="h-3.5 w-3.5" />
                      {tour.qrCodeSlug}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {tour.isPublished ? (
                      <Link
                        href={`/visite/${encodeURIComponent(tour.qrCodeSlug)}`}
                        target="_blank"
                        className="inline-flex items-center gap-1 rounded-xl border border-[#e7dfd1] bg-white px-3 py-1.5 text-xs font-medium text-[#176b54] transition hover:bg-[#e6f4ef]"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        {labels.openPublicLink}
                      </Link>
                    ) : null}

                    <Link
                      href={`/espace/visites/${tour.id}`}
                      className="inline-flex items-center gap-1 rounded-xl bg-[#14181f] px-3 py-1.5 text-xs font-medium text-white transition hover:bg-[#232a36]"
                    >
                      {labels.manageScenesLink}
                      <ArrowRight className="h-3.5 w-3.5 text-[#d9b26f]" />
                    </Link>
                  </div>
                </div>
              </div>
            </article>
          ))
        )}
      </div>

      {canWriteTours ? (
        <form
          onSubmit={handleCreateTour}
          className="mt-8 space-y-4 rounded-2xl border border-[#e7dfd1] bg-[#faf7f2]/60 p-5"
        >
          <div className="flex items-center gap-2 text-sm font-semibold text-[#14181f]">
            <FolderPlus className="h-4 w-4 text-[#b88a44]" />
            <h3>{labels.createTitle}</h3>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <label
                htmlFor="tour-title"
                className="block text-xs font-medium text-[#14181f]"
              >
                {labels.tourTitleLabel}
              </label>
              <input
                id="tour-title"
                type="text"
                required
                minLength={2}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={labels.tourTitlePlaceholder}
                className="w-full rounded-xl border border-[#e7dfd1] bg-white px-3 py-2 text-sm text-[#14181f] outline-none focus:border-[#b88a44]"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="tour-description"
                className="block text-xs font-medium text-[#14181f]"
              >
                {labels.tourDescriptionLabel}
              </label>
              <input
                id="tour-description"
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={labels.tourDescriptionPlaceholder}
                className="w-full rounded-xl border border-[#e7dfd1] bg-white px-3 py-2 text-sm text-[#14181f] outline-none focus:border-[#b88a44]"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="rounded-xl bg-[#14181f] px-4 py-2.5 text-xs font-medium text-white transition hover:bg-[#232a36] disabled:opacity-60"
          >
            {submitting ? labels.creatingButton : labels.createButton}
          </button>
        </form>
      ) : null}
    </section>
  );
}

