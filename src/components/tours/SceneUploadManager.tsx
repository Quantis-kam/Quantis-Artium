'use client';

import {
  ArrowLeft,
  CheckCircle2,
  ExternalLink,
  Image as ImageIcon,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { ProcessingStatus, RoomCategory } from '@/db/schema/enums';
import type { Dictionary } from '@/i18n';
import { ALL_ROOM_CATEGORIES } from '@/lib/tours/schemas';
import type { SerializedTourSummary } from './ToursOverviewPanel';

export interface SerializedSceneView {
  id: string;
  establishmentId: string;
  tourId: string;
  title: string;
  roomCategory: RoomCategory;
  sortOrder: number;
  initialYaw: number;
  initialPitch: number;
  initialFov: number;
  widthPx: number | null;
  heightPx: number | null;
  fileSizeBytes: number | null;
  processingStatus: ProcessingStatus;
  hotspotsCount: number;
  fallbackUrl: string | null;
  thumbnailUrl: string | null;
  previewUrl: string | null;
  fullUrl: string | null;
  createdAt: string;
}

interface SceneUploadManagerProps {
  tour: SerializedTourSummary;
  initialScenes: SerializedSceneView[];
  scenesOverride?: SerializedSceneView[];
  embedded?: boolean;
  canWriteTours: boolean;
  labels: Dictionary['workspace']['scenes'];
  tourLabels: Pick<
    Dictionary['workspace']['tours'],
    'statusPublished' | 'statusDraft'
  >;
  onSceneAdded?: (scene: SerializedSceneView) => void;
  onSceneDeleted?: (sceneId: string) => void;
}

function formatBytes(bytes: number | null): string {
  if (!bytes || bytes <= 0) {
    return '—';
  }
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(2)} Mo`;
  }
  return `${Math.round(bytes / 1024)} Ko`;
}

export function SceneUploadManager({
  tour,
  initialScenes,
  scenesOverride,
  embedded = false,
  canWriteTours,
  labels,
  tourLabels,
  onSceneAdded,
  onSceneDeleted,
}: SceneUploadManagerProps) {
  const [internalScenes, setInternalScenes] =
    useState<SerializedSceneView[]>(initialScenes);
  const scenes = scenesOverride ?? internalScenes;
  const [title, setTitle] = useState('');
  const [roomCategory, setRoomCategory] = useState<RoomCategory>('lobby');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewObjectUrl, setPreviewObjectUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!selectedFile) {
      setPreviewObjectUrl(null);
      return;
    }
    const url = URL.createObjectURL(selectedFile);
    setPreviewObjectUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [selectedFile]);

  const statusBadge = (status: ProcessingStatus) => {
    switch (status) {
      case 'ready':
        return {
          text: labels.statusReady,
          cls: 'bg-[#e6f4ef] text-[#176b54]',
        };
      case 'pending':
        return {
          text: labels.statusPending,
          cls: 'bg-[#faf7f2] text-[#8b6429]',
        };
      case 'processing':
        return {
          text: labels.statusProcessing,
          cls: 'bg-blue-50 text-blue-700',
        };
      case 'failed':
        return {
          text: labels.statusFailed,
          cls: 'bg-red-50 text-red-700',
        };
    }
  };

  async function handleUpload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedFile) {
      return;
    }

    setFeedback(null);
    setUploading(true);

    try {
      const formData = new FormData();
      formData.append('title', title);
      formData.append('roomCategory', roomCategory);
      formData.append('file', selectedFile);

      const response = await fetch(
        `/api/establishments/${tour.establishmentId}/tours/${tour.id}/scenes`,
        {
          method: 'POST',
          body: formData,
        }
      );

      const data = (await response.json()) as {
        scene?: SerializedSceneView;
        error?: { message?: string };
      };

      if (!response.ok || !data.scene) {
        setFeedback({
          kind: 'error',
          text: data.error?.message ?? labels.genericError,
        });
        return;
      }

      if (onSceneAdded) {
        onSceneAdded(data.scene);
      } else {
        setInternalScenes((prev) => [...prev, data.scene!]);
      }
      setTitle('');
      setSelectedFile(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
      setFeedback({ kind: 'success', text: labels.uploadSuccess });
    } catch {
      setFeedback({ kind: 'error', text: labels.genericError });
    } finally {
      setUploading(false);
    }
  }

  async function handleDeleteScene(sceneId: string) {
    setFeedback(null);
    setDeletingId(sceneId);

    try {
      const response = await fetch(
        `/api/establishments/${tour.establishmentId}/tours/${tour.id}/scenes/${sceneId}`,
        { method: 'DELETE' }
      );
      const data = (await response.json()) as { error?: { message?: string } };
      if (!response.ok) {
        setFeedback({
          kind: 'error',
          text: data.error?.message ?? labels.genericError,
        });
        return;
      }

      if (onSceneDeleted) {
        onSceneDeleted(sceneId);
      } else {
        setInternalScenes((prev) => prev.filter((s) => s.id !== sceneId));
      }
      setFeedback({ kind: 'success', text: labels.deleteSuccess });
    } catch {
      setFeedback({ kind: 'error', text: labels.genericError });
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="space-y-8">
      {/* En-tête visite */}
      {!embedded ? (
        <section className="rounded-3xl border border-[#e7dfd1] bg-white p-6 shadow-sm sm:p-8">
          <Link
            href="/espace"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#8b6429] hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            {labels.backToWorkspace}
          </Link>

          <div className="mt-4 flex flex-wrap items-start justify-between gap-4">
            <div>
              <h1 className="text-2xl font-semibold tracking-tight text-[#14181f] sm:text-3xl">
                {tour.title}
              </h1>
              {tour.description ? (
                <p className="mt-1.5 text-sm text-[#5a6270]">
                  {tour.description}
                </p>
              ) : null}
            </div>

            <span
              className={`rounded-full px-3 py-1 text-xs font-medium ${
                tour.isPublished
                  ? 'bg-[#e6f4ef] text-[#176b54]'
                  : 'bg-[#faf7f2] text-[#8b6429]'
              }`}
            >
              {tour.isPublished
                ? tourLabels.statusPublished
                : tourLabels.statusDraft}
            </span>
          </div>
        </section>
      ) : null}

      {/* Formulaire d'envoi de panorama */}
      {canWriteTours ? (
        <section className="rounded-3xl border border-[#e7dfd1] bg-white p-6 shadow-sm sm:p-8">
          <div className="flex items-center gap-2">
            <UploadCloud className="h-5 w-5 text-[#b88a44]" />
            <h2 className="text-lg font-semibold text-[#14181f]">
              {labels.uploadTitle}
            </h2>
          </div>
          <p className="mt-1 text-sm text-[#5a6270]">{labels.uploadSubtitle}</p>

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

          <form onSubmit={handleUpload} className="mt-5 space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label
                  htmlFor="scene-title"
                  className="block text-xs font-medium text-[#14181f]"
                >
                  {labels.sceneTitleLabel}
                </label>
                <input
                  id="scene-title"
                  type="text"
                  required
                  minLength={2}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={labels.sceneTitlePlaceholder}
                  className="w-full rounded-xl border border-[#e7dfd1] bg-[#faf7f2]/60 px-3.5 py-2.5 text-sm text-[#14181f] outline-none focus:border-[#b88a44] focus:bg-white"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="scene-category"
                  className="block text-xs font-medium text-[#14181f]"
                >
                  {labels.roomCategoryLabel}
                </label>
                <select
                  id="scene-category"
                  value={roomCategory}
                  onChange={(e) =>
                    setRoomCategory(e.target.value as RoomCategory)
                  }
                  className="w-full rounded-xl border border-[#e7dfd1] bg-[#faf7f2]/60 px-3.5 py-2.5 text-sm text-[#14181f] outline-none focus:border-[#b88a44] focus:bg-white"
                >
                  {ALL_ROOM_CATEGORIES.map((category) => (
                    <option key={category} value={category}>
                      {labels.roomCategories[category]}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-2">
              <span className="block text-xs font-medium text-[#14181f]">
                {labels.fileLabel}
              </span>
              <div className="flex flex-wrap items-center gap-3 rounded-xl border border-dashed border-[#c9bba3] bg-[#faf7f2]/60 px-4 py-3">
                <label
                  htmlFor="scene-file"
                  className="cursor-pointer rounded-lg bg-[#14181f] px-3.5 py-2 text-xs font-medium text-white transition hover:bg-[#232a36]"
                >
                  {labels.chooseFileButton}
                </label>
                <span className="text-sm text-[#5a6270]">
                  {selectedFile
                    ? `${selectedFile.name} (${formatBytes(selectedFile.size)})`
                    : labels.noFileSelected}
                </span>
                <input
                  ref={fileInputRef}
                  id="scene-file"
                  type="file"
                  accept="image/*"
                  onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
                  className="sr-only"
                />
              </div>
              {previewObjectUrl ? (
                <div className="mt-2 overflow-hidden rounded-2xl border border-[#e7dfd1]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={previewObjectUrl}
                    alt={selectedFile?.name ?? labels.fileLabel}
                    className="h-36 w-full object-cover"
                  />
                </div>
              ) : null}
            </div>

            <button
              type="submit"
              disabled={uploading || !selectedFile}
              className="rounded-xl bg-[#14181f] px-5 py-2.5 text-xs font-medium text-white transition hover:bg-[#232a36] disabled:opacity-60"
            >
              {uploading ? labels.uploadingButton : labels.uploadButton}
            </button>
          </form>
        </section>
      ) : null}

      {/* Galerie des scènes */}
      <section className="grid gap-5 md:grid-cols-2">
        {scenes.length === 0 ? (
          <div className="rounded-2xl border border-[#e7dfd1] bg-white p-6 text-sm text-[#5a6270] md:col-span-2">
            {labels.emptyScenes}
          </div>
        ) : (
          scenes.map((scene) => {
            const badge = statusBadge(scene.processingStatus);
            const variants = [
              { label: labels.variantFallback, url: scene.fallbackUrl },
              { label: labels.variantThumb, url: scene.thumbnailUrl },
              { label: labels.variantPreview, url: scene.previewUrl },
              { label: labels.variantFull, url: scene.fullUrl },
            ].filter((v): v is { label: string; url: string } =>
              Boolean(v.url)
            );

            return (
              <article
                key={scene.id}
                className="overflow-hidden rounded-2xl border border-[#e7dfd1] bg-white shadow-sm"
              >
                <div className="relative h-48 w-full bg-[#14181f]/5">
                  {scene.thumbnailUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={scene.thumbnailUrl}
                      alt={scene.title}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-[#5a6270]">
                      <ImageIcon className="h-8 w-8 opacity-40" />
                    </div>
                  )}

                  <span
                    className={`absolute top-3 right-3 rounded-full px-2.5 py-0.5 text-xs font-medium shadow-sm ${badge.cls}`}
                  >
                    {badge.text}
                  </span>
                </div>

                <div className="space-y-3 p-5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="inline-block rounded-full bg-[#faf7f2] px-2.5 py-0.5 text-xs font-medium text-[#8b6429]">
                        {labels.roomCategories[scene.roomCategory]}
                      </span>
                      <h3 className="mt-1.5 text-base font-semibold text-[#14181f]">
                        {scene.title}
                      </h3>
                    </div>

                    {canWriteTours ? (
                      <button
                        type="button"
                        disabled={deletingId === scene.id}
                        onClick={() => handleDeleteScene(scene.id)}
                        className="inline-flex items-center gap-1 rounded-xl border border-red-200 px-2.5 py-1.5 text-xs font-medium text-red-700 transition hover:bg-red-50 disabled:opacity-60"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        {labels.deleteButton}
                      </button>
                    ) : null}
                  </div>

                  <div className="flex flex-wrap gap-4 text-xs text-[#5a6270]">
                    <span>
                      {labels.dimensionsLabel}{' '}
                      <strong className="font-medium text-[#14181f]">
                        {scene.widthPx && scene.heightPx
                          ? `${scene.widthPx}×${scene.heightPx}`
                          : '—'}
                      </strong>
                    </span>
                    <span>
                      {labels.weightLabel}{' '}
                      <strong className="font-medium text-[#14181f]">
                        {formatBytes(scene.fileSizeBytes)}
                      </strong>
                    </span>
                  </div>

                  {variants.length > 0 ? (
                    <div className="border-t border-[#e7dfd1] pt-3">
                      <p className="mb-2 text-xs font-medium text-[#5a6270]">
                        {labels.variantsLabel}
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {variants.map((variant) => (
                          <a
                            key={variant.label}
                            href={variant.url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 rounded-lg border border-[#e7dfd1] bg-[#faf7f2] px-2.5 py-1 text-xs font-medium text-[#14181f] transition hover:border-[#b88a44]"
                          >
                            <CheckCircle2 className="h-3 w-3 text-[#176b54]" />
                            {variant.label}
                            <ExternalLink className="h-2.5 w-2.5 text-[#5a6270]" />
                          </a>
                        ))}
                      </div>
                    </div>
                  ) : null}
                </div>
              </article>
            );
          })
        )}
      </section>

      {!embedded ? (
        <section className="rounded-2xl border border-[#e7dfd1] bg-white p-6">
          <p className="text-sm font-semibold text-[#14181f]">
            {labels.step4PreviewTitle}
          </p>
          <p className="mt-1 text-sm text-[#5a6270]">{labels.step4PreviewBody}</p>
        </section>
      ) : null}
    </div>
  );
}

