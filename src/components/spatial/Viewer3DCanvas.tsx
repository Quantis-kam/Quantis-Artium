'use client';

import {
  Box,
  Compass,
  Eye,
  Loader2,
  MapPin,
  RotateCcw,
  Smartphone,
  Sparkles,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import type * as ThreeTypes from 'three';
import type { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type {
  CameraPreset3D,
  FloorplanConfig3D,
  SpatialPinMetadata,
} from '@/db/schema';
import type {
  CurrencyCode,
  ResourceKind,
  SpatialFileFormat,
  SpatialPinKind,
} from '@/db/schema/enums';
import type { Dictionary } from '@/i18n';
import {
  buildProceduralPlanGroup,
  getMarkerElevation,
} from '@/lib/spatial/procedural-furniture';
import type { ImmersiveLevel } from '@/lib/spatial/schemas';

export interface SerializedSpatialPin {
  id: string;
  establishmentId: string;
  spaceId: string;
  resourceId: string | null;
  menuItemId: string | null;
  kind: SpatialPinKind;
  label: string;
  description: string | null;
  posX: number;
  posY: number;
  posZ: number;
  color: string;
  metadataJson: SpatialPinMetadata | null;
  sortOrder: number;
  resource: {
    id: string;
    code: string;
    name: string;
    kind: ResourceKind;
    capacity: number;
    basePriceMinor: number;
    currency: CurrencyCode;
    isActive: boolean;
  } | null;
  menuItem: {
    id: string;
    name: string;
    priceMinor: number;
    currency: CurrencyCode;
    isAvailable: boolean;
  } | null;
}

export interface SerializedImmersiveSpace {
  id: string;
  establishmentId: string;
  tourId: string | null;
  slug: string;
  title: string;
  description: string | null;
  level: ImmersiveLevel;
  fileFormat: SpatialFileFormat;
  hasPrimaryAsset: boolean;
  hasMobileAsset: boolean;
  fileSizeBytes: number;
  mobileFileSizeBytes: number;
  primaryAssetUrl: string | null;
  mobileAssetUrl: string | null;
  defaultCameraJson: CameraPreset3D | null;
  floorplanConfigJson: FloorplanConfig3D | null;
  isPublished: boolean;
  sortOrder: number;
  pinsCount: number;
}

type ViewMode = 'dollhouse' | 'immersion';

interface Viewer3DCanvasProps {
  space: SerializedImmersiveSpace;
  pins: SerializedSpatialPin[];
  labels: Dictionary['spatial3d'];
  establishmentSlug?: string;
  selectedPinId?: string | null;
  onSelectPin?: (pin: SerializedSpatialPin | null) => void;
  pickMode?: boolean;
  onPickPosition?: (coords: { x: number; y: number; z: number }) => void;
  heightClassName?: string;
}

interface NavigatorConnectionLike {
  saveData?: boolean;
  effectiveType?: string;
}

function detectMobileLightDefault(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  const nav = navigator as Navigator & { connection?: NavigatorConnectionLike };
  const isSmallScreen = window.innerWidth < 768;
  const isMobileUa = /Android|iPhone|iPad|iPod|Mobile/i.test(nav.userAgent);
  const saveData = Boolean(nav.connection?.saveData);
  const slowNet = ['slow-2g', '2g', '3g'].includes(
    nav.connection?.effectiveType ?? ''
  );
  return isSmallScreen || isMobileUa || saveData || slowNet;
}

function formatMinorAmount(amountMinor: number, currency: CurrencyCode): string {
  const formatted = new Intl.NumberFormat('fr-FR').format(amountMinor);
  return `${formatted} ${currency}`;
}

function disposeThreeObject(root: ThreeTypes.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as ThreeTypes.Mesh;
    if (mesh.geometry) {
      mesh.geometry.dispose();
    }
    const mat = mesh.material;
    if (Array.isArray(mat)) {
      mat.forEach((m) => m.dispose());
    } else if (mat) {
      mat.dispose();
    }
  });
}

function parseSplatGeometry(
  THREE: typeof ThreeTypes,
  arrayBuffer: ArrayBuffer,
  mobileLightMode: boolean
): ThreeTypes.BufferGeometry {
  const stride = 32;
  const totalSplats = Math.floor(arrayBuffer.byteLength / stride);
  const step = mobileLightMode && totalSplats > 2500 ? 3 : 1;
  const sampleCount = Math.max(1, Math.ceil(totalSplats / step));

  const view = new DataView(arrayBuffer);
  const positions = new Float32Array(sampleCount * 3);
  const colors = new Float32Array(sampleCount * 3);

  let outIdx = 0;
  for (let i = 0; i < totalSplats && outIdx < sampleCount; i += step) {
    const base = i * stride;
    positions[outIdx * 3] = view.getFloat32(base, true);
    positions[outIdx * 3 + 1] = view.getFloat32(base + 4, true);
    positions[outIdx * 3 + 2] = view.getFloat32(base + 8, true);

    colors[outIdx * 3] = view.getUint8(base + 24) / 255;
    colors[outIdx * 3 + 1] = view.getUint8(base + 25) / 255;
    colors[outIdx * 3 + 2] = view.getUint8(base + 26) / 255;
    outIdx += 1;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.computeBoundingSphere();
  return geometry;
}

export function Viewer3DCanvas({
  space,
  pins,
  labels,
  establishmentSlug,
  selectedPinId,
  onSelectPin,
  pickMode = false,
  onPickPosition,
  heightClassName = 'h-[440px] sm:h-[540px]',
}: Viewer3DCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const pinDomRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const cameraCommandRef = useRef<((mode: ViewMode) => void) | null>(null);
  const focusPointRef = useRef<
    ((x: number, y: number, z: number) => void) | null
  >(null);

  const [viewMode, setViewMode] = useState<ViewMode>('dollhouse');
  const viewModeRef = useRef<ViewMode>('dollhouse');
  const pickModeRef = useRef<boolean>(pickMode);
  const onPickPositionRef = useRef(onPickPosition);
  const [mobileLightMode, setMobileLightMode] = useState<boolean>(false);
  const [internalSelectedId, setInternalSelectedId] = useState<string | null>(
    null
  );
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    setMobileLightMode(detectMobileLightDefault());
  }, []);

  useEffect(() => {
    pickModeRef.current = pickMode;
    onPickPositionRef.current = onPickPosition;
  }, [pickMode, onPickPosition]);

  const activePinId =
    selectedPinId !== undefined ? selectedPinId : internalSelectedId;

  const activePin = useMemo(
    () => pins.find((pin) => pin.id === activePinId) ?? null,
    [pins, activePinId]
  );

  const handlePinSelect = (pin: SerializedSpatialPin | null) => {
    if (selectedPinId === undefined) {
      setInternalSelectedId(pin?.id ?? null);
    }
    onSelectPin?.(pin);
    if (pin && focusPointRef.current) {
      focusPointRef.current(pin.posX, pin.posY, pin.posZ);
    }
  };

  useEffect(() => {
    const mountEl = containerRef.current;
    if (!mountEl) {
      return;
    }

    let cancelled = false;
    let frameId = 0;
    let resizeObserver: ResizeObserver | null = null;
    let renderer: ThreeTypes.WebGLRenderer | null = null;
    let controls: OrbitControls | null = null;
    let scene: ThreeTypes.Scene | null = null;
    let pointerDownPos: { x: number; y: number } | null = null;

    const init = async () => {
      setLoading(true);
      setErrorMessage(null);

      try {
        const [THREE, orbitMod, gltfMod, plyMod] = await Promise.all([
          import('three'),
          import('three/examples/jsm/controls/OrbitControls.js'),
          import('three/examples/jsm/loaders/GLTFLoader.js'),
          import('three/examples/jsm/loaders/PLYLoader.js'),
        ]);

        if (cancelled) return;

        try {
          renderer = new THREE.WebGLRenderer({
            antialias: !mobileLightMode,
            powerPreference: mobileLightMode ? 'low-power' : 'high-performance',
          });
        } catch {
          setErrorMessage(labels.webglUnsupported);
          setLoading(false);
          return;
        }

        const width = Math.max(mountEl.clientWidth, 300);
        const height = Math.max(mountEl.clientHeight, 260);
        const dpr = mobileLightMode
          ? 1
          : Math.min(window.devicePixelRatio || 1, 2);

        renderer.setPixelRatio(dpr);
        renderer.setSize(width, height);
        renderer.shadowMap.enabled = !mobileLightMode;
        if (!mobileLightMode) {
          renderer.shadowMap.type = THREE.PCFSoftShadowMap;
        }
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.05;
        renderer.domElement.className = 'block h-full w-full outline-none';

        mountEl.innerHTML = '';
        mountEl.appendChild(renderer.domElement);

        scene = new THREE.Scene();
        scene.background = new THREE.Color('#0c1311');
        scene.fog = new THREE.Fog('#0c1311', 26, 75);

        const defaultCam = space.defaultCameraJson;
        const fov = defaultCam?.fov ?? 48;
        const camera = new THREE.PerspectiveCamera(
          fov,
          width / height,
          0.1,
          200
        );

        const immersionPos = defaultCam?.position ?? [9, 4.2, 10];
        const immersionTarget = defaultCam?.target ?? [0, 0.9, 0];
        const dollhousePos = defaultCam?.dollhousePosition ?? [0, 17, 12];
        const dollhouseTarget = defaultCam?.dollhouseTarget ?? [0, 0, 0];

        const initialPos =
          viewModeRef.current === 'dollhouse' ? dollhousePos : immersionPos;
        const initialTarget =
          viewModeRef.current === 'dollhouse'
            ? dollhouseTarget
            : immersionTarget;

        camera.position.set(...initialPos);

        const orbit = new orbitMod.OrbitControls(camera, renderer.domElement);
        orbit.target.set(...initialTarget);
        orbit.enableDamping = true;
        orbit.dampingFactor = 0.08;
        orbit.maxPolarAngle = Math.PI * 0.49;
        orbit.minDistance = 2;
        orbit.maxDistance = 65;
        orbit.update();
        controls = orbit;

        const ambientLight = new THREE.AmbientLight('#f7efe0', 0.85);
        scene.add(ambientLight);

        const hemiLight = new THREE.HemisphereLight('#fef7e8', '#15221e', 0.65);
        scene.add(hemiLight);

        const dirLight = new THREE.DirectionalLight('#fff6e5', 1.35);
        dirLight.position.set(11, 18, 12);
        dirLight.castShadow = !mobileLightMode;
        if (!mobileLightMode) {
          dirLight.shadow.mapSize.set(1024, 1024);
          dirLight.shadow.camera.left = -15;
          dirLight.shadow.camera.right = 15;
          dirLight.shadow.camera.top = 15;
          dirLight.shadow.camera.bottom = -15;
          dirLight.shadow.bias = -0.0005;
        }
        scene.add(dirLight);

        if (!mobileLightMode) {
          const warmFillLight = new THREE.PointLight('#ffdca8', 1.1, 24);
          warmFillLight.position.set(-4, 3.2, 2);
          scene.add(warmFillLight);

          const warmBarLight = new THREE.PointLight('#ffd294', 1.1, 20);
          warmBarLight.position.set(4.5, 3.0, 2);
          scene.add(warmBarLight);
        }

        const grid = new THREE.GridHelper(32, 32, '#28453b', '#162620');
        grid.position.y = -0.01;
        scene.add(grid);

        const modelRoot = new THREE.Group();
        scene.add(modelRoot);

        if (space.fileFormat === 'procedural_plan' && space.floorplanConfigJson) {
          const planGroup = buildProceduralPlanGroup(
            THREE,
            space.floorplanConfigJson,
            pins,
            mobileLightMode
          );
          modelRoot.add(planGroup);
        } else {
          const targetUrl =
            mobileLightMode && space.mobileAssetUrl
              ? space.mobileAssetUrl
              : (space.primaryAssetUrl ?? space.mobileAssetUrl);

          if (targetUrl) {
            const response = await fetch(targetUrl);
            if (!response.ok) {
              throw new Error(labels.loadError);
            }
            const contentType = (
              response.headers.get('content-type') ?? ''
            ).toLowerCase();
            const buffer = await response.arrayBuffer();
            if (cancelled) return;

            const isPly =
              contentType.includes('ply') || space.fileFormat === 'ply';
            const isSplat =
              space.fileFormat === 'splat' ||
              targetUrl.toLowerCase().includes('.splat');

            if (isPly) {
              const plyLoader = new plyMod.PLYLoader();
              const geometry = plyLoader.parse(buffer);
              geometry.computeVertexNormals();
              const hasColors = Boolean(geometry.getAttribute('color'));
              if (geometry.index && geometry.index.count > 0) {
                const mesh = new THREE.Mesh(
                  geometry,
                  new THREE.MeshStandardMaterial({
                    vertexColors: hasColors,
                    color: hasColors ? '#ffffff' : '#d9b26f',
                    roughness: 0.65,
                  })
                );
                modelRoot.add(mesh);
              } else {
                const points = new THREE.Points(
                  geometry,
                  new THREE.PointsMaterial({
                    size: mobileLightMode ? 0.14 : 0.11,
                    vertexColors: hasColors,
                    color: hasColors ? '#ffffff' : '#d9b26f',
                  })
                );
                modelRoot.add(points);
              }
            } else if (isSplat) {
              const geometry = parseSplatGeometry(
                THREE,
                buffer,
                mobileLightMode
              );
              const points = new THREE.Points(
                geometry,
                new THREE.PointsMaterial({
                  size: mobileLightMode ? 0.16 : 0.12,
                  vertexColors: true,
                })
              );
              modelRoot.add(points);
            } else {
              const gltfLoader = new gltfMod.GLTFLoader();
              const gltf = await new Promise<{ scene: ThreeTypes.Group }>(
                (resolve, reject) => {
                  gltfLoader.parse(buffer, '', resolve, reject);
                }
              );
              if (cancelled) return;
              modelRoot.add(gltf.scene);
            }
          } else if (space.floorplanConfigJson) {
            modelRoot.add(
              buildProceduralPlanGroup(
                THREE,
                space.floorplanConfigJson,
                pins,
                mobileLightMode
              )
            );
          }
        }

        // Visual 3D marker beacons for interactive pins (hovering cleanly above furniture)
        const pinsGroup = new THREE.Group();
        for (const pin of pins) {
          const pinColor = new THREE.Color(pin.color || '#d9b26f');
          const markerY = getMarkerElevation(pin);
          const sphere = new THREE.Mesh(
            new THREE.SphereGeometry(0.14, 12, 12),
            new THREE.MeshStandardMaterial({
              color: pinColor,
              emissive: pinColor,
              emissiveIntensity: 0.45,
            })
          );
          sphere.position.set(pin.posX, markerY, pin.posZ);
          pinsGroup.add(sphere);

          const ring = new THREE.Mesh(
            new THREE.RingGeometry(0.22, 0.3, 18),
            new THREE.MeshBasicMaterial({
              color: pinColor,
              side: THREE.DoubleSide,
              transparent: true,
              opacity: 0.72,
            })
          );
          ring.rotation.x = -Math.PI / 2;
          ring.position.set(pin.posX, 0.2, pin.posZ);
          pinsGroup.add(ring);
        }
        scene.add(pinsGroup);

        // Smooth camera interpolation state
        let targetCamPos: ThreeTypes.Vector3 | null = null;
        let targetOrbitFocus: ThreeTypes.Vector3 | null = null;

        const cancelLerp = () => {
          targetCamPos = null;
          targetOrbitFocus = null;
        };
        orbit.addEventListener('start', cancelLerp);

        cameraCommandRef.current = (mode: ViewMode) => {
          const destPos = mode === 'dollhouse' ? dollhousePos : immersionPos;
          const destFocus =
            mode === 'dollhouse' ? dollhouseTarget : immersionTarget;
          targetCamPos = new THREE.Vector3(...destPos);
          targetOrbitFocus = new THREE.Vector3(...destFocus);
        };

        focusPointRef.current = (x: number, y: number, z: number) => {
          targetOrbitFocus = new THREE.Vector3(x, y, z);
          targetCamPos = new THREE.Vector3(x + 4.5, Math.max(y + 3.2, 3.2), z + 5.2);
        };

        // Raycaster click handler for studio pickMode
        const raycaster = new THREE.Raycaster();
        const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

        const handlePointerDown = (event: PointerEvent) => {
          pointerDownPos = { x: event.clientX, y: event.clientY };
        };

        const handlePointerUp = (event: PointerEvent) => {
          if (
            !pickModeRef.current ||
            !onPickPositionRef.current ||
            !pointerDownPos ||
            !renderer
          ) {
            return;
          }
          const moved = Math.hypot(
            event.clientX - pointerDownPos.x,
            event.clientY - pointerDownPos.y
          );
          if (moved > 5) return;

          const rect = renderer.domElement.getBoundingClientRect();
          const ndc = new THREE.Vector2(
            ((event.clientX - rect.left) / rect.width) * 2 - 1,
            -((event.clientY - rect.top) / rect.height) * 2 + 1
          );
          raycaster.setFromCamera(ndc, camera);

          const hits = raycaster.intersectObjects(modelRoot.children, true);
          const point = new THREE.Vector3();
          if (hits.length > 0 && hits[0]) {
            point.copy(hits[0].point);
          } else {
            const intersected = raycaster.ray.intersectPlane(groundPlane, point);
            if (!intersected) return;
          }

          onPickPositionRef.current({
            x: Math.round(point.x * 100) / 100,
            y: Math.round(Math.max(point.y + 0.75, 0.85) * 100) / 100,
            z: Math.round(point.z * 100) / 100,
          });
        };

        renderer.domElement.addEventListener('pointerdown', handlePointerDown);
        renderer.domElement.addEventListener('pointerup', handlePointerUp);

        const projectedVec = new THREE.Vector3();
        const updateProjectedPins = () => {
          if (!renderer) return;
          const cw = renderer.domElement.clientWidth;
          const ch = renderer.domElement.clientHeight;
          for (const pin of pins) {
            const el = pinDomRefs.current.get(pin.id);
            if (!el) continue;
            projectedVec.set(pin.posX, getMarkerElevation(pin) + 0.28, pin.posZ);
            projectedVec.project(camera);
            if (projectedVec.z > 1) {
              el.style.opacity = '0';
              el.style.pointerEvents = 'none';
              continue;
            }
            const sx = (projectedVec.x * 0.5 + 0.5) * cw;
            const sy = (-projectedVec.y * 0.5 + 0.5) * ch;
            el.style.opacity = '1';
            el.style.pointerEvents = 'auto';
            el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -100%)`;
          }
        };

        const animate = () => {
          if (cancelled || !renderer || !scene) return;
          if (targetCamPos && targetOrbitFocus) {
            camera.position.lerp(targetCamPos, 0.12);
            orbit.target.lerp(targetOrbitFocus, 0.12);
            if (
              camera.position.distanceTo(targetCamPos) < 0.05 &&
              orbit.target.distanceTo(targetOrbitFocus) < 0.05
            ) {
              cancelLerp();
            }
          }
          orbit.update();
          renderer.render(scene, camera);
          updateProjectedPins();
          frameId = window.requestAnimationFrame(animate);
        };

        resizeObserver = new ResizeObserver(() => {
          if (!mountEl || !renderer) return;
          const nextW = Math.max(mountEl.clientWidth, 240);
          const nextH = Math.max(mountEl.clientHeight, 220);
          camera.aspect = nextW / nextH;
          camera.updateProjectionMatrix();
          renderer.setSize(nextW, nextH);
        });
        resizeObserver.observe(mountEl);

        setLoading(false);
        animate();

        return () => {
          renderer?.domElement.removeEventListener(
            'pointerdown',
            handlePointerDown
          );
          renderer?.domElement.removeEventListener(
            'pointerup',
            handlePointerUp
          );
          orbit.removeEventListener('start', cancelLerp);
        };
      } catch (err) {
        if (!cancelled) {
          setErrorMessage(
            err instanceof Error ? err.message : labels.loadError
          );
          setLoading(false);
        }
      }
      return undefined;
    };

    let removePointerHandlers: (() => void) | undefined;
    void init().then((cleanupFn) => {
      removePointerHandlers = cleanupFn;
    });

    return () => {
      cancelled = true;
      cameraCommandRef.current = null;
      focusPointRef.current = null;
      if (frameId) {
        window.cancelAnimationFrame(frameId);
      }
      if (resizeObserver) {
        resizeObserver.disconnect();
      }
      if (removePointerHandlers) {
        removePointerHandlers();
      }
      if (controls) {
        controls.dispose();
      }
      if (scene) {
        disposeThreeObject(scene);
      }
      if (renderer) {
        renderer.dispose();
      }
      mountEl.innerHTML = '';
    };
  }, [
    space,
    pins,
    mobileLightMode,
    labels.loadError,
    labels.webglUnsupported,
  ]);

  const switchViewMode = (mode: ViewMode) => {
    viewModeRef.current = mode;
    setViewMode(mode);
    cameraCommandRef.current?.(mode);
  };

  return (
    <div className="relative overflow-hidden rounded-2xl border border-emerald-950/20 bg-[#0c1311] text-white shadow-xl">
      {/* Top toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-[#101c18]/90 px-4 py-3 backdrop-blur">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/15 px-3 py-1 text-xs font-medium text-amber-300">
            <Sparkles className="h-3.5 w-3.5" />
            {labels.levelLabels[space.level]}
          </span>
          <span className="rounded-full bg-white/10 px-2.5 py-1 text-xs text-slate-200">
            {labels.formatLabels[space.fileFormat]}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => switchViewMode('dollhouse')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
              viewMode === 'dollhouse'
                ? 'bg-emerald-500 text-slate-950'
                : 'bg-white/10 text-slate-200 hover:bg-white/20'
            }`}
          >
            <Box className="h-3.5 w-3.5" />
            {labels.dollhouseButton}
          </button>

          <button
            type="button"
            onClick={() => switchViewMode('immersion')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
              viewMode === 'immersion'
                ? 'bg-emerald-500 text-slate-950'
                : 'bg-white/10 text-slate-200 hover:bg-white/20'
            }`}
          >
            <Eye className="h-3.5 w-3.5" />
            {labels.immersionButton}
          </button>

          <button
            type="button"
            onClick={() => cameraCommandRef.current?.(viewMode)}
            title={labels.resetCameraButton}
            className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1.5 text-xs text-slate-200 transition hover:bg-white/20"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            {labels.resetCameraButton}
          </button>

          <button
            type="button"
            onClick={() => setMobileLightMode((prev) => !prev)}
            title={labels.mobileLightHint}
            className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
              mobileLightMode
                ? 'bg-amber-400 text-slate-950'
                : 'bg-white/10 text-slate-200 hover:bg-white/20'
            }`}
          >
            <Smartphone className="h-3.5 w-3.5" />
            {mobileLightMode
              ? labels.mobileLightOnBadge
              : labels.mobileLightLabel}
          </button>
        </div>
      </div>

      {/* Canvas & Projected DOM Pins */}
      <div
        className={`relative w-full overflow-hidden ${heightClassName} ${
          pickMode ? 'cursor-crosshair' : ''
        }`}
      >
        <div ref={containerRef} className="h-full w-full" />

        {/* Projected 3D pin overlays */}
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          {pins.map((pin) => {
            const isSelected = activePin?.id === pin.id;
            return (
              <button
                key={pin.id}
                ref={(el) => {
                  if (el) {
                    pinDomRefs.current.set(pin.id, el);
                  } else {
                    pinDomRefs.current.delete(pin.id);
                  }
                }}
                type="button"
                onClick={() => handlePinSelect(pin)}
                className={`absolute top-0 left-0 inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium shadow-lg backdrop-blur transition-colors ${
                  isSelected
                    ? 'border-amber-300 bg-amber-400 text-slate-950'
                    : 'border-white/25 bg-slate-950/80 text-white hover:border-amber-300 hover:bg-slate-900'
                }`}
                style={{ opacity: 0 }}
              >
                <span
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ backgroundColor: pin.color }}
                />
                <span className="max-w-[140px] truncate">{pin.label}</span>
              </button>
            );
          })}
        </div>

        {/* Loading overlay */}
        {loading ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[#0c1311]/85 backdrop-blur-sm">
            <Loader2 className="h-8 w-8 animate-spin text-amber-300" />
            <p className="text-sm text-slate-200">{labels.loadingScene}</p>
          </div>
        ) : null}

        {/* Error / WebGL unsupported fallback */}
        {errorMessage ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[#0c1311]/95 p-6 text-center">
            <Compass className="h-8 w-8 text-amber-300" />
            <p className="max-w-md text-sm text-slate-200">{errorMessage}</p>
          </div>
        ) : null}

        {/* Selected Pin Info Drawer */}
        {activePin ? (
          <div className="absolute right-4 bottom-4 left-4 z-10 max-w-md rounded-xl border border-white/15 bg-slate-950/90 p-4 shadow-2xl backdrop-blur sm:left-auto">
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="inline-block text-[11px] font-medium tracking-wide text-amber-300 uppercase">
                  {labels.pinKindLabels[activePin.kind]}
                </span>
                <h4 className="mt-0.5 text-base font-semibold text-white">
                  {activePin.label}
                </h4>
              </div>
              <button
                type="button"
                onClick={() => handlePinSelect(null)}
                aria-label={labels.closePinButton}
                className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {activePin.description ? (
              <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                {activePin.description}
              </p>
            ) : null}

            {activePin.resource ? (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white/5 px-3 py-2 text-xs">
                <span className="text-slate-200">
                  {labels.capacityPrefix} {activePin.resource.capacity}{' '}
                  {labels.capacitySuffix}
                </span>
                {activePin.resource.basePriceMinor > 0 ? (
                  <span className="font-semibold text-amber-300">
                    {labels.priceFromPrefix}{' '}
                    {formatMinorAmount(
                      activePin.resource.basePriceMinor,
                      activePin.resource.currency
                    )}
                  </span>
                ) : null}
              </div>
            ) : null}

            {activePin.menuItem ? (
              <div className="mt-3 flex items-center justify-between rounded-lg bg-white/5 px-3 py-2 text-xs">
                <span className="text-slate-200">{activePin.menuItem.name}</span>
                <span className="font-semibold text-amber-300">
                  {formatMinorAmount(
                    activePin.menuItem.priceMinor,
                    activePin.menuItem.currency
                  )}
                </span>
              </div>
            ) : null}

            {establishmentSlug && activePin.resourceId ? (
              <Link
                href={`/reserver/${establishmentSlug}?resourceId=${encodeURIComponent(activePin.resourceId)}`}
                className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-500 px-3 py-2 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400"
              >
                <MapPin className="h-3.5 w-3.5" />
                {labels.reservePinCta}
              </Link>
            ) : null}

            {establishmentSlug && activePin.menuItemId ? (
              <Link
                href={`/menu/${establishmentSlug}`}
                className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-amber-400 px-3 py-2 text-xs font-semibold text-slate-950 transition hover:bg-amber-300"
              >
                {labels.menuPinCta}
              </Link>
            ) : null}
          </div>
        ) : null}
      </div>

      {/* Footer / Pin Quick Pills */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 bg-[#101c18]/90 px-4 py-2.5 text-xs text-slate-300">
        <span>{pickMode ? labels.pickPositionHint : labels.interactionHint}</span>
        {pins.length > 0 ? (
          <div className="flex flex-wrap items-center gap-1.5">
            {pins.map((pin) => (
              <button
                key={pin.id}
                type="button"
                onClick={() => handlePinSelect(pin)}
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium transition ${
                  activePin?.id === pin.id
                    ? 'bg-amber-400 text-slate-950'
                    : 'bg-white/10 text-slate-200 hover:bg-white/20'
                }`}
              >
                {pin.label}
              </button>
            ))}
          </div>
        ) : (
          <span className="text-slate-400">{labels.noPins}</span>
        )}
      </div>
    </div>
  );
}
