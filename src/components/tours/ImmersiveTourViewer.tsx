'use client';

import '@photo-sphere-viewer/core/index.css';
import '@photo-sphere-viewer/markers-plugin/index.css';

import type { Viewer } from '@photo-sphere-viewer/core';
import type { AutorotatePlugin } from '@photo-sphere-viewer/autorotate-plugin';
import type { GyroscopePlugin } from '@photo-sphere-viewer/gyroscope-plugin';
import type { MarkerConfig, MarkersPlugin } from '@photo-sphere-viewer/markers-plugin';
import type { StereoPlugin } from '@photo-sphere-viewer/stereo-plugin';
import {
  CalendarCheck,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Glasses,
  Home,
  Info,
  MapPin,
  Maximize2,
  MessageCircle,
  Pause,
  Phone,
  Play,
  QrCode,
  Share2,
  Smartphone,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { RoomCategory } from '@/db/schema/enums';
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
import type { PublicEstablishmentDisplay } from './PublicTourViewer';
import type { SerializedSceneView } from './SceneUploadManager';
import type { SerializedHotspotView } from './TourEditor360';
import type { SerializedTourSummary } from './ToursOverviewPanel';

interface ImmersiveTourViewerProps {
  establishment: PublicEstablishmentDisplay;
  tour: SerializedTourSummary;
  scenes: SerializedSceneView[];
  hotspots: SerializedHotspotView[];
  labels: Dictionary['publicTour'];
  roomCategoryLabels: Record<RoomCategory, string>;
  typeLabel: string;
  /** Scène d’ouverture demandée (ex. la table réservée par le client). */
  startSceneId?: string | null;
}

type CategoryFilter = RoomCategory | 'all';

const ARROW_SVG =
  '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14"/><path d="m13 6 6 6-6 6"/></svg>';

function initialsOf(name: string): string {
  const words = name
    .replace(/[^\p{L}\p{N}\s'-]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2);
  const letters = (words.length > 0 ? words : [name])
    .slice(0, 2)
    .map((w) => w.charAt(0).toUpperCase());
  return letters.join('');
}

/** Bulle de navigation : miniature de l'espace de destination + flèche + libellé. */
function buildNavigationBubble(
  label: string,
  thumbnailUrl: string | null
): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'qa-bubble';
  btn.setAttribute('aria-label', label);

  const img = document.createElement('span');
  img.className = 'qa-bubble__img';
  if (thumbnailUrl) {
    img.style.backgroundImage = `url("${thumbnailUrl.replace(/"/g, '%22')}")`;
  }

  const arrow = document.createElement('span');
  arrow.className = 'qa-bubble__arrow';
  arrow.innerHTML = ARROW_SVG;

  const text = document.createElement('span');
  text.className = 'qa-bubble__label';
  text.textContent = label;

  btn.append(img, arrow, text);
  return btn;
}

/** Point d'intérêt : pastille pulsante + libellé au survol. */
function buildInfoDot(kind: string, label: string): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = `qa-dot qa-dot--${kind}`;
  btn.setAttribute('aria-label', label);

  const core = document.createElement('span');
  core.className = 'qa-dot__core';
  core.textContent = kind === 'info' ? 'i' : kind === 'menu_item' ? '★' : '✓';

  const text = document.createElement('span');
  text.className = 'qa-dot__label';
  text.textContent = label;

  btn.append(core, text);
  return btn;
}

function toWhatsappNumber(phone: string | null): string | null {
  if (!phone) {
    return null;
  }
  const digits = phone.replace(/[^\d]/g, '');
  return digits.length >= 8 ? digits : null;
}

export function ImmersiveTourViewer({
  establishment,
  tour,
  scenes,
  hotspots,
  labels,
  roomCategoryLabels,
  typeLabel,
  startSceneId = null,
}: ImmersiveTourViewerProps) {
  const initialSceneId =
    scenes.find((s) => s.id === tour.initialSceneId)?.id ?? scenes[0]?.id ?? '';
  const firstSceneId =
    (startSceneId && scenes.find((s) => s.id === startSceneId)?.id) || initialSceneId;

  const [started, setStarted] = useState(false);
  const [activeSceneId, setActiveSceneId] = useState<string>(firstSceneId);
  const [category, setCategory] = useState<CategoryFilter>('all');
  const [stripOpen, setStripOpen] = useState(true);
  const [panelOpen, setPanelOpen] = useState(false);
  const [activeInfo, setActiveInfo] = useState<SerializedHotspotView | null>(null);
  const [isLoadingScene, setIsLoadingScene] = useState(false);
  const [autorotating, setAutorotating] = useState(false);
  const [gyroSupported, setGyroSupported] = useState(false);
  const [gyroOn, setGyroOn] = useState(false);
  const [copied, setCopied] = useState(false);
  const [showQr, setShowQr] = useState(false);

  const scenesById = useMemo(
    () => new Map(scenes.map((s) => [s.id, s])),
    [scenes]
  );
  const activeScene = scenesById.get(activeSceneId) ?? scenes[0] ?? null;

  const categories = useMemo(() => {
    const seen: RoomCategory[] = [];
    for (const s of [...scenes].sort((a, b) => a.sortOrder - b.sortOrder)) {
      if (!seen.includes(s.roomCategory)) {
        seen.push(s.roomCategory);
      }
    }
    return seen;
  }, [scenes]);

  const allSorted = useMemo(
    () => [...scenes].sort((a, b) => a.sortOrder - b.sortOrder),
    [scenes]
  );

  const stripScenes = useMemo(
    () =>
      allSorted.filter((s) => category === 'all' || s.roomCategory === category),
    [allSorted, category]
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

  const containerRef = useRef<HTMLDivElement | null>(null);
  const viewerRef = useRef<Viewer | null>(null);
  const markersRef = useRef<MarkersPlugin | null>(null);
  const autorotateRef = useRef<AutorotatePlugin | null>(null);
  const gyroRef = useRef<GyroscopePlugin | null>(null);
  const stereoRef = useRef<StereoPlugin | null>(null);
  const loadedSceneIdRef = useRef<string | null>(null);
  const loadSeqRef = useRef(0);
  const navTokenRef = useRef(0);
  const hdAbortRef = useRef<AbortController | null>(null);
  const lastMarkerActivationRef = useRef<{ id: string; at: number } | null>(null);
  const thumbButtonRefs = useRef<Map<string, HTMLButtonElement>>(new Map());

  const activeSceneRef = useRef(activeScene);
  activeSceneRef.current = activeScene;
  const allSortedRef = useRef(allSorted);
  allSortedRef.current = allSorted;
  const hotspotsBySceneIdRef = useRef(hotspotsBySceneId);
  hotspotsBySceneIdRef.current = hotspotsBySceneId;
  const scenesByIdRef = useRef(scenesById);
  scenesByIdRef.current = scenesById;

  const activateHotspot = useCallback((h: SerializedHotspotView) => {
    const now = Date.now();
    const prev = lastMarkerActivationRef.current;
    if (prev && prev.id === h.id && now - prev.at < 400) {
      return;
    }
    lastMarkerActivationRef.current = { id: h.id, at: now };

    if (h.kind === 'navigation' && h.targetSceneId && scenesByIdRef.current.has(h.targetSceneId)) {
      void goToSceneRef.current(h.targetSceneId, { yaw: h.yaw, pitch: h.pitch });
    } else {
      setActiveInfo(h);
    }
  }, []);

  const activateHotspotRef = useRef(activateHotspot);
  activateHotspotRef.current = activateHotspot;

  const buildMarkers = useCallback((list: SerializedHotspotView[]): MarkerConfig[] => {
    return list.map((h) => {
      const target = h.targetSceneId ? scenesByIdRef.current.get(h.targetSceneId) : null;
      const isNav = h.kind === 'navigation' && target;
      const element = isNav
        ? buildNavigationBubble(h.label, target.thumbnailUrl)
        : buildInfoDot(h.kind, h.label);

      // Gestion tactile fiable sur mobile (tolérance pouce 20 px) + clic souris / clavier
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
          activateHotspotRef.current(h);
        }
      });
      element.addEventListener('click', (event) => {
        event.stopPropagation();
        activateHotspotRef.current(h);
      });

      return {
        id: h.id,
        position: { yaw: h.yaw, pitch: h.pitch },
        element,
        anchor: 'center center',
        zIndex: isNav ? 20 : 10,
      };
    });
  }, []);

  /** Transition réactive vers une autre pièce (préchargement immédiat + zoom court si hotspot). */
  const goToScene = useCallback(
    async (sceneId: string, from?: { yaw: number; pitch: number }) => {
      const target = scenesByIdRef.current.get(sceneId);
      prefetchPanoramaUrl(target?.previewUrl ?? target?.fullUrl);

      const navToken = ++navTokenRef.current;
      const viewer = viewerRef.current;
      setActiveInfo(null);
      autorotateRef.current?.stop();
      viewer?.stopAnimation();

      if (viewer && from) {
        try {
          await viewer.animate({
            yaw: from.yaw,
            pitch: Math.max(-0.35, Math.min(0.2, from.pitch)),
            zoom: Math.min(80, viewer.getZoomLevel() + 20),
            speed: isMobileViewport() ? 240 : 420,
          });
        } catch {
          // animation interrompue par l'utilisateur : on continue
        }
      }
      if (navTokenRef.current !== navToken) {
        return;
      }
      setActiveSceneId(sceneId);
    },
    []
  );

  const goToSceneRef = useRef(goToScene);
  goToSceneRef.current = goToScene;

  const loadSceneProgressive = useCallback(
    async (
      viewer: Viewer,
      scene: SerializedSceneView,
      withTransition: boolean
    ) => {
      hdAbortRef.current?.abort();
      const seq = ++loadSeqRef.current;
      loadedSceneIdRef.current = scene.id;

      const initialUrl = getInitialPanoramaUrl(scene);
      if (!initialUrl) {
        return;
      }
      const candidates = [initialUrl, ...getFallbackPanoramaUrls(scene, initialUrl)];
      const zoom = isPortraitMobileViewport() ? 45 : 30;
      const transitionSpeed = isMobileViewport() ? 240 : 450;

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
          if (loadSeqRef.current !== seq || ok === false) {
            return;
          }
          viewer.hideError();
          loadedUrl = candidateUrl;
          break;
        } catch {
          // Repli automatique sur l'image plus légère
        }
      }

      if (loadSeqRef.current !== seq) {
        return;
      }
      setIsLoadingScene(false);

      const sceneHotspots = hotspotsBySceneIdRef.current.get(scene.id) ?? [];
      markersRef.current?.setMarkers(buildMarkers(sceneHotspots));

      const controller = new AbortController();
      hdAbortRef.current = controller;

      // Préchargement discret des 2 pièces voisines (hotspots + ordre de visite)
      const neighborIds = new Set<string>();
      for (const h of sceneHotspots) {
        if (h.kind === 'navigation' && h.targetSceneId && h.targetSceneId !== scene.id) {
          neighborIds.add(h.targetSceneId);
        }
      }
      const sorted = allSortedRef.current;
      const idx = sorted.findIndex((s) => s.id === scene.id);
      if (idx >= 0 && sorted.length > 1) {
        const nextScene = sorted[(idx + 1) % sorted.length];
        if (nextScene && nextScene.id !== scene.id) {
          neighborIds.add(nextScene.id);
        }
      }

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

      const hdUrl = loadedUrl ? getHdUpgradeUrl(scene, loadedUrl) : null;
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
        // Sans `position` ni `zoom` : remplacement de texture sans stopper l'inertie tactile
        await viewer.setPanorama(prepared.url, {
          transition: false,
          showLoader: false,
        });
      } catch {
        // Conserver silencieusement l'aperçu 2K déjà affiché
      } finally {
        prepared.revoke();
      }
    },
    [buildMarkers]
  );

  // Initialisation de la visionneuse (une seule fois)
  useEffect(() => {
    if (!containerRef.current || !activeScene || viewerRef.current) {
      return;
    }
    const firstScene = activeScene;

    let cancelled = false;
    let instance: Viewer | null = null;

    async function boot() {
      const [core, markersMod, autorotateMod, gyroMod, stereoMod] = await Promise.all([
        import('@photo-sphere-viewer/core'),
        import('@photo-sphere-viewer/markers-plugin'),
        import('@photo-sphere-viewer/autorotate-plugin'),
        import('@photo-sphere-viewer/gyroscope-plugin'),
        import('@photo-sphere-viewer/stereo-plugin'),
      ]);
      if (cancelled || !containerRef.current) {
        return;
      }

      const targetScene = activeSceneRef.current ?? firstScene;

      instance = new core.Viewer({
        container: containerRef.current,
        adapter: [core.EquirectangularAdapter, { useXmpData: false }],
        defaultYaw: targetScene.initialYaw,
        defaultPitch: targetScene.initialPitch,
        defaultZoomLvl: isPortraitMobileViewport() ? 45 : 30,
        navbar: false,
        loadingTxt: '',
        mousewheelCtrlKey: false,
        touchmoveTwoFingers: false,
        moveInertia: true,
        lang: {
          loadError: labels.loadError,
          loading: labels.loadingText,
        },
        plugins: [
          [markersMod.MarkersPlugin, {}],
          [
            autorotateMod.AutorotatePlugin,
            {
              autostartDelay: 6000,
              autostartOnIdle: true,
              autorotateSpeed: '1rpm',
              autorotatePitch: 0,
            },
          ],
          [gyroMod.GyroscopePlugin, { touchmove: true }],
          [stereoMod.StereoPlugin, {}],
        ],
      });

      applyMobileWebGlOptimizations(instance);

      const markers = instance.getPlugin<MarkersPlugin>(markersMod.MarkersPlugin);
      const autorotate = instance.getPlugin<AutorotatePlugin>(autorotateMod.AutorotatePlugin);
      const gyro = instance.getPlugin<GyroscopePlugin>(gyroMod.GyroscopePlugin);
      const stereo = instance.getPlugin<StereoPlugin>(stereoMod.StereoPlugin);

      markers.addEventListener('select-marker', (event) => {
        const currentId = loadedSceneIdRef.current;
        const currentHotspots = currentId
          ? (hotspotsBySceneIdRef.current.get(currentId) ?? [])
          : [];
        const matched = currentHotspots.find((h) => h.id === event.marker.id);
        if (matched) {
          activateHotspotRef.current(matched);
        }
      });

      autorotate.addEventListener('autorotate', (e) => {
        setAutorotating((e as unknown as { autorotateEnabled: boolean }).autorotateEnabled);
      });
      gyro.addEventListener('gyroscope-updated', (e) => {
        setGyroOn((e as unknown as { gyroscopeEnabled: boolean }).gyroscopeEnabled);
      });

      viewerRef.current = instance;
      markersRef.current = markers;
      autorotateRef.current = autorotate;
      gyroRef.current = gyro;
      stereoRef.current = stereo;

      void loadSceneProgressive(instance, targetScene, false);

      gyro
        .isSupported()
        .then((ok) => {
          // Gyroscope et casque VR : seulement sur téléphone / tablette
          const touchDevice = window.matchMedia('(pointer: coarse)').matches;
          if (!cancelled) {
            setGyroSupported(ok && touchDevice);
          }
        })
        .catch(() => undefined);
    }

    void boot();

    return () => {
      cancelled = true;
      hdAbortRef.current?.abort();
      hdAbortRef.current = null;
      instance?.destroy();
      viewerRef.current = null;
      markersRef.current = null;
      autorotateRef.current = null;
      gyroRef.current = null;
      stereoRef.current = null;
      loadedSceneIdRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scenes.length > 0]);

  // Changement d'espace
  useEffect(() => {
    const viewer = viewerRef.current;
    if (!viewer || !activeScene || loadedSceneIdRef.current === activeScene.id) {
      return;
    }
    loadedSceneIdRef.current = activeScene.id;
    markersRef.current?.clearMarkers();
    void loadSceneProgressive(viewer, activeScene, true);
  }, [activeScene, loadSceneProgressive]);

  // Centrer automatiquement la miniature de l'espace actif dans le ruban inférieur
  useEffect(() => {
    if (!activeScene) {
      return;
    }
    const el = thumbButtonRefs.current.get(activeScene.id);
    el?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
  }, [activeScene]);

  function handleStart() {
    setStarted(true);
    void autorotateRef.current?.start();
  }

  function toggleAutorotate() {
    const plugin = autorotateRef.current;
    if (!plugin) {
      return;
    }
    if (plugin.isEnabled()) {
      plugin.stop();
    } else {
      void plugin.start();
    }
  }

  function toggleGyro() {
    gyroRef.current?.toggle();
  }

  function startVr() {
    void stereoRef.current?.start();
  }

  function toggleFullscreen() {
    viewerRef.current?.toggleFullscreen();
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // presse-papier bloqué : on ignore
    }
  }

  const globalIndex = allSorted.findIndex((s) => s.id === activeScene?.id);

  const mapsQuery = [establishment.name, establishment.address, establishment.city, establishment.country]
    .filter(Boolean)
    .join(', ');
  const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(mapsQuery)}`;
  const whatsapp = toWhatsappNumber(establishment.phone);
  const whatsappUrl = whatsapp
    ? `https://wa.me/${whatsapp}?text=${encodeURIComponent(
        labels.whatsappMessage.replace('{name}', establishment.name)
      )}`
    : null;
  const bookingHref = `/reserver/${encodeURIComponent(establishment.slug)}`;
  const qrApiUrl = `/api/public/tours/${encodeURIComponent(tour.qrCodeSlug)}/qr`;
  const splashImage = activeScene?.previewUrl ?? activeScene?.fallbackUrl ?? null;
  const monogram = initialsOf(establishment.name);

  if (!activeScene) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0b0e14] p-8 text-center text-sm text-[#adb6c5]">
        {labels.emptyScenes}
      </div>
    );
  }

  return (
    <div className="qa-tour fixed inset-0 overflow-hidden bg-[#0b0e14] text-white">
      <div ref={containerRef} className="absolute inset-0" />

      {/* ───── Écran d'accueil ───── */}
      <div
        className={`qa-tour-splash absolute inset-0 z-50 flex items-center justify-center px-6 transition-all duration-700 ${
          started ? 'pointer-events-none opacity-0' : 'opacity-100'
        }`}
      >
        {splashImage ? (
          <div
            aria-hidden="true"
            className="absolute inset-0 scale-110 bg-cover bg-center blur-xl"
            style={{ backgroundImage: `url(${splashImage})` }}
          />
        ) : null}
        <div aria-hidden="true" className="absolute inset-0 bg-[#0b0e14]/55" />
        <div className="relative flex max-w-xl flex-col items-center text-center">
          <div className="qa-tour-monogram">{monogram}</div>
          <p className="mt-5 text-[11px] font-semibold tracking-[0.28em] text-[#dfc084] uppercase">
            {typeLabel} · {establishment.city}
          </p>
          <h1 className="font-display mt-2 text-3xl font-bold tracking-tight sm:text-5xl">
            {establishment.name}
          </h1>
          {establishment.description ? (
            <p className="mt-4 line-clamp-3 text-sm leading-relaxed text-white/80 sm:text-base">
              {establishment.description}
            </p>
          ) : null}
          <button
            type="button"
            onClick={handleStart}
            className="qa-tour-start mt-8"
          >
            <Play className="h-4 w-4 fill-current" />
            {labels.startTour}
          </button>
          <p className="mt-4 text-xs text-white/55">{labels.splashHint}</p>
        </div>
        <p className="absolute bottom-6 text-[11px] tracking-wide text-white/45">
          {labels.poweredBy}
        </p>
      </div>

      {/* ───── Barre du haut ───── */}
      <header
        className={`absolute top-0 right-0 left-0 z-30 flex items-start justify-between gap-3 p-3 transition-opacity duration-500 sm:p-5 ${
          started ? 'opacity-100' : 'opacity-0'
        }`}
      >
        <button
          type="button"
          onClick={() => setPanelOpen((v) => !v)}
          aria-label={labels.roomsTitle}
          title={labels.roomsTitle}
          className="qa-tour-glass flex min-w-0 touch-manipulation items-center gap-3 rounded-2xl py-2 pr-3.5 pl-2 text-left transition hover:border-[#dfc084]/45"
        >
          <div className="qa-tour-monogram qa-tour-monogram--sm">{monogram}</div>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold">{establishment.name}</p>
            <p className="flex items-center gap-1.5 truncate text-xs text-white/75">
              {isLoadingScene ? (
                <span className="h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-[#dfc084]" />
              ) : null}
              <span className="truncate">{activeScene.title}</span>
              {globalIndex >= 0 ? (
                <span className="shrink-0 text-white/45">
                  · {globalIndex + 1}/{allSorted.length}
                </span>
              ) : null}
            </p>
          </div>
          <ChevronDown
            className={`h-4 w-4 shrink-0 text-[#dfc084] transition-transform ${
              panelOpen ? 'rotate-180' : ''
            }`}
          />
        </button>

        <div className="flex shrink-0 items-center gap-2">
          <button type="button" onClick={copyLink} className="qa-tour-icon" aria-label={labels.shareButton} title={copied ? labels.linkCopied : labels.shareButton}>
            {copied ? <Check className="h-4 w-4 text-emerald-300" /> : <Share2 className="h-4 w-4" />}
          </button>
          <button type="button" onClick={() => setShowQr(true)} className="qa-tour-icon" aria-label={labels.qrButton} title={labels.qrButton}>
            <QrCode className="h-4 w-4" />
          </button>
          <button type="button" onClick={toggleFullscreen} className="qa-tour-icon hidden sm:inline-flex" aria-label={labels.fullscreenButton} title={labels.fullscreenButton}>
            <Maximize2 className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* ───── Volet d'informations ───── */}
      <button
        type="button"
        onClick={() => setPanelOpen((v) => !v)}
        aria-label={labels.infoPanelOpen}
        title={labels.infoPanelOpen}
        className={`qa-tour-glass absolute top-1/2 z-30 flex h-12 w-7 -translate-y-1/2 items-center justify-center rounded-r-xl transition-all duration-500 ${
          started ? 'opacity-100' : 'opacity-0'
        } ${panelOpen ? 'left-[min(340px,86vw)]' : 'left-0'}`}
      >
        {panelOpen ? <ChevronLeft className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
      </button>
      <aside
        className={`qa-tour-panel absolute top-0 bottom-0 left-0 z-30 flex w-[min(340px,86vw)] flex-col overflow-y-auto p-6 transition-transform duration-500 ${
          panelOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="qa-tour-monogram">{monogram}</div>
        <p className="mt-4 text-[11px] font-semibold tracking-[0.24em] text-[#dfc084] uppercase">{typeLabel}</p>
        <h2 className="font-display mt-1 text-2xl font-bold">{establishment.name}</h2>
        <p className="mt-2 flex items-start gap-1.5 text-xs text-white/70">
          <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#dfc084]" />
          <span>
            {establishment.address ? `${establishment.address}, ` : ''}
            {establishment.city}
          </span>
        </p>
        {establishment.description ? (
          <p className="mt-4 text-sm leading-relaxed text-white/80">{establishment.description}</p>
        ) : null}

        <div className="mt-6 grid gap-2">
          <Link href={bookingHref} className="qa-tour-start justify-center !py-3 text-sm">
            <CalendarCheck className="h-4 w-4" />
            {labels.bookButton}
          </Link>
          {whatsappUrl ? (
            <a href={whatsappUrl} target="_blank" rel="noopener noreferrer" className="qa-tour-whatsapp justify-center">
              <MessageCircle className="h-4 w-4" />
              {labels.whatsappButton}
            </a>
          ) : null}
          {establishment.phone ? (
            <a href={`tel:${establishment.phone.replace(/\s+/g, '')}`} className="qa-tour-ghost justify-center">
              <Phone className="h-4 w-4" />
              {establishment.phone}
            </a>
          ) : null}
        </div>

        <h3 className="mt-8 text-xs font-semibold tracking-[0.2em] text-white/50 uppercase">{labels.roomsTitle}</h3>
        <ul className="mt-3 space-y-1.5">
          {allSorted.map((s) => (
            <li key={s.id}>
              <button
                type="button"
                onClick={() => {
                  void goToScene(s.id);
                  setPanelOpen(false);
                }}
                className={`flex w-full items-center gap-3 rounded-xl p-1.5 text-left text-sm transition ${
                  s.id === activeScene.id ? 'bg-white/12 text-white' : 'text-white/75 hover:bg-white/8'
                }`}
              >
                <span
                  className="h-9 w-14 shrink-0 rounded-lg bg-cover bg-center"
                  style={s.thumbnailUrl ? { backgroundImage: `url(${s.thumbnailUrl})` } : undefined}
                />
                <span className="truncate">{s.title}</span>
              </button>
            </li>
          ))}
        </ul>

        <div className="mt-auto pt-8 text-[11px] text-white/45">
          <Link href="/demande-capture" className="underline-offset-2 hover:text-[#dfc084] hover:underline">
            {labels.ctaPrompt}
          </Link>
          <p className="mt-1">{labels.poweredBy}</p>
        </div>
      </aside>

      {/* ───── Point d'intérêt ouvert ───── */}
      {activeInfo ? (
        <div className="qa-tour-glass absolute bottom-44 left-1/2 z-40 w-[min(380px,90vw)] -translate-x-1/2 rounded-2xl p-4 sm:bottom-48">
          <div className="flex items-start justify-between gap-3">
            <p className="flex items-center gap-1.5 text-sm font-semibold">
              <Info className="h-4 w-4 text-[#dfc084]" />
              {activeInfo.label}
            </p>
            <button type="button" onClick={() => setActiveInfo(null)} aria-label={labels.infoClose} className="rounded-lg p-1 text-white/70 hover:bg-white/10">
              <X className="h-4 w-4" />
            </button>
          </div>
          {activeInfo.description ? (
            <p className="mt-2 text-sm leading-relaxed text-white/80">{activeInfo.description}</p>
          ) : null}
        </div>
      ) : null}

      {/* ───── Bas d'écran : catégories + miniatures ───── */}
      <div
        className={`absolute right-0 bottom-0 left-0 z-20 flex flex-col items-center gap-2 px-3 pb-3 transition-opacity duration-500 sm:pb-5 ${
          started ? 'opacity-100' : 'pointer-events-none opacity-0'
        }`}
      >
        <button
          type="button"
          onClick={() => setStripOpen((v) => !v)}
          aria-label={labels.toggleStrip}
          title={labels.toggleStrip}
          className="qa-tour-glass flex h-6 w-12 items-center justify-center rounded-full"
        >
          {stripOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronUp className="h-4 w-4" />}
        </button>

        <div className={`flex w-full flex-col items-center gap-2 transition-all duration-500 ${stripOpen ? 'max-h-60 opacity-100' : 'max-h-0 overflow-hidden opacity-0'}`}>
          {categories.length > 1 ? (
            <div className="qa-tour-scroll flex max-w-full gap-1.5 overflow-x-auto px-1">
              {(['all', ...categories] as CategoryFilter[]).map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setCategory(c)}
                  className={`qa-tour-tab ${category === c ? 'qa-tour-tab--active' : ''}`}
                >
                  {c === 'all' ? labels.categoryAll : roomCategoryLabels[c]}
                </button>
              ))}
            </div>
          ) : null}

          <div className="qa-tour-glass qa-tour-scroll flex max-w-full gap-2 overflow-x-auto rounded-2xl p-2">
            {stripScenes.map((s) => (
              <button
                key={s.id}
                ref={(node) => {
                  if (node) {
                    thumbButtonRefs.current.set(s.id, node);
                  } else {
                    thumbButtonRefs.current.delete(s.id);
                  }
                }}
                type="button"
                onClick={() => void goToScene(s.id)}
                aria-label={`${labels.goTo} ${s.title}`}
                title={s.title}
                className={`qa-tour-thumb ${s.id === activeScene.id ? 'qa-tour-thumb--active' : ''}`}
                style={s.thumbnailUrl ? { backgroundImage: `url(${s.thumbnailUrl})` } : undefined}
              >
                <span className="qa-tour-thumb__label">{s.title}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* ───── Boutons en bas à gauche ───── */}
      <div
        className={`absolute bottom-3 left-3 z-30 flex flex-col gap-2 transition-opacity duration-500 sm:bottom-5 sm:left-5 sm:flex-row ${
          started ? 'opacity-100' : 'pointer-events-none opacity-0'
        } ${stripOpen ? 'max-sm:bottom-48' : ''}`}
      >
        <button type="button" onClick={() => void goToScene(initialSceneId)} className="qa-tour-icon" aria-label={labels.homeButton} title={labels.homeButton}>
          <Home className="h-4 w-4" />
        </button>
        <a href={mapsUrl} target="_blank" rel="noopener noreferrer" className="qa-tour-icon" aria-label={labels.mapsButton} title={labels.mapsButton}>
          <MapPin className="h-4 w-4" />
        </a>
        <button type="button" onClick={toggleAutorotate} className="qa-tour-icon" aria-label={autorotating ? labels.autorotateOff : labels.autorotateOn} title={autorotating ? labels.autorotateOff : labels.autorotateOn}>
          {autorotating ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
        </button>
        {gyroSupported ? (
          <>
            <button type="button" onClick={toggleGyro} className={`qa-tour-icon ${gyroOn ? 'qa-tour-icon--on' : ''}`} aria-label={labels.gyroButton} title={labels.gyroButton}>
              <Smartphone className="h-4 w-4" />
            </button>
            <button type="button" onClick={startVr} className="qa-tour-icon" aria-label={labels.vrButton} title={labels.vrButton}>
              <Glasses className="h-4 w-4" />
            </button>
          </>
        ) : null}
      </div>

      {/* ───── Carte contact en bas à droite ───── */}
      <div
        className={`absolute right-3 bottom-3 z-30 flex flex-col items-end gap-2 transition-opacity duration-500 sm:right-5 sm:bottom-5 ${
          started ? 'opacity-100' : 'pointer-events-none opacity-0'
        } ${stripOpen ? 'max-sm:bottom-48' : ''}`}
      >
        <div className="qa-tour-glass hidden items-center gap-2 rounded-2xl p-2 pl-3 lg:flex">
          <div className="mr-1 max-w-44">
            <p className="truncate text-xs font-semibold">{establishment.name}</p>
            {establishment.phone ? <p className="truncate text-[11px] text-white/60">{establishment.phone}</p> : null}
          </div>
          {whatsappUrl ? (
            <a href={whatsappUrl} target="_blank" rel="noopener noreferrer" className="qa-tour-whatsapp !px-3 !py-2" aria-label={labels.whatsappButton} title={labels.whatsappButton}>
              <MessageCircle className="h-4 w-4" />
            </a>
          ) : null}
          <Link href={bookingHref} className="qa-tour-start !px-4 !py-2 text-xs">
            <CalendarCheck className="h-4 w-4" />
            {labels.bookButton}
          </Link>
        </div>
        <div className="flex flex-col gap-2 lg:hidden">
          {whatsappUrl ? (
            <a href={whatsappUrl} target="_blank" rel="noopener noreferrer" className="qa-tour-icon qa-tour-icon--whatsapp" aria-label={labels.whatsappButton}>
              <MessageCircle className="h-4 w-4" />
            </a>
          ) : null}
          <Link href={bookingHref} className="qa-tour-icon qa-tour-icon--gold" aria-label={labels.bookButton}>
            <CalendarCheck className="h-4 w-4" />
          </Link>
        </div>
      </div>

      {/* ───── QR code ───── */}
      {showQr ? (
        <div role="dialog" aria-modal="true" aria-label={labels.qrModalTitle} className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-3xl bg-white p-6 text-[#14181f] shadow-xl">
            <div className="flex items-start justify-between gap-2">
              <h2 className="text-lg font-semibold">{labels.qrModalTitle}</h2>
              <button type="button" aria-label={labels.qrClose} onClick={() => setShowQr(false)} className="rounded-lg p-1 text-[#5a6270] hover:bg-[#faf7f2]">
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-[#5a6270]">{labels.qrModalSubtitle}</p>
            <div className="mt-5 flex justify-center rounded-2xl border border-[#e7dfd1] bg-[#faf7f2] p-4">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`${qrApiUrl}?format=svg`} alt={labels.qrModalTitle} className="h-52 w-52 rounded-xl bg-white p-2" />
            </div>
            <div className="mt-5 grid grid-cols-2 gap-2.5">
              <a href={`${qrApiUrl}?format=png&download=1`} className="inline-flex items-center justify-center rounded-xl bg-[#14181f] px-3 py-2.5 text-xs font-medium text-white">
                {labels.qrDownloadPng}
              </a>
              <a href={`${qrApiUrl}?format=svg&download=1`} className="inline-flex items-center justify-center rounded-xl border border-[#e7dfd1] px-3 py-2.5 text-xs font-medium">
                {labels.qrDownloadSvg}
              </a>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
