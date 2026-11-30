'use client';

import '@photo-sphere-viewer/core/index.css';
import '@photo-sphere-viewer/markers-plugin/index.css';

import type { Viewer } from '@photo-sphere-viewer/core';
import type { MarkerConfig, MarkersPlugin } from '@photo-sphere-viewer/markers-plugin';
import {
  Camera,
  CheckCircle2,
  Compass,
  Eye,
  Info,
  MapPin,
  Pencil,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import type { HotspotKind } from '@/db/schema/enums';
import type { Dictionary } from '@/i18n';
import { ALL_HOTSPOT_KINDS } from '@/lib/tours/schemas';
import type { SerializedSceneView } from './SceneUploadManager';
import type { SerializedTourSummary } from './ToursOverviewPanel';

export interface SerializedHotspotView {
  id: string;
  establishmentId: string;
  sceneId: string;
  targetSceneId: string | null;
  kind: HotspotKind;
  label: string;
  description: string | null;
  yaw: number;
  pitch: number;
  sortOrder: number;
  createdAt: string;
}

interface TourEditor360Props {
  tour: SerializedTourSummary;
  scenes: SerializedSceneView[];
  hotspots: SerializedHotspotView[];
  canWriteTours: boolean;
  labels: Dictionary['workspace']['editor'];
  onTourUpdated: (tour: SerializedTourSummary) => void;
  onSceneUpdated: (scene: SerializedSceneView) => void;
  onHotspotCreated: (hotspot: SerializedHotspotView) => void;
  onHotspotUpdated: (hotspot: SerializedHotspotView) => void;
  onHotspotDeleted: (hotspotId: string) => void;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function selectProgressivePanoramaUrl(scene: SerializedSceneView): string | null {
  if (typeof window === 'undefined') {
    return scene.previewUrl ?? scene.fullUrl ?? scene.fallbackUrl;
  }
  const nav = navigator as Navigator & {
    connection?: { saveData?: boolean; effectiveType?: string };
  };
  const slowOrMobile =
    Boolean(nav.connection?.saveData) ||
    nav.connection?.effectiveType === '2g' ||
    nav.connection?.effectiveType === '3g' ||
    window.innerWidth < 768;

  if (slowOrMobile) {
    return scene.previewUrl ?? scene.fullUrl ?? scene.fallbackUrl;
  }
  return scene.fullUrl ?? scene.previewUrl ?? scene.fallbackUrl;
}

function createPinElement(
  kind: HotspotKind,
  label: string,
  selected: boolean
): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = `qa-hotspot-pin qa-hotspot-pin--${kind}${
    selected ? ' qa-hotspot-pin--selected' : ''
  }`;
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

function createDraftPinElement(): HTMLDivElement {
  const dot = document.createElement('div');
  dot.className = 'qa-hotspot-pin--draft';
  return dot;
}

export function TourEditor360({
  tour,
  scenes,
  hotspots,
  canWriteTours,
  labels,
  onTourUpdated,
  onSceneUpdated,
  onHotspotCreated,
  onHotspotUpdated,
  onHotspotDeleted,
}: TourEditor360Props) {
  const readyScenes = useMemo(
    () =>
      scenes.filter(
        (s) => s.processingStatus === 'ready' && (s.previewUrl || s.fullUrl)
      ),
    [scenes]
  );

  const [activeSceneId, setActiveSceneId] = useState<string>(
    () =>
      readyScenes.find((s) => s.id === tour.initialSceneId)?.id ??
      readyScenes[0]?.id ??
      ''
  );
  const [mode, setMode] = useState<'edit' | 'preview'>(
    canWriteTours ? 'edit' : 'preview'
  );
  const [draftCoords, setDraftCoords] = useState<{
    yaw: number;
    pitch: number;
  } | null>(null);
  const [selectedHotspotId, setSelectedHotspotId] = useState<string | null>(
    null
  );
  const [previewInfoHotspot, setPreviewInfoHotspot] =
    useState<SerializedHotspotView | null>(null);

  // État formulaire création / édition de hotspot
  const [formKind, setFormKind] = useState<HotspotKind>('navigation');
  const [formLabel, setFormLabel] = useState('');
  const [formTargetSceneId, setFormTargetSceneId] = useState('');
  const [formDescription, setFormDescription] = useState('');

  const [savingHotspot, setSavingHotspot] = useState(false);
  const [savingAngle, setSavingAngle] = useState(false);
  const [savingInitialScene, setSavingInitialScene] = useState(false);
  const [feedback, setFeedback] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const viewerRef = useRef<Viewer | null>(null);
  const markersPluginRef = useRef<MarkersPlugin | null>(null);
  const loadedSceneIdRef = useRef<string | null>(null);

  // Conserver les scènes valides si activeSceneId vient d'être supprimée
  const activeScene = useMemo(
    () =>
      readyScenes.find((s) => s.id === activeSceneId) ?? readyScenes[0] ?? null,
    [readyScenes, activeSceneId]
  );

  useEffect(() => {
    if (activeScene && activeScene.id !== activeSceneId) {
      setActiveSceneId(activeScene.id);
    }
  }, [activeScene, activeSceneId]);

  const activeSceneHotspots = useMemo(
    () =>
      activeScene
        ? hotspots.filter((h) => h.sceneId === activeScene.id)
        : [],
    [hotspots, activeScene]
  );

  const otherScenes = useMemo(
    () =>
      activeScene
        ? readyScenes.filter((s) => s.id !== activeScene.id)
        : [],
    [readyScenes, activeScene]
  );

  const selectedHotspot = useMemo(
    () =>
      activeSceneHotspots.find((h) => h.id === selectedHotspotId) ?? null,
    [activeSceneHotspots, selectedHotspotId]
  );

  // Refs pour éviter les closures obsolètes dans les callbacks Photo Sphere Viewer
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const canWriteRef = useRef(canWriteTours);
  canWriteRef.current = canWriteTours;
  const hotspotsRef = useRef(activeSceneHotspots);
  hotspotsRef.current = activeSceneHotspots;
  const otherScenesRef = useRef(otherScenes);
  otherScenesRef.current = otherScenes;

  const populateFormForNew = (coords: { yaw: number; pitch: number }) => {
    setSelectedHotspotId(null);
    setPreviewInfoHotspot(null);
    setDraftCoords(coords);
    const defaultTarget = otherScenesRef.current[0]?.id ?? '';
    const defaultKind: HotspotKind = defaultTarget ? 'navigation' : 'info';
    setFormKind(defaultKind);
    setFormTargetSceneId(defaultTarget);
    setFormLabel('');
    setFormDescription('');
    setFeedback(null);
  };

  const populateFormForEdit = (hotspot: SerializedHotspotView) => {
    setDraftCoords(null);
    setPreviewInfoHotspot(null);
    setSelectedHotspotId(hotspot.id);
    setFormKind(hotspot.kind);
    setFormTargetSceneId(hotspot.targetSceneId ?? '');
    setFormLabel(hotspot.label);
    setFormDescription(hotspot.description ?? '');
    setFeedback(null);
  };

  const handlersRef = useRef({
    onPlaceDraft: populateFormForNew,
    onSelectEdit: populateFormForEdit,
    onNavigateToScene: (sceneId: string) => {
      setSelectedHotspotId(null);
      setDraftCoords(null);
      setPreviewInfoHotspot(null);
      setActiveSceneId(sceneId);
    },
    onShowPreviewInfo: (hotspot: SerializedHotspotView) => {
      setPreviewInfoHotspot(hotspot);
    },
  });
  handlersRef.current.onPlaceDraft = populateFormForNew;
  handlersRef.current.onSelectEdit = populateFormForEdit;

  // Initialisation unique du Viewer WebGL
  useEffect(() => {
    if (!containerRef.current || !activeScene) {
      return;
    }
    if (viewerRef.current) {
      return;
    }

    let cancelled = false;
    let instance: Viewer | null = null;
    const initialScene = activeScene;
    const initialUrl = selectProgressivePanoramaUrl(initialScene);
    if (!initialUrl) {
      return;
    }

    async function bootViewer() {
      const [{ Viewer: PsvViewer }, { MarkersPlugin: PsvMarkersPlugin }] =
        await Promise.all([
          import('@photo-sphere-viewer/core'),
          import('@photo-sphere-viewer/markers-plugin'),
        ]);

      if (cancelled || !containerRef.current) {
        return;
      }

      instance = new PsvViewer({
        container: containerRef.current,
        panorama: initialUrl!,
        defaultYaw: initialScene.initialYaw,
        defaultPitch: initialScene.initialPitch,
        navbar: ['zoom', 'move', 'fullscreen'],
        plugins: [[PsvMarkersPlugin, {}]],
      });

      const markersPlugin =
        instance.getPlugin<MarkersPlugin>(PsvMarkersPlugin);

      instance.addEventListener('click', (event) => {
        if (event.data.rightclick) {
          return;
        }
        if (modeRef.current === 'edit' && canWriteRef.current) {
          handlersRef.current.onPlaceDraft({
            yaw: Number(event.data.yaw.toFixed(4)),
            pitch: Number(event.data.pitch.toFixed(4)),
          });
        }
      });

      markersPlugin.addEventListener('select-marker', (event) => {
        const markerId = event.marker.id;
        if (markerId === '__qa_draft__') {
          return;
        }
        const matched = hotspotsRef.current.find((h) => h.id === markerId);
        if (!matched) {
          return;
        }

        if (modeRef.current === 'edit' && canWriteRef.current) {
          handlersRef.current.onSelectEdit(matched);
          return;
        }

        if (matched.kind === 'navigation' && matched.targetSceneId) {
          handlersRef.current.onNavigateToScene(matched.targetSceneId);
        } else {
          handlersRef.current.onShowPreviewInfo(matched);
        }
      });

      viewerRef.current = instance;
      markersPluginRef.current = markersPlugin;
      loadedSceneIdRef.current = initialScene.id;

      // Appliquer les marqueurs initiaux dès que prêt
      const initialMarkers: MarkerConfig[] = hotspotsRef.current.map((h) => ({
        id: h.id,
        position: { yaw: h.yaw, pitch: h.pitch },
        element: createPinElement(h.kind, h.label, false),
        tooltip: { content: escapeHtml(h.label), position: 'top center' },
      }));
      markersPlugin.setMarkers(initialMarkers);
    }

    void bootViewer();

    return () => {
      cancelled = true;
      if (instance) {
        instance.destroy();
      }
      viewerRef.current = null;
      markersPluginRef.current = null;
      loadedSceneIdRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [readyScenes.length > 0]);

  // Changement de scène fluide sans recréer le Viewer
  useEffect(() => {
    const viewer = viewerRef.current;
    if (!viewer || !activeScene) {
      return;
    }
    if (loadedSceneIdRef.current === activeScene.id) {
      return;
    }
    const nextUrl = selectProgressivePanoramaUrl(activeScene);
    if (!nextUrl) {
      return;
    }

    loadedSceneIdRef.current = activeScene.id;
    void viewer.setPanorama(nextUrl, {
      position: {
        yaw: activeScene.initialYaw,
        pitch: activeScene.initialPitch,
      },
      transition: {
        speed: 900,
        rotation: true,
        effect: 'fade',
      },
      showLoader: true,
    });
  }, [activeScene]);

  // Synchronisation des marqueurs (hotspots + curseur brouillon)
  useEffect(() => {
    const markersPlugin = markersPluginRef.current;
    if (!markersPlugin) {
      return;
    }

    const nextMarkers: MarkerConfig[] = activeSceneHotspots.map((h) => ({
      id: h.id,
      position: { yaw: h.yaw, pitch: h.pitch },
      element: createPinElement(
        h.kind,
        h.label,
        h.id === selectedHotspotId
      ),
      tooltip: { content: escapeHtml(h.label), position: 'top center' },
    }));

    if (draftCoords && mode === 'edit') {
      nextMarkers.push({
        id: '__qa_draft__',
        position: { yaw: draftCoords.yaw, pitch: draftCoords.pitch },
        element: createDraftPinElement(),
      });
    }

    markersPlugin.setMarkers(nextMarkers);
  }, [activeSceneHotspots, draftCoords, selectedHotspotId, mode]);

  async function handleSaveCurrentViewAngle() {
    if (!viewerRef.current || !activeScene) {
      return;
    }
    setSavingAngle(true);
    setFeedback(null);

    try {
      const pos = viewerRef.current.getPosition();
      const response = await fetch(
        `/api/establishments/${tour.establishmentId}/tours/${tour.id}/scenes/${activeScene.id}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            initialYaw: Number(pos.yaw.toFixed(4)),
            initialPitch: Number(pos.pitch.toFixed(4)),
          }),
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

      onSceneUpdated(data.scene);
      setFeedback({ kind: 'success', text: labels.viewAngleSaved });
    } catch {
      setFeedback({ kind: 'error', text: labels.genericError });
    } finally {
      setSavingAngle(false);
    }
  }

  async function handleSetInitialScene() {
    if (!activeScene) {
      return;
    }
    setSavingInitialScene(true);
    setFeedback(null);

    try {
      const response = await fetch(
        `/api/establishments/${tour.establishmentId}/tours/${tour.id}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ initialSceneId: activeScene.id }),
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

      onTourUpdated(data.tour);
      setFeedback({ kind: 'success', text: labels.initialSceneSaved });
    } catch {
      setFeedback({ kind: 'error', text: labels.genericError });
    } finally {
      setSavingInitialScene(false);
    }
  }

  async function handleSubmitHotspot(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!activeScene) {
      return;
    }

    setSavingHotspot(true);
    setFeedback(null);

    try {
      if (selectedHotspot) {
        const response = await fetch(
          `/api/establishments/${tour.establishmentId}/tours/${tour.id}/scenes/${activeScene.id}/hotspots/${selectedHotspot.id}`,
          {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              kind: formKind,
              targetSceneId:
                formKind === 'navigation' ? formTargetSceneId : null,
              label: formLabel,
              description:
                formDescription.trim().length > 0 ? formDescription : null,
            }),
          }
        );

        const data = (await response.json()) as {
          hotspot?: SerializedHotspotView;
          error?: { message?: string };
        };
        if (!response.ok || !data.hotspot) {
          setFeedback({
            kind: 'error',
            text: data.error?.message ?? labels.genericError,
          });
          return;
        }

        onHotspotUpdated(data.hotspot);
        setSelectedHotspotId(null);
        setFeedback({ kind: 'success', text: labels.hotspotUpdatedSuccess });
      } else if (draftCoords) {
        const response = await fetch(
          `/api/establishments/${tour.establishmentId}/tours/${tour.id}/scenes/${activeScene.id}/hotspots`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              kind: formKind,
              targetSceneId:
                formKind === 'navigation' ? formTargetSceneId : null,
              label: formLabel,
              description:
                formDescription.trim().length > 0 ? formDescription : null,
              yaw: draftCoords.yaw,
              pitch: draftCoords.pitch,
            }),
          }
        );

        const data = (await response.json()) as {
          hotspot?: SerializedHotspotView;
          error?: { message?: string };
        };
        if (!response.ok || !data.hotspot) {
          setFeedback({
            kind: 'error',
            text: data.error?.message ?? labels.genericError,
          });
          return;
        }

        onHotspotCreated(data.hotspot);
        setDraftCoords(null);
        setFormLabel('');
        setFormDescription('');
        setFeedback({ kind: 'success', text: labels.hotspotCreatedSuccess });
      }
    } catch {
      setFeedback({ kind: 'error', text: labels.genericError });
    } finally {
      setSavingHotspot(false);
    }
  }

  async function handleDeleteHotspot(hotspotId: string) {
    if (!activeScene) {
      return;
    }
    setSavingHotspot(true);
    setFeedback(null);

    try {
      const response = await fetch(
        `/api/establishments/${tour.establishmentId}/tours/${tour.id}/scenes/${activeScene.id}/hotspots/${hotspotId}`,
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

      onHotspotDeleted(hotspotId);
      if (selectedHotspotId === hotspotId) {
        setSelectedHotspotId(null);
      }
      setFeedback({ kind: 'success', text: labels.hotspotDeletedSuccess });
    } catch {
      setFeedback({ kind: 'error', text: labels.genericError });
    } finally {
      setSavingHotspot(false);
    }
  }

  if (readyScenes.length === 0 || !activeScene) {
    return (
      <section className="rounded-3xl border border-[#e7dfd1] bg-white p-8 text-center shadow-sm">
        <Compass className="mx-auto h-8 w-8 text-[#b88a44]" />
        <p className="mt-3 text-sm text-[#5a6270]">{labels.emptyReadyScenes}</p>
      </section>
    );
  }

  return (
    <div className="space-y-6">
      {/* Bandeau sélecteur de pièces */}
      <section className="rounded-3xl border border-[#e7dfd1] bg-white p-4 shadow-sm sm:p-5">
        <div className="flex gap-3 overflow-x-auto pb-1">
          {readyScenes.map((scene) => {
            const isCurrent = scene.id === activeScene.id;
            const isEntry = scene.id === tour.initialSceneId;
            return (
              <button
                key={scene.id}
                type="button"
                onClick={() => {
                  setSelectedHotspotId(null);
                  setDraftCoords(null);
                  setPreviewInfoHotspot(null);
                  setActiveSceneId(scene.id);
                }}
                className={`group relative flex w-44 shrink-0 flex-col overflow-hidden rounded-2xl border text-left transition ${
                  isCurrent
                    ? 'border-[#14181f] ring-2 ring-[#b88a44]/60'
                    : 'border-[#e7dfd1] hover:border-[#b88a44]'
                }`}
              >
                <div className="relative h-20 w-full bg-[#14181f]/10">
                  {scene.thumbnailUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={scene.thumbnailUrl}
                      alt={scene.title}
                      className="h-full w-full object-cover"
                    />
                  ) : null}
                  {isEntry ? (
                    <span className="absolute top-1.5 left-1.5 inline-flex items-center gap-1 rounded-full bg-[#14181f]/85 px-2 py-0.5 text-[10px] font-medium text-[#d9b26f]">
                      <Star className="h-2.5 w-2.5" />
                      {labels.initialSceneBadge}
                    </span>
                  ) : null}
                </div>
                <div className="p-2.5">
                  <p className="truncate text-xs font-semibold text-[#14181f]">
                    {scene.title}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Zone interactive 360° + Inspecteur */}
      <div className="grid gap-6 lg:grid-cols-3">
        <section className="space-y-3 lg:col-span-2">
          {/* Barre d'outils mode & angle */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#e7dfd1] bg-white p-3 shadow-sm">
            <div className="flex flex-wrap items-center gap-2">
              {canWriteTours ? (
                <button
                  type="button"
                  onClick={() => {
                    setPreviewInfoHotspot(null);
                    setMode('edit');
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium transition ${
                    mode === 'edit'
                      ? 'bg-[#14181f] text-white'
                      : 'bg-[#faf7f2] text-[#14181f] hover:bg-[#efe7d8]'
                  }`}
                >
                  <Pencil className="h-3.5 w-3.5 text-[#d9b26f]" />
                  {labels.modeEdit}
                </button>
              ) : null}

              <button
                type="button"
                onClick={() => {
                  setDraftCoords(null);
                  setSelectedHotspotId(null);
                  setMode('preview');
                }}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium transition ${
                  mode === 'preview'
                    ? 'bg-[#176b54] text-white'
                    : 'bg-[#faf7f2] text-[#14181f] hover:bg-[#efe7d8]'
                }`}
              >
                <Eye className="h-3.5 w-3.5" />
                {labels.modePreview}
              </button>
            </div>

            {canWriteTours ? (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={savingAngle}
                  onClick={handleSaveCurrentViewAngle}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#e7dfd1] bg-white px-3 py-1.5 text-xs font-medium text-[#14181f] transition hover:bg-[#faf7f2] disabled:opacity-60"
                >
                  <Camera className="h-3.5 w-3.5 text-[#b88a44]" />
                  {savingAngle
                    ? labels.savingViewAngleButton
                    : labels.saveViewAngleButton}
                </button>

                {tour.initialSceneId !== activeScene.id ? (
                  <button
                    type="button"
                    disabled={savingInitialScene}
                    onClick={handleSetInitialScene}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#e7dfd1] bg-white px-3 py-1.5 text-xs font-medium text-[#14181f] transition hover:bg-[#faf7f2] disabled:opacity-60"
                  >
                    <Star className="h-3.5 w-3.5 text-[#b88a44]" />
                    {labels.setInitialSceneButton}
                  </button>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-xl bg-[#e6f4ef] px-3 py-1.5 text-xs font-medium text-[#176b54]">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {labels.initialSceneBadge}
                  </span>
                )}
              </div>
            ) : null}
          </div>

          <p className="text-xs text-[#5a6270]">
            {mode === 'edit' ? labels.clickHintEdit : labels.clickHintPreview}
          </p>

          {/* Visionneuse 360° */}
          <div className="relative overflow-hidden rounded-3xl border border-[#e7dfd1] bg-[#14181f] shadow-sm">
            {activeScene.fallbackUrl ? (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 scale-105 bg-cover bg-center opacity-40 blur-md"
                style={{ backgroundImage: `url(${activeScene.fallbackUrl})` }}
              />
            ) : null}

            <div
              ref={containerRef}
              className="relative z-10 h-[420px] w-full sm:h-[520px]"
            />

            {previewInfoHotspot ? (
              <div className="absolute bottom-14 left-4 z-20 max-w-xs rounded-2xl border border-[#e7dfd1] bg-white/95 p-4 shadow-lg backdrop-blur-sm">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[#176b54]">
                    <Info className="h-4 w-4" />
                    <span>{previewInfoHotspot.label}</span>
                  </div>
                  <button
                    type="button"
                    aria-label={labels.infoCardClose}
                    onClick={() => setPreviewInfoHotspot(null)}
                    className="rounded-lg p-1 text-[#5a6270] hover:bg-[#faf7f2]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
                {previewInfoHotspot.description ? (
                  <p className="mt-1.5 text-xs leading-relaxed text-[#5a6270]">
                    {previewInfoHotspot.description}
                  </p>
                ) : null}
              </div>
            ) : null}
          </div>
        </section>

        {/* Panneau latéral : création / édition / liste des points */}
        <aside className="space-y-4 rounded-3xl border border-[#e7dfd1] bg-white p-5 shadow-sm">
          {feedback ? (
            <div
              role={feedback.kind === 'error' ? 'alert' : 'status'}
              className={`rounded-xl border px-3.5 py-2.5 text-xs ${
                feedback.kind === 'error'
                  ? 'border-red-200 bg-red-50 text-red-700'
                  : 'border-emerald-200 bg-[#e6f4ef] text-[#176b54]'
              }`}
            >
              {feedback.text}
            </div>
          ) : null}

          {canWriteTours && (draftCoords || selectedHotspot) ? (
            <form onSubmit={handleSubmitHotspot} className="space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-[#14181f]">
                  {selectedHotspot
                    ? labels.inspectorEditTitle
                    : labels.inspectorCreateTitle}
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    setDraftCoords(null);
                    setSelectedHotspotId(null);
                  }}
                  className="text-xs text-[#5a6270] hover:underline"
                >
                  {labels.cancelButton}
                </button>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="hotspot-kind"
                  className="block text-xs font-medium text-[#14181f]"
                >
                  {labels.kindLabel}
                </label>
                <select
                  id="hotspot-kind"
                  value={formKind}
                  onChange={(e) => {
                    const next = e.target.value as HotspotKind;
                    setFormKind(next);
                    if (next === 'navigation' && !formTargetSceneId) {
                      setFormTargetSceneId(otherScenes[0]?.id ?? '');
                    }
                  }}
                  className="w-full rounded-xl border border-[#e7dfd1] bg-[#faf7f2]/60 px-3 py-2 text-xs text-[#14181f] outline-none focus:border-[#b88a44] focus:bg-white"
                >
                  {ALL_HOTSPOT_KINDS.map((k) => (
                    <option key={k} value={k}>
                      {labels.kinds[k]}
                    </option>
                  ))}
                </select>
              </div>

              {formKind === 'navigation' ? (
                <div className="space-y-1">
                  <label
                    htmlFor="hotspot-target"
                    className="block text-xs font-medium text-[#14181f]"
                  >
                    {labels.targetSceneLabel}
                  </label>
                  {otherScenes.length === 0 ? (
                    <p className="rounded-xl bg-[#faf7f2] p-2.5 text-xs text-[#8b6429]">
                      {labels.noOtherSceneWarning}
                    </p>
                  ) : (
                    <select
                      id="hotspot-target"
                      required
                      value={formTargetSceneId}
                      onChange={(e) => setFormTargetSceneId(e.target.value)}
                      className="w-full rounded-xl border border-[#e7dfd1] bg-[#faf7f2]/60 px-3 py-2 text-xs text-[#14181f] outline-none focus:border-[#b88a44] focus:bg-white"
                    >
                      <option value="">{labels.targetScenePlaceholder}</option>
                      {otherScenes.map((target) => (
                        <option key={target.id} value={target.id}>
                          {target.title}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              ) : null}

              <div className="space-y-1">
                <label
                  htmlFor="hotspot-label"
                  className="block text-xs font-medium text-[#14181f]"
                >
                  {labels.labelField}
                </label>
                <input
                  id="hotspot-label"
                  type="text"
                  required
                  maxLength={80}
                  value={formLabel}
                  onChange={(e) => setFormLabel(e.target.value)}
                  placeholder={labels.labelPlaceholder}
                  className="w-full rounded-xl border border-[#e7dfd1] bg-[#faf7f2]/60 px-3 py-2 text-xs text-[#14181f] outline-none focus:border-[#b88a44] focus:bg-white"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="hotspot-description"
                  className="block text-xs font-medium text-[#14181f]"
                >
                  {labels.descriptionLabel}
                </label>
                <textarea
                  id="hotspot-description"
                  rows={2}
                  maxLength={300}
                  value={formDescription}
                  onChange={(e) => setFormDescription(e.target.value)}
                  placeholder={labels.descriptionPlaceholder}
                  className="w-full rounded-xl border border-[#e7dfd1] bg-[#faf7f2]/60 px-3 py-2 text-xs text-[#14181f] outline-none focus:border-[#b88a44] focus:bg-white"
                />
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="submit"
                  disabled={
                    savingHotspot ||
                    (formKind === 'navigation' && otherScenes.length === 0)
                  }
                  className="flex-1 rounded-xl bg-[#14181f] px-3.5 py-2 text-xs font-medium text-white transition hover:bg-[#232a36] disabled:opacity-60"
                >
                  {selectedHotspot
                    ? labels.updateHotspotButton
                    : labels.saveHotspotButton}
                </button>

                {selectedHotspot ? (
                  <button
                    type="button"
                    disabled={savingHotspot}
                    onClick={() => handleDeleteHotspot(selectedHotspot.id)}
                    aria-label={labels.deleteHotspotButton}
                    className="inline-flex items-center gap-1 rounded-xl border border-red-200 px-3 py-2 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-60"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                ) : null}
              </div>
            </form>
          ) : (
            <div className="space-y-1.5">
              <h2 className="text-sm font-semibold text-[#14181f]">
                {labels.inspectorEmptyTitle}
              </h2>
              {canWriteTours && mode === 'edit' ? (
                <p className="text-xs text-[#5a6270]">
                  {labels.inspectorEmptyHint}
                </p>
              ) : null}
            </div>
          )}

          {/* Liste des hotspots de la scène active */}
          <div className="space-y-2 border-t border-[#e7dfd1] pt-4">
            {activeSceneHotspots.length === 0 ? (
              <p className="text-xs text-[#5a6270]">
                {labels.noHotspotsInScene}
              </p>
            ) : (
              activeSceneHotspots.map((hotspot) => {
                const targetTitle = hotspot.targetSceneId
                  ? readyScenes.find((s) => s.id === hotspot.targetSceneId)
                      ?.title
                  : null;
                const isSelected = hotspot.id === selectedHotspotId;

                return (
                  <div
                    key={hotspot.id}
                    className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-xs transition ${
                      isSelected
                        ? 'border-[#b88a44] bg-[#faf7f2]'
                        : 'border-[#e7dfd1] bg-[#faf7f2]/40'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        void markersPluginRef.current?.gotoMarker(
                          hotspot.id,
                          500
                        );
                        if (mode === 'edit' && canWriteTours) {
                          populateFormForEdit(hotspot);
                        } else if (
                          hotspot.kind === 'navigation' &&
                          hotspot.targetSceneId
                        ) {
                          handlersRef.current.onNavigateToScene(
                            hotspot.targetSceneId
                          );
                        } else {
                          setPreviewInfoHotspot(hotspot);
                        }
                      }}
                      className="flex min-w-0 flex-1 items-center gap-2 text-left"
                    >
                      <MapPin className="h-3.5 w-3.5 shrink-0 text-[#b88a44]" />
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-[#14181f]">
                          {hotspot.label}
                        </p>
                        <p className="truncate text-[11px] text-[#5a6270]">
                          {labels.kinds[hotspot.kind]}
                          {targetTitle ? ` → ${targetTitle}` : ''}
                        </p>
                      </div>
                    </button>

                    {canWriteTours ? (
                      <button
                        type="button"
                        aria-label={labels.deleteHotspotButton}
                        onClick={() => handleDeleteHotspot(hotspot.id)}
                        className="rounded-lg p-1.5 text-red-700 hover:bg-red-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    ) : null}
                  </div>
                );
              })
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}

