'use client';

import {
  ArrowLeft,
  Check,
  Crosshair,
  ExternalLink,
  Globe,
  MapPin,
  Plus,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import Link from 'next/link';
import { useCallback, useState, type ChangeEvent, type FormEvent } from 'react';
import type { SpatialPinKind } from '@/db/schema/enums';
import type { Dictionary } from '@/i18n';
import { getPublic3DSpacePath } from '@/lib/qr';
import type { ImmersiveLevel } from '@/lib/spatial/schemas';
import {
  Viewer3DCanvas,
  type SerializedImmersiveSpace,
  type SerializedSpatialPin,
} from './Viewer3DCanvas';

export interface StudioResourceOption {
  id: string;
  code: string;
  name: string;
}

export interface StudioMenuItemOption {
  id: string;
  name: string;
}

type PinShape = 'beacon' | 'table_round' | 'table_rect' | 'bed';

interface SpatialSpaceEditorClientProps {
  establishmentId: string;
  establishmentSlug: string;
  establishmentName: string;
  canWrite: boolean;
  canPublish: boolean;
  initialSpace: SerializedImmersiveSpace;
  initialPins: SerializedSpatialPin[];
  resources: StudioResourceOption[];
  menuItems: StudioMenuItemOption[];
  labels: Dictionary['spatialWorkspace'];
  spatialLabels: Dictionary['spatial3d'];
}

export function SpatialSpaceEditorClient({
  establishmentId,
  establishmentSlug,
  establishmentName,
  canWrite,
  canPublish,
  initialSpace,
  initialPins,
  resources,
  menuItems,
  labels,
  spatialLabels,
}: SpatialSpaceEditorClientProps) {
  const [space, setSpace] = useState<SerializedImmersiveSpace>(initialSpace);
  const [pins, setPins] = useState<SerializedSpatialPin[]>(initialPins);
  const [selectedPinId, setSelectedPinId] = useState<string | null>(null);

  // Métadonnées & dimensions plan 3D
  const [title, setTitle] = useState(initialSpace.title);
  const [description, setDescription] = useState(
    initialSpace.description ?? ''
  );
  const [level, setLevel] = useState<ImmersiveLevel>(initialSpace.level);
  const [widthMeters, setWidthMeters] = useState(
    String(initialSpace.floorplanConfigJson?.widthMeters ?? 16)
  );
  const [depthMeters, setDepthMeters] = useState(
    String(initialSpace.floorplanConfigJson?.depthMeters ?? 12)
  );
  const [wallHeightMeters, setWallHeightMeters] = useState(
    String(initialSpace.floorplanConfigJson?.wallHeightMeters ?? 3.0)
  );

  // Placement repères
  const [pickMode, setPickMode] = useState(false);
  const [pinKind, setPinKind] = useState<SpatialPinKind>('resource');
  const [pinLabel, setPinLabel] = useState('');
  const [pinDescription, setPinDescription] = useState('');
  const [pinResourceId, setPinResourceId] = useState('');
  const [pinMenuItemId, setPinMenuItemId] = useState('');
  const [pinShape, setPinShape] = useState<PinShape>('table_round');
  const [pinColor, setPinColor] = useState('#d9b26f');
  const [posX, setPosX] = useState('0');
  const [posY, setPosY] = useState('0.9');
  const [posZ, setPosZ] = useState('0');

  const [savingMeta, setSavingMeta] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [uploadingVariant, setUploadingVariant] = useState<
    'primary' | 'mobile' | null
  >(null);
  const [savingPin, setSavingPin] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handlePickPosition = useCallback(
    (coords: { x: number; y: number; z: number }) => {
      setPosX(String(coords.x));
      setPosY(String(coords.y));
      setPosZ(String(coords.z));
    },
    []
  );

  async function handleSaveMeta(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!canWrite) return;
    setErrorMessage(null);
    setStatusMessage(null);
    setSavingMeta(true);
    try {
      const nextFloorplan =
        space.fileFormat === 'procedural_plan' || space.floorplanConfigJson
          ? {
              ...(space.floorplanConfigJson ?? {}),
              widthMeters: Number.parseFloat(widthMeters) || 16,
              depthMeters: Number.parseFloat(depthMeters) || 12,
              wallHeightMeters: Number.parseFloat(wallHeightMeters) || 3.0,
            }
          : undefined;

      const res = await fetch(
        `/api/establishments/${encodeURIComponent(establishmentId)}/spaces-3d/${encodeURIComponent(space.id)}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title,
            description: description.trim() ? description.trim() : null,
            level,
            ...(nextFloorplan ? { floorplanConfigJson: nextFloorplan } : {}),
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
      setSpace(data.space);
      setStatusMessage(labels.metaSaved);
    } catch {
      setErrorMessage(labels.genericError);
    } finally {
      setSavingMeta(false);
    }
  }

  async function handleTogglePublish() {
    if (!canPublish) return;
    setErrorMessage(null);
    setStatusMessage(null);
    setPublishing(true);
    try {
      const res = await fetch(
        `/api/establishments/${encodeURIComponent(establishmentId)}/spaces-3d/${encodeURIComponent(space.id)}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ isPublished: !space.isPublished }),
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
      setSpace(data.space);
      setStatusMessage(labels.metaSaved);
    } catch {
      setErrorMessage(labels.genericError);
    } finally {
      setPublishing(false);
    }
  }

  async function handleAssetUpload(
    variant: 'primary' | 'mobile',
    e: ChangeEvent<HTMLInputElement>
  ) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !canWrite) return;

    setErrorMessage(null);
    setStatusMessage(null);
    setUploadingVariant(variant);
    try {
      const formData = new FormData();
      formData.set('variant', variant);
      formData.set('file', file);

      const res = await fetch(
        `/api/establishments/${encodeURIComponent(establishmentId)}/spaces-3d/${encodeURIComponent(space.id)}/asset`,
        { method: 'POST', body: formData }
      );
      const data = (await res.json()) as {
        space?: SerializedImmersiveSpace;
        error?: { message?: string };
      };
      if (!res.ok || !data.space) {
        setErrorMessage(data.error?.message ?? labels.genericError);
        return;
      }
      setSpace(data.space);
      setStatusMessage(labels.uploadSuccess);
    } catch {
      setErrorMessage(labels.genericError);
    } finally {
      setUploadingVariant(null);
    }
  }

  async function handleAddPin(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!canWrite) return;
    setErrorMessage(null);
    setStatusMessage(null);
    setSavingPin(true);
    try {
      const res = await fetch(
        `/api/establishments/${encodeURIComponent(establishmentId)}/spaces-3d/${encodeURIComponent(space.id)}/pins`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            kind: pinKind,
            label: pinLabel,
            description: pinDescription.trim() ? pinDescription.trim() : null,
            resourceId: pinResourceId || null,
            menuItemId: pinMenuItemId || null,
            posX: Number.parseFloat(posX) || 0,
            posY: Number.parseFloat(posY) || 0.9,
            posZ: Number.parseFloat(posZ) || 0,
            color: pinColor,
            metadataJson: { shape: pinShape },
          }),
        }
      );
      const data = (await res.json()) as {
        pin?: SerializedSpatialPin;
        error?: { message?: string };
      };
      if (!res.ok || !data.pin) {
        setErrorMessage(data.error?.message ?? labels.genericError);
        return;
      }
      setPins((prev) => [...prev, data.pin!]);
      setSelectedPinId(data.pin.id);
      setPinLabel('');
      setPinDescription('');
      setPickMode(false);
      setStatusMessage(labels.pinCreated);
    } catch {
      setErrorMessage(labels.genericError);
    } finally {
      setSavingPin(false);
    }
  }

  async function handleDeletePin(pinId: string) {
    if (!canWrite) return;
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const res = await fetch(
        `/api/establishments/${encodeURIComponent(establishmentId)}/spaces-3d/${encodeURIComponent(space.id)}/pins/${encodeURIComponent(pinId)}`,
        { method: 'DELETE' }
      );
      if (!res.ok) {
        const data = (await res.json()) as { error?: { message?: string } };
        setErrorMessage(data.error?.message ?? labels.genericError);
        return;
      }
      setPins((prev) => prev.filter((p) => p.id !== pinId));
      if (selectedPinId === pinId) {
        setSelectedPinId(null);
      }
      setStatusMessage(labels.pinDeleted);
    } catch {
      setErrorMessage(labels.genericError);
    }
  }

  return (
    <div className="space-y-6">
      <section className="qa-obsidian-stage rounded-[2rem] p-6 text-white shadow-xl sm:p-8">
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-4">
          <div>
            <Link
              href="/espace/3d"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#dfc084] transition hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              {labels.backToStudioList}
            </Link>
            <h1 className="font-display mt-1.5 text-2xl font-bold tracking-tight text-white sm:text-3xl">
              {space.title} · {establishmentName}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {space.isPublished ? (
              <Link
                href={getPublic3DSpacePath(establishmentSlug, space.slug)}
                target="_blank"
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.08] px-3.5 py-2 text-xs font-semibold text-white transition hover:border-[#dfc084]/45"
              >
                <ExternalLink className="h-3.5 w-3.5 text-[#dfc084]" />
                {labels.openPublicViewButton}
              </Link>
            ) : null}

            {canPublish ? (
              <button
                type="button"
                disabled={publishing}
                onClick={() => void handleTogglePublish()}
                className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition disabled:opacity-50 ${
                  space.isPublished
                    ? 'border border-white/15 bg-white/[0.08] text-white hover:border-[#dfc084]/45'
                    : 'qa-gold-btn'
                }`}
              >
                <Globe className="h-3.5 w-3.5" />
                {publishing
                  ? labels.publishing
                  : space.isPublished
                    ? labels.unpublishButton
                    : labels.publishButton}
              </button>
            ) : null}
          </div>
        </div>
      </section>

      {!canPublish && canWrite ? (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-800">
          {labels.publishForbiddenNotice}
        </div>
      ) : null}

      {statusMessage ? (
        <div className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800">
          <Check className="h-4 w-4 shrink-0" />
          {statusMessage}
        </div>
      ) : null}

      {errorMessage ? (
        <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-700">
          {errorMessage}
        </div>
      ) : null}

      {/* Aperçu WebGL interactive + mode capture de position */}
      <div className="space-y-2.5">
        {canWrite ? (
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setPickMode((prev) => !prev)}
              className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                pickMode
                  ? 'bg-amber-400 text-slate-950 shadow'
                  : 'border border-[#e7dfd1] bg-white text-[#14181f] hover:border-[#b88a44]'
              }`}
            >
              <Crosshair className="h-3.5 w-3.5" />
              {pickMode ? labels.pickModeOn : labels.pickModeOff}
            </button>
          </div>
        ) : null}

        <Viewer3DCanvas
          space={space}
          pins={pins}
          labels={spatialLabels}
          establishmentSlug={establishmentSlug}
          selectedPinId={selectedPinId}
          onSelectPin={(pin) => setSelectedPinId(pin?.id ?? null)}
          pickMode={canWrite && pickMode}
          onPickPosition={handlePickPosition}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Colonne gauche : Modèles binaires + Paramètres & Dimensions */}
        <div className="space-y-6">
          <section className="rounded-3xl border border-[#e7dfd1] bg-white p-6 shadow-sm">
            <h2 className="text-base font-semibold text-[#14181f]">
              {labels.uploadSectionTitle}
            </h2>
            <p className="mt-1 text-xs text-[#5a6270]">
              {labels.uploadSectionHint}
            </p>

            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              {(['primary', 'mobile'] as const).map((variant) => {
                const hasAsset =
                  variant === 'primary'
                    ? space.hasPrimaryAsset
                    : space.hasMobileAsset;
                const bytes =
                  variant === 'primary'
                    ? space.fileSizeBytes
                    : space.mobileFileSizeBytes;

                return (
                  <div
                    key={variant}
                    className="rounded-2xl border border-[#e7dfd1] bg-[#faf7f2] p-4"
                  >
                    <p className="text-xs font-semibold text-[#14181f]">
                      {variant === 'primary'
                        ? labels.primaryVariantLabel
                        : labels.mobileVariantLabel}
                    </p>
                    <p className="mt-1 text-xs text-[#5a6270]">
                      {hasAsset
                        ? `${Math.max(1, Math.round(bytes / 1024))} Ko`
                        : labels.noAssetUploaded}
                    </p>
                    {canWrite ? (
                      <label className="mt-3 inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#14181f] px-3 py-1.5 text-xs font-medium text-white transition hover:bg-[#232a36]">
                        <Upload className="h-3.5 w-3.5 text-[#d9b26f]" />
                        {uploadingVariant === variant
                          ? labels.uploadingAsset
                          : labels.chooseFileButton}
                        <input
                          type="file"
                          accept=".glb,.gltf,.ply,.splat"
                          className="hidden"
                          disabled={uploadingVariant !== null}
                          onChange={(e) => void handleAssetUpload(variant, e)}
                        />
                      </label>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </section>

          <section className="rounded-3xl border border-[#e7dfd1] bg-white p-6 shadow-sm">
            <h2 className="text-base font-semibold text-[#14181f]">
              {labels.editMetaTitle}
            </h2>
            <form onSubmit={handleSaveMeta} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#5a6270]">
                  {labels.titleLabel}
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  disabled={!canWrite}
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
                  disabled={!canWrite}
                  className="mt-1 w-full rounded-xl border border-[#e7dfd1] bg-[#faf7f2] px-3 py-2 text-sm text-[#14181f]"
                >
                  <option value="model_3d">
                    {spatialLabels.levelLabels.model_3d}
                  </option>
                  <option value="scan_3d">
                    {spatialLabels.levelLabels.scan_3d}
                  </option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#5a6270]">
                  {labels.descriptionLabel}
                </label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  disabled={!canWrite}
                  className="mt-1 w-full rounded-xl border border-[#e7dfd1] bg-[#faf7f2] px-3 py-2 text-sm text-[#14181f]"
                />
              </div>

              {space.fileFormat === 'procedural_plan' ||
              space.floorplanConfigJson ? (
                <div className="rounded-2xl border border-[#efe8da] bg-[#faf7f2] p-4">
                  <p className="text-xs font-semibold text-[#14181f]">
                    {labels.floorplanSectionTitle}
                  </p>
                  <div className="mt-3 grid grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[11px] text-[#5a6270]">
                        {labels.floorplanWidthLabel}
                      </label>
                      <input
                        type="number"
                        min={2}
                        max={200}
                        step={0.5}
                        value={widthMeters}
                        onChange={(e) => setWidthMeters(e.target.value)}
                        disabled={!canWrite}
                        className="mt-1 w-full rounded-lg border border-[#e7dfd1] bg-white px-2.5 py-1.5 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-[#5a6270]">
                        {labels.floorplanDepthLabel}
                      </label>
                      <input
                        type="number"
                        min={2}
                        max={200}
                        step={0.5}
                        value={depthMeters}
                        onChange={(e) => setDepthMeters(e.target.value)}
                        disabled={!canWrite}
                        className="mt-1 w-full rounded-lg border border-[#e7dfd1] bg-white px-2.5 py-1.5 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-[#5a6270]">
                        {labels.floorplanWallHeightLabel}
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={15}
                        step={0.2}
                        value={wallHeightMeters}
                        onChange={(e) => setWallHeightMeters(e.target.value)}
                        disabled={!canWrite}
                        className="mt-1 w-full rounded-lg border border-[#e7dfd1] bg-white px-2.5 py-1.5 text-xs"
                      />
                    </div>
                  </div>
                </div>
              ) : null}

              {canWrite ? (
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={savingMeta}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#14181f] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#232a36]"
                  >
                    <Save className="h-3.5 w-3.5 text-[#d9b26f]" />
                    {savingMeta ? labels.savingMeta : labels.saveMetaButton}
                  </button>
                </div>
              ) : null}
            </form>
          </section>
        </div>

        {/* Colonne droite : Repères 3D (tables, chambres, spécialités) */}
        <section className="space-y-5 rounded-3xl border border-[#e7dfd1] bg-white p-6 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-[#14181f]">
              {labels.pinsSectionTitle} ({pins.length})
            </h2>
          </div>

          {canWrite ? (
            <form
              onSubmit={handleAddPin}
              className="space-y-3 rounded-2xl border border-[#efe8da] bg-[#faf7f2] p-4"
            >
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-[11px] font-medium text-[#5a6270]">
                    {labels.pinKindLabel}
                  </label>
                  <select
                    value={pinKind}
                    onChange={(e) =>
                      setPinKind(e.target.value as SpatialPinKind)
                    }
                    className="mt-1 w-full rounded-xl border border-[#e7dfd1] bg-white px-2.5 py-2 text-xs"
                  >
                    {(
                      ['resource', 'menu_spot', 'camera_preset', 'info'] as const
                    ).map((k) => (
                      <option key={k} value={k}>
                        {spatialLabels.pinKindLabels[k]}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-[#5a6270]">
                    {labels.pinLabelField}
                  </label>
                  <input
                    type="text"
                    required
                    value={pinLabel}
                    onChange={(e) => setPinLabel(e.target.value)}
                    placeholder={labels.pinLabelPlaceholder}
                    className="mt-1 w-full rounded-xl border border-[#e7dfd1] bg-white px-2.5 py-2 text-xs"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-[#5a6270]">
                    {labels.pinResourceLabel}
                  </label>
                  <select
                    value={pinResourceId}
                    onChange={(e) => setPinResourceId(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#e7dfd1] bg-white px-2.5 py-2 text-xs"
                  >
                    <option value="">{labels.pinNoneOption}</option>
                    {resources.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.code} — {r.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-[#5a6270]">
                    {labels.pinMenuItemLabel}
                  </label>
                  <select
                    value={pinMenuItemId}
                    onChange={(e) => setPinMenuItemId(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#e7dfd1] bg-white px-2.5 py-2 text-xs"
                  >
                    <option value="">{labels.pinNoneOption}</option>
                    {menuItems.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-[#5a6270]">
                    {labels.pinShapeLabel}
                  </label>
                  <select
                    value={pinShape}
                    onChange={(e) => setPinShape(e.target.value as PinShape)}
                    className="mt-1 w-full rounded-xl border border-[#e7dfd1] bg-white px-2.5 py-2 text-xs"
                  >
                    {(['beacon', 'table_round', 'table_rect', 'bed'] as const).map(
                      (sh) => (
                        <option key={sh} value={sh}>
                          {labels.pinShapes[sh]}
                        </option>
                      )
                    )}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-[#5a6270]">
                    {labels.pinColorLabel}
                  </label>
                  <input
                    type="color"
                    value={pinColor}
                    onChange={(e) => setPinColor(e.target.value)}
                    className="mt-1 h-9 w-full cursor-pointer rounded-xl border border-[#e7dfd1] bg-white p-1"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-[11px] text-[#5a6270]">
                    {labels.pinPosX}
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    value={posX}
                    onChange={(e) => setPosX(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#e7dfd1] bg-white px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[#5a6270]">
                    {labels.pinPosY}
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    value={posY}
                    onChange={(e) => setPosY(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#e7dfd1] bg-white px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[#5a6270]">
                    {labels.pinPosZ}
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    value={posZ}
                    onChange={(e) => setPosZ(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#e7dfd1] bg-white px-2.5 py-1.5 text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[#5a6270]">
                  {labels.pinDescLabel}
                </label>
                <input
                  type="text"
                  value={pinDescription}
                  onChange={(e) => setPinDescription(e.target.value)}
                  placeholder={labels.pinDescPlaceholder}
                  className="mt-1 w-full rounded-xl border border-[#e7dfd1] bg-white px-2.5 py-2 text-xs"
                />
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={savingPin}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#14181f] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#232a36]"
                >
                  <Plus className="h-3.5 w-3.5 text-[#d9b26f]" />
                  {savingPin ? labels.savingPin : labels.savePinButton}
                </button>
              </div>
            </form>
          ) : null}

          <div className="space-y-2.5">
            {pins.length === 0 ? (
              <p className="text-xs text-[#5a6270]">{spatialLabels.noPins}</p>
            ) : (
              pins.map((pin) => (
                <div
                  key={pin.id}
                  onClick={() => setSelectedPinId(pin.id)}
                  className={`flex cursor-pointer items-center justify-between gap-3 rounded-2xl border p-3.5 transition ${
                    selectedPinId === pin.id
                      ? 'border-[#14181f] bg-[#faf7f2]'
                      : 'border-[#efe8da] bg-white hover:border-[#b88a44]'
                  }`}
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: pin.color }}
                      />
                      <span className="truncate text-xs font-semibold text-[#14181f]">
                        {pin.label}
                      </span>
                    </div>
                    <p className="flex flex-wrap items-center gap-2 text-[11px] text-[#5a6270]">
                      <span>{spatialLabels.pinKindLabels[pin.kind]}</span>
                      <span>
                        ({pin.posX.toFixed(1)}, {pin.posY.toFixed(1)},{' '}
                        {pin.posZ.toFixed(1)})
                      </span>
                      {pin.resource ? (
                        <span className="inline-flex items-center gap-1 text-[#176b54]">
                          <MapPin className="h-3 w-3" />
                          {pin.resource.code}
                        </span>
                      ) : null}
                    </p>
                  </div>

                  {canWrite ? (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleDeletePin(pin.id);
                      }}
                      className="rounded-lg border border-red-200 px-2.5 py-1 text-[11px] font-medium text-red-700 hover:bg-red-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  ) : null}
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

