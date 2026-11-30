'use client';

import {
  ArrowLeft,
  Box,
  ExternalLink,
  MapPin,
  Plus,
  Trash2,
} from 'lucide-react';
import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import type { Dictionary } from '@/i18n';
import { getPublic3DSpacePath } from '@/lib/qr';
import type { ImmersiveLevel } from '@/lib/spatial/schemas';
import type { SerializedImmersiveSpace } from './Viewer3DCanvas';

interface LinkedTourOption {
  id: string;
  title: string;
}

interface SpatialStudioListClientProps {
  establishmentId: string;
  establishmentSlug: string;
  establishmentName: string;
  canWrite: boolean;
  initialSpaces: SerializedImmersiveSpace[];
  tours: LinkedTourOption[];
  labels: Dictionary['spatialWorkspace'];
  spatialLabels: Dictionary['spatial3d'];
}

function formatBytesKb(bytes: number): string {
  if (bytes <= 0) return '0 Ko';
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} Mo`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} Ko`;
}

export function SpatialStudioListClient({
  establishmentId,
  establishmentSlug,
  establishmentName,
  canWrite,
  initialSpaces,
  tours,
  labels,
  spatialLabels,
}: SpatialStudioListClientProps) {
  const [spaces, setSpaces] =
    useState<SerializedImmersiveSpace[]>(initialSpaces);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [level, setLevel] = useState<ImmersiveLevel>('model_3d');
  const [tourId, setTourId] = useState('');
  const [creating, setCreating] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function handleCreate(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!canWrite) return;
    setErrorMessage(null);
    setCreating(true);
    try {
      const res = await fetch(
        `/api/establishments/${encodeURIComponent(establishmentId)}/spaces-3d`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title,
            description: description.trim() ? description.trim() : null,
            level,
            tourId: tourId || null,
          }),
        }
      );
      const data = (await res.json()) as {
        space?: SerializedImmersiveSpace;
        error?: { message?: string };
      };
      if (!res.ok || !data.space) {
        setErrorMessage(data.error?.message ?? labels.genericError);
        return;
      }
      setSpaces((prev) => [data.space!, ...prev]);
      setTitle('');
      setDescription('');
      setTourId('');
    } catch {
      setErrorMessage(labels.genericError);
    } finally {
      setCreating(false);
    }
  }

  async function handleDelete(spaceId: string) {
    if (!canWrite) return;
    setErrorMessage(null);
    setDeletingId(spaceId);
    try {
      const res = await fetch(
        `/api/establishments/${encodeURIComponent(establishmentId)}/spaces-3d/${encodeURIComponent(spaceId)}`,
        { method: 'DELETE' }
      );
      if (!res.ok) {
        const data = (await res.json()) as { error?: { message?: string } };
        setErrorMessage(data.error?.message ?? labels.genericError);
        return;
      }
      setSpaces((prev) => prev.filter((s) => s.id !== spaceId));
    } catch {
      setErrorMessage(labels.genericError);
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="space-y-8">
      <section className="qa-obsidian-stage rounded-[2rem] p-6 text-white shadow-xl sm:p-8">
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-4">
          <div>
            <Link
              href="/espace"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#dfc084] transition hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              {labels.backToWorkspace}
            </Link>
            <h1 className="font-display mt-2 text-2xl font-bold tracking-tight text-white sm:text-3xl">
              {labels.pageTitle} — {establishmentName}
            </h1>
            <p className="mt-1.5 max-w-2xl text-sm text-[#c4cddb]">
              {labels.pageSubtitle}
            </p>
          </div>
        </div>
      </section>

      {!canWrite ? (
        <div className="rounded-2xl border border-[#e7dfd1] bg-white p-4 text-sm text-[#5a6270]">
          {labels.readOnlyNotice}
        </div>
      ) : null}

      {errorMessage ? (
        <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {errorMessage}
        </div>
      ) : null}

      {canWrite ? (
        <section className="rounded-3xl border border-[#e7dfd1] bg-white p-6 shadow-sm">
          <h2 className="text-base font-semibold text-[#14181f]">
            {labels.createTitle}
          </h2>
          <form onSubmit={handleCreate} className="mt-4 grid gap-4 md:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-[#5a6270]">
                {labels.titleLabel}
              </label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={120}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={labels.titlePlaceholder}
                className="mt-1 w-full rounded-xl border border-[#e7dfd1] bg-[#faf7f2] px-3 py-2 text-sm text-[#14181f]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#5a6270]">
                {labels.levelLabel}
              </label>
              <select
                value={level}
                onChange={(e) => setLevel(e.target.value as ImmersiveLevel)}
                className="mt-1 w-full rounded-xl border border-[#e7dfd1] bg-[#faf7f2] px-3 py-2 text-sm text-[#14181f]"
              >
                <option value="model_3d">{spatialLabels.levelLabels.model_3d}</option>
                <option value="scan_3d">{spatialLabels.levelLabels.scan_3d}</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#5a6270]">
                {labels.tourLabel}
              </label>
              <select
                value={tourId}
                onChange={(e) => setTourId(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[#e7dfd1] bg-[#faf7f2] px-3 py-2 text-sm text-[#14181f]"
              >
                <option value="">{labels.noTourOption}</option>
                {tours.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#5a6270]">
                {labels.descriptionLabel}
              </label>
              <input
                type="text"
                maxLength={500}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={labels.descriptionPlaceholder}
                className="mt-1 w-full rounded-xl border border-[#e7dfd1] bg-[#faf7f2] px-3 py-2 text-sm text-[#14181f]"
              />
            </div>

            <div className="md:col-span-2 flex justify-end">
              <button
                type="submit"
                disabled={creating}
                className="inline-flex items-center gap-2 rounded-xl bg-[#14181f] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#232a36] disabled:opacity-60"
              >
                <Plus className="h-3.5 w-3.5 text-[#d9b26f]" />
                {creating ? labels.creating : labels.createButton}
              </button>
            </div>
          </form>
        </section>
      ) : null}

      <section className="space-y-4">
        <h2 className="text-lg font-semibold text-[#14181f]">
          {labels.listTitle}
        </h2>

        {spaces.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-[#e7dfd1] bg-white p-8 text-center text-sm text-[#5a6270]">
            {labels.emptyList}
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {spaces.map((space) => (
              <article
                key={space.id}
                className="flex flex-col justify-between rounded-3xl border border-[#e7dfd1] bg-white p-6 shadow-sm"
              >
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                        space.isPublished
                          ? 'bg-[#e6f4ef] text-[#176b54]'
                          : 'bg-[#faf7f2] text-[#8b6429]'
                      }`}
                    >
                      {space.isPublished
                        ? labels.publishedBadge
                        : labels.draftBadge}
                    </span>

                    <span className="rounded-full border border-[#e7dfd1] bg-[#faf7f2] px-2.5 py-0.5 text-xs text-[#5a6270]">
                      {spatialLabels.formatLabels[space.fileFormat]}
                    </span>
                  </div>

                  <div>
                    <h3 className="text-lg font-semibold text-[#14181f]">
                      {space.title}
                    </h3>
                    {space.description ? (
                      <p className="mt-1 text-xs leading-relaxed text-[#5a6270]">
                        {space.description}
                      </p>
                    ) : null}
                  </div>

                  <div className="flex flex-wrap gap-2 text-xs text-[#5a6270]">
                    <span className="inline-flex items-center gap-1 rounded-lg bg-[#faf7f2] px-2.5 py-1">
                      <Box className="h-3.5 w-3.5 text-[#8b6429]" />
                      {spatialLabels.levelLabels[space.level]}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-lg bg-[#faf7f2] px-2.5 py-1">
                      <MapPin className="h-3.5 w-3.5 text-[#8b6429]" />
                      {space.pinsCount}{' '}
                      {space.pinsCount <= 1
                        ? labels.pinsCountSingular
                        : labels.pinsCountPlural}
                    </span>
                    {space.hasPrimaryAsset ? (
                      <span className="rounded-lg bg-[#faf7f2] px-2.5 py-1">
                        HD : {formatBytesKb(space.fileSizeBytes)}
                      </span>
                    ) : null}
                    {space.hasMobileAsset ? (
                      <span className="rounded-lg bg-[#f5ebd8] px-2.5 py-1 text-[#8b6429]">
                        Mobile : {formatBytesKb(space.mobileFileSizeBytes)}
                      </span>
                    ) : null}
                  </div>
                </div>

                <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-[#efe8da] pt-4">
                  <Link
                    href={`/espace/3d/${encodeURIComponent(space.id)}`}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#14181f] px-3.5 py-2 text-xs font-medium text-white transition hover:bg-[#232a36]"
                  >
                    {labels.openEditorButton}
                  </Link>

                  <div className="flex flex-wrap items-center gap-2">
                    {space.isPublished ? (
                      <Link
                        href={getPublic3DSpacePath(establishmentSlug, space.slug)}
                        target="_blank"
                        className="inline-flex items-center gap-1 rounded-xl border border-[#e7dfd1] px-3 py-2 text-xs font-medium text-[#14181f] hover:border-[#b88a44]"
                      >
                        <ExternalLink className="h-3.5 w-3.5 text-[#8b6429]" />
                        {labels.openPublicViewButton}
                      </Link>
                    ) : null}

                    {canWrite ? (
                      <button
                        type="button"
                        disabled={deletingId === space.id}
                        onClick={() => void handleDelete(space.id)}
                        className="inline-flex items-center gap-1 rounded-xl border border-red-200 px-3 py-2 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        {deletingId === space.id
                          ? labels.deleting
                          : labels.deleteButton}
                      </button>
                    ) : null}
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

