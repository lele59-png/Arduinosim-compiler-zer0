import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  AlertTriangle,
  Box,
  Camera,
  ChevronDown,
  ChevronUp,
  Cpu,
  Crosshair,
  Info,
  Layers,
  Pause,
  Play,
  Ruler,
  SkipForward,
  Square,
  Undo2,
  X,
} from 'lucide-react';
import boardsJson from '../boards/boards.json';
import {
  getBoardPinReference,
  getBoardPinReferenceSummary,
} from '../boards/pinReference';
import type { BoardDefinition } from '../boards/types';
import type { ComponentDefinition, PlacedComponent, WireConnection } from '../comp/types';
import type { LanguageCode, TranslationDictionary } from '../i18n';
import type { BoardPinElectricalState, NetlistResult } from '../sim/netlist';
import {
  buildArduinoBoard3D,
  buildBreadboard3D,
  buildComponent3D,
  buildWires3D,
  createSharedMaterials,
  disposeObject3D,
  WORLD_SCALE,
  type Component3DHandle,
} from './models3d';
import { createWorkbenchMatTextures } from './proceduralTextures';

const ALL_BOARDS = boardsJson as BoardDefinition[];

interface Simulator3DViewportProps {
  board: BoardDefinition;
  definitions: ComponentDefinition[];
  components: PlacedComponent[];
  wires: WireConnection[];
  pinStates: Record<string, BoardPinElectricalState>;
  netlist: NetlistResult;
  simRunning: boolean;
  simPaused: boolean;
  simSpeed: number;
  simTimeMs: number;
  onRunSim: () => void;
  onPauseSim: () => void;
  onStopSim: () => void;
  onStepSim: () => void;
  onResetSim: () => void;
  onChangeSpeed: (speed: number) => void;
  onUpdateComponentRuntime: (
    instanceId: string,
    patch: Partial<PlacedComponent['runtimeState']>
  ) => void;
  onSwitchTo2D: () => void;
  lang: LanguageCode;
  t: TranslationDictionary;
}

type CameraPresetKey = 'iso' | 'top' | 'bottom' | 'side' | 'board' | 'breadboard';

const WORKBENCH_PRESETS: Record<
  CameraPresetKey,
  { pos: [number, number, number]; target: [number, number, number] }
> = {
  iso: { pos: [-1.5, 11.5, 13.5], target: [0, 0.2, 0.8] },
  top: { pos: [0, 17.5, 0.9], target: [0, 0, 0.6] },
  bottom: { pos: [-2.0, -9.8, 3.2], target: [-1.2, 0.1, 0.5] },
  side: { pos: [0.5, 2.2, 14.5], target: [0, 0.5, 0.6] },
  board: { pos: [-6.4, 4.8, 5.2], target: [-6.4, 0.25, -0.3] },
  breadboard: { pos: [2.6, 5.8, 8.6], target: [2.8, 0.3, 3.6] },
};

const STUDIO_PRESETS: Record<
  CameraPresetKey,
  { pos: [number, number, number]; target: [number, number, number] }
> = {
  iso: { pos: [3.2, 3.6, 4.8], target: [0, 0.25, 0] },
  top: { pos: [0, 5.8, 0.35], target: [0, 0.2, 0] },
  bottom: { pos: [0, -5.2, 0.6], target: [0, 0.1, 0] },
  side: { pos: [0, 0.9, 5.6], target: [0, 0.3, 0] },
  board: { pos: [2.4, 2.6, 3.8], target: [0, 0.2, 0] },
  breadboard: { pos: [-2.6, 2.8, 3.8], target: [0, 0.2, 0] },
};

// 1 breadboard step (16px * 0.025) = 0.40 scene units = 2.54 mm -> 6.35 mm per scene unit
const MM_PER_SCENE_UNIT = 2.54 / (16 * WORLD_SCALE);

const EXPLODE_LAYER_OFFSETS: Record<number, number> = {
  0: 0,
  1: 0.44,
  2: 1.05,
  3: 1.68,
  4: 2.35,
};

interface PinInspectInfo {
  owner: string;
  pinName: string;
  ref: string;
  functions: string[];
  worldPos: THREE.Vector3;
}

type SelectedItem =
  | { kind: 'board'; board: BoardDefinition }
  | { kind: 'component'; def: ComponentDefinition; comp?: PlacedComponent };

// Reusable math objects outside animation loop
const _camGoalPos = new THREE.Vector3();
const _camGoalTarget = new THREE.Vector3();
const _rayMouse = new THREE.Vector2();

export const Simulator3DViewport: React.FC<Simulator3DViewportProps> = ({
  board,
  definitions,
  components,
  wires,
  pinStates,
  netlist,
  simRunning,
  simPaused,
  simSpeed,
  simTimeMs,
  onRunSim,
  onPauseSim,
  onStopSim,
  onStepSim,
  onResetSim,
  onChangeSpeed,
  onUpdateComponentRuntime,
  onSwitchTo2D,
  lang,
  t,
}) => {
  const mountRef = useRef<HTMLDivElement>(null);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [cameraPreset, setCameraPreset] = useState<CameraPresetKey>('iso');
  const [webglError, setWebglError] = useState(false);

  // Interactive 3D inspection state
  const [studioMode, setStudioMode] = useState<'workbench' | 'showcase'>('workbench');
  const [showcaseTarget, setShowcaseTarget] = useState<string>(`board:${board.id}`);
  const [explodePct, setExplodePct] = useState<number>(0);
  const [measureMode, setMeasureMode] = useState<boolean>(false);
  const [measureResult, setMeasureResult] = useState<{
    p1Label?: string;
    p2Label?: string;
    distMm: number;
    dxMm: number;
    dzMm: number;
  } | null>(null);
  const [measureStep, setMeasureStep] = useState<'idle' | 'has_first'>('idle');
  const [inspectedPin, setInspectedPin] = useState<PinInspectInfo | null>(null);
  const [selectedItem, setSelectedItem] = useState<SelectedItem | null>(null);
  const [infoOpen, setInfoOpen] = useState<boolean>(false);

  // Mutable refs for zero-teardown reactive synchronization inside Three.js loop
  const componentsRef = useRef(components);
  const wiresRef = useRef(wires);
  const pinStatesRef = useRef(pinStates);
  const boardRef = useRef(board);
  const simActiveRef = useRef(simRunning && !simPaused);
  const dirtyFramesRef = useRef(45);
  const onUpdateRuntimeRef = useRef(onUpdateComponentRuntime);
  const studioModeRef = useRef(studioMode);
  const showcaseTargetRef = useRef(showcaseTarget);
  const explodeTargetRef = useRef(explodePct);
  const explodeCurRef = useRef(0);
  const measureModeRef = useRef(measureMode);
  const measureFirstRef = useRef<{ pos: THREE.Vector3; label?: string } | null>(null);
  const selectedWorldObjRef = useRef<{
    type: 'board' | 'component';
    id: string;
  } | null>(null);

  const containerAspectRef = useRef<number>(1.4);
  const userOrbitedRef = useRef<boolean>(false);

  const camTransitionRef = useRef<{
    active: boolean;
    pos: THREE.Vector3;
    target: THREE.Vector3;
  }>({
    active: false,
    pos: new THREE.Vector3(...WORKBENCH_PRESETS.iso.pos),
    target: new THREE.Vector3(...WORKBENCH_PRESETS.iso.target),
  });

  useEffect(() => {
    componentsRef.current = components;
    dirtyFramesRef.current = Math.max(dirtyFramesRef.current, 35);
  }, [components]);
  useEffect(() => {
    wiresRef.current = wires;
    dirtyFramesRef.current = Math.max(dirtyFramesRef.current, 25);
  }, [wires]);
  useEffect(() => {
    pinStatesRef.current = pinStates;
    dirtyFramesRef.current = Math.max(dirtyFramesRef.current, 20);
  }, [pinStates]);
  useEffect(() => {
    boardRef.current = board;
    if (studioMode === 'workbench') {
      setShowcaseTarget(`board:${board.id}`);
    }
    dirtyFramesRef.current = Math.max(dirtyFramesRef.current, 25);
  }, [board, studioMode]);
  useEffect(() => {
    simActiveRef.current = simRunning && !simPaused;
    if (simRunning && !simPaused) {
      dirtyFramesRef.current = Math.max(dirtyFramesRef.current, 45);
    }
  }, [simRunning, simPaused]);
  useEffect(() => {
    onUpdateRuntimeRef.current = onUpdateComponentRuntime;
  }, [onUpdateComponentRuntime]);
  useEffect(() => {
    studioModeRef.current = studioMode;
    dirtyFramesRef.current = Math.max(dirtyFramesRef.current, 45);
  }, [studioMode]);
  useEffect(() => {
    showcaseTargetRef.current = showcaseTarget;
    dirtyFramesRef.current = Math.max(dirtyFramesRef.current, 45);
  }, [showcaseTarget]);
  useEffect(() => {
    explodeTargetRef.current = explodePct;
    dirtyFramesRef.current = Math.max(dirtyFramesRef.current, 45);
  }, [explodePct]);
  useEffect(() => {
    measureModeRef.current = measureMode;
    if (!measureMode) {
      measureFirstRef.current = null;
      setMeasureStep('idle');
    }
    dirtyFramesRef.current = Math.max(dirtyFramesRef.current, 20);
  }, [measureMode]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas').getContext('webgl2');
        if (!probe) return true;
        const ext = probe.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
        const gpu = String(probe.getParameter(param));
        probe.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    const isMobileGpu =
      isSoftwareGl ||
      (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0) ||
      window.innerWidth < 1024;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: isMobileGpu ? 'default' : 'high-performance',
      });
    } catch {
      setWebglError(true);
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.setPixelRatio(
      isSoftwareGl
        ? 1
        : isMobileGpu
          ? Math.min(window.devicePixelRatio || 1, 1.5)
          : Math.min(window.devicePixelRatio || 1, 2)
    );
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setSize(container.clientWidth || 800, container.clientHeight || 560);
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglError(true);
    };
    const onContextRestored = () => {
      setWebglError(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0b1219);
    scene.fog = new THREE.FogExp2(0x0b1219, 0.015);

    const initW = container.clientWidth || 800;
    const initH = Math.max(1, container.clientHeight || 560);
    const initAspect = initW / initH;
    containerAspectRef.current = initAspect;
    const calcFov = (asp: number) =>
      asp < 1.3 ? Math.min(58, 42 + (1.3 - asp) * 20) : 42;
    const getAspectDistScale = (asp: number) =>
      asp < 1.15 ? Math.min(1.65, 1.15 / Math.max(0.55, asp)) : 1;

    const camera = new THREE.PerspectiveCamera(calcFov(initAspect), initAspect, 0.1, 120);
    {
      const scale = getAspectDistScale(initAspect);
      const tPos = WORKBENCH_PRESETS.iso.target;
      const pPos = WORKBENCH_PRESETS.iso.pos;
      camera.position.set(
        tPos[0] + (pPos[0] - tPos[0]) * scale,
        tPos[1] + (pPos[1] - tPos[1]) * scale,
        tPos[2] + (pPos[2] - tPos[2]) * scale
      );
    }

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envRT.texture;
    pmrem.dispose();

    renderer.domElement.style.touchAction = 'none';
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(...WORKBENCH_PRESETS.iso.target);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.minPolarAngle = 0.05;
    controls.maxPolarAngle = Math.PI - 0.05;
    controls.minDistance = 2.0;
    controls.maxDistance = 38;
    controls.touches = {
      ONE: THREE.TOUCH.ROTATE,
      TWO: THREE.TOUCH.DOLLY_PAN,
    };
    controls.addEventListener('start', () => {
      userOrbitedRef.current = true;
      camTransitionRef.current.active = false;
      dirtyFramesRef.current = Math.max(dirtyFramesRef.current, 30);
    });
    controls.addEventListener('change', () => {
      dirtyFramesRef.current = Math.max(dirtyFramesRef.current, 25);
    });
    controls.update();

    // Lighting rig including bottom inspection fill light
    const hemiLight = new THREE.HemisphereLight(0xcbe2ff, 0x1e293b, 1.0);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff5e4, 2.0);
    keyLight.position.set(8, 15, 9);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(isMobileGpu ? 1024 : 2048, isMobileGpu ? 1024 : 2048);
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 40;
    keyLight.shadow.camera.left = -14;
    keyLight.shadow.camera.right = 14;
    keyLight.shadow.camera.top = 12;
    keyLight.shadow.camera.bottom = -12;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x5eead4, 0.72);
    rimLight.position.set(-10, 8, -11);
    scene.add(rimLight);

    const underLight = new THREE.DirectionalLight(0xe2e8f0, 0.85);
    underLight.position.set(0, -10, 4);
    scene.add(underLight);

    // ESD Mat & Studio Floor
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const sharedMats = createSharedMaterials(maxAniso);
    const matTextures = createWorkbenchMatTextures(maxAniso);

    const studioFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(140, 140),
      new THREE.MeshStandardMaterial({ color: 0x0b1219, roughness: 0.92, metalness: 0.05 })
    );
    studioFloor.rotation.x = -Math.PI / 2;
    studioFloor.position.y = -0.14;
    studioFloor.receiveShadow = true;
    scene.add(studioFloor);

    const esdMat = new THREE.Mesh(new THREE.BoxGeometry(26, 0.14, 18.5), [
      sharedMats.darkPlastic,
      sharedMats.darkPlastic,
      new THREE.MeshStandardMaterial({
        map: matTextures.map,
        bumpMap: matTextures.bumpMap,
        bumpScale: 0.015,
        roughnessMap: matTextures.roughnessMap,
        roughness: 0.85,
        metalness: 0.04,
      }),
      sharedMats.darkPlastic,
      sharedMats.darkPlastic,
      sharedMats.darkPlastic,
    ]);
    esdMat.position.set(0, -0.07, 0.6);
    esdMat.receiveShadow = true;
    scene.add(esdMat);

    const protectedMats = new Set<THREE.Material>([
      sharedMats.metalBrushed,
      sharedMats.goldPin,
      sharedMats.darkPlastic,
      sharedMats.socketDark,
      sharedMats.pcbBlue,
    ]);
    const protectedTexs = new Set<THREE.Texture>([
      sharedMats.metalBump,
      matTextures.map,
      matTextures.bumpMap,
      matTextures.roughnessMap,
    ]);

    const bb3D = buildBreadboard3D(sharedMats);
    scene.add(bb3D.group);

    const hardwareGroup = new THREE.Group();
    scene.add(hardwareGroup);

    // Selection Bounding Box Helper + Measurement Caliper Overlay
    const selectionBox = new THREE.BoxHelper(new THREE.Object3D(), 0x2dd4bf);
    selectionBox.visible = false;
    scene.add(selectionBox);

    const measureGroup = new THREE.Group();
    scene.add(measureGroup);
    const markerGeo = new THREE.SphereGeometry(0.11, 16, 12);
    const markerMat = new THREE.MeshBasicMaterial({ color: 0x2dd4bf });
    const marker1 = new THREE.Mesh(markerGeo, markerMat);
    const marker2 = new THREE.Mesh(markerGeo, markerMat);
    marker1.visible = false;
    marker2.visible = false;
    const lineGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(),
      new THREE.Vector3(),
    ]);
    const lineMat = new THREE.LineBasicMaterial({ color: 0x5eead4 });
    const caliperLine = new THREE.Line(lineGeo, lineMat);
    caliperLine.visible = false;
    measureGroup.add(marker1, marker2, caliperLine);

    let compHandles: { instanceId: string; handle: Component3DHandle }[] = [];
    let activeBoardGroup: THREE.Group | null = null;
    let builtinLedMatRef: THREE.MeshStandardMaterial | null = null;
    let builtinLedLightRef: THREE.PointLight | null = null;
    let activeBoardId = '';
    let activeCompSignature = '';
    let activeWireSignature = '';
    let activeModeSig = '';

    const rebuildHardware = () => {
      while (hardwareGroup.children.length > 0) {
        const child = hardwareGroup.children[0];
        hardwareGroup.remove(child);
        disposeObject3D(child, protectedMats, protectedTexs);
      }

      compHandles = [];
      activeBoardGroup = null;
      builtinLedMatRef = null;
      builtinLedLightRef = null;

      if (studioModeRef.current === 'showcase') {
        bb3D.group.visible = false;
        const tgt = showcaseTargetRef.current;
        if (tgt.startsWith('board:')) {
          const id = tgt.slice(6);
          const bDef = ALL_BOARDS.find((b) => b.id === id) || boardRef.current;
          const board3D = buildArduinoBoard3D(bDef, sharedMats, true);
          hardwareGroup.add(board3D.group);
          activeBoardGroup = board3D.group;
          builtinLedMatRef = board3D.builtinLedMat;
          builtinLedLightRef = board3D.builtinLedLight;
        } else if (tgt.startsWith('comp:')) {
          const defId = tgt.slice(5);
          const cDef = definitions.find((d) => d.id === defId) || definitions[0];
          const synthComp: PlacedComponent = {
            instanceId: 'showcase_comp',
            defId: cDef.id,
            x: 0,
            y: 0,
            rotation: 0,
            params: { ...cDef.params },
            runtimeState: {
              brightness: 0.85,
              rgb: [56, 189, 248],
              angleDeg: 135,
              rpm: 90,
              lcdLines: ['ZER0 STUDIO 3D', `${cDef.name.slice(0, 16)}`],
              lcdBacklight: true,
              oledLines: ['SSD1306 128x64', 'AAA 3D MODEL', cDef.id],
              tftLines: ['ILI9341 320x240', 'SPI TFT DISPLAY', 'ZER0 STUDIO'],
              sevenSegBits: 0b0111111,
              relayClosed: true,
              rfActive: true,
            },
          };
          const handle = buildComponent3D(
            synthComp,
            cDef,
            sharedMats,
            isSoftwareGl,
            isMobileGpu,
            true
          );
          hardwareGroup.add(handle.group);
          handle.update(synthComp, 0.016, isSoftwareGl);
          compHandles.push({ instanceId: 'showcase_comp', handle });
        }
      } else {
        bb3D.group.visible = true;
        const pinLookup = new Map<string, THREE.Vector3>();
        bb3D.holePositions3D.forEach((v, k) => pinLookup.set(k, v));

        const board3D = buildArduinoBoard3D(boardRef.current, sharedMats, false);
        hardwareGroup.add(board3D.group);
        activeBoardGroup = board3D.group;
        board3D.pinPositions3D.forEach((v, k) => pinLookup.set(k, v));
        builtinLedMatRef = board3D.builtinLedMat;
        builtinLedLightRef = board3D.builtinLedLight;

        for (const comp of componentsRef.current) {
          const def = definitions.find((d) => d.id === comp.defId);
          if (!def) continue;
          const handle = buildComponent3D(comp, def, sharedMats, isSoftwareGl, isMobileGpu, false);
          hardwareGroup.add(handle.group);
          handle.pinPositions3D.forEach((v, k) => pinLookup.set(k, v));
          compHandles.push({ instanceId: comp.instanceId, handle });
        }

        const wiresGroup = buildWires3D(wiresRef.current, pinLookup, sharedMats, isMobileGpu);
        hardwareGroup.add(wiresGroup);
      }

      activeBoardId = boardRef.current.id;
      activeCompSignature = JSON.stringify(
        componentsRef.current.map((c) => [c.instanceId, c.defId, c.x, c.y, c.rotation, c.params])
      );
      activeWireSignature = JSON.stringify(wiresRef.current);
      activeModeSig = `${studioModeRef.current}:${showcaseTargetRef.current}`;
      dirtyFramesRef.current = Math.max(dirtyFramesRef.current, 25);
    };

    rebuildHardware();

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Raycaster for Pins, Interactive Inputs, Part Selection & Measurement Caliper
    const raycaster = new THREE.Raycaster();
    let pointerDownPos = { x: 0, y: 0 };

    const onPointerDown = (ev: PointerEvent) => {
      pointerDownPos = { x: ev.clientX, y: ev.clientY };
    };

    const onPointerUp = (ev: PointerEvent) => {
      const moved = Math.hypot(ev.clientX - pointerDownPos.x, ev.clientY - pointerDownPos.y);
      if (moved > 6) return;

      const rect = renderer.domElement.getBoundingClientRect();
      _rayMouse.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      _rayMouse.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;

      raycaster.setFromCamera(_rayMouse, camera);
      const targets: THREE.Object3D[] = [...hardwareGroup.children];
      if (bb3D.group.visible) targets.push(bb3D.group);

      const hits = raycaster.intersectObjects(targets, true);
      if (hits.length === 0) {
        if (!measureModeRef.current) {
          selectedWorldObjRef.current = null;
          selectionBox.visible = false;
          setSelectedItem(null);
          setInspectedPin(null);
          dirtyFramesRef.current = Math.max(dirtyFramesRef.current, 10);
        }
        return;
      }

      // Check invisible pin proxies first (highest semantic precision)
      let pinHitData: PinInspectInfo | null = null;
      let pinHitObj: THREE.Object3D | null = null;
      for (const h of hits) {
        if (h.object.userData?.pinInspect) {
          pinHitData = h.object.userData.pinInspect as PinInspectInfo;
          pinHitObj = h.object;
          break;
        }
      }

      // 1. Caliper Measurement Mode
      if (measureModeRef.current) {
        const snapPos = pinHitObj
          ? pinHitObj.getWorldPosition(new THREE.Vector3())
          : hits[0].point.clone();
        const label = pinHitData ? `${pinHitData.pinName}` : undefined;

        if (!measureFirstRef.current) {
          measureFirstRef.current = { pos: snapPos, label };
          marker1.position.copy(snapPos);
          marker1.visible = true;
          marker2.visible = false;
          caliperLine.visible = false;
          setMeasureStep('has_first');
          setMeasureResult(null);
        } else {
          const p1 = measureFirstRef.current.pos;
          const p2 = snapPos;
          marker2.position.copy(p2);
          marker2.visible = true;
          caliperLine.geometry.setFromPoints([p1, p2]);
          caliperLine.visible = true;
          const distUnits = p1.distanceTo(p2);
          setMeasureResult({
            p1Label: measureFirstRef.current.label,
            p2Label: label,
            distMm: Number((distUnits * MM_PER_SCENE_UNIT).toFixed(2)),
            dxMm: Number((Math.abs(p2.x - p1.x) * MM_PER_SCENE_UNIT).toFixed(2)),
            dzMm: Number((Math.abs(p2.z - p1.z) * MM_PER_SCENE_UNIT).toFixed(2)),
          });
          measureFirstRef.current = null;
          setMeasureStep('idle');
        }
        dirtyFramesRef.current = Math.max(dirtyFramesRef.current, 15);
        return;
      }

      // 2. Pin Identification Callout
      if (pinHitData) {
        setInspectedPin(pinHitData);
      } else {
        setInspectedPin(null);
      }

      // 3. Direct Interactive Hardware Actuation (button, toggle, RFID, PIR)
      for (const hit of hits) {
        const { interactiveType, instanceId } = hit.object.userData as {
          interactiveType?: string;
          instanceId?: string;
        };
        if (!interactiveType || !instanceId) continue;
        const comp = componentsRef.current.find((c) => c.instanceId === instanceId);
        if (comp) {
          if (interactiveType === 'pushbutton') {
            onUpdateRuntimeRef.current(instanceId, { pressed: !comp.runtimeState?.pressed });
          } else if (interactiveType === 'toggleswitch') {
            onUpdateRuntimeRef.current(instanceId, { toggled: !comp.runtimeState?.toggled });
          } else if (interactiveType === 'rfid') {
            onUpdateRuntimeRef.current(instanceId, { rfidPresent: !comp.runtimeState?.rfidPresent });
          } else if (interactiveType === 'pir') {
            onUpdateRuntimeRef.current(instanceId, {
              motionDetected: !comp.runtimeState?.motionDetected,
            });
          }
          break;
        }
      }

      // 4. Component / Board Selection & Highlighting
      for (const hit of hits) {
        const { selectionType, instanceId, boardId } = hit.object.userData as {
          selectionType?: string;
          instanceId?: string;
          boardId?: string;
        };
        if (selectionType === 'component' && instanceId) {
          const placed = componentsRef.current.find((c) => c.instanceId === instanceId);
          const def =
            placed
              ? definitions.find((d) => d.id === placed.defId)
              : studioModeRef.current === 'showcase' && showcaseTargetRef.current.startsWith('comp:')
                ? definitions.find((d) => d.id === showcaseTargetRef.current.slice(5))
                : undefined;
          if (def) {
            selectedWorldObjRef.current = { type: 'component', id: instanceId };
            setSelectedItem({ kind: 'component', def, comp: placed });
            setInfoOpen(true);
            dirtyFramesRef.current = Math.max(dirtyFramesRef.current, 15);
          }
          break;
        } else if (selectionType === 'board' && boardId) {
          const bDef = ALL_BOARDS.find((b) => b.id === boardId) || boardRef.current;
          selectedWorldObjRef.current = { type: 'board', id: bDef.id };
          setSelectedItem({ kind: 'board', board: bDef });
          setInfoOpen(true);
          dirtyFramesRef.current = Math.max(dirtyFramesRef.current, 15);
          break;
        }
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    const ro = new ResizeObserver(() => {
      const w = container.clientWidth;
      const h = container.clientHeight;
      if (w > 0 && h > 0) {
        const asp = w / h;
        containerAspectRef.current = asp;
        camera.fov = calcFov(asp);
        camera.aspect = asp;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
        if (!userOrbitedRef.current && studioModeRef.current === 'workbench') {
          const scale = getAspectDistScale(asp);
          const tPos = WORKBENCH_PRESETS.iso.target;
          const pPos = WORKBENCH_PRESETS.iso.pos;
          camTransitionRef.current.target.set(...tPos);
          camTransitionRef.current.pos.set(
            tPos[0] + (pPos[0] - tPos[0]) * scale,
            tPos[1] + (pPos[1] - tPos[1]) * scale,
            tPos[2] + (pPos[2] - tPos[2]) * scale
          );
          camTransitionRef.current.active = true;
        }
        dirtyFramesRef.current = Math.max(dirtyFramesRef.current, 15);
      }
    });
    ro.observe(container);

    let frameId = 0;
    let disposed = false;
    let lastTime = performance.now();
    const compMap = new Map<string, PlacedComponent>();

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function tick() {
      if (disposed) return;
      const now = performance.now();
      const delta = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      const curCompSig = JSON.stringify(
        componentsRef.current.map((c) => [c.instanceId, c.defId, c.x, c.y, c.rotation, c.params])
      );
      const curWireSig = JSON.stringify(wiresRef.current);
      const curModeSig = `${studioModeRef.current}:${showcaseTargetRef.current}`;

      if (
        boardRef.current.id !== activeBoardId ||
        curCompSig !== activeCompSignature ||
        curWireSig !== activeWireSignature ||
        curModeSig !== activeModeSig
      ) {
        rebuildHardware();
      }

      const explodeMoving = Math.abs(explodeCurRef.current - explodeTargetRef.current) > 0.25;
      const needsRender =
        simActiveRef.current ||
        camTransitionRef.current.active ||
        explodeMoving ||
        dirtyFramesRef.current > 0;

      if (needsRender) {
        if (dirtyFramesRef.current > 0) dirtyFramesRef.current--;

        // Damped camera preset glide
        if (camTransitionRef.current.active) {
          _camGoalPos.copy(camTransitionRef.current.pos);
          _camGoalTarget.copy(camTransitionRef.current.target);
          camera.position.x = THREE.MathUtils.damp(camera.position.x, _camGoalPos.x, 7, delta);
          camera.position.y = THREE.MathUtils.damp(camera.position.y, _camGoalPos.y, 7, delta);
          camera.position.z = THREE.MathUtils.damp(camera.position.z, _camGoalPos.z, 7, delta);
          controls.target.x = THREE.MathUtils.damp(controls.target.x, _camGoalTarget.x, 7, delta);
          controls.target.y = THREE.MathUtils.damp(controls.target.y, _camGoalTarget.y, 7, delta);
          controls.target.z = THREE.MathUtils.damp(controls.target.z, _camGoalTarget.z, 7, delta);
          if (
            camera.position.distanceTo(_camGoalPos) < 0.04 &&
            controls.target.distanceTo(_camGoalTarget) < 0.04
          ) {
            camTransitionRef.current.active = false;
          }
        }

        // Smooth Exploded View Layer Separation
        explodeCurRef.current = THREE.MathUtils.damp(
          explodeCurRef.current,
          explodeTargetRef.current,
          10,
          delta
        );
        const factor = explodeCurRef.current / 100;
        hardwareGroup.traverse((obj) => {
          const layer = obj.userData?.explodeLayer;
          if (typeof layer === 'number') {
            obj.position.y = (EXPLODE_LAYER_OFFSETS[layer] ?? 0) * factor;
          }
        });

        // Automatically hide ESD workbench when inspecting Bottom view or Showcase mode
        const showBench =
          studioModeRef.current === 'workbench' && camera.position.y >= -0.05;
        esdMat.visible = showBench;
        studioFloor.visible = showBench;

        // Update built-in board LED
        const bPin = String(boardRef.current.ledBuiltin);
        const bState = pinStatesRef.current[bPin];
        const bLit =
          studioModeRef.current === 'showcase' ||
          (bState?.mode === 'OUTPUT' && (bState.digitalOut === 1 || bState.pwmDuty > 0.1));
        if (builtinLedMatRef && builtinLedLightRef) {
          builtinLedMatRef.emissiveIntensity = bLit ? 2.4 : 0.05;
          builtinLedLightRef.intensity = bLit ? 1.4 : 0;
        }

        // Component animations
        compMap.clear();
        for (const c of componentsRef.current) {
          compMap.set(c.instanceId, c);
        }
        for (const item of compHandles) {
          const comp = compMap.get(item.instanceId);
          if (comp) {
            item.handle.update(comp, delta, isSoftwareGl);
          }
        }

        // Update selection bounding box highlight
        const sel = selectedWorldObjRef.current;
        if (sel) {
          let targetObj: THREE.Object3D | null = null;
          if (sel.type === 'board' && activeBoardGroup) {
            targetObj = activeBoardGroup;
          } else if (sel.type === 'component') {
            const match = compHandles.find((h) => h.instanceId === sel.id);
            if (match) targetObj = match.handle.group;
          }
          if (targetObj) {
            selectionBox.setFromObject(targetObj);
            selectionBox.visible = true;
          } else {
            selectionBox.visible = false;
          }
        } else {
          selectionBox.visible = false;
        }

        controls.update();
        renderer.render(scene, camera);
      }

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    if (isSoftwareGl) {
      afterDraw(tick);
    } else {
      frameId = requestAnimationFrame(tick);
    }

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      ro.disconnect();
      controls.dispose();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);

      const emptySet = new Set<THREE.Material>();
      const emptyTex = new Set<THREE.Texture>();
      disposeObject3D(scene, emptySet, emptyTex);
      selectionBox.dispose();
      envRT.dispose();
      renderer.dispose();
    };
  }, [definitions]);

  const applyCameraGoal = (
    pos: [number, number, number],
    target: [number, number, number]
  ) => {
    const asp = containerAspectRef.current || 1.4;
    const scale = asp < 1.15 ? Math.min(1.65, 1.15 / Math.max(0.55, asp)) : 1;
    camTransitionRef.current.target.set(...target);
    camTransitionRef.current.pos.set(
      target[0] + (pos[0] - target[0]) * scale,
      target[1] + (pos[1] - target[1]) * scale,
      target[2] + (pos[2] - target[2]) * scale
    );
    camTransitionRef.current.active = true;
    dirtyFramesRef.current = Math.max(dirtyFramesRef.current, 45);
  };

  const handleSelectCameraPreset = (key: CameraPresetKey) => {
    setCameraPreset(key);
    userOrbitedRef.current = key !== 'iso';
    const map = studioMode === 'showcase' ? STUDIO_PRESETS : WORKBENCH_PRESETS;
    const p = map[key];
    applyCameraGoal(p.pos, p.target);
  };

  const handleToggleStudioMode = (mode: 'workbench' | 'showcase') => {
    setStudioMode(mode);
    setInspectedPin(null);
    userOrbitedRef.current = false;
    const map = mode === 'showcase' ? STUDIO_PRESETS : WORKBENCH_PRESETS;
    const p = map.iso;
    setCameraPreset('iso');
    applyCameraGoal(p.pos, p.target);
    if (mode === 'showcase') {
      if (showcaseTarget.startsWith('board:')) {
        const bDef = ALL_BOARDS.find((b) => b.id === showcaseTarget.slice(6)) || board;
        setSelectedItem({ kind: 'board', board: bDef });
        setInfoOpen(true);
      }
    }
  };

  const handleSelectShowcaseTarget = (val: string) => {
    setShowcaseTarget(val);
    setStudioMode('showcase');
    setInspectedPin(null);
    userOrbitedRef.current = false;
    if (val.startsWith('board:')) {
      const bDef = ALL_BOARDS.find((b) => b.id === val.slice(6)) || board;
      setSelectedItem({ kind: 'board', board: bDef });
      setInfoOpen(true);
    } else if (val.startsWith('comp:')) {
      const def = definitions.find((d) => d.id === val.slice(5));
      if (def) {
        setSelectedItem({ kind: 'component', def });
        setInfoOpen(true);
      }
    }
    const p = STUDIO_PRESETS.iso;
    setCameraPreset('iso');
    applyCameraGoal(p.pos, p.target);
  };

  // Live inspected voltage from netlist
  const inspectedPinVoltage = useMemo(() => {
    if (!inspectedPin) return null;
    const netId = netlist.refToNetId[inspectedPin.ref];
    const v = netId ? netlist.nets[netId]?.voltage : null;
    if (typeof v === 'number') return `${v.toFixed(2)}V`;
    const boardMatch = inspectedPin.ref.startsWith('board:')
      ? pinStates[inspectedPin.pinName]
      : undefined;
    if (boardMatch) {
      if (typeof boardMatch.analogOutVoltage === 'number') {
        return `${boardMatch.analogOutVoltage.toFixed(2)}V`;
      }
      if (boardMatch.mode === 'OUTPUT') {
        return boardMatch.digitalOut ? `${board.voltage.toFixed(1)}V` : '0.00V';
      }
    }
    return null;
  }, [inspectedPin, netlist.refToNetId, netlist.nets, pinStates, board.voltage]);

  const inspectedBoardPinRef = useMemo(() => {
    if (!inspectedPin || !inspectedPin.ref.startsWith('board:')) return null;
    const activeTargetBoard =
      selectedItem?.kind === 'board' ? selectedItem.board : board;
    return getBoardPinReference(activeTargetBoard, inspectedPin.pinName);
  }, [inspectedPin, selectedItem, board]);

  const interactiveSensors = components.filter((c) =>
    [
      'potentiometer',
      'ldr',
      'ultrasonic',
      'dht11',
      'pushbutton',
      'toggleswitch',
      'rfid_rc522',
      'pir',
    ].includes(definitions.find((d) => d.id === c.defId)?.model || '')
  );

  return (
    <div className="relative flex flex-col h-full w-full bg-[#0b1219] rounded-none overflow-hidden">
      {/* Isolated WebGL Canvas Container */}
      <div ref={mountRef} className="w-full h-full touch-none" />

      {webglError && (
        <div className="absolute inset-0 flex items-center justify-center bg-slate-950 text-slate-200 p-6 text-center text-sm">
          <div>
            <p className="font-semibold mb-2">WebGL tidak tersedia pada konteks ini.</p>
            <button
              type="button"
              onClick={onSwitchTo2D}
              className="px-4 py-2 rounded-md bg-teal-600 text-white text-xs font-medium"
            >
              Tukar ke Paparan 2D
            </button>
          </div>
        </div>
      )}

      {/* Top Bar: Workbench vs 3D Library Showcase + Pin Info + 2D Switch */}
      <div className="safe-x absolute top-1.5 sm:top-2 left-1.5 sm:left-2 right-1.5 sm:right-2 z-10 flex flex-wrap items-center justify-between gap-1.5 pointer-events-none">
        <div className="flex flex-wrap items-center gap-1.5 pointer-events-auto">
          <div className="flex items-center p-0.5 rounded-md bg-slate-900 border border-slate-700/80 text-[11px]">
            <button
              type="button"
              onClick={() => handleToggleStudioMode('workbench')}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded font-medium ${
                studioMode === 'workbench'
                  ? 'bg-teal-600 text-white'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Cpu className="w-3 h-3" />
              <span>{lang === 'ms' ? 'Meja Litar' : 'Circuit'}</span>
            </button>
            <button
              type="button"
              onClick={() => handleToggleStudioMode('showcase')}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded font-medium ${
                studioMode === 'showcase'
                  ? 'bg-teal-600 text-white'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Box className="w-3 h-3" />
              <span>{lang === 'ms' ? 'Studio 3D' : '3D Library'}</span>
            </button>
          </div>

          {studioMode === 'showcase' ? (
            <select
              value={showcaseTarget}
              onChange={(e) => handleSelectShowcaseTarget(e.target.value)}
              className="px-2 py-1 rounded-md bg-slate-900 border border-slate-700/80 text-[11px] text-slate-100 max-w-[210px]"
            >
              <optgroup label={lang === 'ms' ? 'Mikropengawal (26 Board)' : 'Microcontrollers (26 Boards)'}>
                {ALL_BOARDS.map((b) => (
                  <option key={b.id} value={`board:${b.id}`}>
                    {b.name} ({b.dimensionsMm.length}×{b.dimensionsMm.width}mm)
                  </option>
                ))}
              </optgroup>
              <optgroup label={lang === 'ms' ? 'Komponen Elektronik' : 'Electronic Components'}>
                {definitions.map((d) => (
                  <option key={d.id} value={`comp:${d.id}`}>
                    {lang === 'ms' ? d.nameMs : d.name}
                  </option>
                ))}
              </optgroup>
            </select>
          ) : (
            <div className="px-2 py-1 rounded-md bg-slate-900 border border-slate-700/80 text-[11px] text-slate-100 flex items-center gap-1.5">
              <span className="font-semibold truncate max-w-[120px] sm:max-w-none">{board.name}</span>
              <span className="text-slate-400">·</span>
              <span className="font-mono tabular-nums text-teal-300">
                {(simTimeMs / 1000).toFixed(2)}s
              </span>
            </div>
          )}

          <button
            type="button"
            onClick={onSwitchTo2D}
            className="px-2.5 py-1 rounded-md bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-[11px] font-medium text-slate-100 whitespace-nowrap"
          >
            {lang === 'ms' ? 'Editor 2D' : '2D View'}
          </button>
        </div>

        <div className="flex items-center gap-1.5 pointer-events-auto">
          {netlist.shortCircuitDetected && studioMode === 'workbench' && (
            <div className="px-2.5 py-1 rounded-md bg-rose-950 border border-rose-500/60 text-rose-200 text-[11px] font-medium flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
              <span className="hidden sm:inline">{t.sim.shortCircuitWarning}</span>
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              if (!selectedItem) {
                setSelectedItem({ kind: 'board', board });
              }
              setInfoOpen((o) => !o);
            }}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border text-[11px] font-medium ${
              infoOpen
                ? 'bg-teal-600 border-teal-500 text-white'
                : 'bg-slate-900 border-slate-700/80 text-slate-200 hover:bg-slate-800'
            }`}
          >
            <Info className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{lang === 'ms' ? 'Spesifikasi' : 'Inspector'}</span>
          </button>
        </div>
      </div>

      {/* Individual Pin Identification Floating Callout */}
      {inspectedPin && (
        <div className="absolute top-12 left-2 z-10 max-w-[calc(100%-16px)] sm:max-w-xs px-3 py-2 rounded-lg bg-slate-900 border border-teal-500/60 text-[11px] text-slate-100 shadow-xl space-y-1">
          <div className="flex items-center justify-between gap-3">
            <span className="font-mono font-bold text-teal-300">
              <Crosshair className="w-3 h-3 inline mr-1" />
              {inspectedBoardPinRef ? inspectedBoardPinRef.refCode : `PIN ${inspectedPin.pinName}`}
            </span>
            {inspectedPinVoltage && (
              <span className="font-mono text-amber-300 tabular-nums">{inspectedPinVoltage}</span>
            )}
          </div>
          {inspectedBoardPinRef && (
            <div className="text-[10px] font-semibold text-sky-300">
              {lang === 'ms'
                ? inspectedBoardPinRef.sectionLabelMs
                : inspectedBoardPinRef.sectionLabelEn}
            </div>
          )}
          <div className="text-[10px] text-slate-400 truncate">{inspectedPin.owner}</div>
          {inspectedBoardPinRef && (
            <div className="text-[10px] text-slate-300 leading-snug">
              {lang === 'ms' ? inspectedBoardPinRef.noteMs : inspectedBoardPinRef.noteEn}
            </div>
          )}
          <div className="flex flex-wrap gap-1">
            {inspectedPin.functions.map((fn) => (
              <span
                key={fn}
                className="px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 font-mono text-[10px] text-sky-300"
              >
                {fn}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Point-to-Point Measurement Caliper Readout */}
      {measureMode && (
        <div className="absolute top-12 left-1/2 -translate-x-1/2 z-10 max-w-[calc(100%-16px)] px-3 py-1.5 rounded-lg bg-slate-900 border border-teal-500/70 text-[11px] text-slate-100 shadow-xl flex items-center gap-2 truncate sm:whitespace-nowrap">
          <Ruler className="w-3.5 h-3.5 text-teal-400 shrink-0" />
          {measureResult ? (
            <span className="font-mono tabular-nums truncate">
              <strong className="text-teal-300">{measureResult.distMm} mm</strong>
              <span className="text-slate-400 ml-2">
                (ΔX {measureResult.dxMm}mm · ΔZ {measureResult.dzMm}mm)
              </span>
              {measureResult.p1Label && measureResult.p2Label && (
                <span className="text-sky-300 ml-2">
                  [{measureResult.p1Label} → {measureResult.p2Label}]
                </span>
              )}
            </span>
          ) : measureStep === 'has_first' ? (
            <span>{lang === 'ms' ? 'Klik titik ke-2 untuk ukur (mm)' : 'Click 2nd point to measure (mm)'}</span>
          ) : (
            <span>{lang === 'ms' ? 'Klik 2 titik atau pin pada model 3D' : 'Click 2 points or pins on 3D model'}</span>
          )}
        </div>
      )}

      {/* Collapsible Component / Board Information Panel */}
      {infoOpen && selectedItem && (
        <div className="absolute top-12 right-2 z-20 w-[calc(100%-16px)] sm:w-80 max-h-[60%] overflow-y-auto rounded-lg bg-slate-900 border border-slate-700 text-slate-100 shadow-2xl p-3 space-y-2.5 text-xs">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="font-semibold text-sm text-white">
                {selectedItem.kind === 'board'
                  ? selectedItem.board.name
                  : lang === 'ms'
                    ? selectedItem.def.nameMs
                    : selectedItem.def.name}
              </div>
              <div className="font-mono text-[10px] text-slate-400 mt-0.5">
                {selectedItem.kind === 'board'
                  ? `${selectedItem.board.mcu} · ${(selectedItem.board.clockHz / 1e6).toFixed(0)} MHz · ${selectedItem.board.voltage}V`
                  : `${selectedItem.def.category.toUpperCase()} · ${selectedItem.def.model}`}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setInfoOpen(false)}
              className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-white"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Physical Dimensions & Datasheet Accuracy */}
          {selectedItem.kind === 'board' ? (
            <>
              <div className="grid grid-cols-2 gap-1.5 bg-slate-950 p-2 rounded border border-slate-800 font-mono text-[10px]">
                <div>
                  <div className="text-slate-400">{lang === 'ms' ? 'Dimensi' : 'Dimensions'}</div>
                  <div className="text-teal-300 font-semibold">
                    {selectedItem.board.dimensionsMm.length} × {selectedItem.board.dimensionsMm.width} mm
                  </div>
                </div>
                <div>
                  <div className="text-slate-400">{lang === 'ms' ? 'Ketebalan PCB' : 'PCB Thick'}</div>
                  <div className="text-teal-300 font-semibold">
                    {selectedItem.board.dimensionsMm.pcbThickness} mm (H {selectedItem.board.dimensionsMm.height}mm)
                  </div>
                </div>
                <div>
                  <div className="text-slate-400">Flash / SRAM</div>
                  <div>
                    {selectedItem.board.flashKB}KB / {selectedItem.board.sramKB}KB
                  </div>
                </div>
                <div>
                  <div className="text-slate-400">ADC / USB</div>
                  <div>
                    {selectedItem.board.adcBits}-bit · {selectedItem.board.usbType.toUpperCase()}
                  </div>
                </div>
              </div>

              <div className="p-2 rounded bg-slate-950 border border-slate-800 space-y-1">
                <div className="flex items-center justify-between text-[10px]">
                  <span className="text-slate-400">
                    {lang === 'ms' ? 'Status Ketepatan' : 'Geometry Accuracy'}
                  </span>
                  <span
                    className={`font-semibold ${
                      selectedItem.board.accuracy === 'verified'
                        ? 'text-emerald-400'
                        : 'text-amber-400'
                    }`}
                  >
                    {selectedItem.board.accuracy === 'verified'
                      ? lang === 'ms'
                        ? 'Datasheet Disahkan'
                        : 'Verified Datasheet'
                      : lang === 'ms'
                        ? 'Anggaran (Approximate)'
                        : 'Approximate'}
                  </span>
                </div>
                <p className="text-[10px] text-slate-300 leading-relaxed">
                  {selectedItem.board.accuracyNote}
                </p>
              </div>

              {(() => {
                const pinSummary = getBoardPinReferenceSummary(selectedItem.board);
                return (
                  <div className="space-y-1.5 text-[10px]">
                    <div className="text-slate-400 font-semibold">
                      {lang === 'ms'
                        ? 'Nombor Rujukan Sambungan Pin'
                        : 'Pin Connection Reference'}
                    </div>
                    <div className="font-mono text-slate-200 space-y-1 bg-slate-950 p-2 rounded border border-slate-800">
                      <div>
                        <span className="text-sky-400 font-semibold">DIGITAL: </span>
                        {pinSummary.digitalList}
                      </div>
                      <div>
                        <span className="text-teal-400 font-semibold">OUTPUT (~PWM): </span>
                        {pinSummary.outputPwmList}
                      </div>
                      <div>
                        <span className="text-amber-400 font-semibold">ANALOG IN ({pinSummary.adcResolutionLabel}): </span>
                        {pinSummary.analogInputList}
                      </div>
                      {pinSummary.dacList !== '—' && (
                        <div>
                          <span className="text-purple-400 font-semibold">DAC: </span>
                          {pinSummary.dacList}
                        </div>
                      )}
                      <div>
                        <span className="text-emerald-400 font-semibold">I2C: </span>
                        {pinSummary.i2cLabel}
                      </div>
                      <div>
                        <span className="text-indigo-400 font-semibold">SPI: </span>
                        {pinSummary.spiLabel}
                      </div>
                      <div>
                        <span className="text-slate-400 font-semibold">UART: </span>
                        {pinSummary.uartLabel}
                      </div>
                      <div>
                        <span className="text-rose-400 font-semibold">POWER: </span>
                        {pinSummary.powerLabel}
                      </div>
                      <div>
                        <span className="text-yellow-400 font-semibold">LED_BUILTIN: </span>
                        {pinSummary.ledBuiltinLabel} ·{' '}
                        <span className="text-slate-400">
                          RF: {(selectedItem.board.connectivity || []).join(' · ') || 'None'}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })()}
            </>
          ) : (
            <>
              {selectedItem.def.dimensionsMm && (
                <div className="grid grid-cols-2 gap-1.5 bg-slate-950 p-2 rounded border border-slate-800 font-mono text-[10px]">
                  <div>
                    <div className="text-slate-400">{lang === 'ms' ? 'Saiz Fizikal' : 'Physical Size'}</div>
                    <div className="text-teal-300 font-semibold">
                      {selectedItem.def.dimensionsMm.length} × {selectedItem.def.dimensionsMm.width} ×{' '}
                      {selectedItem.def.dimensionsMm.height} mm
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-400">{lang === 'ms' ? 'Ketepatan' : 'Accuracy'}</div>
                    <div
                      className={
                        selectedItem.def.accuracy === 'verified'
                          ? 'text-emerald-400 font-semibold'
                          : 'text-amber-400 font-semibold'
                      }
                    >
                      {selectedItem.def.accuracy === 'verified' ? 'Verified' : 'Approximate'}
                    </div>
                  </div>
                </div>
              )}

              <div className="space-y-1">
                <div className="text-[10px] text-slate-400 font-semibold">
                  Pinout ({selectedItem.def.pins.length})
                </div>
                <div className="grid grid-cols-2 gap-1 font-mono text-[10px]">
                  {selectedItem.def.pins.map((p) => (
                    <div
                      key={p.name}
                      className="px-1.5 py-1 rounded bg-slate-950 border border-slate-800 flex items-center justify-between gap-1"
                    >
                      <span className="text-teal-300 font-semibold">{p.name}</span>
                      <span className="text-slate-400 truncate">
                        {p.functions?.join('/') || p.type}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* Collapsible Unified Bottom Control Dock */}
      <div
        className={`safe-bottom absolute left-1/2 -translate-x-1/2 z-10 w-[calc(100%-8px)] sm:w-[calc(100%-16px)] max-w-[920px] transition-transform duration-200 ${
          dockCollapsed ? 'bottom-0 translate-y-[calc(100%-26px)]' : 'bottom-1.5 sm:bottom-2.5'
        }`}
      >
        <div className="flex justify-center">
          <button
            type="button"
            onClick={() => setDockCollapsed((c) => !c)}
            className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-t-md bg-slate-900 border border-b-0 border-slate-700/80 text-[10px] font-medium text-slate-300 hover:text-white"
          >
            {dockCollapsed ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
            <span>
              {dockCollapsed
                ? lang === 'ms'
                  ? 'Kawalan 3D'
                  : '3D Controls'
                : lang === 'ms'
                  ? 'Sembunyi'
                  : 'Hide'}
            </span>
          </button>
        </div>

        <div className="bg-slate-900 border border-slate-700/80 rounded-lg px-2 py-1.5 flex items-center justify-between gap-2 text-[11px] text-slate-100 shadow-2xl overflow-x-auto no-scrollbar">
          {/* Simulation Playback (when in Workbench mode) */}
          {studioMode === 'workbench' && (
            <div className="flex items-center gap-1 shrink-0">
              {!simRunning || simPaused ? (
                <button
                  type="button"
                  onClick={onRunSim}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded bg-teal-600 hover:bg-teal-500 text-white font-medium whitespace-nowrap"
                >
                  <Play className="w-3 h-3" />
                  <span className="hidden sm:inline">{t.actions.runSim}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onPauseSim}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded bg-amber-600 hover:bg-amber-500 text-white font-medium whitespace-nowrap"
                >
                  <Pause className="w-3 h-3" />
                  <span className="hidden sm:inline">{t.actions.pauseSim}</span>
                </button>
              )}
              <button
                type="button"
                onClick={onStepSim}
                className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700"
                title={t.actions.stepSim}
              >
                <SkipForward className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={onStopSim}
                disabled={!simRunning}
                className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 disabled:opacity-40"
                title={t.actions.stopSim}
              >
                <Square className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={onResetSim}
                className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700"
                title={t.actions.resetSim}
              >
                <Undo2 className="w-3.5 h-3.5" />
              </button>

              <select
                value={simSpeed}
                onChange={(e) => onChangeSpeed(Number(e.target.value))}
                className="px-1.5 py-1 rounded bg-slate-800 border border-slate-700 font-mono text-xs"
              >
                {[0.1, 0.25, 0.5, 1, 2, 5, 10].map((sp) => (
                  <option key={sp} value={sp}>
                    {sp}x
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Camera Angle Presets (Iso, Top, Bottom, Side, Board, Breadboard) */}
          <div className="flex items-center gap-1 bg-slate-950 p-1 rounded border border-slate-800 shrink-0">
            <Camera className="w-3.5 h-3.5 text-slate-400 mx-1" />
            {(
              [
                { k: 'iso', ms: 'Iso', en: 'Iso' },
                { k: 'top', ms: 'Atas', en: 'Top' },
                { k: 'bottom', ms: 'Bawah', en: 'Bottom' },
                { k: 'side', ms: 'Sisi', en: 'Side' },
                { k: 'board', ms: 'Board', en: 'Board' },
                { k: 'breadboard', ms: 'BB', en: 'BB' },
              ] as const
            ).map((item) => (
              <button
                key={item.k}
                type="button"
                onClick={() => handleSelectCameraPreset(item.k)}
                className={`px-2 py-1 rounded text-[11px] font-medium whitespace-nowrap transition-colors ${
                  cameraPreset === item.k
                    ? 'bg-teal-600 text-white'
                    : 'text-slate-300 hover:text-white hover:bg-slate-800'
                }`}
              >
                {lang === 'ms' ? item.ms : item.en}
              </button>
            ))}
          </div>

          {/* Exploded View Slider & Millimeter Measurement Tool */}
          <div className="flex items-center gap-2 shrink-0">
            <label className="flex items-center gap-1.5 bg-slate-950 px-2 py-1 rounded border border-slate-800">
              <Layers className="w-3.5 h-3.5 text-teal-400" />
              <span className="hidden md:inline text-slate-300">
                {lang === 'ms' ? 'Lerai' : 'Explode'}
              </span>
              <input
                type="range"
                min={0}
                max={100}
                value={explodePct}
                onChange={(e) => setExplodePct(Number(e.target.value))}
                className="w-16 accent-teal-500"
              />
              <span className="font-mono tabular-nums w-7 text-[10px] text-slate-300">
                {explodePct}%
              </span>
            </label>

            <button
              type="button"
              onClick={() => setMeasureMode((m) => !m)}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded border text-[11px] font-medium whitespace-nowrap ${
                measureMode
                  ? 'bg-teal-600 border-teal-500 text-white'
                  : 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700'
              }`}
            >
              <Ruler className="w-3.5 h-3.5" />
              <span>{lang === 'ms' ? 'Ukur mm' : 'Measure'}</span>
            </button>
          </div>

          {/* Live Interactive Controls for Sensors/Inputs present in Workbench scene */}
          {studioMode === 'workbench' &&
            interactiveSensors.map((comp) => {
              const def = definitions.find((d) => d.id === comp.defId);
              if (!def) return null;
              if (def.model === 'potentiometer') {
                return (
                  <label key={comp.instanceId} className="flex items-center gap-2 text-[11px] shrink-0">
                    <span className="text-slate-300">Pot</span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={Number(comp.runtimeState?.knobPct ?? 50)}
                      onChange={(e) =>
                        onUpdateComponentRuntime(comp.instanceId, {
                          knobPct: Number(e.target.value),
                        })
                      }
                      className="w-20 accent-teal-500"
                    />
                    <span className="font-mono tabular-nums w-8">
                      {Number(comp.runtimeState?.knobPct ?? 50)}%
                    </span>
                  </label>
                );
              }
              if (def.model === 'ultrasonic') {
                return (
                  <label key={comp.instanceId} className="flex items-center gap-2 text-[11px] shrink-0">
                    <span className="text-slate-300">HC-SR04</span>
                    <input
                      type="range"
                      min={2}
                      max={400}
                      value={Number(comp.runtimeState?.distanceCm ?? 42)}
                      onChange={(e) =>
                        onUpdateComponentRuntime(comp.instanceId, {
                          distanceCm: Number(e.target.value),
                        })
                      }
                      className="w-24 accent-orange-500"
                    />
                    <span className="font-mono tabular-nums w-11">
                      {Number(comp.runtimeState?.distanceCm ?? 42)}cm
                    </span>
                  </label>
                );
              }
              if (def.model === 'dht11') {
                return (
                  <div key={comp.instanceId} className="flex items-center gap-2 text-[11px] shrink-0">
                    <label className="flex items-center gap-1">
                      <span className="text-slate-300">°C</span>
                      <input
                        type="range"
                        min={0}
                        max={50}
                        value={Number(comp.runtimeState?.temperatureC ?? 28)}
                        onChange={(e) =>
                          onUpdateComponentRuntime(comp.instanceId, {
                            temperatureC: Number(e.target.value),
                          })
                        }
                        className="w-16 accent-sky-500"
                      />
                      <span className="font-mono tabular-nums">
                        {Number(comp.runtimeState?.temperatureC ?? 28)}
                      </span>
                    </label>
                    <label className="flex items-center gap-1">
                      <span className="text-slate-300">%</span>
                      <input
                        type="range"
                        min={20}
                        max={90}
                        value={Number(comp.runtimeState?.humidityPct ?? 65)}
                        onChange={(e) =>
                          onUpdateComponentRuntime(comp.instanceId, {
                            humidityPct: Number(e.target.value),
                          })
                        }
                        className="w-16 accent-sky-500"
                      />
                      <span className="font-mono tabular-nums">
                        {Number(comp.runtimeState?.humidityPct ?? 65)}
                      </span>
                    </label>
                  </div>
                );
              }
              if (def.model === 'pushbutton') {
                return (
                  <button
                    key={comp.instanceId}
                    type="button"
                    onPointerDown={() => onUpdateComponentRuntime(comp.instanceId, { pressed: true })}
                    onPointerUp={() => onUpdateComponentRuntime(comp.instanceId, { pressed: false })}
                    onPointerCancel={() => onUpdateComponentRuntime(comp.instanceId, { pressed: false })}
                    onPointerLeave={() =>
                      onUpdateComponentRuntime(comp.instanceId, { pressed: false })
                    }
                    className="px-2.5 py-1 rounded bg-teal-600 active:bg-teal-500 text-white text-[11px] font-medium whitespace-nowrap shrink-0 touch-none select-none"
                  >
                    {t.sim.pressButton}
                  </button>
                );
              }
              if (def.model === 'rfid_rc522') {
                return (
                  <button
                    key={comp.instanceId}
                    type="button"
                    onClick={() =>
                      onUpdateComponentRuntime(comp.instanceId, {
                        rfidPresent: !comp.runtimeState?.rfidPresent,
                      })
                    }
                    className={`px-2.5 py-1 rounded text-[11px] font-medium whitespace-nowrap shrink-0 ${
                      comp.runtimeState?.rfidPresent
                        ? 'bg-teal-600 text-white'
                        : 'bg-slate-800 border border-slate-700 text-slate-200'
                    }`}
                  >
                    {t.sim.tapRfid}
                  </button>
                );
              }
              return null;
            })}
        </div>
      </div>
    </div>
  );
};
