'use client';

import {
  ArrowLeft,
  Check,
  Compass,
  Copy,
  Download,
  ExternalLink,
  Globe,
  Images,
  QrCode,
} from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import type { Dictionary } from '@/i18n';
import {
  SceneUploadManager,
  type SerializedSceneView,
} from './SceneUploadManager';
import {
  TourEditor360,
  type SerializedHotspotView,
} from './TourEditor360';
import type { SerializedTourSummary } from './ToursOverviewPanel';

interface TourWorkspaceShellProps {
  initialTour: SerializedTourSummary;
  initialScenes: SerializedSceneView[];
  initialHotspots: SerializedHotspotView[];
  canWriteTours: boolean;
  canPublishTours: boolean;
  scenesLabels: Dictionary['workspace']['scenes'];
  tourLabels: Dictionary['workspace']['tours'];
  editorLabels: Dictionary['workspace']['editor'];
}

export function TourWorkspaceShell({
  initialTour,
  initialScenes,
  initialHotspots,
  canWriteTours,
  canPublishTours,
  scenesLabels,
  tourLabels,
  editorLabels,
}: TourWorkspaceShellProps) {
  const [tour, setTour] = useState<SerializedTourSummary>(initialTour);
  const [scenes, setScenes] = useState<SerializedSceneView[]>(initialScenes);
  const [hotspots, setHotspots] =
    useState<SerializedHotspotView[]>(initialHotspots);

  const hasReadyScene = scenes.some((s) => s.processingStatus === 'ready');
  const [activeTab, setActiveTab] = useState<'editor' | 'scenes'>(
    hasReadyScene ? 'editor' : 'scenes'
  );
  const [publishing, setPublishing] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [publishFeedback, setPublishFeedback] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);

  const publicPath = `/visite/${encodeURIComponent(tour.qrCodeSlug)}`;
  const qrDownloadUrl = `/api/public/tours/${encodeURIComponent(tour.qrCodeSlug)}/qr?format=png&download=1`;

  async function handleCopyPublicLink() {
    if (typeof window === 'undefined' || !navigator.clipboard) {
      return;
    }
    try {
      await navigator.clipboard.writeText(`${window.location.origin}${publicPath}`);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // Ignorer si le presse-papier est bloqué
    }
  }

  async function handleTogglePublish() {
    if (!tour.isPublished && !hasReadyScene) {
      setPublishFeedback({
        kind: 'error',
        text: editorLabels.publishRequiresScene,
      });
      return;
    }

    setPublishing(true);
    setPublishFeedback(null);

    try {
      const response = await fetch(
        `/api/establishments/${tour.establishmentId}/tours/${tour.id}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ isPublished: !tour.isPublished }),
        }
      );

      const data = (await response.json()) as {
        tour?: SerializedTourSummary;
        error?: { message?: string };
      };
      if (!response.ok || !data.tour) {
        setPublishFeedback({
          kind: 'error',
          text: data.error?.message ?? editorLabels.genericError,
        });
        return;
      }

      setTour(data.tour);
      setPublishFeedback({
        kind: 'success',
        text: data.tour.isPublished
          ? editorLabels.publishSuccess
          : editorLabels.unpublishSuccess,
      });
    } catch {
      setPublishFeedback({
        kind: 'error',
        text: editorLabels.genericError,
      });
    } finally {
      setPublishing(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* En-tête visite & publication */}
      <section className="qa-obsidian-stage rounded-[2rem] p-6 text-white shadow-xl sm:p-8">
        <div className="relative z-10">
          <Link
            href="/espace"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#dfc084] transition hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            {scenesLabels.backToWorkspace}
          </Link>

          <div className="mt-4 flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
                  {tour.title}
                </h1>
                <span
                  className={`rounded-full px-3 py-1 text-xs font-semibold ${
                    tour.isPublished
                      ? 'border border-emerald-400/30 bg-emerald-500/15 text-emerald-300'
                      : 'border border-[#dfc084]/35 bg-[#dfc084]/15 text-[#ead098]'
                  }`}
                >
                  {tour.isPublished
                    ? tourLabels.statusPublished
                    : tourLabels.statusDraft}
                </span>
              </div>

              {tour.description ? (
                <p className="mt-1.5 text-sm text-[#c4cddb]">
                  {tour.description}
                </p>
              ) : null}

              <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-[#9ca7b8]">
                <span className="inline-flex items-center gap-1">
                  <Compass className="h-3.5 w-3.5 text-[#dfc084]" />
                  {scenes.length} {tourLabels.scenesCountUnit}
                </span>
                <span className="inline-flex items-center gap-1 font-mono">
                  <QrCode className="h-3.5 w-3.5 text-[#dfc084]" />
                  {tour.qrCodeSlug}
                </span>
              </div>
            </div>

            {canPublishTours ? (
              <button
                type="button"
                disabled={publishing}
                onClick={handleTogglePublish}
                className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold transition disabled:opacity-60 ${
                  tour.isPublished
                    ? 'border border-white/15 bg-white/[0.08] text-white hover:border-[#dfc084]/45'
                    : 'qa-gold-btn'
                }`}
              >
                <Globe className="h-3.5 w-3.5" />
                {publishing
                  ? editorLabels.publishingButton
                  : tour.isPublished
                    ? editorLabels.unpublishButton
                    : editorLabels.publishButton}
              </button>
            ) : null}
          </div>

          {publishFeedback ? (
            <div
              role={publishFeedback.kind === 'error' ? 'alert' : 'status'}
              className={`mt-4 rounded-xl border px-4 py-3 text-xs ${
                publishFeedback.kind === 'error'
                  ? 'border-red-400/40 bg-red-500/15 text-red-200'
                  : 'border-emerald-400/35 bg-emerald-500/15 text-emerald-200'
              }`}
            >
              {publishFeedback.text}
            </div>
          ) : null}

          {tour.isPublished ? (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/12 bg-white/[0.06] px-4 py-3">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <Link
                  href={publicPath}
                  target="_blank"
                  className="inline-flex items-center gap-1.5 font-semibold text-emerald-300 hover:underline"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  {tourLabels.openPublicLink} ({publicPath})
                </Link>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopyPublicLink}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.08] px-3 py-1.5 text-xs font-medium text-white transition hover:border-[#dfc084]/45"
                >
                  {copiedLink ? (
                    <Check className="h-3.5 w-3.5 text-emerald-300" />
                  ) : (
                    <Copy className="h-3.5 w-3.5 text-[#dfc084]" />
                  )}
                  {copiedLink ? tourLabels.linkCopied : tourLabels.copyLinkButton}
                </button>

                <a
                  href={qrDownloadUrl}
                  className="qa-gold-btn inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold"
                >
                  <Download className="h-3.5 w-3.5" />
                  {tourLabels.downloadQrButton}
                </a>
              </div>
            </div>
          ) : (
            <p className="mt-4 text-xs text-[#9ca7b8]">
              {tourLabels.publishRequiredForPublic}
            </p>
          )}

          {/* Onglets Éditeur 360° vs Photos & scènes */}
          <div className="mt-6 flex flex-wrap gap-2 border-t border-white/10 pt-4">
            <button
              type="button"
              onClick={() => setActiveTab('editor')}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition ${
                activeTab === 'editor'
                  ? 'bg-[#dfc084] text-[#0c0f16]'
                  : 'border border-white/15 bg-white/[0.06] text-[#c4cddb] hover:text-white'
              }`}
            >
              <Compass className="h-3.5 w-3.5" />
              {editorLabels.tabInteractive}
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('scenes')}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition ${
                activeTab === 'scenes'
                  ? 'bg-[#dfc084] text-[#0c0f16]'
                  : 'border border-white/15 bg-white/[0.06] text-[#c4cddb] hover:text-white'
              }`}
            >
              <Images className="h-3.5 w-3.5" />
              {editorLabels.tabScenes} ({scenes.length})
            </button>
          </div>
        </div>
      </section>

      {activeTab === 'editor' ? (
        <TourEditor360
          tour={tour}
          scenes={scenes}
          hotspots={hotspots}
          canWriteTours={canWriteTours}
          labels={editorLabels}
          onTourUpdated={(updated) => setTour(updated)}
          onSceneUpdated={(updatedScene) =>
            setScenes((prev) =>
              prev.map((s) => (s.id === updatedScene.id ? updatedScene : s))
            )
          }
          onHotspotCreated={(created) =>
            setHotspots((prev) => [...prev, created])
          }
          onHotspotUpdated={(updated) =>
            setHotspots((prev) =>
              prev.map((h) => (h.id === updated.id ? updated : h))
            )
          }
          onHotspotDeleted={(deletedId) =>
            setHotspots((prev) => prev.filter((h) => h.id !== deletedId))
          }
        />
      ) : (
        <SceneUploadManager
          tour={tour}
          initialScenes={scenes}
          scenesOverride={scenes}
          embedded
          canWriteTours={canWriteTours}
          labels={scenesLabels}
          tourLabels={{
            statusPublished: tourLabels.statusPublished,
            statusDraft: tourLabels.statusDraft,
          }}
          onSceneAdded={(added) => {
            setScenes((prev) => [...prev, added]);
            setTour((prev) => ({
              ...prev,
              initialSceneId: prev.initialSceneId ?? added.id,
              scenesCount: prev.scenesCount + 1,
              coverThumbnailUrl: prev.coverThumbnailUrl ?? added.thumbnailUrl,
            }));
          }}
          onSceneDeleted={(deletedId) => {
            setScenes((prev) => prev.filter((s) => s.id !== deletedId));
            setHotspots((prev) =>
              prev.filter(
                (h) => h.sceneId !== deletedId && h.targetSceneId !== deletedId
              )
            );
          }}
        />
      )}
    </div>
  );
}

