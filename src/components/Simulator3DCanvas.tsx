import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Check,
  Crosshair,
  FileJson,
  Grid,
  Hand,
  Maximize2,
  MousePointer,
  Plus,
  Redo2,
  RotateCcw,
  RotateCw,
  SlidersHorizontal,
  Undo2,
} from 'lucide-react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  BOARD_H,
  BOARD_W,
  BOARD_X,
  BOARD_Y,
} from '../sim/breadboardLayout';
import { useIde } from '../state/useIdeStore';
import type { PlacedComponent, WireConnection } from '../types/models';
import {
  buildBreadboard3D,
  buildComponent3D,
  buildMcuBoard3D,
  buildWires3DGroup,
  disposeObject3D,
  getSupportSurfaceY,
  SCALE_3D,
  toSceneX,
  toSceneZ,
  updateMcuBoard3D,
  WORLD_CENTER_X,
  WORLD_CENTER_Y,
  type Board3DHandle,
  type Component3DHandle,
  type Wire3DHandle,
} from './sim3d/componentMeshes';
import {
  createWorkbenchMatTexture,
  createWorkbenchNormalTexture,
  detectLowPowerDevice,
  detectSoftwareWebGl,
} from './sim3d/texturesAndMaterials';
import { ComponentLibraryPane } from './ComponentLibraryPane';
import { ComponentPropertiesModal } from './ComponentPropertiesModal';
import { export3dCanvasToPngFile, exportWiringDiagramJsonFile } from './circuitPngExport';
import type { Export3dConfiguredDetail } from './ExportConfigModal';
import { SimulationTransportBar } from './SimulationTransportBar';
import { SimulatorMoreMenu } from './SimulatorMoreMenu';

type ViewPreset = 'ISO' | 'TOP' | 'SIDE' | 'BOARD';
type PointerMode3D = 'ORBIT' | 'MOVE';

const PRESET_OFFSETS: Record<ViewPreset, THREE.Vector3> = {
  ISO: new THREE.Vector3(11, 24, 27),
  TOP: new THREE.Vector3(0, 39, 0.08),
  SIDE: new THREE.Vector3(31, 12, 15),
  BOARD: new THREE.Vector3(-2, 12.5, 11.5),
};

// Pre-allocated scratch helpers (never allocate inside animation loop)
const _scratchBox = new THREE.Box3();
const _scratchCenter = new THREE.Vector3();
const _scratchSize = new THREE.Vector3();
const _scratchDir = new THREE.Vector3();
const _scratchPulsePos = new THREE.Vector3();
const _dragPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.7);
const _dragIntersect = new THREE.Vector3();

export const Simulator3DCanvas: React.FC = () => {
  const {
    state,
    selectedBoard,
    t,
    setSimViewMode,
    setSimZoomPct,
    returnToMainWorkspace,
    updateComponentRuntime,
    moveComponent,
    snapComponentToHole,
    rotateComponent,
    canUndoCircuit,
    canRedoCircuit,
    undoCircuit,
    redoCircuit,
    pushCircuitUndoSnapshot,
    setShowExportConfig,
  } = useIde();

  const mountRef = useRef<HTMLDivElement | null>(null);
  const [activePreset, setActivePreset] = useState<ViewPreset>('ISO');
  const [pointerMode, setPointerMode] = useState<PointerMode3D>('ORBIT');
  const [zoomPreset, setZoomPreset] = useState<number>(1);
  const [selectedCompId, setSelectedCompId] = useState<string | null>(null);
  const [editingPropsCompId, setEditingPropsCompId] = useState<string | null>(null);
  const [showPalette, setShowPalette] = useState(false);
  const [webglError, setWebglError] = useState<string | null>(null);
  const [contextLost, setContextLost] = useState(false);
  const [isExportingPng, setIsExportingPng] = useState(false);
  const [pngExportSuccess, setPngExportSuccess] = useState(false);
  const [jsonExportSuccess, setJsonExportSuccess] = useState(false);

  // Refs bridging React state -> imperative Three.js scene & rAF loop
  const latestRef = useRef({
    state,
    selectedBoard,
    selectedCompId,
    pointerMode,
    updateComponentRuntime,
    moveComponent,
    snapComponentToHole,
    pushCircuitUndoSnapshot,
  });
  latestRef.current = {
    state,
    selectedBoard,
    selectedCompId,
    pointerMode,
    updateComponentRuntime,
    moveComponent,
    snapComponentToHole,
    pushCircuitUndoSnapshot,
  };

  const threeRef = useRef<{
    renderer: THREE.WebGLRenderer;
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    controls: OrbitControls;
    workbenchMat: THREE.MeshStandardMaterial;
    workbenchTex: THREE.CanvasTexture;
    hemiLight: THREE.HemisphereLight;
    keyLight: THREE.DirectionalLight;
    boardHandle: Board3DHandle | null;
    breadboardGroup: THREE.Group;
    componentsGroup: THREE.Group;
    compMap: Map<
      string,
      { handle: Component3DHandle; defId: string; polarized?: boolean; surfaceY: number }
    >;
    wiresGroup: THREE.Group | null;
    wireHandles: Wire3DHandle[];
    maxAniso: number;
    isSoftwareGl: boolean;
    lowQuality: boolean;
    dirty: boolean;
    requestRender: () => void;
    camTransition: {
      active: boolean;
      goalPos: THREE.Vector3;
      goalTarget: THREE.Vector3;
    };
  } | null>(null);

  const pushButtonTimerRef = useRef<number | null>(null);
  const activePushIdRef = useRef<string | null>(null);

  const schedulePushRelease = useCallback((compId: string, minHoldMs: number) => {
    if (pushButtonTimerRef.current !== null) {
      window.clearTimeout(pushButtonTimerRef.current);
      pushButtonTimerRef.current = null;
    }
    const releaseNow = () => {
      pushButtonTimerRef.current = null;
      if (activePushIdRef.current === compId) {
        activePushIdRef.current = null;
      }
      latestRef.current.updateComponentRuntime(compId, (rt) =>
        rt.pressed ? { ...rt, pressed: false } : rt
      );
    };
    if (minHoldMs <= 0) {
      releaseNow();
    } else {
      pushButtonTimerRef.current = window.setTimeout(releaseNow, minHoldMs);
    }
  }, []);

  useEffect(() => {
    return () => {
      if (pushButtonTimerRef.current !== null) {
        window.clearTimeout(pushButtonTimerRef.current);
      }
    };
  }, []);

  // Initialize Three.js WebGL Scene
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGl();
    const isLowPower = detectLowPowerDevice();
    const lowQuality = isSoftwareGl || isLowPower;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
        alpha: false,
      });
    } catch (err) {
      setWebglError(err instanceof Error ? err.message : 'WebGL unavailable');
      return;
    }

    setWebglError(null);
    const dpr = window.devicePixelRatio || 1;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.setPixelRatio(
      isSoftwareGl ? 1 : isLowPower ? Math.min(dpr, 1.25) : Math.min(dpr, 1.75)
    );
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = isLowPower ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;

    const initW = Math.max(120, container.clientWidth);
    const initH = Math.max(120, container.clientHeight);
    renderer.setSize(initW, initH, false);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.touchAction = 'none';
    container.appendChild(renderer.domElement);

    const maxAniso = isSoftwareGl
      ? 1
      : isLowPower
      ? Math.min(4, renderer.capabilities.getMaxAnisotropy())
      : Math.min(8, renderer.capabilities.getMaxAnisotropy());
    const isDark = latestRef.current.state.theme !== 'LIGHT';
    const bgHex = isDark ? 0x0b1220 : 0xdbe4ee;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(bgHex);
    scene.fog = new THREE.FogExp2(bgHex, 0.0075);

    // Procedural Studio IBL Environment for crisp metallic & glossy clearcoat reflections
    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();
    pmrem.dispose();

    // 38 deg CAD lens prevents wide-angle corner warping when orbiting
    const camera = new THREE.PerspectiveCamera(38, initW / initH, 0.1, 260);
    const defaultTarget = new THREE.Vector3(-1.2, 0.45, 1.5);
    camera.position.copy(defaultTarget).add(PRESET_OFFSETS.ISO);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.copy(defaultTarget);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.085;
    controls.minDistance = 5.5;
    controls.maxDistance = 75;
    controls.maxPolarAngle = Math.PI * 0.465;
    controls.screenSpacePanning = false;
    controls.update();

    // Studio 3-Point Lighting Setup (Warm Desk Key + Sky Hemisphere + Cool Rim + Front Bounce)
    const hemiLight = new THREE.HemisphereLight(
      isDark ? 0xe0f2fe : 0xf8fafc,
      isDark ? 0x1e293b : 0x64748b,
      isDark ? 0.82 : 0.95
    );
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff5e4, 2.25);
    keyLight.position.set(16, 30, 18);
    keyLight.target.position.set(-1.2, 0, 1.5);
    scene.add(keyLight.target);
    keyLight.castShadow = !isSoftwareGl;
    const shadowRes = isLowPower ? 768 : 1536;
    keyLight.shadow.mapSize.set(shadowRes, shadowRes);
    keyLight.shadow.camera.left = -28;
    keyLight.shadow.camera.right = 28;
    keyLight.shadow.camera.top = 28;
    keyLight.shadow.camera.bottom = -28;
    keyLight.shadow.camera.near = 4;
    keyLight.shadow.camera.far = 85;
    keyLight.shadow.bias = -0.0004;
    keyLight.shadow.normalBias = 0.024;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x93c5fd, 0.95);
    rimLight.position.set(-20, 15, -18);
    scene.add(rimLight);

    const fillLight = new THREE.DirectionalLight(0xfef2f2, 0.5);
    fillLight.position.set(0, 14, 26);
    scene.add(fillLight);

    // ESD Cutting-Mat Workbench Floor with tangent-space normal relief & anodized rim
    const workbenchTex = createWorkbenchMatTexture(isDark, maxAniso);
    const workbenchNormal = createWorkbenchNormalTexture(maxAniso);
    const workbenchMat = new THREE.MeshStandardMaterial({
      map: workbenchTex,
      normalMap: workbenchNormal,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughness: 0.82,
      metalness: 0.05,
    });
    const workbenchPlane = new THREE.Mesh(new THREE.PlaneGeometry(150, 120), workbenchMat);
    workbenchPlane.rotation.x = -Math.PI / 2;
    workbenchPlane.position.y = -0.005;
    workbenchPlane.receiveShadow = !isSoftwareGl;
    scene.add(workbenchPlane);

    const frameBezel = new THREE.Mesh(
      new THREE.BoxGeometry(152, 0.25, 122),
      new THREE.MeshStandardMaterial({ color: 0x090d14, roughness: 0.65, metalness: 0.35 })
    );
    frameBezel.position.y = -0.135;
    scene.add(frameBezel);

    // Breadboard + Dynamic Groups
    const breadboardGroup = buildBreadboard3D(
      maxAniso,
      lowQuality,
      latestRef.current.state.breadboardColor
    );
    scene.add(breadboardGroup);

    const componentsGroup = new THREE.Group();
    scene.add(componentsGroup);

    const initialBoard = latestRef.current.selectedBoard;
    const boardHandle = buildMcuBoard3D(initialBoard, maxAniso, lowQuality);
    scene.add(boardHandle.group);
    updateMcuBoard3D(
      boardHandle,
      initialBoard,
      latestRef.current.state.pinStates,
      latestRef.current.state.netlist
    );

    const ctxObj = {
      renderer,
      scene,
      camera,
      controls,
      workbenchMat,
      workbenchTex,
      hemiLight,
      keyLight,
      boardHandle,
      breadboardGroup,
      componentsGroup,
      compMap: new Map<
        string,
        { handle: Component3DHandle; defId: string; polarized?: boolean; surfaceY: number }
      >(),
      wiresGroup: null as THREE.Group | null,
      wireHandles: [] as Wire3DHandle[],
      maxAniso,
      isSoftwareGl,
      lowQuality,
      dirty: true,
      requestRender: () => {},
      camTransition: {
        active: false,
        goalPos: camera.position.clone(),
        goalTarget: controls.target.clone(),
      },
    };
    threeRef.current = ctxObj;

    // Populate initial components & wires immediately
    const syncInitial = () => {
      const { state: st, selectedBoard: brd, selectedCompId: selId } = latestRef.current;
      for (const comp of st.components) {
        const def = st.definitions.find((d) => d.id === comp.defId);
        if (!def) continue;
        const handle = buildComponent3D(comp, def, maxAniso, lowQuality);
        handle.selectionRing.visible = comp.instanceId === selId;
        handle.update(comp, def, st.simRunning);
        componentsGroup.add(handle.group);
        const surfaceY = getSupportSurfaceY(comp.x + def.width / 2, comp.y + def.height / 2);
        ctxObj.compMap.set(comp.instanceId, {
          handle,
          defId: comp.defId,
          polarized: Boolean(comp.params.polarized ?? def.params.polarized),
          surfaceY,
        });
      }
      const wg = buildWires3DGroup(st.wires, brd, st.components, st.definitions, lowQuality);
      scene.add(wg.group);
      ctxObj.wiresGroup = wg.group;
      ctxObj.wireHandles = wg.handles;
    };
    syncInitial();

    // User interaction cancels automated camera transition immediately
    const onControlStart = () => {
      ctxObj.camTransition.active = false;
    };
    const onControlChange = () => {
      ctxObj.requestRender();
    };
    controls.addEventListener('start', onControlStart);
    controls.addEventListener('change', onControlChange);

    // Context loss / restoration resilience
    const onContextLost = (ev: Event) => {
      ev.preventDefault();
      setContextLost(true);
    };
    const onContextRestored = () => {
      setContextLost(false);
      ctxObj.requestRender();
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    // 3D Raycasting Interaction (Tap components + Smooth Drag-to-Move on Breadboard Plane)
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    let pointerDownInfo: {
      x: number;
      y: number;
      timeMs: number;
      pushCompId: string | null;
      dragCompId: string | null;
      dragOffsetX: number;
      dragOffsetZ: number;
      pointerId: number;
      beforeCircuit?: { components: PlacedComponent[]; wires: WireConnection[] };
    } | null = null;

    const updateNdc = (clientX: number, clientY: number): boolean => {
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return false;
      pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      return true;
    };

    const getHitData = (clientX: number, clientY: number) => {
      if (!updateNdc(clientX, clientY)) return null;
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObjects(componentsGroup.children, true);
      for (const h of hits) {
        const compId = h.object.userData?.interactCompId as string | undefined;
        const kind = h.object.userData?.interactKind as string | undefined;
        if (compId) {
          return {
            compId,
            kind: kind || 'select',
            point: h.point,
            dipIndex: h.object.userData?.dipIndex as number | undefined,
          };
        }
      }
      return null;
    };

    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      const hit = getHitData(e.clientX, e.clientY);
      const wantDrag =
        Boolean(hit) && (latestRef.current.pointerMode === 'MOVE' || e.shiftKey);

      let dragCompId: string | null = null;
      let dragOffsetX = 0;
      let dragOffsetZ = 0;
      let beforeCircuit: { components: PlacedComponent[]; wires: WireConnection[] } | undefined;

      if (wantDrag && hit) {
        const entry = ctxObj.compMap.get(hit.compId);
        if (entry && updateNdc(e.clientX, e.clientY)) {
          _dragPlane.constant = -entry.surfaceY;
          raycaster.setFromCamera(pointerNdc, camera);
          if (raycaster.ray.intersectPlane(_dragPlane, _dragIntersect)) {
            dragCompId = hit.compId;
            dragOffsetX = entry.handle.group.position.x - _dragIntersect.x;
            dragOffsetZ = entry.handle.group.position.z - _dragIntersect.z;
            beforeCircuit = {
              components: latestRef.current.state.components.map((c) => ({
                ...c,
                params: { ...c.params },
                runtimeState: { ...c.runtimeState },
              })),
              wires: latestRef.current.state.wires.map((w) => ({ ...w })),
            };
            setSelectedCompId(hit.compId);
            controls.enabled = false;
            renderer.domElement.setPointerCapture?.(e.pointerId);
          }
        }
      }

      const pushCompId = !dragCompId && hit?.kind === 'pushbutton' ? hit.compId : null;
      if (pushCompId) {
        activePushIdRef.current = pushCompId;
        latestRef.current.updateComponentRuntime(pushCompId, (rt) =>
          rt.pressed ? rt : { ...rt, pressed: true }
        );
      }

      pointerDownInfo = {
        x: e.clientX,
        y: e.clientY,
        timeMs: performance.now(),
        pushCompId,
        dragCompId,
        dragOffsetX,
        dragOffsetZ,
        pointerId: e.pointerId,
        beforeCircuit,
      };
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!pointerDownInfo || e.pointerId !== pointerDownInfo.pointerId) return;

      if (pointerDownInfo.dragCompId) {
        if (updateNdc(e.clientX, e.clientY)) {
          raycaster.setFromCamera(pointerNdc, camera);
          if (raycaster.ray.intersectPlane(_dragPlane, _dragIntersect)) {
            const entry = ctxObj.compMap.get(pointerDownInfo.dragCompId);
            if (entry) {
              const nx = THREE.MathUtils.clamp(_dragIntersect.x + pointerDownInfo.dragOffsetX, -14, 18);
              const nz = THREE.MathUtils.clamp(_dragIntersect.z + pointerDownInfo.dragOffsetZ, -14, 14);
              const wx = nx / SCALE_3D + WORLD_CENTER_X;
              const wy = nz / SCALE_3D + WORLD_CENTER_Y;
              const surfaceY = getSupportSurfaceY(wx, wy);
              entry.handle.group.position.set(nx, surfaceY, nz);
              ctxObj.requestRender();
            }
          }
        }
        return;
      }

      if (pointerDownInfo.pushCompId) {
        const dist = Math.hypot(e.clientX - pointerDownInfo.x, e.clientY - pointerDownInfo.y);
        if (dist > 8) {
          schedulePushRelease(pointerDownInfo.pushCompId, 0);
          pointerDownInfo.pushCompId = null;
        }
      }
    };

    const finishPointer = (e: PointerEvent, cancelled: boolean) => {
      if (!pointerDownInfo || e.pointerId !== pointerDownInfo.pointerId) return;
      const info = pointerDownInfo;
      pointerDownInfo = null;

      if (info.dragCompId) {
        controls.enabled = true;
        try {
          if (renderer.domElement.hasPointerCapture?.(e.pointerId)) {
            renderer.domElement.releasePointerCapture(e.pointerId);
          }
        } catch {
          // Ignore if already released
        }
        const dist = Math.hypot(e.clientX - info.x, e.clientY - info.y);
        if (!cancelled && dist > 4) {
          const entry = ctxObj.compMap.get(info.dragCompId);
          const comp = latestRef.current.state.components.find((c) => c.instanceId === info.dragCompId);
          const def = comp
            ? latestRef.current.state.definitions.find((d) => d.id === comp.defId)
            : undefined;
          if (entry && comp && def) {
            const wx = entry.handle.group.position.x / SCALE_3D + WORLD_CENTER_X;
            const wy = entry.handle.group.position.z / SCALE_3D + WORLD_CENTER_Y;
            latestRef.current.moveComponent(comp.instanceId, wx - def.width / 2, wy - def.height / 2, {
              skipHistory: true,
            });
            latestRef.current.snapComponentToHole(comp.instanceId, { skipHistory: true });
            if (info.beforeCircuit) {
              latestRef.current.pushCircuitUndoSnapshot(info.beforeCircuit);
            }
          }
          return;
        }
      }

      if (info.pushCompId) {
        const heldMs = performance.now() - info.timeMs;
        const remaining = cancelled ? 0 : Math.max(0, 180 - heldMs);
        schedulePushRelease(info.pushCompId, remaining);
      }

      if (cancelled) return;

      const dist = Math.hypot(e.clientX - info.x, e.clientY - info.y);
      if (dist <= 6) {
        const hit = getHitData(e.clientX, e.clientY);
        if (!hit) {
          setSelectedCompId(null);
          return;
        }
        setSelectedCompId(hit.compId);
        const upd = latestRef.current.updateComponentRuntime;
        if (hit.kind === 'toggleswitch' || hit.kind === 'tilt_switch') {
          upd(hit.compId, (rt) => ({ ...rt, toggled: !rt.toggled }));
        } else if (hit.kind === 'touch_ttp223' || hit.kind === 'joystick_ky023') {
          upd(hit.compId, (rt) => ({ ...rt, pressed: !rt.pressed }));
        } else if (hit.kind === 'pir') {
          upd(hit.compId, (rt) => ({ ...rt, motionDetected: !rt.motionDetected }));
        } else if (hit.kind === 'ir_obstacle') {
          upd(hit.compId, (rt) => ({ ...rt, obstacleDetected: !rt.obstacleDetected }));
        } else if (hit.kind === 'flame_sensor') {
          upd(hit.compId, (rt) => ({ ...rt, flameDetected: !rt.flameDetected }));
        } else if (hit.kind === 'hall_sensor') {
          upd(hit.compId, (rt) => ({ ...rt, magneticDetected: !rt.magneticDetected }));
        } else if (hit.kind === 'dip_switch_4') {
          const dipIdxRaw = Number(hit.dipIndex ?? 0);
          const dipIdx = Number.isFinite(dipIdxRaw) ? Math.max(0, Math.min(3, dipIdxRaw)) : 0;
          upd(hit.compId, (rt) => {
            const next = [...(rt.dipStates ?? [false, false, false, false])];
            next[dipIdx] = !next[dipIdx];
            return { ...rt, dipStates: next };
          });
        } else if (hit.kind === 'rotary_encoder') {
          upd(hit.compId, (rt) => {
            const next = (rt.rotaryPos ?? 0) + 1;
            const phases = [[false, false], [false, true], [true, true], [true, false]] as const;
            const [pa, pb] = phases[((next % 4) + 4) % 4];
            return { ...rt, rotaryPos: next, rotaryPhaseA: pa, rotaryPhaseB: pb };
          });
        } else if (hit.kind === 'rfid') {
          upd(hit.compId, (rt) => ({ ...rt, rfidPresent: !rt.rfidPresent }));
        } else if (hit.kind === 'potentiometer') {
          upd(hit.compId, (rt) => ({
            ...rt,
            knobPct: rt.knobPct + 15 > 100 ? 0 : rt.knobPct + 15,
          }));
        } else if (hit.kind === 'mic_sound') {
          let prevLvl = 25;
          upd(hit.compId, (rt) => {
            prevLvl = rt.soundLevelPct ?? 25;
            return { ...rt, soundLevelPct: 92 };
          });
          window.setTimeout(() => {
            latestRef.current.updateComponentRuntime(hit.compId, (rt) => ({
              ...rt,
              soundLevelPct: prevLvl >= 85 ? 25 : prevLvl,
            }));
          }, 450);
        }
      }
    };

    const onPointerUp = (e: PointerEvent) => finishPointer(e, false);
    const onPointerCancel = (e: PointerEvent) => finishPointer(e, true);

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('pointercancel', onPointerCancel);

    // ResizeObserver keeping canvas crisp in portrait/landscape/resizing divider
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(120, Math.round(entry.contentRect.width));
        const h = Math.max(120, Math.round(entry.contentRect.height));
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h, false);
        ctxObj.requestRender();
      }
    });
    ro.observe(container);

    // Software-GL async pacing helper
    const waitAfterDraw = (): Promise<void> => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        if (sync) {
          gl.flush();
          return new Promise<void>((resolve) => {
            const deadline = performance.now() + 80;
            const poll = () => {
              const status = gl.clientWaitSync(sync, 0, 0);
              if (
                status === gl.ALREADY_SIGNALED ||
                status === gl.CONDITION_SATISFIED ||
                performance.now() >= deadline
              ) {
                gl.deleteSync(sync);
                resolve();
              } else {
                setTimeout(poll, 4);
              }
            };
            setTimeout(poll, 0);
          });
        }
      }
      return new Promise<void>((resolve) => setTimeout(resolve, 16));
    };

    // On-Demand / Event-Driven Render Loop (0% idle CPU/GPU when stationary)
    let disposed = false;
    let rafId = 0;
    let scheduled = false;
    let waitingFence = false;
    let lastTime = performance.now();
    let lastSimRenderMs = 0;
    let pulsePhase = 0;

    const scheduleFrame = () => {
      if (disposed || scheduled || waitingFence) return;
      scheduled = true;
      rafId = requestAnimationFrame(tick);
    };

    ctxObj.requestRender = () => {
      ctxObj.dirty = true;
      scheduleFrame();
    };

    const tick = (now: number) => {
      scheduled = false;
      if (disposed) return;

      const dt = Math.min(0.1, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const { state: st } = latestRef.current;
      const simActive = st.simRunning && !st.simPaused;
      let needsRender = ctxObj.dirty;
      let keepLooping = false;

      if (ctxObj.camTransition.active) {
        const lambda = 9;
        camera.position.x = THREE.MathUtils.damp(
          camera.position.x,
          ctxObj.camTransition.goalPos.x,
          lambda,
          dt
        );
        camera.position.y = THREE.MathUtils.damp(
          camera.position.y,
          ctxObj.camTransition.goalPos.y,
          lambda,
          dt
        );
        camera.position.z = THREE.MathUtils.damp(
          camera.position.z,
          ctxObj.camTransition.goalPos.z,
          lambda,
          dt
        );
        controls.target.x = THREE.MathUtils.damp(
          controls.target.x,
          ctxObj.camTransition.goalTarget.x,
          lambda,
          dt
        );
        controls.target.y = THREE.MathUtils.damp(
          controls.target.y,
          ctxObj.camTransition.goalTarget.y,
          lambda,
          dt
        );
        controls.target.z = THREE.MathUtils.damp(
          controls.target.z,
          ctxObj.camTransition.goalTarget.z,
          lambda,
          dt
        );
        if (
          camera.position.distanceToSquared(ctxObj.camTransition.goalPos) < 0.002 &&
          controls.target.distanceToSquared(ctxObj.camTransition.goalTarget) < 0.002
        ) {
          camera.position.copy(ctxObj.camTransition.goalPos);
          controls.target.copy(ctxObj.camTransition.goalTarget);
          ctxObj.camTransition.active = false;
        } else {
          keepLooping = true;
        }
        needsRender = true;
      }

      if (controls.enabled && controls.enableDamping) {
        if (controls.update()) {
          needsRender = true;
          keepLooping = true;
        }
      }

      // Animate live current pulse spheres along energized wires & active buzzer ring
      if (simActive) {
        let hasLiveAnim = false;
        const simStepElapsed = !lowQuality || now - lastSimRenderMs >= 32;
        if (simStepElapsed) {
          pulsePhase = (pulsePhase + dt * 1.25 * st.simSpeed) % 1;
          for (const wh of ctxObj.wireHandles) {
            const info = st.netlist.getRefInfo(wh.fromRef);
            if (info.voltage !== null && info.voltage > 0.4) {
              wh.pulseMesh.visible = true;
              wh.curve.getPointAt(pulsePhase, _scratchPulsePos);
              wh.pulseMesh.position.copy(_scratchPulsePos);
              hasLiveAnim = true;
            } else {
              wh.pulseMesh.visible = false;
            }
          }
          for (const comp of st.components) {
            const entry = ctxObj.compMap.get(comp.instanceId);
            if (entry && entry.handle.model === 'buzzer' && comp.runtimeState.buzzerOn) {
              const def = st.definitions.find((d) => d.id === comp.defId);
              if (def) {
                entry.handle.update(comp, def, true);
                hasLiveAnim = true;
              }
            }
          }
          if (hasLiveAnim) {
            needsRender = true;
            lastSimRenderMs = now;
          }
        } else {
          hasLiveAnim = true;
        }
        if (hasLiveAnim) {
          keepLooping = true;
        }
      } else {
        for (const wh of ctxObj.wireHandles) {
          if (wh.pulseMesh.visible) {
            wh.pulseMesh.visible = false;
            needsRender = true;
          }
        }
      }

      if (needsRender) {
        ctxObj.dirty = false;
        renderer.render(scene, camera);
      }

      if (isSoftwareGl && needsRender && keepLooping) {
        waitingFence = true;
        waitAfterDraw().then(() => {
          waitingFence = false;
          if (!disposed) {
            scheduleFrame();
          }
        });
      } else if (keepLooping || ctxObj.dirty) {
        scheduleFrame();
      }
    };
    scheduleFrame();

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      ro.disconnect();
      controls.removeEventListener('start', onControlStart);
      controls.removeEventListener('change', onControlChange);
      controls.dispose();
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointercancel', onPointerCancel);

      disposeObject3D(scene);
      envTarget.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      threeRef.current = null;
    };
  }, [schedulePushRelease]);

  // Sync theme changes (workbench mat, scene background, fog, hemisphere light)
  useEffect(() => {
    const ctxObj = threeRef.current;
    if (!ctxObj) return;
    const isDark = state.theme !== 'LIGHT';
    const bgHex = isDark ? 0x0b1220 : 0xdbe4ee;

    ctxObj.scene.background = new THREE.Color(bgHex);
    ctxObj.scene.fog = new THREE.FogExp2(bgHex, 0.0075);
    ctxObj.hemiLight.color.setHex(isDark ? 0xe0f2fe : 0xf8fafc);
    ctxObj.hemiLight.groundColor.setHex(isDark ? 0x1e293b : 0x64748b);
    ctxObj.hemiLight.intensity = isDark ? 0.82 : 0.95;

    const nextTex = createWorkbenchMatTexture(isDark, ctxObj.maxAniso);
    if (!ctxObj.workbenchTex.userData?.shared) {
      ctxObj.workbenchTex.dispose();
    }
    ctxObj.workbenchTex = nextTex;
    ctxObj.workbenchMat.map = nextTex;
    ctxObj.workbenchMat.needsUpdate = true;
    ctxObj.requestRender();
  }, [state.theme]);

  // Rebuild 3D Breadboard when breadboardColor changes
  useEffect(() => {
    const ctxObj = threeRef.current;
    if (!ctxObj) return;
    if (ctxObj.breadboardGroup) {
      ctxObj.scene.remove(ctxObj.breadboardGroup);
      disposeObject3D(ctxObj.breadboardGroup);
    }
    const nextBb = buildBreadboard3D(ctxObj.maxAniso, ctxObj.lowQuality, state.breadboardColor);
    ctxObj.scene.add(nextBb);
    ctxObj.breadboardGroup = nextBb;
    ctxObj.requestRender();
  }, [state.breadboardColor]);

  // Rebuild MCU Board when selectedBoard changes
  useEffect(() => {
    const ctxObj = threeRef.current;
    if (!ctxObj) return;
    if (ctxObj.boardHandle) {
      ctxObj.scene.remove(ctxObj.boardHandle.group);
      disposeObject3D(ctxObj.boardHandle.group);
    }
    const nextBoard = buildMcuBoard3D(selectedBoard, ctxObj.maxAniso, ctxObj.lowQuality);
    ctxObj.scene.add(nextBoard.group);
    ctxObj.boardHandle = nextBoard;
    updateMcuBoard3D(nextBoard, selectedBoard, state.pinStates, state.netlist);
    ctxObj.requestRender();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedBoard.id]);

  // Sync placed components without recreating unchanged meshes
  useEffect(() => {
    const ctxObj = threeRef.current;
    if (!ctxObj) return;

    const activeIds = new Set(state.components.map((c) => c.instanceId));
    for (const [id, entry] of ctxObj.compMap.entries()) {
      if (!activeIds.has(id)) {
        ctxObj.componentsGroup.remove(entry.handle.group);
        disposeObject3D(entry.handle.group);
        ctxObj.compMap.delete(id);
      }
    }

    for (const comp of state.components) {
      const def = state.definitions.find((d) => d.id === comp.defId);
      if (!def) continue;
      const cx = comp.x + def.width / 2;
      const cy = comp.y + def.height / 2;
      const surfaceY = getSupportSurfaceY(cx, cy);
      const isPolarized = Boolean(comp.params.polarized ?? def.params.polarized);
      let existing = ctxObj.compMap.get(comp.instanceId);
      if (
        existing &&
        (existing.defId !== comp.defId ||
          existing.polarized !== isPolarized ||
          Math.abs(existing.surfaceY - surfaceY) > 0.05)
      ) {
        ctxObj.componentsGroup.remove(existing.handle.group);
        disposeObject3D(existing.handle.group);
        ctxObj.compMap.delete(comp.instanceId);
        existing = undefined;
      }

      if (!existing) {
        const handle = buildComponent3D(comp, def, ctxObj.maxAniso, ctxObj.lowQuality);
        ctxObj.componentsGroup.add(handle.group);
        existing = { handle, defId: comp.defId, polarized: isPolarized, surfaceY };
        ctxObj.compMap.set(comp.instanceId, existing);
      }

      existing.handle.group.position.set(toSceneX(cx), surfaceY, toSceneZ(cy));
      existing.handle.group.rotation.y = -((comp.rotation ?? 0) * Math.PI) / 180;
      existing.handle.selectionRing.visible = comp.instanceId === selectedCompId;
      existing.handle.update(comp, def, state.simRunning);
    }
    ctxObj.requestRender();
  }, [selectedCompId, state.components, state.definitions, state.simRunning]);

  // Rebuild 3D jumper wires when wires, board, or component placement signature changes
  const compLayoutSignature = useMemo(
    () =>
      state.components
        .map((c) => `${c.instanceId}:${c.x.toFixed(1)}:${c.y.toFixed(1)}:${c.rotation ?? 0}`)
        .join('|'),
    [state.components]
  );

  useEffect(() => {
    const ctxObj = threeRef.current;
    if (!ctxObj) return;
    if (ctxObj.wiresGroup) {
      ctxObj.scene.remove(ctxObj.wiresGroup);
      disposeObject3D(ctxObj.wiresGroup);
    }
    const wg = buildWires3DGroup(
      state.wires,
      selectedBoard,
      state.components,
      state.definitions,
      ctxObj.lowQuality
    );
    ctxObj.scene.add(wg.group);
    ctxObj.wiresGroup = wg.group;
    ctxObj.wireHandles = wg.handles;
    ctxObj.requestRender();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.wires, selectedBoard.id, compLayoutSignature]);

  // Update electrical visual state (pin tips, built-in LED, component emissives/angles/screens)
  useEffect(() => {
    const ctxObj = threeRef.current;
    if (!ctxObj) return;
    if (ctxObj.boardHandle) {
      updateMcuBoard3D(ctxObj.boardHandle, selectedBoard, state.pinStates, state.netlist);
    }
    for (const comp of state.components) {
      const def = state.definitions.find((d) => d.id === comp.defId);
      const entry = ctxObj.compMap.get(comp.instanceId);
      if (def && entry) {
        entry.handle.selectionRing.visible = comp.instanceId === selectedCompId;
        entry.handle.update(comp, def, state.simRunning);
      }
    }
    ctxObj.requestRender();
  }, [
    selectedBoard,
    selectedCompId,
    state.components,
    state.definitions,
    state.netlist,
    state.pinStates,
    state.simRunning,
    state.simPaused,
  ]);

  // Camera transition helpers
  const startCameraTransition = useCallback((goalPos: THREE.Vector3, goalTarget: THREE.Vector3) => {
    const ctxObj = threeRef.current;
    if (!ctxObj) return;
    ctxObj.camTransition.goalPos.copy(goalPos);
    ctxObj.camTransition.goalTarget.copy(goalTarget);
    ctxObj.camTransition.active = true;
    ctxObj.requestRender();
  }, []);

  const applyPreset = useCallback(
    (preset: ViewPreset) => {
      setActivePreset(preset);
      setZoomPreset(preset === 'BOARD' ? 1.5 : 1);
      if (preset === 'BOARD') {
        const bx = toSceneX(BOARD_X + BOARD_W / 2);
        const bz = toSceneZ(BOARD_Y + BOARD_H / 2);
        const target = new THREE.Vector3(bx, 0.35, bz);
        const pos = target.clone().add(PRESET_OFFSETS.BOARD);
        startCameraTransition(pos, target);
      } else {
        const target = new THREE.Vector3(-1.2, 0.45, 1.5);
        const pos = target.clone().add(PRESET_OFFSETS[preset]);
        startCameraTransition(pos, target);
      }
    },
    [startCameraTransition]
  );

  const applyZoomPreset = useCallback(
    (zVal: number) => {
      setZoomPreset(zVal);
      const ctxObj = threeRef.current;
      if (!ctxObj) return;
      _scratchDir.subVectors(ctxObj.camera.position, ctxObj.controls.target);
      if (_scratchDir.lengthSq() < 0.01) {
        _scratchDir.copy(PRESET_OFFSETS.ISO);
      }
      _scratchDir.normalize().multiplyScalar(36 / zVal);
      const goalPos = ctxObj.controls.target.clone().add(_scratchDir);
      startCameraTransition(goalPos, ctxObj.controls.target.clone());
    },
    [startCameraTransition]
  );

  const autoFit = useCallback(() => {
    const ctxObj = threeRef.current;
    if (!ctxObj) return;
    _scratchBox.makeEmpty();
    _scratchBox.expandByObject(ctxObj.breadboardGroup);
    if (ctxObj.boardHandle) _scratchBox.expandByObject(ctxObj.boardHandle.group);
    if (ctxObj.componentsGroup.children.length > 0) {
      _scratchBox.expandByObject(ctxObj.componentsGroup);
    }
    if (_scratchBox.isEmpty()) return;

    _scratchBox.getCenter(_scratchCenter);
    _scratchBox.getSize(_scratchSize);

    const maxDim = Math.max(
      _scratchSize.x / Math.max(0.4, ctxObj.camera.aspect),
      _scratchSize.z * 0.9,
      _scratchSize.y * 2
    );
    const fovRad = THREE.MathUtils.degToRad(ctxObj.camera.fov);
    const dist = Math.min(68, Math.max(12, (maxDim / (2 * Math.tan(fovRad / 2))) * 1.25));

    _scratchDir.subVectors(ctxObj.camera.position, ctxObj.controls.target);
    if (_scratchDir.lengthSq() < 0.01) {
      _scratchDir.copy(PRESET_OFFSETS.ISO);
    }
    _scratchDir.normalize().multiplyScalar(dist);
    setZoomPreset(1);
    startCameraTransition(_scratchCenter.clone().add(_scratchDir), _scratchCenter.clone());
  }, [startCameraTransition]);

  useEffect(() => {
    setSimZoomPct(Math.round(zoomPreset * 100));
  }, [zoomPreset, setSimZoomPct]);

  useEffect(() => {
    const onHeaderZoom = (e: Event) => {
      const detail = (e as CustomEvent<{ action: 'IN' | 'OUT' | 'RESET' | 'SET'; pct?: number }>).detail;
      if (!detail) return;
      if (detail.action === 'IN') {
        applyZoomPreset(Math.min(2.5, Number((zoomPreset * 1.2).toFixed(2))));
      } else if (detail.action === 'OUT') {
        applyZoomPreset(Math.max(0.4, Number((zoomPreset * 0.82).toFixed(2))));
      } else if (detail.action === 'RESET') {
        autoFit();
      } else if (detail.action === 'SET' && typeof detail.pct === 'number') {
        applyZoomPreset(Math.max(0.4, Math.min(2.5, detail.pct / 100)));
      }
    };
    window.addEventListener('arduinosim:canvas-zoom', onHeaderZoom);
    return () => window.removeEventListener('arduinosim:canvas-zoom', onHeaderZoom);
  }, [applyZoomPreset, autoFit, zoomPreset]);

  const autoCenter = useCallback(() => {
    const ctxObj = threeRef.current;
    if (!ctxObj) return;
    _scratchBox.makeEmpty();
    _scratchBox.expandByObject(ctxObj.breadboardGroup);
    if (ctxObj.boardHandle) _scratchBox.expandByObject(ctxObj.boardHandle.group);
    if (_scratchBox.isEmpty()) return;
    _scratchBox.getCenter(_scratchCenter);

    const delta = _scratchCenter.clone().sub(ctxObj.controls.target);
    startCameraTransition(ctxObj.camera.position.clone().add(delta), _scratchCenter.clone());
  }, [startCameraTransition]);

  const resetCamera = useCallback(() => {
    applyPreset('ISO');
  }, [applyPreset]);

  const interactiveInputs = useMemo(
    () =>
      state.components
        .map((comp) => ({
          comp,
          def: state.definitions.find((d) => d.id === comp.defId),
        }))
        .filter(
          (x): x is { comp: typeof x.comp; def: NonNullable<typeof x.def> } =>
            Boolean(x.def) &&
            [
              'pushbutton',
              'toggleswitch',
              'touch_ttp223',
              'dip_switch_4',
              'tilt_switch',
              'joystick_ky023',
              'rotary_encoder',
              'potentiometer',
              'ldr',
              'ultrasonic',
              'pir',
              'rfid_rc522',
              'mic_sound',
              'ir_obstacle',
              'flame_sensor',
              'gas_mq2',
              'water_level',
              'ds18b20',
              'hall_sensor',
              'bh1750',
            ].includes(x.def!.model)
        ),
    [state.components, state.definitions]
  );

  const selectedEntry = useMemo(() => {
    if (!selectedCompId) return null;
    const comp = state.components.find((c) => c.instanceId === selectedCompId);
    const def = comp ? state.definitions.find((d) => d.id === comp.defId) : undefined;
    return comp && def ? { comp, def } : null;
  }, [selectedCompId, state.components, state.definitions]);

  const isMs = state.lang === 'ms';

  // Ensure initial bounding framing fits nicely in narrow/portrait splits on mount
  useEffect(() => {
    const id = window.setTimeout(() => {
      const ctxObj = threeRef.current;
      if (ctxObj && ctxObj.camera.aspect < 1.15) {
        autoFit();
      }
    }, 60);
    return () => window.clearTimeout(id);
  }, [autoFit]);

  // Breadboard Undo/Redo shortcuts in 3D view
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (
        editingPropsCompId ||
        state.activeModal ||
        state.pendingUnsavedAction ||
        state.showKeyboardShortcuts ||
        state.showThemeCustomizer ||
        state.showSyntaxThemePreview ||
        state.showHardwareUpload
      ) {
        return;
      }
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.repeat) {
        const key = e.key.toLowerCase();
        if (key === 'z' && !e.shiftKey) {
          e.preventDefault();
          undoCircuit();
        } else if ((key === 'z' && e.shiftKey) || (key === 'y' && !e.shiftKey)) {
          e.preventDefault();
          redoCircuit();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    editingPropsCompId,
    redoCircuit,
    state.activeModal,
    state.pendingUnsavedAction,
    state.showHardwareUpload,
    state.showKeyboardShortcuts,
    state.showSyntaxThemePreview,
    state.showThemeCustomizer,
    undoCircuit,
  ]);

  const handleExport3dPng = useCallback(async () => {
    const three = threeRef.current;
    const container = mountRef.current;
    if (!three || !container || isExportingPng) return;
    setIsExportingPng(true);
    const { renderer, scene, camera } = three;
    const origW = Math.max(120, container.clientWidth);
    const origH = Math.max(120, container.clientHeight);
    const origPr = renderer.getPixelRatio();
    try {
      const maxDim = three.isSoftwareGl ? 1920 : 2880;
      const scale = Math.min(3, maxDim / Math.max(origW, origH));
      const hiW = Math.max(origW, Math.round(origW * scale));
      const hiH = Math.max(origH, Math.round(origH * scale));
      renderer.setPixelRatio(1);
      renderer.setSize(hiW, hiH, false);
      renderer.render(scene, camera);

      await export3dCanvasToPngFile(renderer.domElement, {
        sketchName: state.sketchName,
        boardName: selectedBoard.name,
        componentCount: state.components.length,
        wireCount: state.wires.length,
        isDark: state.theme !== 'LIGHT',
        lang: state.lang,
      });
      setPngExportSuccess(true);
      window.setTimeout(() => setPngExportSuccess(false), 2000);
    } finally {
      renderer.setPixelRatio(origPr);
      renderer.setSize(origW, origH, false);
      renderer.render(scene, camera);
      setIsExportingPng(false);
    }
  }, [
    isExportingPng,
    selectedBoard.name,
    state.components.length,
    state.lang,
    state.sketchName,
    state.theme,
    state.wires.length,
  ]);

  useEffect(() => {
    const onConfigured3dExport = (evt: Event) => {
      const detail = (evt as CustomEvent<Export3dConfiguredDetail>).detail;
      const three = threeRef.current;
      const container = mountRef.current;
      if (!three || !container || !detail) return;
      const { renderer, scene, camera } = three;
      const origW = Math.max(120, container.clientWidth);
      const origH = Math.max(120, container.clientHeight);
      const origPr = renderer.getPixelRatio();
      const targetScale = Math.min(4, Math.max(1, detail.scaleMultiplier || 2));
      const maxSafe = three.isSoftwareGl ? 2048 : 4096;
      const clampedScale = Math.min(targetScale, maxSafe / Math.max(origW, origH));
      const hiW = Math.max(origW, Math.round(origW * clampedScale));
      const hiH = Math.max(origH, Math.round(origH * clampedScale));
      void (async () => {
        try {
          renderer.setPixelRatio(1);
          renderer.setSize(hiW, hiH, false);
          renderer.render(scene, camera);
          const fName = await export3dCanvasToPngFile(renderer.domElement, {
            sketchName: state.sketchName,
            boardName: selectedBoard.name,
            componentCount: state.components.length,
            wireCount: state.wires.length,
            isDark: state.theme !== 'LIGHT',
            lang: state.lang,
            dpi: detail.dpi,
            includeHeader: detail.includeHeader,
            backgroundMode: detail.backgroundMode,
          });
          detail.onDone?.(fName);
        } finally {
          renderer.setPixelRatio(origPr);
          renderer.setSize(origW, origH, false);
          renderer.render(scene, camera);
        }
      })();
    };
    window.addEventListener('arduinosim:export-3d-png', onConfigured3dExport);
    return () => window.removeEventListener('arduinosim:export-3d-png', onConfigured3dExport);
  }, [
    selectedBoard.name,
    state.components.length,
    state.lang,
    state.sketchName,
    state.theme,
    state.wires.length,
  ]);

  const handleExportWiringJson = useCallback(() => {
    exportWiringDiagramJsonFile({
      sketchName: state.sketchName,
      viewMode: 'VIEW_3D',
      board: selectedBoard,
      components: state.components,
      definitions: state.definitions,
      wires: state.wires,
      notes: state.notes,
      netlist: state.netlist,
      breadboardColor: state.breadboardColor,
    });
    setJsonExportSuccess(true);
    window.setTimeout(() => setJsonExportSuccess(false), 2000);
  }, [
    selectedBoard,
    state.breadboardColor,
    state.components,
    state.definitions,
    state.netlist,
    state.notes,
    state.sketchName,
    state.wires,
  ]);

  return (
    <div className="flex flex-col flex-1 min-h-0 bg-[var(--ide-canvas-bench)] overflow-hidden select-none">
      {/* 3D Camera & View Preset Toolbar */}
      <div className="shrink-0 flex items-center gap-1.5 px-2.5 py-1.5 bg-[var(--ide-header-surface)] border-b border-[var(--ide-border-subtle)] overflow-x-auto no-scrollbar">
        <button
          type="button"
          onClick={() => setSimViewMode('VIEW_2D')}
          className="h-7 px-2.5 rounded-md bg-teal-600 hover:bg-teal-500 text-white text-xs font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer"
        >
          <Grid className="w-3.5 h-3.5" />
          <span>2D Breadboard</span>
        </button>

        <button
          type="button"
          onClick={() => setShowPalette((v) => !v)}
          className={`h-7 px-2.5 rounded-md text-xs font-semibold flex items-center gap-1 shrink-0 cursor-pointer border ${
            showPalette
              ? 'bg-teal-500/20 border-teal-500 text-teal-600 dark:text-teal-300'
              : 'bg-[var(--ide-panel-surface)] border-[var(--ide-border-subtle)] text-slate-700 dark:text-slate-200'
          }`}
        >
          <Plus className="w-3.5 h-3.5" />
          <span>{t.addComponent}</span>
        </button>

        {/* Pointer Mode: Orbit Camera vs Drag Part */}
        <div className="flex items-center gap-0.5 p-0.5 rounded-md bg-[var(--ide-panel-surface)] border border-[var(--ide-border-subtle)] shrink-0">
          <button
            type="button"
            onClick={() => setPointerMode('ORBIT')}
            className={`h-6 px-2 rounded text-[11px] font-medium flex items-center gap-1 cursor-pointer ${
              pointerMode === 'ORBIT'
                ? 'bg-teal-600 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/60'
            }`}
          >
            <MousePointer className="w-3 h-3" />
            <span>Orbit</span>
          </button>
          <button
            type="button"
            onClick={() => setPointerMode('MOVE')}
            className={`h-6 px-2 rounded text-[11px] font-medium flex items-center gap-1 cursor-pointer ${
              pointerMode === 'MOVE'
                ? 'bg-red-600 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/60'
            }`}
          >
            <Hand className="w-3 h-3" />
            <span>{isMs ? 'Alih Part' : 'Move Part'}</span>
          </button>
        </div>

        {/* Camera Presets: ISO / TOP / SIDE / BOARD */}
        <div className="flex items-center gap-0.5 p-0.5 rounded-md bg-[var(--ide-panel-surface)] border border-[var(--ide-border-subtle)] shrink-0">
          {(['ISO', 'TOP', 'SIDE', 'BOARD'] as const).map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => applyPreset(preset)}
              className={`h-6 px-2 rounded text-[11px] font-mono-code font-semibold cursor-pointer ${
                activePreset === preset
                  ? 'bg-teal-600 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/60'
              }`}
            >
              {preset}
            </button>
          ))}
        </div>

        {/* Zoom 0.5x / 1x / 2x */}
        <div className="flex items-center gap-1 shrink-0">
          {[0.5, 1, 2].map((zVal) => (
            <button
              key={zVal}
              type="button"
              onClick={() => applyZoomPreset(zVal)}
              className={`h-7 px-2 rounded-md border text-[11px] font-mono-code cursor-pointer ${
                Math.abs(zoomPreset - zVal) < 0.08
                  ? 'bg-teal-500/20 border-teal-500 text-teal-600 dark:text-teal-300 font-bold'
                  : 'bg-[var(--ide-panel-surface)] border-[var(--ide-border-subtle)] text-slate-600 dark:text-slate-300'
              }`}
            >
              {zVal}x
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={autoFit}
          className="h-7 px-2 rounded-md bg-[var(--ide-panel-surface)] border border-[var(--ide-border-subtle)] text-[11px] font-medium flex items-center gap-1 hover:border-teal-500 shrink-0 cursor-pointer"
        >
          <Maximize2 className="w-3 h-3" />
          <span>Auto Fit</span>
        </button>
        <button
          type="button"
          onClick={autoCenter}
          className="h-7 px-2 rounded-md bg-[var(--ide-panel-surface)] border border-[var(--ide-border-subtle)] text-[11px] font-medium flex items-center gap-1 hover:border-teal-500 shrink-0 cursor-pointer"
        >
          <Crosshair className="w-3 h-3" />
          <span>{isMs ? 'Tengah' : 'Center'}</span>
        </button>
        <button
          type="button"
          onClick={resetCamera}
          className="h-7 px-2 rounded-md bg-[var(--ide-panel-surface)] border border-[var(--ide-border-subtle)] text-[11px] font-medium flex items-center gap-1 hover:border-teal-500 shrink-0 cursor-pointer"
        >
          <RotateCcw className="w-3 h-3" />
          <span>{isMs ? 'Set Semula' : 'Reset'}</span>
        </button>

        <div className="flex items-center gap-1 pl-1.5 border-l border-[var(--ide-border-subtle)] shrink-0">
          <button
            type="button"
            onClick={undoCircuit}
            disabled={!canUndoCircuit}
            title={isMs ? 'Buat Asal breadboard (Ctrl+Z)' : 'Undo breadboard action (Ctrl+Z)'}
            aria-label={isMs ? 'Buat Asal breadboard' : 'Undo breadboard action'}
            className="h-7 w-7 rounded-md bg-[var(--ide-panel-surface)] border border-[var(--ide-border-subtle)] text-slate-600 dark:text-slate-300 hover:border-teal-500 disabled:opacity-40 disabled:pointer-events-none flex items-center justify-center cursor-pointer"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={redoCircuit}
            disabled={!canRedoCircuit}
            title={isMs ? 'Buat Semula breadboard (Ctrl+Y)' : 'Redo breadboard action (Ctrl+Y)'}
            aria-label={isMs ? 'Buat Semula breadboard' : 'Redo breadboard action'}
            className="h-7 w-7 rounded-md bg-[var(--ide-panel-surface)] border border-[var(--ide-border-subtle)] text-slate-600 dark:text-slate-300 hover:border-teal-500 disabled:opacity-40 disabled:pointer-events-none flex items-center justify-center cursor-pointer"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="ml-auto flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => void handleExport3dPng()}
            disabled={isExportingPng || Boolean(webglError || contextLost)}
            title={
              isMs
                ? 'Eksport paparan breadboard 3D semasa sebagai imej PNG resolusi tinggi'
                : 'Export current 3D breadboard wiring diagram as high-resolution PNG'
            }
            className={`h-7 px-2 rounded-md border text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors disabled:opacity-50 ${
              pngExportSuccess
                ? 'bg-emerald-500/20 border-emerald-500 text-emerald-600 dark:text-emerald-300'
                : 'bg-[var(--ide-panel-surface)] border-[var(--ide-border-subtle)] text-slate-600 dark:text-slate-300 hover:border-teal-500'
            }`}
          >
            {pngExportSuccess ? <Check className="w-3.5 h-3.5" /> : <Camera className="w-3.5 h-3.5" />}
            <span>{pngExportSuccess ? (isMs ? 'Dieksport' : 'Saved PNG') : 'PNG'}</span>
          </button>
          <button
            type="button"
            onClick={handleExportWiringJson}
            title={
              isMs
                ? 'Eksport rajah pendawaian breadboard semasa sebagai fail JSON'
                : 'Export current breadboard wiring diagram as JSON file'
            }
            className={`h-7 px-2 rounded-md border text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors ${
              jsonExportSuccess
                ? 'bg-emerald-500/20 border-emerald-500 text-emerald-600 dark:text-emerald-300'
                : 'bg-[var(--ide-panel-surface)] border-[var(--ide-border-subtle)] text-slate-600 dark:text-slate-300 hover:border-amber-500'
            }`}
          >
            {jsonExportSuccess ? <Check className="w-3.5 h-3.5" /> : <FileJson className="w-3.5 h-3.5" />}
            <span>{jsonExportSuccess ? (isMs ? 'Disimpan' : 'Saved') : 'JSON'}</span>
          </button>
          <button
            type="button"
            onClick={() => setShowExportConfig(true)}
            title={
              isMs
                ? 'Konfigurasi Eksport Lanjutan (Resolusi PNG, DPI & Format JSON)'
                : 'Advanced Export Config (PNG Resolution, DPI & JSON Format)'
            }
            aria-label={isMs ? 'Tetapan Eksport' : 'Export Settings'}
            className="h-7 w-7 rounded-md border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] text-slate-600 dark:text-slate-300 hover:border-sky-500 hover:text-sky-500 flex items-center justify-center cursor-pointer transition-colors"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
          </button>
          <SimulatorMoreMenu onExportPng={handleExport3dPng} />
        </div>
      </div>

      {/* 3D WebGL Viewport (empty dedicated mountRef + sibling HUD overlays without backdrop-blur) */}
      <div className="relative flex-1 min-h-0 overflow-hidden">
        <div
          ref={mountRef}
          onContextMenu={(e) => {
            e.preventDefault();
            const three = threeRef.current;
            const el = mountRef.current;
            if (!three || !el) return;
            const rect = el.getBoundingClientRect();
            const ndc = new THREE.Vector2(
              ((e.clientX - rect.left) / rect.width) * 2 - 1,
              -((e.clientY - rect.top) / rect.height) * 2 + 1
            );
            const raycaster = new THREE.Raycaster();
            raycaster.setFromCamera(ndc, three.camera);
            const targets: THREE.Object3D[] = [three.breadboardGroup, three.componentsGroup];
            if (three.boardHandle?.group) targets.push(three.boardHandle.group);
            if (three.wiresGroup) targets.push(three.wiresGroup);
            const hits = raycaster.intersectObjects(targets, true);
            if (hits.length === 0) {
              returnToMainWorkspace();
            }
          }}
          className={`w-full h-full ${
            pointerMode === 'MOVE'
              ? 'cursor-move'
              : 'cursor-grab active:cursor-grabbing'
          }`}
        />

        {showPalette && (
          <ComponentLibraryPane onClose={() => setShowPalette(false)} />
        )}

        {(webglError || contextLost) && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 bg-slate-950 text-slate-100 text-center">
            <AlertTriangle className="w-8 h-8 text-amber-400" />
            <div className="text-sm font-semibold">
              {contextLost
                ? isMs
                  ? 'Konteks WebGL 3D terputus buat sementara'
                  : '3D WebGL context temporarily lost'
                : isMs
                ? 'Paparan WebGL 3D tidak disokong pada peranti ini'
                : '3D WebGL viewport unavailable on this device'}
            </div>
            {webglError && <div className="text-xs text-slate-400 font-mono-code max-w-md">{webglError}</div>}
            <button
              type="button"
              onClick={() => setSimViewMode('VIEW_2D')}
              className="px-3 py-1.5 rounded-md bg-teal-600 hover:bg-teal-500 text-white text-xs font-semibold cursor-pointer"
            >
              {isMs ? 'Buka 2D Breadboard' : 'Switch to 2D Breadboard'}
            </button>
          </div>
        )}

        <div className="pointer-events-none hidden sm:block absolute top-2 right-2 max-w-[calc(100%-1rem)] truncate px-2.5 py-1 rounded-md border border-slate-700/70 bg-slate-950/90 text-[10.5px] font-mono-code text-slate-200">
          {pointerMode === 'MOVE'
            ? isMs
              ? 'Seret Komponen pada Breadboard (Auto-Snap)'
              : 'Drag Part on Breadboard (Auto-Snap)'
            : isMs
            ? 'Seret: Orbit · Shift+Seret: Alih · Tatal: Zum · Ketik Part'
            : 'Drag: Orbit · Shift+Drag: Move Part · Scroll: Zoom · Tap Part'}
        </div>

        {selectedEntry && (
          <div className="absolute bottom-2 left-2 max-w-[calc(100%-1rem)] flex-wrap px-2.5 py-1.5 rounded-md border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] shadow-md text-[11px] flex items-center gap-2">
            <span className="font-semibold text-teal-500 truncate max-w-[140px]">
              {isMs ? selectedEntry.def.nameMs : selectedEntry.def.name}
            </span>
            <span className="font-mono-code text-slate-500 dark:text-slate-300">
              {`${selectedEntry.comp.runtimeState.voltageDrop.toFixed(2)}V · ${selectedEntry.comp.runtimeState.currentMa.toFixed(1)}mA`}
              {selectedEntry.def.model === 'servo' || selectedEntry.def.model === 'stepper'
                ? ` · ${Math.round(selectedEntry.comp.runtimeState.angleDeg)}°`
                : selectedEntry.def.model === 'dc_motor'
                ? ` · ${Math.round(selectedEntry.comp.runtimeState.rpm)} RPM`
                : selectedEntry.def.model === 'potentiometer'
                ? ` · ${Math.round(selectedEntry.comp.runtimeState.knobPct)}%`
                : selectedEntry.def.model === 'ultrasonic'
                ? ` · ${Math.round(selectedEntry.comp.runtimeState.distanceCm)} cm`
                : selectedEntry.def.model === 'dht11' ||
                  selectedEntry.def.model === 'dht22' ||
                  selectedEntry.def.model === 'ds18b20'
                ? ` · ${selectedEntry.comp.runtimeState.temperatureC.toFixed(1)}°C`
                : selectedEntry.def.model === 'mic_sound'
                ? ` · ${Math.round(selectedEntry.comp.runtimeState.soundLevelPct ?? 25)}%`
                : selectedEntry.def.model === 'gas_mq2'
                ? ` · ${Math.round(selectedEntry.comp.runtimeState.gasPpm ?? 180)}ppm`
                : selectedEntry.def.model === 'water_level'
                ? ` · ${Math.round(selectedEntry.comp.runtimeState.waterLevelPct ?? 0)}%`
                : selectedEntry.def.model === 'bh1750'
                ? ` · ${Math.round(selectedEntry.comp.runtimeState.lux ?? 450)}lx`
                : selectedEntry.def.model === 'rotary_encoder'
                ? ` · Pos ${selectedEntry.comp.runtimeState.rotaryPos ?? 0}`
                : ''}
            </span>
            <button
              type="button"
              onClick={() => setEditingPropsCompId(selectedEntry.comp.instanceId)}
              title={isMs ? 'Sifat komponen' : 'Component properties'}
              className="h-5 px-2 rounded bg-teal-600 hover:bg-teal-500 text-white text-[10px] font-semibold flex items-center gap-1 cursor-pointer"
            >
              <SlidersHorizontal className="w-3 h-3" />
              <span>{isMs ? 'Sifat' : 'Properties'}</span>
            </button>
            <button
              type="button"
              onClick={() => rotateComponent(selectedEntry.comp.instanceId)}
              title={isMs ? 'Putar 90°' : 'Rotate 90°'}
              className="h-5 px-1.5 rounded bg-slate-200/80 dark:bg-slate-800 hover:bg-teal-600 hover:text-white text-[10px] font-semibold flex items-center gap-1 cursor-pointer"
            >
              <RotateCw className="w-3 h-3" />
              <span>90°</span>
            </button>
          </div>
        )}
      </div>

      {/* Quick Interactive Strip in 3D Mode */}
      {interactiveInputs.length > 0 && (
        <div className="shrink-0 flex items-center gap-3 px-3 py-1.5 border-t border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] overflow-x-auto no-scrollbar text-xs">
          {interactiveInputs.map(({ comp, def }) => (
            <div
              key={comp.instanceId}
              className="flex items-center gap-2 shrink-0 px-2 py-1 rounded-md bg-[var(--ide-header-surface)] border border-[var(--ide-border-subtle)]"
            >
              <span className="font-semibold text-[11px]">{isMs ? def.nameMs : def.name}</span>
              {def.model === 'pushbutton' && (
                <button
                  type="button"
                  onPointerDown={(e) => {
                    try {
                      e.currentTarget.setPointerCapture(e.pointerId);
                    } catch {
                      // ignore
                    }
                    updateComponentRuntime(comp.instanceId, (rt) => ({ ...rt, pressed: true }));
                  }}
                  onPointerUp={(e) => {
                    try {
                      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                        e.currentTarget.releasePointerCapture(e.pointerId);
                      }
                    } catch {
                      // ignore
                    }
                    updateComponentRuntime(comp.instanceId, (rt) => ({ ...rt, pressed: false }));
                  }}
                  onPointerCancel={(e) => {
                    try {
                      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                        e.currentTarget.releasePointerCapture(e.pointerId);
                      }
                    } catch {
                      // ignore
                    }
                    updateComponentRuntime(comp.instanceId, (rt) => ({ ...rt, pressed: false }));
                  }}
                  className="px-2 py-0.5 rounded bg-teal-600 text-white text-[11px] cursor-pointer"
                >
                  {t.pressButton}
                </button>
              )}
              {def.model === 'toggleswitch' && (
                <button
                  type="button"
                  onClick={() =>
                    updateComponentRuntime(comp.instanceId, (rt) => ({ ...rt, toggled: !rt.toggled }))
                  }
                  className="px-2 py-0.5 rounded bg-teal-600 text-white text-[11px] cursor-pointer"
                >
                  {comp.runtimeState.toggled ? 'ON' : 'OFF'}
                </button>
              )}
              {def.model === 'potentiometer' && (
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={comp.runtimeState.knobPct}
                  onChange={(e) =>
                    updateComponentRuntime(comp.instanceId, (rt) => ({
                      ...rt,
                      knobPct: Number(e.target.value),
                    }))
                  }
                  className="w-20 accent-teal-500"
                />
              )}
              {def.model === 'ldr' && (
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={comp.runtimeState.lightPct}
                  onChange={(e) =>
                    updateComponentRuntime(comp.instanceId, (rt) => ({
                      ...rt,
                      lightPct: Number(e.target.value),
                    }))
                  }
                  className="w-20 accent-amber-500"
                />
              )}
              {def.model === 'ultrasonic' && (
                <input
                  type="range"
                  min={2}
                  max={400}
                  value={comp.runtimeState.distanceCm}
                  onChange={(e) =>
                    updateComponentRuntime(comp.instanceId, (rt) => ({
                      ...rt,
                      distanceCm: Number(e.target.value),
                    }))
                  }
                  className="w-20 accent-sky-500"
                />
              )}
              {def.model === 'pir' && (
                <button
                  type="button"
                  onClick={() =>
                    updateComponentRuntime(comp.instanceId, (rt) => ({
                      ...rt,
                      motionDetected: !rt.motionDetected,
                    }))
                  }
                  className="px-2 py-0.5 rounded bg-amber-500 text-slate-950 text-[11px] font-semibold cursor-pointer"
                >
                  {comp.runtimeState.motionDetected ? 'MOTION' : 'IDLE'}
                </button>
              )}
              {def.model === 'rfid_rc522' && (
                <button
                  type="button"
                  onClick={() =>
                    updateComponentRuntime(comp.instanceId, (rt) => ({
                      ...rt,
                      rfidPresent: !rt.rfidPresent,
                    }))
                  }
                  className="px-2 py-0.5 rounded bg-sky-600 text-white text-[11px] cursor-pointer"
                >
                  {comp.runtimeState.rfidPresent ? 'CARD IN' : t.tapRfid}
                </button>
              )}
              {def.model === 'mic_sound' && (
                <div className="flex items-center gap-1.5">
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={Math.round(comp.runtimeState.soundLevelPct ?? 25)}
                    onChange={(e) =>
                      updateComponentRuntime(comp.instanceId, (rt) => ({
                        ...rt,
                        soundLevelPct: Number(e.target.value),
                      }))
                    }
                    className="w-20 accent-rose-500"
                  />
                  <span className="font-mono-code text-[10px] w-7 text-right">
                    {Math.round(comp.runtimeState.soundLevelPct ?? 25)}%
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const prev = comp.runtimeState.soundLevelPct ?? 25;
                      updateComponentRuntime(comp.instanceId, (rt) => ({
                        ...rt,
                        soundLevelPct: 92,
                      }));
                      window.setTimeout(() => {
                        updateComponentRuntime(comp.instanceId, (rt) => ({
                          ...rt,
                          soundLevelPct: prev >= 85 ? 25 : prev,
                        }));
                      }, 450);
                    }}
                    className="px-2 py-0.5 rounded bg-rose-600 text-white text-[11px] font-semibold cursor-pointer"
                  >
                    {isMs ? 'Tepuk' : 'Clap'}
                  </button>
                </div>
              )}
              {def.model === 'touch_ttp223' && (
                <button
                  type="button"
                  onClick={() =>
                    updateComponentRuntime(comp.instanceId, (rt) => ({ ...rt, pressed: !rt.pressed }))
                  }
                  className={`px-2 py-0.5 rounded text-[11px] font-semibold cursor-pointer ${
                    comp.runtimeState.pressed ? 'bg-amber-500 text-slate-950' : 'bg-teal-600 text-white'
                  }`}
                >
                  {comp.runtimeState.pressed ? 'TOUCHED' : 'TOUCH'}
                </button>
              )}
              {def.model === 'tilt_switch' && (
                <button
                  type="button"
                  onClick={() =>
                    updateComponentRuntime(comp.instanceId, (rt) => ({ ...rt, toggled: !rt.toggled }))
                  }
                  className="px-2 py-0.5 rounded bg-teal-600 text-white text-[11px] cursor-pointer"
                >
                  {comp.runtimeState.toggled ? 'TILTED' : 'UPRIGHT'}
                </button>
              )}
              {def.model === 'dip_switch_4' && (
                <div className="flex items-center gap-1">
                  {[0, 1, 2, 3].map((idx) => {
                    const on = Boolean((comp.runtimeState.dipStates ?? [])[idx]);
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() =>
                          updateComponentRuntime(comp.instanceId, (rt) => {
                            const next = [...(rt.dipStates ?? [false, false, false, false])];
                            next[idx] = !next[idx];
                            return { ...rt, dipStates: next };
                          })
                        }
                        className={`px-1.5 py-0.5 rounded font-mono-code text-[10px] font-bold cursor-pointer ${
                          on ? 'bg-teal-600 text-white' : 'bg-slate-600 text-slate-100'
                        }`}
                      >
                        {idx + 1}
                      </button>
                    );
                  })}
                </div>
              )}
              {def.model === 'joystick_ky023' && (
                <div className="flex items-center gap-1.5">
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={Math.round(comp.runtimeState.joyX ?? 50)}
                    onChange={(e) =>
                      updateComponentRuntime(comp.instanceId, (rt) => ({
                        ...rt,
                        joyX: Number(e.target.value),
                      }))
                    }
                    className="w-14 accent-teal-500"
                  />
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={Math.round(comp.runtimeState.joyY ?? 50)}
                    onChange={(e) =>
                      updateComponentRuntime(comp.instanceId, (rt) => ({
                        ...rt,
                        joyY: Number(e.target.value),
                      }))
                    }
                    className="w-14 accent-sky-500"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      updateComponentRuntime(comp.instanceId, (rt) => ({ ...rt, pressed: !rt.pressed }))
                    }
                    className="px-1.5 py-0.5 rounded bg-teal-600 text-white text-[10px] cursor-pointer"
                  >
                    SW
                  </button>
                </div>
              )}
              {def.model === 'rotary_encoder' && (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() =>
                      updateComponentRuntime(comp.instanceId, (rt) => {
                        const next = (rt.rotaryPos ?? 0) - 1;
                        const phases = [[false, false], [false, true], [true, true], [true, false]] as const;
                        const [pa, pb] = phases[((next % 4) + 4) % 4];
                        return { ...rt, rotaryPos: next, rotaryPhaseA: pa, rotaryPhaseB: pb };
                      })
                    }
                    className="px-1.5 py-0.5 rounded bg-slate-600 text-white text-[10px] cursor-pointer"
                  >
                    -1
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updateComponentRuntime(comp.instanceId, (rt) => {
                        const next = (rt.rotaryPos ?? 0) + 1;
                        const phases = [[false, false], [false, true], [true, true], [true, false]] as const;
                        const [pa, pb] = phases[((next % 4) + 4) % 4];
                        return { ...rt, rotaryPos: next, rotaryPhaseA: pa, rotaryPhaseB: pb };
                      })
                    }
                    className="px-1.5 py-0.5 rounded bg-teal-600 text-white text-[10px] cursor-pointer"
                  >
                    +1
                  </button>
                </div>
              )}
              {(def.model === 'ir_obstacle' || def.model === 'flame_sensor' || def.model === 'hall_sensor') && (
                <button
                  type="button"
                  onClick={() =>
                    updateComponentRuntime(comp.instanceId, (rt) => ({
                      ...rt,
                      ...(def.model === 'ir_obstacle'
                        ? { obstacleDetected: !rt.obstacleDetected }
                        : def.model === 'flame_sensor'
                        ? { flameDetected: !rt.flameDetected }
                        : { magneticDetected: !rt.magneticDetected }),
                    }))
                  }
                  className="px-2 py-0.5 rounded bg-emerald-600 text-white text-[11px] font-semibold cursor-pointer"
                >
                  {(def.model === 'ir_obstacle'
                    ? comp.runtimeState.obstacleDetected
                    : def.model === 'flame_sensor'
                    ? comp.runtimeState.flameDetected
                    : comp.runtimeState.magneticDetected)
                    ? 'TRIG'
                    : 'IDLE'}
                </button>
              )}
              {def.model === 'gas_mq2' && (
                <input
                  type="range"
                  min={50}
                  max={1000}
                  step={10}
                  value={Math.round(comp.runtimeState.gasPpm ?? 180)}
                  onChange={(e) =>
                    updateComponentRuntime(comp.instanceId, (rt) => ({
                      ...rt,
                      gasPpm: Number(e.target.value),
                    }))
                  }
                  className="w-20 accent-orange-500"
                />
              )}
              {def.model === 'water_level' && (
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(comp.runtimeState.waterLevelPct ?? 0)}
                  onChange={(e) =>
                    updateComponentRuntime(comp.instanceId, (rt) => ({
                      ...rt,
                      waterLevelPct: Number(e.target.value),
                    }))
                  }
                  className="w-20 accent-sky-500"
                />
              )}
              {def.model === 'ds18b20' && (
                <input
                  type="range"
                  min={-25}
                  max={85}
                  step={0.5}
                  value={comp.runtimeState.temperatureC}
                  onChange={(e) =>
                    updateComponentRuntime(comp.instanceId, (rt) => ({
                      ...rt,
                      temperatureC: Number(e.target.value),
                    }))
                  }
                  className="w-20 accent-rose-500"
                />
              )}
              {def.model === 'bh1750' && (
                <input
                  type="range"
                  min={0}
                  max={2500}
                  step={10}
                  value={Math.round(comp.runtimeState.lux ?? 450)}
                  onChange={(e) =>
                    updateComponentRuntime(comp.instanceId, (rt) => ({
                      ...rt,
                      lux: Number(e.target.value),
                    }))
                  }
                  className="w-20 accent-amber-500"
                />
              )}
            </div>
          ))}
        </div>
      )}

      <SimulationTransportBar />

      {editingPropsCompId && (
        <ComponentPropertiesModal
          componentId={editingPropsCompId}
          onClose={() => setEditingPropsCompId(null)}
          onDeleted={() => {
            setSelectedCompId(null);
            setEditingPropsCompId(null);
          }}
        />
      )}
    </div>
  );
};
