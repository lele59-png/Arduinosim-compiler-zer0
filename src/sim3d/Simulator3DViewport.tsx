import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  AlertTriangle,
  Camera,
  ChevronDown,
  ChevronUp,
  Pause,
  Play,
  SkipForward,
  Square,
  Undo2,
} from 'lucide-react';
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
  type Component3DHandle,
} from './models3d';
import { createWorkbenchMatTextures } from './proceduralTextures';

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

type CameraPresetKey = 'iso' | 'top' | 'board' | 'breadboard';

const CAMERA_PRESETS: Record<
  CameraPresetKey,
  { pos: [number, number, number]; target: [number, number, number] }
> = {
  iso: { pos: [-1.5, 11.5, 13.5], target: [0, 0.2, 0.8] },
  top: { pos: [0, 17.5, 1.2], target: [0, 0, 0.6] },
  board: { pos: [-6.8, 5.2, 5.8], target: [-6.8, 0.3, -0.2] },
  breadboard: { pos: [2.6, 5.8, 8.6], target: [2.8, 0.3, 3.6] },
};

// Reusable math objects outside animation loop (zero GC)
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

  // Mutable refs for zero-teardown reactive synchronization inside Three.js loop
  const componentsRef = useRef(components);
  const wiresRef = useRef(wires);
  const pinStatesRef = useRef(pinStates);
  const boardRef = useRef(board);
  const simActiveRef = useRef(simRunning && !simPaused);
  const dirtyFramesRef = useRef(45);
  const onUpdateRuntimeRef = useRef(onUpdateComponentRuntime);
  const camTransitionRef = useRef<{
    active: boolean;
    pos: THREE.Vector3;
    target: THREE.Vector3;
  }>({
    active: false,
    pos: new THREE.Vector3(...CAMERA_PRESETS.iso.pos),
    target: new THREE.Vector3(...CAMERA_PRESETS.iso.target),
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
    dirtyFramesRef.current = Math.max(dirtyFramesRef.current, 25);
  }, [board]);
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
    const container = mountRef.current;
    if (!container) return;

    // 1. Software WebGL & Mobile GPU Detection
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

    // 2. Scene, Fog, Camera, Studio Environment
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0b1219);
    scene.fog = new THREE.FogExp2(0x0b1219, 0.016);

    const initW = container.clientWidth || 800;
    const initH = Math.max(1, container.clientHeight || 560);
    const initAspect = initW / initH;
    const calcFov = (asp: number) =>
      asp < 1.35 ? Math.min(54, 42 + (1.35 - asp) * 16) : 42;

    const camera = new THREE.PerspectiveCamera(calcFov(initAspect), initAspect, 0.1, 120);
    camera.position.set(...CAMERA_PRESETS.iso.pos);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envRT.texture;
    pmrem.dispose();

    renderer.domElement.style.touchAction = 'none';
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(...CAMERA_PRESETS.iso.target);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.maxPolarAngle = Math.PI / 2 - 0.05;
    controls.minDistance = 4;
    controls.maxDistance = 32;
    controls.touches = {
      ONE: THREE.TOUCH.ROTATE,
      TWO: THREE.TOUCH.DOLLY_PAN,
    };
    controls.addEventListener('start', () => {
      camTransitionRef.current.active = false;
      dirtyFramesRef.current = Math.max(dirtyFramesRef.current, 30);
    });
    controls.addEventListener('change', () => {
      dirtyFramesRef.current = Math.max(dirtyFramesRef.current, 25);
    });
    controls.update();

    // 3. Three-Point Studio Lighting Rig
    const hemiLight = new THREE.HemisphereLight(0xcbe2ff, 0x16222c, 0.95);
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

    // 4. ESD Anti-Static Soldering Mat & Studio Floor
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

    const esdMat = new THREE.Mesh(
      new THREE.BoxGeometry(26, 0.14, 18.5),
      [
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
      ]
    );
    esdMat.position.set(0, -0.07, 0.6);
    esdMat.receiveShadow = true;
    scene.add(esdMat);

    // 5. Cached Breadboard + Protected Material/Texture Sets + Dynamic Hardware Container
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

    let compHandles: { instanceId: string; handle: Component3DHandle }[] = [];
    let builtinLedMatRef: THREE.MeshStandardMaterial | null = null;
    let builtinLedLightRef: THREE.PointLight | null = null;
    let activeBoardId = '';
    let activeCompSignature = '';
    let activeWireSignature = '';

    const rebuildHardware = () => {
      // Dispose previous dynamic hardware geometries, materials & CanvasTextures cleanly
      while (hardwareGroup.children.length > 0) {
        const child = hardwareGroup.children[0];
        hardwareGroup.remove(child);
        disposeObject3D(child, protectedMats, protectedTexs);
      }

      const pinLookup = new Map<string, THREE.Vector3>();
      bb3D.holePositions3D.forEach((v, k) => pinLookup.set(k, v));

      const board3D = buildArduinoBoard3D(boardRef.current, sharedMats);
      hardwareGroup.add(board3D.group);
      board3D.pinPositions3D.forEach((v, k) => pinLookup.set(k, v));
      builtinLedMatRef = board3D.builtinLedMat;
      builtinLedLightRef = board3D.builtinLedLight;

      compHandles = [];
      for (const comp of componentsRef.current) {
        const def = definitions.find((d) => d.id === comp.defId);
        if (!def) continue;
        const handle = buildComponent3D(comp, def, sharedMats, isSoftwareGl, isMobileGpu);
        hardwareGroup.add(handle.group);
        handle.pinPositions3D.forEach((v, k) => pinLookup.set(k, v));
        compHandles.push({ instanceId: comp.instanceId, handle });
      }

      const wiresGroup = buildWires3D(wiresRef.current, pinLookup, sharedMats, isMobileGpu);
      hardwareGroup.add(wiresGroup);

      activeBoardId = boardRef.current.id;
      activeCompSignature = JSON.stringify(
        componentsRef.current.map((c) => [c.instanceId, c.defId, c.x, c.y, c.rotation, c.params])
      );
      activeWireSignature = JSON.stringify(wiresRef.current);
      dirtyFramesRef.current = Math.max(dirtyFramesRef.current, 25);
    };

    rebuildHardware();

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // 6. Raycaster for Direct 3D Interaction (Pushbutton, Toggle Switch, RFID, PIR)
    const raycaster = new THREE.Raycaster();
    let pointerDownPos = { x: 0, y: 0 };

    const onPointerDown = (ev: PointerEvent) => {
      pointerDownPos = { x: ev.clientX, y: ev.clientY };
    };

    const onPointerUp = (ev: PointerEvent) => {
      const moved = Math.hypot(ev.clientX - pointerDownPos.x, ev.clientY - pointerDownPos.y);
      if (moved > 6) return; // Was orbiting/panning

      const rect = renderer.domElement.getBoundingClientRect();
      _rayMouse.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      _rayMouse.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;

      raycaster.setFromCamera(_rayMouse, camera);
      const hits = raycaster.intersectObjects(hardwareGroup.children, true);
      for (const hit of hits) {
        const { interactiveType, instanceId } = hit.object.userData as {
          interactiveType?: string;
          instanceId?: string;
        };
        if (!interactiveType || !instanceId) continue;
        const comp = componentsRef.current.find((c) => c.instanceId === instanceId);
        if (!comp) continue;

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
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    // 7. ResizeObserver for responsive pane splitting across phones, Android, tablets & desktop
    const ro = new ResizeObserver(() => {
      const w = container.clientWidth;
      const h = container.clientHeight;
      if (w > 0 && h > 0) {
        const asp = w / h;
        camera.fov = calcFov(asp);
        camera.aspect = asp;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
        dirtyFramesRef.current = Math.max(dirtyFramesRef.current, 10);
      }
    });
    ro.observe(container);

    // 8. Animation Loop with Idle Render Sleep & Software-WebGL afterDraw Pacing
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

      // Rebuild hardware only if topology changed
      const curCompSig = JSON.stringify(
        componentsRef.current.map((c) => [c.instanceId, c.defId, c.x, c.y, c.rotation, c.params])
      );
      const curWireSig = JSON.stringify(wiresRef.current);
      if (
        boardRef.current.id !== activeBoardId ||
        curCompSig !== activeCompSignature ||
        curWireSig !== activeWireSignature
      ) {
        rebuildHardware();
      }

      const needsRender =
        simActiveRef.current ||
        camTransitionRef.current.active ||
        dirtyFramesRef.current > 0;

      if (needsRender) {
        if (dirtyFramesRef.current > 0) dirtyFramesRef.current--;

        // Smooth damped camera preset transitions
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

        // Update built-in board LED
        const bPin = String(boardRef.current.ledBuiltin);
        const bState = pinStatesRef.current[bPin];
        const bLit =
          bState?.mode === 'OUTPUT' && (bState.digitalOut === 1 || bState.pwmDuty > 0.1);
        if (builtinLedMatRef && builtinLedLightRef) {
          builtinLedMatRef.emissiveIntensity = bLit ? 2.4 : 0.05;
          builtinLedLightRef.intensity = bLit ? 1.4 : 0;
        }

        // O(N) lookup map instead of O(N^2) find()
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
      envRT.dispose();
      renderer.dispose();
    };
  }, [definitions]);

  const handleSelectCameraPreset = (key: CameraPresetKey) => {
    setCameraPreset(key);
    const p = CAMERA_PRESETS[key];
    camTransitionRef.current.pos.set(...p.pos);
    camTransitionRef.current.target.set(...p.target);
    camTransitionRef.current.active = true;
    dirtyFramesRef.current = Math.max(dirtyFramesRef.current, 45);
  };

  // Interactive sensor/input components currently in the scene for quick bottom dock controls
  const interactiveSensors = components.filter((c) =>
    ['potentiometer', 'ldr', 'ultrasonic', 'dht11', 'pushbutton', 'toggleswitch', 'rfid_rc522', 'pir'].includes(
      definitions.find((d) => d.id === c.defId)?.model || ''
    )
  );

  return (
    <div className="relative flex flex-col h-full w-full bg-[#0b1219] border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
      {/* Isolated WebGL Canvas Container */}
      <div ref={mountRef} className="w-full h-full" />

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

      {/* Minimal Top-Left Corner Spec Text & 2D/3D Switcher (no backdrop-blur over WebGL) */}
      <div className="absolute top-2 left-2 z-10 flex items-center gap-1.5 pointer-events-auto max-w-[calc(100%-16px)]">
        <div className="px-2 py-1 rounded-md bg-slate-900/90 border border-slate-700/80 text-[11px] text-slate-100 flex items-center gap-1.5 truncate">
          <span className="font-semibold truncate max-w-[110px] sm:max-w-none">{board.name}</span>
          <span className="text-slate-400">·</span>
          <span className="font-mono tabular-nums text-teal-300">
            {(simTimeMs / 1000).toFixed(2)}s
          </span>
        </div>

        <button
          type="button"
          onClick={onSwitchTo2D}
          className="px-2.5 py-1 rounded-md bg-slate-900/90 hover:bg-slate-800 border border-slate-700/80 text-[11px] font-medium text-slate-100 whitespace-nowrap transition-colors shrink-0"
        >
          {lang === 'ms' ? 'Editor 2D' : '2D View'}
        </button>
      </div>

      {/* Short-Circuit Warning */}
      {netlist.shortCircuitDetected && (
        <div className="absolute top-2 right-2 z-10 px-2.5 py-1 rounded-md bg-rose-950/95 border border-rose-500/60 text-rose-200 text-[11px] font-medium flex items-center gap-1.5">
          <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
          <span className="hidden sm:inline">{t.sim.shortCircuitWarning}</span>
        </div>
      )}

      {/* Collapsible Unified Bottom Control Dock */}
      <div
        className={`absolute left-1/2 -translate-x-1/2 z-10 w-[calc(100%-12px)] max-w-[820px] transition-transform duration-200 ${
          dockCollapsed ? 'bottom-0 translate-y-[calc(100%-26px)]' : 'bottom-1.5 sm:bottom-2.5'
        }`}
      >
        {/* Collapse/Expand Handle */}
        <div className="flex justify-center">
          <button
            type="button"
            onClick={() => setDockCollapsed((c) => !c)}
            className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-t-md bg-slate-900/95 border border-b-0 border-slate-700/80 text-[10px] font-medium text-slate-300 hover:text-white"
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

        {/* Main Dock Bar */}
        <div className="bg-slate-900/95 border border-slate-700/80 rounded-lg px-2 py-1.5 flex items-center justify-between gap-2 text-[11px] text-slate-100 shadow-2xl overflow-x-auto no-scrollbar">
          {/* Playback Controls */}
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

          {/* Camera Angle Presets */}
          <div className="flex items-center gap-1 bg-slate-950 p-1 rounded border border-slate-800">
            <Camera className="w-3.5 h-3.5 text-slate-400 mx-1" />
            {(
              [
                { k: 'iso', ms: 'Isometrik', en: 'Iso' },
                { k: 'top', ms: 'Atas', en: 'Top' },
                { k: 'board', ms: 'Board', en: 'Board' },
                { k: 'breadboard', ms: 'Breadboard', en: 'Breadboard' },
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

          {/* Live Interactive Controls for Sensors/Inputs present in scene */}
          {interactiveSensors.map((comp) => {
            const def = definitions.find((d) => d.id === comp.defId);
            if (!def) return null;
            if (def.model === 'potentiometer') {
              return (
                <label key={comp.instanceId} className="flex items-center gap-2 text-[11px]">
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
                <label key={comp.instanceId} className="flex items-center gap-2 text-[11px]">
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
                <div key={comp.instanceId} className="flex items-center gap-2 text-[11px]">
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
                  onMouseDown={() => onUpdateComponentRuntime(comp.instanceId, { pressed: true })}
                  onMouseUp={() => onUpdateComponentRuntime(comp.instanceId, { pressed: false })}
                  onMouseLeave={() => onUpdateComponentRuntime(comp.instanceId, { pressed: false })}
                  className="px-2.5 py-1 rounded bg-teal-600 active:bg-teal-500 text-white text-[11px] font-medium whitespace-nowrap"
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
                  className={`px-2.5 py-1 rounded text-[11px] font-medium whitespace-nowrap ${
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
