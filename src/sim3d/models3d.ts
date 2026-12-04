import * as THREE from 'three';
import type { BoardDefinition } from '../boards/types';
import type { ComponentDefinition, PlacedComponent, WireConnection } from '../comp/types';
import {
  BB_HEIGHT,
  BB_ORIGIN_X,
  BB_ORIGIN_Y,
  BB_WIDTH,
  BOARD_H,
  BOARD_W,
  BOARD_X,
  BOARD_Y,
  BREADBOARD_HOLES,
  getBoardPins,
  getRotatedComponentPinPos,
} from '../sim/breadboardLayout';
import {
  createAcousticMeshTexture,
  createArduinoPcbTexture,
  createBreadboardTextures,
  createBrushedMetalBumpMap,
  createDhtGrillTexture,
  createKeypadTexture,
  createLdrFaceTexture,
  createResistorBandTexture,
  createRfidCoilTexture,
  createServoLabelTexture,
  drawLcdScreen,
  drawOledScreen,
} from './proceduralTextures';

export const WORLD_SCALE = 0.025;

export function toWorldXZ(x2d: number, y2d: number): [number, number] {
  return [(x2d - 420) * WORLD_SCALE, (y2d - 310) * WORLD_SCALE];
}

export interface Shared3DMaterials {
  metalBump: THREE.CanvasTexture;
  metalBrushed: THREE.MeshStandardMaterial;
  goldPin: THREE.MeshStandardMaterial;
  darkPlastic: THREE.MeshStandardMaterial;
  socketDark: THREE.MeshStandardMaterial;
  pcbBlue: THREE.MeshStandardMaterial;
  maxAniso: number;
}

export function createSharedMaterials(maxAniso: number): Shared3DMaterials {
  const metalBump = createBrushedMetalBumpMap(maxAniso);
  return {
    metalBump,
    metalBrushed: new THREE.MeshStandardMaterial({
      color: 0xd4dbe3,
      metalness: 0.92,
      roughness: 0.24,
      bumpMap: metalBump,
      bumpScale: 0.008,
    }),
    goldPin: new THREE.MeshStandardMaterial({
      color: 0xf0b932,
      metalness: 0.94,
      roughness: 0.2,
    }),
    darkPlastic: new THREE.MeshStandardMaterial({
      color: 0x1a1e24,
      metalness: 0.05,
      roughness: 0.68,
    }),
    socketDark: new THREE.MeshStandardMaterial({
      color: 0x0f1217,
      metalness: 0.2,
      roughness: 0.82,
    }),
    pcbBlue: new THREE.MeshStandardMaterial({
      color: 0x1d4ed8,
      metalness: 0.12,
      roughness: 0.42,
    }),
    maxAniso,
  };
}

export function disposeObject3D(
  root: THREE.Object3D,
  protectedMaterials: Set<THREE.Material>,
  protectedTextures: Set<THREE.Texture>
): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) {
      mesh.geometry.dispose();
    }
    const mat = (mesh as { material?: THREE.Material | THREE.Material[] }).material;
    if (!mat) return;
    const matList = Array.isArray(mat) ? mat : [mat];
    for (const m of matList) {
      if (protectedMaterials.has(m)) continue;
      const std = m as THREE.MeshStandardMaterial;
      const texKeys: (keyof THREE.MeshStandardMaterial)[] = [
        'map',
        'bumpMap',
        'roughnessMap',
        'emissiveMap',
        'normalMap',
      ];
      for (const k of texKeys) {
        const tex = std[k] as THREE.Texture | null | undefined;
        if (tex && !protectedTextures.has(tex)) {
          tex.dispose();
        }
      }
      m.dispose();
    }
  });
}

export function buildArduinoBoard3D(
  board: BoardDefinition,
  mats: Shared3DMaterials
): {
  group: THREE.Group;
  pinPositions3D: Map<string, THREE.Vector3>;
  builtinLedMat: THREE.MeshStandardMaterial;
  builtinLedLight: THREE.PointLight;
} {
  const group = new THREE.Group();
  const [cx, cz] = toWorldXZ(BOARD_X + BOARD_W / 2, BOARD_Y + BOARD_H / 2);
  const w = BOARD_W * WORLD_SCALE;
  const d = BOARD_H * WORLD_SCALE;
  const pcbH = 0.14;

  const pcbTex = createArduinoPcbTexture(board, mats.maxAniso);

  // 1. Main beveled PCB substrate with solder mask + silkscreen texture
  const pcbGeo = new THREE.BoxGeometry(w, pcbH, d);
  const pcbTopMat = new THREE.MeshStandardMaterial({
    map: pcbTex.map,
    bumpMap: pcbTex.bumpMap,
    bumpScale: 0.012,
    roughness: 0.36,
    metalness: 0.14,
  });
  const pcbEdgeMat = new THREE.MeshStandardMaterial({
    color: 0xc2b280, // FR4 fiberglass edge
    roughness: 0.72,
    metalness: 0.05,
  });
  const pcbMesh = new THREE.Mesh(pcbGeo, [
    pcbEdgeMat,
    pcbEdgeMat,
    pcbTopMat,
    pcbEdgeMat,
    pcbEdgeMat,
    pcbEdgeMat,
  ]);
  pcbMesh.position.set(cx, pcbH / 2 + 0.02, cz);
  pcbMesh.castShadow = true;
  pcbMesh.receiveShadow = true;
  group.add(pcbMesh);

  // 2. USB-B / Micro-USB Brushed Steel Port
  const usbMesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.95, 0.56, 0.85),
    mats.metalBrushed
  );
  usbMesh.position.set(cx - w / 2 + 0.32, pcbH + 0.3, cz - 0.55);
  usbMesh.castShadow = true;
  group.add(usbMesh);

  const usbInner = new THREE.Mesh(
    new THREE.BoxGeometry(0.18, 0.38, 0.62),
    mats.socketDark
  );
  usbInner.position.set(cx - w / 2 - 0.1, pcbH + 0.3, cz - 0.55);
  group.add(usbInner);

  // 3. DC Barrel Power Jack
  const dcJack = new THREE.Mesh(
    new THREE.BoxGeometry(0.88, 0.58, 0.58),
    mats.darkPlastic
  );
  dcJack.position.set(cx - w / 2 + 0.36, pcbH + 0.31, cz + 1.05);
  dcJack.castShadow = true;
  group.add(dcJack);

  // 4. Main Microcontroller IC / RF Shield
  const isEsp = board.id === 'esp32' || board.id === 'esp8266';
  const mcuMesh = new THREE.Mesh(
    new THREE.BoxGeometry(isEsp ? 1.35 : 1.75, 0.22, isEsp ? 1.25 : 0.68),
    isEsp ? mats.metalBrushed : mats.darkPlastic
  );
  mcuMesh.position.set(cx + 0.3, pcbH + 0.13, cz + 0.05);
  mcuMesh.castShadow = true;
  group.add(mcuMesh);

  // 5. 16MHz Quartz Crystal Oscillator + Reset Button
  const crystal = new THREE.Mesh(
    new THREE.CylinderGeometry(0.14, 0.14, 0.55, 16),
    mats.metalBrushed
  );
  crystal.rotation.z = Math.PI / 2;
  crystal.position.set(cx - 0.72, pcbH + 0.14, cz - 0.35);
  group.add(crystal);

  const resetBase = new THREE.Mesh(
    new THREE.BoxGeometry(0.32, 0.14, 0.32),
    mats.metalBrushed
  );
  resetBase.position.set(cx - w / 2 + 0.45, pcbH + 0.09, cz - 1.35);
  group.add(resetBase);
  const resetCap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.09, 0.09, 0.12, 16),
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.45 })
  );
  resetCap.position.set(cx - w / 2 + 0.45, pcbH + 0.2, cz - 1.35);
  group.add(resetCap);

  // 6. On-board Power LED (Green) & Built-in LED (Amber)
  const onLed = new THREE.Mesh(
    new THREE.BoxGeometry(0.14, 0.08, 0.09),
    new THREE.MeshStandardMaterial({
      color: 0x22c55e,
      emissive: 0x16a34a,
      emissiveIntensity: 1.4,
      roughness: 0.25,
    })
  );
  onLed.position.set(cx + 1.5, pcbH + 0.06, cz - 0.45);
  group.add(onLed);

  const builtinLedMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.05,
    roughness: 0.25,
  });
  const builtinLed = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.09, 0.1), builtinLedMat);
  builtinLed.position.set(cx + 1.5, pcbH + 0.06, cz + 0.05);
  group.add(builtinLed);

  const builtinLedLight = new THREE.PointLight(0xfbbf24, 0, 1.8, 2);
  builtinLedLight.position.set(cx + 1.5, pcbH + 0.3, cz + 0.05);
  group.add(builtinLedLight);

  // 7. Female Pin Headers (Black housings + recessed gold pin sockets) via InstancedMesh
  const bPins = getBoardPins(board);
  const pinPositions3D = new Map<string, THREE.Vector3>();
  const headerGeo = new THREE.BoxGeometry(0.24, 0.34, 0.24);
  const headerInst = new THREE.InstancedMesh(headerGeo, mats.darkPlastic, bPins.length);
  headerInst.castShadow = true;
  headerInst.receiveShadow = true;

  const socketGeo = new THREE.BoxGeometry(0.12, 0.36, 0.12);
  const socketInst = new THREE.InstancedMesh(socketGeo, mats.goldPin, bPins.length);

  const dummy = new THREE.Object3D();
  bPins.forEach((bp, idx) => {
    const [px, pz] = toWorldXZ(bp.x, bp.y);
    const py = pcbH + 0.19;
    dummy.position.set(px, py, pz);
    dummy.updateMatrix();
    headerInst.setMatrixAt(idx, dummy.matrix);
    socketInst.setMatrixAt(idx, dummy.matrix);

    const topSocket = new THREE.Vector3(px, pcbH + 0.38, pz);
    pinPositions3D.set(bp.ref, topSocket);
    if (bp.pinName === 'GND') {
      pinPositions3D.set('board:GND', topSocket);
    }
  });
  headerInst.instanceMatrix.needsUpdate = true;
  socketInst.instanceMatrix.needsUpdate = true;
  headerInst.computeBoundingSphere();
  socketInst.computeBoundingSphere();
  group.add(headerInst);
  group.add(socketInst);

  return { group, pinPositions3D, builtinLedMat, builtinLedLight };
}

export function buildBreadboard3D(
  mats: Shared3DMaterials
): {
  group: THREE.Group;
  holePositions3D: Map<string, THREE.Vector3>;
} {
  const group = new THREE.Group();
  const [cx, cz] = toWorldXZ(BB_ORIGIN_X + BB_WIDTH / 2, BB_ORIGIN_Y + BB_HEIGHT / 2);
  const w = BB_WIDTH * WORLD_SCALE;
  const d = BB_HEIGHT * WORLD_SCALE;
  const h = 0.34;

  const bbTex = createBreadboardTextures(mats.maxAniso);
  const sideMat = new THREE.MeshStandardMaterial({
    color: 0xe8e5db,
    roughness: 0.5,
    metalness: 0.04,
  });
  const topMat = new THREE.MeshStandardMaterial({
    map: bbTex.map,
    bumpMap: bbTex.bumpMap,
    bumpScale: 0.018,
    roughness: 0.45,
    metalness: 0.04,
  });

  const body = new THREE.Mesh(
    new THREE.BoxGeometry(w, h, d),
    [sideMat, sideMat, topMat, sideMat, sideMat, sideMat]
  );
  body.position.set(cx, h / 2, cz);
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  // Subtle metallic backplate rim beneath breadboard
  const basePlate = new THREE.Mesh(
    new THREE.BoxGeometry(w + 0.06, 0.04, d + 0.06),
    mats.darkPlastic
  );
  basePlate.position.set(cx, 0.02, cz);
  group.add(basePlate);

  // All 420 pin sockets rendered in a single InstancedMesh draw call
  const holePositions3D = new Map<string, THREE.Vector3>();
  const holeGeo = new THREE.BoxGeometry(0.14, 0.06, 0.14);
  const holeInst = new THREE.InstancedMesh(holeGeo, mats.socketDark, BREADBOARD_HOLES.length);
  const dummy = new THREE.Object3D();

  BREADBOARD_HOLES.forEach((hole, idx) => {
    const [hx, hz] = toWorldXZ(hole.x, hole.y);
    dummy.position.set(hx, h - 0.015, hz);
    dummy.updateMatrix();
    holeInst.setMatrixAt(idx, dummy.matrix);
    holePositions3D.set(hole.ref, new THREE.Vector3(hx, h + 0.02, hz));
  });

  holeInst.instanceMatrix.needsUpdate = true;
  holeInst.computeBoundingSphere();
  group.add(holeInst);

  return { group, holePositions3D };
}

export interface Component3DHandle {
  group: THREE.Group;
  pinPositions3D: Map<string, THREE.Vector3>;
  update: (comp: PlacedComponent, delta: number, isSoftwareGl: boolean) => void;
}

export function buildComponent3D(
  comp: PlacedComponent,
  def: ComponentDefinition,
  mats: Shared3DMaterials,
  isSoftwareGl: boolean,
  isMobileGpu = false
): Component3DHandle {
  const group = new THREE.Group();
  const [cx, cz] = toWorldXZ(comp.x + def.width / 2, comp.y + def.height / 2);
  group.position.set(cx, 0, cz);
  group.rotation.y = -THREE.MathUtils.degToRad(comp.rotation);

  // Pin world coordinates using exact 2D rotated pin layout
  const pinPositions3D = new Map<string, THREE.Vector3>();
  const pinSocketY = 0.25;
  for (const p of def.pins) {
    const pos2d = getRotatedComponentPinPos(comp, def, p.name);
    const [wx, wz] = toWorldXZ(pos2d.x, pos2d.y);
    pinPositions3D.set(`${comp.instanceId}:${p.name}`, new THREE.Vector3(wx, pinSocketY, wz));
  }

  let update: Component3DHandle['update'] = () => {};

  switch (def.model) {
    case 'led':
    case 'custom_led': {
      const hex = String(comp.params.color || def.params.color || '#ef4444');
      const baseColor = new THREE.Color(hex);
      const collar = new THREE.Mesh(
        new THREE.CylinderGeometry(0.24, 0.26, 0.14, 24),
        new THREE.MeshPhysicalMaterial({
          color: baseColor,
          roughness: 0.15,
          metalness: 0.05,
          clearcoat: 0.8,
        })
      );
      collar.position.y = 0.42;
      collar.castShadow = true;
      group.add(collar);

      // Lathe dome lens
      const lathePts = [
        new THREE.Vector2(0.0, 0.56),
        new THREE.Vector2(0.21, 0.56),
        new THREE.Vector2(0.21, 0.88),
        new THREE.Vector2(0.18, 1.02),
        new THREE.Vector2(0.11, 1.1),
        new THREE.Vector2(0.0, 1.13),
      ];
      const domeMat = new THREE.MeshPhysicalMaterial({
        color: baseColor,
        emissive: baseColor,
        emissiveIntensity: 0.06,
        roughness: 0.08,
        metalness: 0.02,
        clearcoat: 1.0,
        clearcoatRoughness: 0.06,
        transparent: true,
        opacity: isSoftwareGl ? 0.7 : 0.86,
      });
      const dome = new THREE.Mesh(new THREE.LatheGeometry(lathePts, 20), domeMat);
      dome.position.y = -0.07;
      dome.castShadow = !isMobileGpu;
      group.add(dome);

      // Internal cathode reflector cup
      const dieMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: baseColor,
        emissiveIntensity: 0.12,
        metalness: 0.8,
        roughness: 0.2,
      });
      const die = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.14, 0.09), dieMat);
      die.position.y = 0.66;
      group.add(die);

      // Two tinned copper leads
      [-0.18, 0.18].forEach((lx) => {
        const lead = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.45, 8), mats.metalBrushed);
        lead.position.set(lx, 0.22, 0.12);
        group.add(lead);
      });

      const ledLight = !isMobileGpu && !isSoftwareGl ? new THREE.PointLight(baseColor, 0, 3.0, 2) : null;
      if (ledLight) {
        ledLight.position.set(0, 0.9, 0);
        group.add(ledLight);
      }

      update = (c) => {
        const b = c.runtimeState?.brightness ?? 0;
        domeMat.emissiveIntensity = 0.06 + b * 2.6;
        dieMat.emissiveIntensity = 0.12 + b * 4.2;
        if (ledLight) ledLight.intensity = b * 2.0;
      };
      break;
    }

    case 'led_rgb': {
      const domeMat = new THREE.MeshPhysicalMaterial({
        color: 0xf8fafc,
        emissive: 0x000000,
        emissiveIntensity: 0,
        roughness: 0.12,
        clearcoat: 1.0,
        transparent: true,
        opacity: 0.88,
      });
      const dome = new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 0.32, 10, 18), domeMat);
      dome.position.y = 0.72;
      dome.castShadow = !isMobileGpu;
      group.add(dome);

      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.12, 18), mats.darkPlastic);
      collar.position.y = 0.42;
      group.add(collar);

      [-0.45, -0.15, 0.15, 0.45].forEach((lx) => {
        const lead = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.42, 8), mats.metalBrushed);
        lead.position.set(lx, 0.21, 0.18);
        group.add(lead);
      });

      const rgbLight = !isMobileGpu && !isSoftwareGl ? new THREE.PointLight(0xffffff, 0, 3.0, 2) : null;
      if (rgbLight) {
        rgbLight.position.set(0, 0.95, 0);
        group.add(rgbLight);
      }

      update = (c) => {
        const [r, g, b] = c.runtimeState?.rgb ?? [0, 0, 0];
        const intensity = Math.max(r, g, b) / 255;
        domeMat.emissive.setRGB(r / 255, g / 255, b / 255);
        domeMat.emissiveIntensity = intensity * 2.4;
        if (rgbLight) {
          rgbLight.color.setRGB(r / 255, g / 255, b / 255);
          rgbLight.intensity = intensity * 1.9;
        }
      };
      break;
    }

    case 'resistor': {
      const ohm = Number(comp.params.resistanceOhm ?? 220);
      const tex = createResistorBandTexture(ohm, mats.maxAniso);
      // Lathe ceramic dog-bone body
      const pts = [
        new THREE.Vector2(0.0, -0.45),
        new THREE.Vector2(0.16, -0.45),
        new THREE.Vector2(0.17, -0.25),
        new THREE.Vector2(0.13, -0.12),
        new THREE.Vector2(0.13, 0.12),
        new THREE.Vector2(0.17, 0.25),
        new THREE.Vector2(0.16, 0.45),
        new THREE.Vector2(0.0, 0.45),
      ];
      const resMat = new THREE.MeshStandardMaterial({
        map: tex,
        roughness: 0.34,
        metalness: 0.05,
      });
      const body = new THREE.Mesh(new THREE.LatheGeometry(pts, 24), resMat);
      body.rotation.z = Math.PI / 2;
      body.position.y = 0.28;
      body.castShadow = true;
      group.add(body);

      // Bent leads to breadboard
      const wireCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.7, 0.02, 0),
        new THREE.Vector3(-0.7, 0.28, 0),
        new THREE.Vector3(0.7, 0.28, 0),
        new THREE.Vector3(0.7, 0.02, 0),
      ]);
      const leadMesh = new THREE.Mesh(
        new THREE.TubeGeometry(wireCurve, 24, 0.025, 8, false),
        mats.metalBrushed
      );
      leadMesh.castShadow = true;
      group.add(leadMesh);
      break;
    }

    case 'potentiometer': {
      const base = new THREE.Mesh(
        new THREE.BoxGeometry(1.1, 0.48, 1.1),
        mats.pcbBlue
      );
      base.position.y = 0.34;
      base.castShadow = true;
      group.add(base);

      const nut = new THREE.Mesh(
        new THREE.CylinderGeometry(0.24, 0.24, 0.12, 6),
        mats.goldPin
      );
      nut.position.y = 0.62;
      group.add(nut);

      const knobGroup = new THREE.Group();
      knobGroup.position.y = 0.68;
      const knob = new THREE.Mesh(
        new THREE.CylinderGeometry(0.3, 0.34, 0.44, 24),
        mats.darkPlastic
      );
      knob.position.y = 0.22;
      knob.castShadow = true;
      knobGroup.add(knob);

      const indicator = new THREE.Mesh(
        new THREE.BoxGeometry(0.05, 0.46, 0.16),
        new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3 })
      );
      indicator.position.set(0, 0.22, -0.18);
      knobGroup.add(indicator);
      group.add(knobGroup);

      [-0.4, 0, 0.4].forEach((px) => {
        const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.35, 8), mats.metalBrushed);
        pin.position.set(px, 0.17, 0.38);
        group.add(pin);
      });

      let curAngle = 0;
      update = (c, delta) => {
        const pct = Number(c.runtimeState?.knobPct ?? c.params.knobPct ?? 50);
        const target = -THREE.MathUtils.degToRad(-135 + (pct / 100) * 270);
        curAngle = THREE.MathUtils.damp(curAngle, target, 12, delta);
        knobGroup.rotation.y = curAngle;
      };
      break;
    }

    case 'ldr': {
      const faceTex = createLdrFaceTexture(mats.maxAniso);
      const diskMat = new THREE.MeshStandardMaterial({
        map: faceTex,
        roughness: 0.4,
        metalness: 0.06,
      });
      const ceramicSide = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.5 });
      const head = new THREE.Mesh(
        new THREE.CylinderGeometry(0.32, 0.32, 0.12, 24),
        [ceramicSide, diskMat, ceramicSide]
      );
      head.rotation.x = Math.PI / 5;
      head.position.y = 0.56;
      head.castShadow = true;
      group.add(head);

      [-0.22, 0.22].forEach((lx) => {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.54, 8), mats.metalBrushed);
        leg.position.set(lx, 0.27, 0.1);
        group.add(leg);
      });
      break;
    }

    case 'pushbutton': {
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.26, 0.86), mats.darkPlastic);
      body.position.y = 0.18;
      body.castShadow = true;
      group.add(body);

      const bezel = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.08, 0.9), mats.metalBrushed);
      bezel.position.y = 0.3;
      group.add(bezel);

      const capMat = new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.42 });
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.22, 24), capMat);
      cap.position.y = 0.42;
      cap.castShadow = true;
      cap.userData = { interactiveType: 'pushbutton', instanceId: comp.instanceId };
      group.add(cap);

      // 4 gull-wing legs
      [
        [-0.36, -0.36],
        [0.36, -0.36],
        [-0.36, 0.36],
        [0.36, 0.36],
      ].forEach(([lx, lz]) => {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.16, 0.06), mats.metalBrushed);
        leg.position.set(lx, 0.08, lz);
        group.add(leg);
      });

      let capY = 0.42;
      update = (c, delta) => {
        const pressed = Boolean(c.runtimeState?.pressed);
        const target = pressed ? 0.34 : 0.42;
        capY = THREE.MathUtils.damp(capY, target, 24, delta);
        cap.position.y = capY;
        capMat.color.setHex(pressed ? 0x14b8a6 : 0x0f766e);
      };
      break;
    }

    case 'toggleswitch': {
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.42, 0.62), mats.pcbBlue);
      body.position.y = 0.24;
      body.castShadow = true;
      group.add(body);

      const bushing = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.24, 16), mats.metalBrushed);
      bushing.position.y = 0.56;
      group.add(bushing);

      const leverPivot = new THREE.Group();
      leverPivot.position.y = 0.64;
      const lever = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 0.46, 16), mats.metalBrushed);
      lever.position.y = 0.22;
      lever.userData = { interactiveType: 'toggleswitch', instanceId: comp.instanceId };
      leverPivot.add(lever);
      group.add(leverPivot);

      let tilt = -0.38;
      update = (c, delta) => {
        const on = Boolean(c.runtimeState?.toggled);
        tilt = THREE.MathUtils.damp(tilt, on ? 0.38 : -0.38, 16, delta);
        leverPivot.rotation.z = -tilt;
      };
      break;
    }

    case 'buzzer': {
      const cylinder = new THREE.Mesh(
        new THREE.CylinderGeometry(0.52, 0.52, 0.48, 32),
        mats.darkPlastic
      );
      cylinder.position.y = 0.3;
      cylinder.castShadow = true;
      group.add(cylinder);

      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.14, 0.03, 12, 24),
        mats.goldPin
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.545;
      group.add(ring);

      update = (c, delta) => {
        if (c.runtimeState?.buzzerOn) {
          cylinder.position.y = 0.3 + Math.sin(performance.now() * 0.08) * 0.012;
        } else {
          cylinder.position.y = THREE.MathUtils.damp(cylinder.position.y, 0.3, 16, delta);
        }
      };
      break;
    }

    case 'servo': {
      const labelTex = createServoLabelTexture(mats.maxAniso);
      const servoBodyMat = new THREE.MeshPhysicalMaterial({
        color: 0x1d4ed8,
        roughness: 0.24,
        metalness: 0.05,
        clearcoat: 0.5,
      });
      const body = new THREE.Mesh(new THREE.BoxGeometry(1.75, 1.35, 0.92), servoBodyMat);
      body.position.y = 0.72;
      body.castShadow = true;
      body.receiveShadow = true;
      group.add(body);

      // Mounting flanges
      const ears = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.14, 0.92), servoBodyMat);
      ears.position.y = 0.98;
      group.add(ears);

      // Label decal on front
      const label = new THREE.Mesh(
        new THREE.PlaneGeometry(1.3, 0.65),
        new THREE.MeshStandardMaterial({ map: labelTex, roughness: 0.45 })
      );
      label.position.set(0, 0.66, 0.465);
      group.add(label);

      // Gear boss
      const boss = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.26, 24), servoBodyMat);
      boss.position.set(-0.42, 1.5, 0);
      group.add(boss);

      // White Nylon Rotating Horn
      const hornPivot = new THREE.Group();
      hornPivot.position.set(-0.42, 1.66, 0);
      const hornMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35 });
      const hornHub = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.1, 20), hornMat);
      hornPivot.add(hornHub);
      const hornArm = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.08, 1.15), hornMat);
      hornArm.position.z = 0.42;
      hornArm.castShadow = true;
      hornPivot.add(hornArm);
      const screw = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.12, 12), mats.metalBrushed);
      hornPivot.add(screw);
      group.add(hornPivot);

      let curDeg = 90;
      update = (c, delta) => {
        const target = Number(c.runtimeState?.angleDeg ?? 90);
        curDeg = THREE.MathUtils.damp(curDeg, target, 14, delta);
        hornPivot.rotation.y = THREE.MathUtils.degToRad(curDeg - 90);
      };
      break;
    }

    case 'dc_motor': {
      // L298N Red Driver Board + Aluminum Heatsink + Brushed Steel Motor
      const pcb = new THREE.Mesh(
        new THREE.BoxGeometry(1.8, 0.12, 1.4),
        new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.38, metalness: 0.12 })
      );
      pcb.position.set(-0.2, 0.08, 0);
      pcb.castShadow = true;
      group.add(pcb);

      const heatsink = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.72, 0.65), mats.metalBrushed);
      heatsink.position.set(-0.2, 0.48, -0.2);
      heatsink.castShadow = true;
      group.add(heatsink);

      const motorCan = new THREE.Mesh(
        new THREE.CylinderGeometry(0.42, 0.42, 1.1, 24),
        mats.metalBrushed
      );
      motorCan.rotation.z = Math.PI / 2;
      motorCan.position.set(1.05, 0.46, 0);
      motorCan.castShadow = true;
      group.add(motorCan);

      const rotorPivot = new THREE.Group();
      rotorPivot.position.set(1.72, 0.46, 0);
      const blade = new THREE.Mesh(
        new THREE.BoxGeometry(0.08, 1.15, 0.18),
        new THREE.MeshStandardMaterial({ color: 0x0d9488, roughness: 0.3 })
      );
      rotorPivot.add(blade);
      const blade2 = blade.clone();
      blade2.rotation.x = Math.PI / 2;
      rotorPivot.add(blade2);
      group.add(rotorPivot);

      update = (c, delta) => {
        const rpm = Number(c.runtimeState?.rpm ?? 0);
        rotorPivot.rotation.x += (rpm / 60) * Math.PI * 2 * delta;
      };
      break;
    }

    case 'relay': {
      const pcb = new THREE.Mesh(
        new THREE.BoxGeometry(1.7, 0.12, 1.25),
        new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.4 })
      );
      pcb.position.y = 0.08;
      group.add(pcb);

      const cube = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.78, 0.86), mats.pcbBlue);
      cube.position.set(-0.1, 0.52, 0);
      cube.castShadow = true;
      group.add(cube);

      const ledMat = new THREE.MeshStandardMaterial({
        color: 0xef4444,
        emissive: 0xef4444,
        emissiveIntensity: 0.1,
      });
      const led = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.08, 0.08), ledMat);
      led.position.set(0.55, 0.16, 0.3);
      group.add(led);

      update = (c) => {
        ledMat.emissiveIntensity = c.runtimeState?.relayClosed ? 2.2 : 0.05;
      };
      break;
    }

    case 'ultrasonic': {
      const pcb = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.12, 1.1), mats.pcbBlue);
      pcb.position.set(0, 0.65, 0);
      pcb.rotation.x = Math.PI / 2;
      pcb.castShadow = true;
      group.add(pcb);

      const meshTex = createAcousticMeshTexture(mats.maxAniso);
      const faceMat = new THREE.MeshStandardMaterial({
        map: meshTex,
        roughness: 0.32,
        metalness: 0.65,
      });

      [-0.65, 0.65].forEach((tx) => {
        const cyl = new THREE.Mesh(
          new THREE.CylinderGeometry(0.38, 0.38, 0.62, 24),
          [mats.metalBrushed, faceMat, mats.metalBrushed]
        );
        cyl.rotation.x = Math.PI / 2;
        cyl.position.set(tx, 0.68, 0.34);
        cyl.castShadow = true;
        group.add(cyl);
      });

      const crystal = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.16, 0.12), mats.metalBrushed);
      crystal.position.set(0, 0.96, 0.12);
      group.add(crystal);

      // Interactive 3D target obstacle block in front of HC-SR04
      const targetBlock = new THREE.Mesh(
        new THREE.BoxGeometry(0.9, 0.9, 0.35),
        new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.48 })
      );
      targetBlock.position.set(0, 0.45, 2.2);
      targetBlock.castShadow = true;
      group.add(targetBlock);

      let curZ = 2.2;
      update = (c, delta) => {
        const distCm = Number(c.runtimeState?.distanceCm ?? c.params.distanceCm ?? 42);
        const mappedZ = THREE.MathUtils.clamp(0.95 + (distCm / 400) * 3.8, 0.95, 4.75);
        curZ = THREE.MathUtils.damp(curZ, mappedZ, 12, delta);
        targetBlock.position.z = curZ;
      };
      break;
    }

    case 'dht11': {
      const pcb = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.1, 1.4), mats.pcbBlue);
      pcb.position.y = 0.07;
      group.add(pcb);

      const grillTex = createDhtGrillTexture(mats.maxAniso);
      const casing = new THREE.Mesh(
        new THREE.BoxGeometry(0.95, 0.88, 0.55),
        [
          new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.35 }),
          new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.35 }),
          new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.35 }),
          new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.35 }),
          new THREE.MeshStandardMaterial({ map: grillTex, roughness: 0.4 }),
          new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.35 }),
        ]
      );
      casing.position.set(0, 0.56, -0.1);
      casing.castShadow = true;
      group.add(casing);
      break;
    }

    case 'pir': {
      const pcb = new THREE.Mesh(
        new THREE.BoxGeometry(1.5, 0.12, 1.5),
        new THREE.MeshStandardMaterial({ color: 0x047857, roughness: 0.38 })
      );
      pcb.position.y = 0.08;
      group.add(pcb);

      const domeMat = new THREE.MeshPhysicalMaterial({
        color: 0xf1f5f9,
        roughness: 0.35,
        emissive: 0xfacc15,
        emissiveIntensity: 0,
      });
      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(0.58, 24, 16, 0, Math.PI * 2, 0, Math.PI / 2),
        domeMat
      );
      dome.position.y = 0.14;
      dome.castShadow = true;
      dome.userData = { interactiveType: 'pir', instanceId: comp.instanceId };
      group.add(dome);

      update = (c) => {
        domeMat.emissiveIntensity = c.runtimeState?.motionDetected ? 0.65 : 0;
      };
      break;
    }

    case 'lcd_i2c':
    case 'lcd_parallel': {
      const pcb = new THREE.Mesh(
        new THREE.BoxGeometry(3.8, 0.12, 1.85),
        new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.38 })
      );
      pcb.position.y = 0.08;
      pcb.castShadow = true;
      group.add(pcb);

      const bezel = new THREE.Mesh(new THREE.BoxGeometry(3.45, 0.34, 1.32), mats.darkPlastic);
      bezel.position.y = 0.28;
      bezel.castShadow = true;
      group.add(bezel);

      const lcdCanvas = document.createElement('canvas');
      lcdCanvas.width = 512;
      lcdCanvas.height = 128;
      drawLcdScreen(lcdCanvas, ['', ''], true);
      const lcdTex = new THREE.CanvasTexture(lcdCanvas);
      lcdTex.colorSpace = THREE.SRGBColorSpace;
      lcdTex.anisotropy = mats.maxAniso;

      const screenMat = new THREE.MeshStandardMaterial({
        map: lcdTex,
        emissiveMap: lcdTex,
        emissive: 0xffffff,
        emissiveIntensity: 0.65,
        roughness: 0.18,
      });
      const screen = new THREE.Mesh(new THREE.PlaneGeometry(3.18, 0.92), screenMat);
      screen.rotation.x = -Math.PI / 2;
      screen.position.y = 0.455;
      group.add(screen);

      let lastKey = '';
      update = (c) => {
        const lines: [string, string] = c.runtimeState?.lcdLines || ['', ''];
        const lit = c.runtimeState?.lcdBacklight !== false;
        const key = `${lines[0]}|${lines[1]}|${lit}`;
        if (key !== lastKey) {
          lastKey = key;
          drawLcdScreen(lcdCanvas, lines, lit);
          lcdTex.needsUpdate = true;
          screenMat.emissiveIntensity = lit ? 0.72 : 0.08;
        }
      };
      break;
    }

    case 'oled_ssd1306': {
      const pcb = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.12, 2.0), mats.pcbBlue);
      pcb.position.y = 0.08;
      pcb.castShadow = true;
      group.add(pcb);

      const oledCanvas = document.createElement('canvas');
      oledCanvas.width = 256;
      oledCanvas.height = 128;
      drawOledScreen(oledCanvas, ['OLED SSD1306']);
      const oledTex = new THREE.CanvasTexture(oledCanvas);
      oledTex.colorSpace = THREE.SRGBColorSpace;
      oledTex.anisotropy = mats.maxAniso;

      const screenMat = new THREE.MeshStandardMaterial({
        map: oledTex,
        emissiveMap: oledTex,
        emissive: 0xffffff,
        emissiveIntensity: 1.0,
        roughness: 0.1,
      });
      const screen = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 1.28), screenMat);
      screen.rotation.x = -Math.PI / 2;
      screen.position.set(0, 0.18, -0.08);
      group.add(screen);

      let lastKey = '';
      update = (c) => {
        const lines = c.runtimeState?.oledLines || [];
        const key = lines.join('|');
        if (key !== lastKey) {
          lastKey = key;
          drawOledScreen(oledCanvas, lines);
          oledTex.needsUpdate = true;
        }
      };
      break;
    }

    case 'seven_seg': {
      const box = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.36, 2.0), mats.darkPlastic);
      box.position.y = 0.2;
      box.castShadow = true;
      group.add(box);

      const segDefs: [number, number, number, number][] = [
        [0, -0.64, 0.62, 0.11], // A
        [0.34, -0.32, 0.11, 0.54], // B
        [0.34, 0.32, 0.11, 0.54], // C
        [0, 0.64, 0.62, 0.11], // D
        [-0.34, 0.32, 0.11, 0.54], // E
        [-0.34, -0.32, 0.11, 0.54], // F
        [0, 0, 0.62, 0.11], // G
      ];
      const segMats: THREE.MeshStandardMaterial[] = [];
      segDefs.forEach(([sx, sz, sw, sd]) => {
        const m = new THREE.MeshStandardMaterial({
          color: 0x334155,
          emissive: 0xef4444,
          emissiveIntensity: 0,
        });
        segMats.push(m);
        const seg = new THREE.Mesh(new THREE.BoxGeometry(sw, 0.04, sd), m);
        seg.position.set(sx, 0.39, sz);
        group.add(seg);
      });

      const dpMat = new THREE.MeshStandardMaterial({
        color: 0x334155,
        emissive: 0xef4444,
        emissiveIntensity: 0,
      });
      const dp = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.04, 16), dpMat);
      dp.position.set(0.52, 0.39, 0.64);
      group.add(dp);

      update = (c) => {
        const bits = c.runtimeState?.sevenSegBits ?? 0;
        segMats.forEach((m, idx) => {
          const on = (bits & (1 << idx)) !== 0;
          m.color.setHex(on ? 0xef4444 : 0x334155);
          m.emissiveIntensity = on ? 2.2 : 0;
        });
        const dpOn = (bits & (1 << 7)) !== 0;
        dpMat.color.setHex(dpOn ? 0xef4444 : 0x334155);
        dpMat.emissiveIntensity = dpOn ? 2.2 : 0;
      };
      break;
    }

    case 'keypad_4x4': {
      const tex = createKeypadTexture(mats.maxAniso);
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(2.5, 0.16, 2.5),
        [
          mats.darkPlastic,
          mats.darkPlastic,
          new THREE.MeshStandardMaterial({ map: tex, roughness: 0.45 }),
          mats.darkPlastic,
          mats.darkPlastic,
          mats.darkPlastic,
        ]
      );
      body.position.y = 0.08;
      body.castShadow = true;
      group.add(body);
      break;
    }

    case 'rfid_rc522': {
      const coilTex = createRfidCoilTexture(mats.maxAniso);
      const pcb = new THREE.Mesh(
        new THREE.BoxGeometry(2.6, 0.12, 1.9),
        [
          mats.pcbBlue,
          mats.pcbBlue,
          new THREE.MeshStandardMaterial({ map: coilTex, roughness: 0.35, metalness: 0.15 }),
          mats.pcbBlue,
          mats.pcbBlue,
          mats.pcbBlue,
        ]
      );
      pcb.position.y = 0.08;
      pcb.castShadow = true;
      pcb.userData = { interactiveType: 'rfid', instanceId: comp.instanceId };
      group.add(pcb);

      // Contactless White Smart Card (hovers/taps when rfidPresent = true)
      const card = new THREE.Mesh(
        new THREE.BoxGeometry(1.75, 0.04, 1.12),
        new THREE.MeshPhysicalMaterial({
          color: 0xf8fafc,
          roughness: 0.2,
          clearcoat: 0.9,
        })
      );
      card.position.set(-0.2, 0.65, 1.4);
      card.castShadow = true;
      card.userData = { interactiveType: 'rfid', instanceId: comp.instanceId };
      group.add(card);

      let cardY = 0.65;
      let cardZ = 1.4;
      update = (c, delta) => {
        const present = Boolean(c.runtimeState?.rfidPresent);
        cardY = THREE.MathUtils.damp(cardY, present ? 0.22 : 0.65, 12, delta);
        cardZ = THREE.MathUtils.damp(cardZ, present ? 0.0 : 1.35, 12, delta);
        card.position.set(-0.2, cardY, cardZ);
      };
      break;
    }

    case 'ir_receiver': {
      const dome = new THREE.Mesh(new THREE.SphereGeometry(0.24, 20, 16), mats.darkPlastic);
      dome.position.set(0, 0.45, 0.08);
      group.add(dome);
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.56, 0.34), mats.darkPlastic);
      body.position.y = 0.36;
      body.castShadow = true;
      group.add(body);
      break;
    }

    default: {
      const box = new THREE.Mesh(
        new THREE.BoxGeometry(def.width * WORLD_SCALE * 0.85, 0.4, def.height * WORLD_SCALE * 0.85),
        mats.darkPlastic
      );
      box.position.y = 0.22;
      box.castShadow = true;
      group.add(box);
      break;
    }
  }

  return { group, pinPositions3D, update };
}

export function buildWires3D(
  wires: WireConnection[],
  pinLookup: Map<string, THREE.Vector3>,
  mats: Shared3DMaterials,
  isMobileGpu = false
): THREE.Group {
  const group = new THREE.Group();
  const bootGeo = new THREE.BoxGeometry(0.14, 0.24, 0.14);

  wires.forEach((w, idx) => {
    const p1 = pinLookup.get(w.fromRef);
    const p2 = pinLookup.get(w.toRef);
    if (!p1 || !p2) return;

    const dist = p1.distanceTo(p2);
    const archH = Math.min(2.6, Math.max(0.65, dist * 0.34)) + (idx % 3) * 0.14;
    const mid1 = new THREE.Vector3().lerpVectors(p1, p2, 0.25);
    mid1.y += archH;
    const mid2 = new THREE.Vector3().lerpVectors(p1, p2, 0.75);
    mid2.y += archH;

    const curve = new THREE.CatmullRomCurve3([
      p1.clone(),
      new THREE.Vector3(p1.x, p1.y + 0.28, p1.z),
      mid1,
      mid2,
      new THREE.Vector3(p2.x, p2.y + 0.28, p2.z),
      p2.clone(),
    ]);

    const sheathMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(w.color),
      roughness: 0.48,
      metalness: 0.04,
    });
    const tube = new THREE.Mesh(
      new THREE.TubeGeometry(curve, isMobileGpu ? 18 : 24, 0.045, isMobileGpu ? 7 : 9, false),
      sheathMat
    );
    tube.castShadow = !isMobileGpu;
    group.add(tube);

    // Dupont black plastic boot collars at each wire endpoint
    const boot1 = new THREE.Mesh(bootGeo, mats.darkPlastic);
    boot1.position.set(p1.x, p1.y + 0.08, p1.z);
    const boot2 = new THREE.Mesh(bootGeo, mats.darkPlastic);
    boot2.position.set(p2.x, p2.y + 0.08, p2.z);
    group.add(boot1, boot2);
  });

  return group;
}
