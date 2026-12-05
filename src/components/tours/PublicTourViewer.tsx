'use client';

import '@photo-sphere-viewer/core/index.css';
import '@photo-sphere-viewer/markers-plugin/index.css';

import type { Viewer } from '@photo-sphere-viewer/core';
import type { MarkerConfig, MarkersPlugin } from '@photo-sphere-viewer/markers-plugin';
import {
  Camera,
  Check,
  Compass,
  Download,
  Info,
  MapPin,
  QrCode,
  Share2,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { EstablishmentType, HotspotKind } from '@/db/schema/enums';
import type { Dictionary } from '@/i18n';
import {
  applyMobileWebGlOptimizations,
  fetchPanoramaBlob,
  getFallbackPanoramaUrls,
  getHdUpgradeUrl,
  getInitialPanoramaUrl,
  isMobileViewport,
  isPortraitMobileViewport,
  prefetchPanoramaUrl,
  sleepAbortable,
} from '@/lib/media/progressive-panorama';
import type { SerializedSceneView } from './SceneUploadManager';
import type { SerializedHotspotView } from './TourEditor360';
import type { SerializedTourSummary } from './ToursOverviewPanel';

export interface PublicEstablishmentDisplay {
  id: string;
  slug: string;
  name: string;
  type: EstablishmentType;
  city: string;
  country: string;
  address: string | null;
  phone: string | null;
  description: string | null;
}

interface PublicTourViewerProps {
  establishment: PublicEstablishmentDisplay;
  tour: SerializedTourSummary;
  scenes: SerializedSceneView[];
  hotspots: SerializedHotspotView[];
  labels: Dictionary['publicTour'];
  typeLabel: string;
  embedded?: boolean;
  theme?: 'light' | 'dark';
  scrollFriendly?: boolean;
  autoRotate?: boolean;
  hintText?: string;
  fullscreenHref?: string;
  fullscreenLabel?: string;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildPublicPinElement(
  kind: HotspotKind,
  label: string
): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = `qa-hotspot-pin qa-hotspot-pin--${kind}`;
  btn.setAttribute('aria-label', label);

  const iconSpan = document.createElement('span');
  iconSpan.textContent =
    kind === 'navigation'
      ? '↗'
      : kind === 'info'
        ? 'i'
        : kind === 'menu_item'
          ? '•'
          : '★';

  const textSpan = document.createElement('span');
  textSpan.textContent = label;

  btn.appendChild(iconSpan);
  btn.appendChild(textSpan);
  return btn;
}

export function PublicTourViewer({
  establishment,
  tour,
  scenes,
  hotspots,
  labels,
  typeLabel,
  embedded = false,
  theme = 'light',
  scrollFriendly = false,
  autoRotate = false,
  hintText,
  fullscreenHref,
  fullscreenLabel,
}: PublicTourViewerProps) {
  const isDark = theme === 'dark';
  const [hasInteracted, setHasInteracted] = useState(false);
  const [activeSceneId, setActiveSceneId] = useState<string>(
    () =>
      scenes.find((s) => s.id === tour.initialSceneId)?.id ??
      scenes[0]?.id ??
      ''
  );
  const [activeInfoHotspot, setActiveInfoHotspot] =
    useState<SerializedHotspotView | null>(null);
  const [isLoadingScene, setIsLoadingScene] = useState(false);
  const [copied, setCopied] = useState(false);
  const [showQrModal, setShowQrModal] = useState(false);

  const activeScene = useMemo(
    () => scenes.find((s) => s.id === activeSceneId) ?? scenes[0] ?? null,
    [scenes, activeSceneId]
  );

  const scenesById = useMemo(
    () => new Map(scenes.map((s) => [s.id, s])),
    [scenes]
  );

  const hotspotsBySceneId = useMemo(() => {
    const map = new Map<string, SerializedHotspotView[]>();
    for (const h of hotspots) {
      const list = map.get(h.sceneId);
      if (list) {
        list.push(h);
      } else {
        map.set(h.sceneId, [h]);
      }
    }
    return map;
  }, [hotspots]);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const viewerRef = useRef<Viewer | null>(null);
  const markersPluginRef = useRef<MarkersPlugin | null>(null);
  const loadedSceneIdRef = useRef<string | null>(null);
  const loadSeqRef = useRef(0);
  const hdAbortRef = useRef<AbortController | null>(null);
  const lastMarkerActivationRef = useRef<{ id: string; at: number } | null>(null);

  const activeSceneRef = useRef(activeScene);
  activeSceneRef.current = activeScene;
  const scenesRef = useRef(scenes);
  scenesRef.current = scenes;
  const scenesByIdRef = useRef(scenesById);
  scenesByIdRef.current = scenesById;
  const hotspotsBySceneIdRef = useRef(hotspotsBySceneId);
  hotspotsBySceneIdRef.current = hotspotsBySceneId;

  const handlersRef = useRef({
    activate: (hotspot: SerializedHotspotView) => {
      const now = Date.now();
      const prev = lastMarkerActivationRef.current;
      if (prev && prev.id === hotspot.id && now - prev.at < 400) {
        return;
      }
      lastMarkerActivationRef.current = { id: hotspot.id, at: now };
      setHasInteracted(true);
      if (hotspot.kind === 'navigation' && hotspot.targetSceneId) {
        const target = scenesByIdRef.current.get(hotspot.targetSceneId);
        prefetchPanoramaUrl(target?.previewUrl ?? target?.fullUrl);
        setActiveInfoHotspot(null);
        setActiveSceneId(hotspot.targetSceneId);
      } else {
        setActiveInfoHotspot(hotspot);
      }
    },
  });

  function buildMarkerConfig(h: SerializedHotspotView): MarkerConfig {
    const element = buildPublicPinElement(h.kind, h.label);
    let touchStart: { x: number; y: number } | null = null;
    element.addEventListener(
      'touchstart',
      (event) => {
        const t = event.touches[0];
        touchStart = t ? { x: t.clientX, y: t.clientY } : null;
      },
      { passive: true }
    );
    element.addEventListener('touchend', (event) => {
      if (!touchStart) {
        return;
      }
      const t = event.changedTouches[0];
      const moved = t
        ? Math.hypot(t.clientX - touchStart.x, t.clientY - touchStart.y)
        : 999;
      touchStart = null;
      if (moved <= 20) {
        handlersRef.current.activate(h);
      }
    });
    element.addEventListener('click', (event) => {
      event.stopPropagation();
      handlersRef.current.activate(h);
    });

    return {
      id: h.id,
      position: { yaw: h.yaw, pitch: h.pitch },
      element,
      tooltip: { content: escapeHtml(h.label), position: 'top center' },
    };
  }

  async function loadPanoramaProgressive(
    viewer: Viewer,
    scene: SerializedSceneView,
    withTransition: boolean
  ): Promise<void> {
    hdAbortRef.current?.abort();
    const seq = ++loadSeqRef.current;
    loadedSceneIdRef.current = scene.id;

    const initialUrl = getInitialPanoramaUrl(scene);
    if (!initialUrl) {
      return;
    }
    const candidates = [initialUrl, ...getFallbackPanoramaUrls(scene, initialUrl)];
    const zoom = isPortraitMobileViewport() ? 45 : 35;
    const transitionSpeed = isMobileViewport() ? 240 : 500;

    setIsLoadingScene(true);

    let loadedUrl: string | null = null;
    for (const candidateUrl of candidates) {
      if (loadSeqRef.current !== seq) {
        return;
      }
      try {
        viewer.hideError();
        const ok = await viewer.setPanorama(candidateUrl, {
          position: { yaw: scene.initialYaw, pitch: scene.initialPitch },
          zoom,
          transition: withTransition
            ? { speed: transitionSpeed, rotation: false, effect: 'fade' }
            : false,
          showLoader: false,
        });
        if (loadSeqRef.current !== seq) {
          return;
        }
        if (ok === false) {
          return;
        }
        viewer.hideError();
        loadedUrl = candidateUrl;
        break;
      } catch {
        // Essai automatique sur la résolution inférieure
      }
    }

    if (loadSeqRef.current !== seq) {
      return;
    }
    setIsLoadingScene(false);

    const sceneHotspots = hotspotsBySceneIdRef.current.get(scene.id) ?? [];
    markersPluginRef.current?.setMarkers(sceneHotspots.map(buildMarkerConfig));

    // Préchargement discret des pièces voisines pour des transitions instantanées
    const controller = new AbortController();
    hdAbortRef.current = controller;

    const neighborIds = new Set<string>();
    for (const h of sceneHotspots) {
      if (h.kind === 'navigation' && h.targetSceneId && h.targetSceneId !== scene.id) {
        neighborIds.add(h.targetSceneId);
      }
    }
    const list = scenesRef.current;
    const currentIdx = list.findIndex((s) => s.id === scene.id);
    if (currentIdx >= 0 && list.length > 1) {
      const nextScene = list[(currentIdx + 1) % list.length];
      if (nextScene && nextScene.id !== scene.id) {
        neighborIds.add(nextScene.id);
      }
    }

    const hdUrl = loadedUrl ? getHdUpgradeUrl(scene, loadedUrl) : null;

    // Laisser la scène initiale se stabiliser avant de solliciter la bande passante mobile
    const waited = await sleepAbortable(350, controller.signal);
    if (!waited || loadSeqRef.current !== seq) {
      return;
    }

    let prefetchedCount = 0;
    for (const neighborId of neighborIds) {
      if (prefetchedCount >= 2) {
        break;
      }
      const neighbor = scenesByIdRef.current.get(neighborId);
      const preview = neighbor?.previewUrl ?? neighbor?.fallbackUrl;
      if (preview) {
        prefetchPanoramaUrl(preview, controller.signal);
        prefetchedCount += 1;
      }
    }

    if (!hdUrl) {
      return;
    }

    const waitedHd = await sleepAbortable(550, controller.signal);
    if (!waitedHd || loadSeqRef.current !== seq) {
      return;
    }

    const prepared = await fetchPanoramaBlob(hdUrl, controller.signal);
    if (!prepared) {
      return;
    }
    try {
      if (controller.signal.aborted || loadSeqRef.current !== seq) {
        return;
      }
      // Sans `position` ni `zoom` : PSV remplace la texture sur place sans interrompre le glisser tactile
      await viewer.setPanorama(prepared.url, {
        transition: false,
        showLoader: false,
      });
    } catch {
      // Conserver silencieusement l'aperçu 2K déjà affiché
    } finally {
      prepared.revoke();
    }
  }

  useEffect(() => {
    if (!containerRef.current || !activeScene || viewerRef.current) {
      return;
    }

    let cancelled = false;
    let instance: Viewer | null = null;
    const initialScene = activeScene;

    async function boot() {
      const [
        { Viewer: PsvViewer, EquirectangularAdapter },
        { MarkersPlugin: PsvMarkersPlugin },
        autorotateMod,
      ] = await Promise.all([
        import('@photo-sphere-viewer/core'),
        import('@photo-sphere-viewer/markers-plugin'),
        autoRotate
          ? import('@photo-sphere-viewer/autorotate-plugin')
          : Promise.resolve(null),
      ]);

      if (cancelled || !containerRef.current) {
        return;
      }

      const plugins: Array<[unknown, Record<string, unknown>]> = [
        [PsvMarkersPlugin, {}],
      ];
      if (autorotateMod) {
        plugins.push([
          autorotateMod.AutorotatePlugin,
          {
            autostartDelay: 1200,
            autostartOnIdle: true,
            autorotateSpeed: '0.5rpm',
            autorotatePitch: 0,
          },
        ]);
      }

      const targetScene = activeSceneRef.current ?? initialScene;

      instance = new PsvViewer({
        container: containerRef.current,
        adapter: [EquirectangularAdapter, { useXmpData: false }],
        defaultYaw: targetScene.initialYaw,
        defaultPitch: targetScene.initialPitch,
        defaultZoomLvl: isPortraitMobileViewport() ? 45 : 35,
        mousewheelCtrlKey: scrollFriendly,
        navbar: ['zoom', 'move', 'fullscreen'],
        lang: {
          ctrlZoom: labels.ctrlZoomHint,
          twoFingers: labels.twoFingersHint,
          loading: labels.loadingText,
          fullscreen: labels.fullscreenButton,
          loadError: labels.loadError,
        },
        plugins: plugins as never,
      });

      applyMobileWebGlOptimizations(instance);

      const markersPlugin =
        instance.getPlugin<MarkersPlugin>(PsvMarkersPlugin);

      markersPlugin.addEventListener('select-marker', (event) => {
        const currentId = loadedSceneIdRef.current;
        const currentHotspots = currentId
          ? (hotspotsBySceneIdRef.current.get(currentId) ?? [])
          : [];
        const matched = currentHotspots.find(
          (h) => h.id === event.marker.id
        );
        if (matched) {
          handlersRef.current.activate(matched);
        }
      });

      viewerRef.current = instance;
      markersPluginRef.current = markersPlugin;

      await loadPanoramaProgressive(instance, targetScene, false);
    }

    void boot();

    return () => {
      cancelled = true;
      hdAbortRef.current?.abort();
      hdAbortRef.current = null;
      if (instance) {
        instance.destroy();
      }
      viewerRef.current = null;
      markersPluginRef.current = null;
      loadedSceneIdRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scenes.length > 0]);

  useEffect(() => {
    const viewer = viewerRef.current;
    if (!viewer || !activeScene) {
      return;
    }
    if (loadedSceneIdRef.current === activeScene.id) {
      return;
    }

    loadedSceneIdRef.current = activeScene.id;
    markersPluginRef.current?.clearMarkers();
    void loadPanoramaProgressive(viewer, activeScene, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeScene]);

  async function handleCopyShareLink() {
    if (typeof window === 'undefined' || !navigator.clipboard) {
      return;
    }
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignorer si le presse-papier est bloqué
    }
  }

  const qrApiUrl = `/api/public/tours/${encodeURIComponent(tour.qrCodeSlug)}/qr`;

  const viewerStage = (
    <>
      {!activeScene ? (
        <section
          className={`rounded-3xl border p-8 text-center text-sm ${
            isDark
              ? 'border-white/10 bg-white/[0.04] text-[#adb6c5]'
              : 'border-[#e7dfd1] bg-white text-[#5a6270]'
          }`}
        >
          {labels.emptyScenes}
        </section>
      ) : (
        <>
          {/* Visionneuse immersive */}
          <div
            ref={stageRef}
            onPointerDown={() => setHasInteracted(true)}
            className={`relative overflow-hidden rounded-3xl border ${
              isDark
                ? 'border-[#dfc084]/30 bg-[#0b0e14] shadow-2xl'
                : 'border-[#e7dfd1] bg-[#14181f] shadow-md'
            }`}
          >
            {activeScene.fallbackUrl ? (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 scale-105 bg-cover bg-center opacity-40 blur-md"
                style={{ backgroundImage: `url(${activeScene.fallbackUrl})` }}
              />
            ) : null}

            <div className="pointer-events-none absolute top-4 left-4 z-20 flex items-center gap-2 rounded-full border border-white/15 bg-[#0b0e14]/85 px-3.5 py-1.5 text-xs font-medium text-white sm:backdrop-blur-md">
              {isLoadingScene ? (
                <span className="h-2 w-2 animate-pulse rounded-full bg-[#dfc084]" />
              ) : null}
              <span>{activeScene.title}</span>
            </div>

            {hintText && !hasInteracted ? (
              <div className="pointer-events-none absolute top-4 right-4 z-20 hidden items-center gap-1.5 rounded-full border border-[#dfc084]/35 bg-[#0b0e14]/80 px-3.5 py-1.5 text-xs font-medium text-[#ead098] backdrop-blur-md sm:inline-flex">
                <Compass className="h-3.5 w-3.5 text-[#dfc084]" />
                <span>{hintText}</span>
              </div>
            ) : null}

            <div
              ref={containerRef}
              className="relative z-10 h-[440px] w-full sm:h-[560px]"
            />

            {activeInfoHotspot ? (
              <div className="absolute bottom-14 left-4 z-20 max-w-xs rounded-2xl border border-[#e7dfd1] bg-white/95 p-4 shadow-lg backdrop-blur-sm">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[#176b54]">
                    <Info className="h-4 w-4" />
                    <span>{activeInfoHotspot.label}</span>
                  </div>
                  <button
                    type="button"
                    aria-label={labels.infoClose}
                    onClick={() => setActiveInfoHotspot(null)}
                    className="rounded-lg p-1 text-[#5a6270] hover:bg-[#faf7f2]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
                {activeInfoHotspot.description ? (
                  <p className="mt-1.5 text-xs leading-relaxed text-[#5a6270]">
                    {activeInfoHotspot.description}
                  </p>
                ) : null}
              </div>
            ) : null}
          </div>

          {/* Sélecteur des espaces */}
          <section
            className={`rounded-3xl border p-5 ${
              isDark
                ? 'border-white/10 bg-white/[0.04] backdrop-blur-md'
                : 'border-[#e7dfd1] bg-white shadow-sm'
            }`}
          >
            <h2
              className={`mb-3 text-sm font-semibold ${
                isDark ? 'text-white' : 'text-[#14181f]'
              }`}
            >
              {labels.roomsTitle}
            </h2>
            <div className="grid grid-cols-2 gap-2.5 sm:flex sm:gap-3 sm:overflow-x-auto sm:pb-1">
              {scenes.map((scene) => {
                const isCurrent = scene.id === activeScene.id;
                return (
                  <button
                    key={scene.id}
                    type="button"
                    onClick={() => {
                      setHasInteracted(true);
                      setActiveInfoHotspot(null);
                      prefetchPanoramaUrl(scene.previewUrl ?? scene.fullUrl);
                      setActiveSceneId(scene.id);
                      const rect = stageRef.current?.getBoundingClientRect();
                      if (rect && rect.top < 64) {
                        stageRef.current?.scrollIntoView({
                          behavior: 'smooth',
                          block: 'center',
                        });
                      }
                    }}
                    className={`flex w-full touch-manipulation flex-col overflow-hidden rounded-2xl border text-left transition sm:w-44 sm:shrink-0 ${
                      isDark
                        ? isCurrent
                          ? 'border-[#dfc084] bg-white/10 ring-2 ring-[#dfc084]/50'
                          : 'border-white/12 bg-[#0b0e14]/70 hover:border-[#dfc084]/60'
                        : isCurrent
                          ? 'border-[#14181f] ring-2 ring-[#b88a44]/60'
                          : 'border-[#e7dfd1] hover:border-[#b88a44]'
                    }`}
                  >
                    <div
                      className={`h-16 w-full sm:h-20 ${
                        isDark ? 'bg-[#0b0e14]' : 'bg-[#14181f]/10'
                      }`}
                    >
                      {scene.thumbnailUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={scene.thumbnailUrl}
                          alt={scene.title}
                          loading="lazy"
                          decoding="async"
                          className="h-full w-full object-cover"
                        />
                      ) : null}
                    </div>
                    <div className="p-2 sm:p-2.5">
                      <p
                        className={`truncate text-xs font-semibold ${
                          isDark ? 'text-white' : 'text-[#14181f]'
                        }`}
                      >
                        {scene.title}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        </>
      )}
    </>
  );

  const qrModal = showQrModal ? (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={labels.qrModalTitle}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
    >
      <div className="w-full max-w-sm rounded-3xl border border-[#e7dfd1] bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between gap-2">
          <h2 className="text-lg font-semibold text-[#14181f]">
            {labels.qrModalTitle}
          </h2>
          <button
            type="button"
            aria-label={labels.qrClose}
            onClick={() => setShowQrModal(false)}
            className="rounded-lg p-1 text-[#5a6270] hover:bg-[#faf7f2]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-1.5 text-xs leading-relaxed text-[#5a6270]">
          {labels.qrModalSubtitle}
        </p>

        <div className="mt-5 flex justify-center rounded-2xl border border-[#e7dfd1] bg-[#faf7f2] p-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={`${qrApiUrl}?format=svg`}
            alt={labels.qrModalTitle}
            className="h-52 w-52 rounded-xl bg-white p-2"
          />
        </div>

        <div className="mt-5 grid grid-cols-2 gap-2.5">
          <a
            href={`${qrApiUrl}?format=png&download=1`}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#14181f] px-3 py-2.5 text-xs font-medium text-white transition hover:bg-[#232a36]"
          >
            <Download className="h-3.5 w-3.5 text-[#d9b26f]" />
            {labels.qrDownloadPng}
          </a>
          <a
            href={`${qrApiUrl}?format=svg&download=1`}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#e7dfd1] bg-white px-3 py-2.5 text-xs font-medium text-[#14181f] transition hover:bg-[#faf7f2]"
          >
            <Download className="h-3.5 w-3.5 text-[#b88a44]" />
            {labels.qrDownloadSvg}
          </a>
        </div>
      </div>
    </div>
  ) : null;

  if (embedded) {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p
            className={`text-sm font-semibold ${
              isDark ? 'text-white' : 'text-[#14181f]'
            }`}
          >
            {tour.title}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            {fullscreenHref && fullscreenLabel ? (
              <Link
                href={fullscreenHref}
                className={
                  isDark
                    ? 'qa-gold-btn inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold'
                    : 'inline-flex items-center gap-1.5 rounded-xl border border-[#e7dfd1] bg-white px-3 py-1.5 text-xs font-medium text-[#14181f] transition hover:border-[#b88a44] hover:bg-[#faf7f2]'
                }
              >
                <Compass
                  className={`h-3.5 w-3.5 ${isDark ? 'text-[#0b0e14]' : 'text-[#b88a44]'}`}
                />
                {fullscreenLabel}
              </Link>
            ) : null}

            <button
              type="button"
              onClick={handleCopyShareLink}
              className={
                isDark
                  ? 'inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/8 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-white/15'
                  : 'inline-flex items-center gap-1.5 rounded-xl border border-[#e7dfd1] bg-white px-3 py-1.5 text-xs font-medium text-[#14181f] transition hover:bg-[#faf7f2]'
              }
            >
              {copied ? (
                <Check
                  className={`h-3.5 w-3.5 ${isDark ? 'text-emerald-300' : 'text-[#176b54]'}`}
                />
              ) : (
                <Share2
                  className={`h-3.5 w-3.5 ${isDark ? 'text-[#dfc084]' : 'text-[#b88a44]'}`}
                />
              )}
              {copied ? labels.linkCopied : labels.shareButton}
            </button>

            <button
              type="button"
              onClick={() => setShowQrModal(true)}
              className={
                isDark
                  ? 'inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/8 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-white/15'
                  : 'inline-flex items-center gap-1.5 rounded-xl bg-[#14181f] px-3 py-1.5 text-xs font-medium text-white transition hover:bg-[#232a36]'
              }
            >
              <QrCode
                className={`h-3.5 w-3.5 ${isDark ? 'text-[#dfc084]' : 'text-[#d9b26f]'}`}
              />
              {labels.qrButton}
            </button>
          </div>
        </div>

        {viewerStage}
        {qrModal}
      </div>
    );
  }

  return (
    <div className="qa-obsidian-stage min-h-screen text-white">
      {/* Barre supérieure Galerie 360° */}
      <header className="sticky top-0 z-40 border-b border-[#dfc084]/20 bg-[#0b0e14]/88 backdrop-blur-xl">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-200 ring-1 ring-emerald-400/30">
                <Compass className="h-3 w-3" />
                {labels.badge}
              </span>
              <span className="rounded-full border border-[#dfc084]/30 bg-[#dfc084]/15 px-2.5 py-0.5 text-[11px] font-medium text-[#ead098]">
                {typeLabel}
              </span>
            </div>

            <h1 className="font-display mt-1.5 truncate text-2xl font-bold tracking-tight text-white sm:text-3xl">
              <Link
                href={`/etablissements/${encodeURIComponent(establishment.slug)}`}
                className="transition hover:text-[#dfc084]"
              >
                {establishment.name}
              </Link>{' '}
              — {tour.title}
            </h1>
            <p className="mt-0.5 flex items-center gap-1 text-xs text-[#adb6c5]">
              <MapPin className="h-3.5 w-3.5 text-[#dfc084]" />
              {establishment.city}, {establishment.country}
              {establishment.address ? ` · ${establishment.address}` : ''}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopyShareLink}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/8 px-3.5 py-2 text-xs font-medium text-white transition hover:bg-white/15"
            >
              {copied ? (
                <Check className="h-3.5 w-3.5 text-emerald-300" />
              ) : (
                <Share2 className="h-3.5 w-3.5 text-[#dfc084]" />
              )}
              {copied ? labels.linkCopied : labels.shareButton}
            </button>

            <button
              type="button"
              onClick={() => setShowQrModal(true)}
              className="qa-gold-btn inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold"
            >
              <QrCode className="h-3.5 w-3.5" />
              {labels.qrButton}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-6 py-8">
        {viewerStage}

        {/* Appel à l'action capture */}
        <section className="qa-glass-dark flex flex-wrap items-center justify-between gap-4 rounded-3xl p-6">
          <div>
            <p className="text-sm font-semibold text-white">
              {labels.ctaPrompt}
            </p>
            <p className="text-xs text-[#adb6c5]">{labels.poweredBy}</p>
          </div>

          <Link
            href="/demande-capture"
            className="qa-gold-btn inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold"
          >
            <Camera className="h-3.5 w-3.5" />
            {labels.ctaButton}
          </Link>
        </section>
      </main>

      {qrModal}
    </div>
  );
}

