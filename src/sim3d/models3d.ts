import * as THREE from 'three';
import type { BoardDefinition } from '../boards/types';
import type { ComponentDefinition, PlacedComponent, WireConnection } from '../comp/types';
import {
  BB_HEIGHT,
  BB_ORIGIN_X,
  BB_ORIGIN_Y,
  BB_WIDTH,
  BREADBOARD_HOLES,
  getRotatedComponentPinPos,
  isComponentOnBreadboard,
} from '../sim/breadboardLayout';
import { buildMicrocontrollerBoard3D, type Board3DBuildResult } from './boardModels3d';
import {
  createAcousticMeshTexture,
  createBattery9VTexture,
  createBreadboardTextures,
  createBrushedMetalBumpMap,
  createDhtGrillTexture,
  createElectrolyticSleeveTexture,
  createKeypadTexture,
  createLdrFaceTexture,
  createResistorBandTexture,
  createRfidCoilTexture,
  createServoLabelTexture,
  drawLcdScreen,
  drawOledScreen,
  drawTftScreen,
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
  mats: Shared3DMaterials,
  showcaseScale = false
): Board3DBuildResult {
  return buildMicrocontrollerBoard3D(board, mats, showcaseScale);
}

export function buildBreadboard3D(
  mats: Shared3DMaterials
): {
  group: THREE.Group;
  holePositions3D: Map<string, THREE.Vector3>;
} {
  const group = new THREE.Group();
  group.userData.explodeLayer = 0;
  group.userData.selectionType = 'breadboard';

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
  body.userData.selectionType = 'breadboard';
  group.add(body);

  // Metallic nickel-plated spring backplate beneath breadboard (visible in Bottom view)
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
  isMobileGpu = false,
  showcaseCenter = false
): Component3DHandle {
  const group = new THREE.Group();
  group.userData.selectionType = 'component';
  group.userData.instanceId = comp.instanceId;
  group.userData.defId = def.id;

  const [cx, cz] = showcaseCenter
    ? [0, 0]
    : toWorldXZ(comp.x + def.width / 2, comp.y + def.height / 2);
  const onBreadboard = showcaseCenter ? false : isComponentOnBreadboard(comp, def);
  const baseY = showcaseCenter ? 0.18 : onBreadboard ? 0.34 : 0;
  group.position.set(cx, baseY, cz);
  group.rotation.y = showcaseCenter ? 0 : -THREE.MathUtils.degToRad(comp.rotation);

  const pinLayer = new THREE.Group();
  pinLayer.userData.explodeLayer = 1;
  const bodyLayer = new THREE.Group();
  bodyLayer.userData.explodeLayer = 2;
  group.add(pinLayer);
  group.add(bodyLayer);

  // Pin world coordinates using exact 2D rotated pin layout
  const pinPositions3D = new Map<string, THREE.Vector3>();
  const pinSocketY = showcaseCenter ? 0.2 : onBreadboard ? 0.36 : 0.25;
  for (const p of def.pins) {
    const pos2d = getRotatedComponentPinPos(comp, def, p.name);
    const [wx, wz] = showcaseCenter
      ? [(p.x - def.width / 2) * WORLD_SCALE, (p.y - def.height / 2) * WORLD_SCALE]
      : toWorldXZ(pos2d.x, pos2d.y);
    pinPositions3D.set(`${comp.instanceId}:${p.name}`, new THREE.Vector3(wx, pinSocketY, wz));
  }

  // Exact local coordinates (relative to component center) for each pin
  const localPins = def.pins.map((p) => ({
    name: p.name,
    type: p.type,
    functions: p.functions || [p.type.toUpperCase()],
    x: (p.x - def.width / 2) * WORLD_SCALE,
    z: (p.y - def.height / 2) * WORLD_SCALE,
  }));

  // Invisible raycast hit proxies on every pin for individual pin identification & measurement
  const pinProxyGeo = new THREE.CylinderGeometry(0.13, 0.13, 0.42, 8);
  const pinProxyMat = new THREE.MeshBasicMaterial({ visible: false });
  localPins.forEach((lp) => {
    const worldPos = pinPositions3D.get(`${comp.instanceId}:${lp.name}`) || new THREE.Vector3();
    const proxy = new THREE.Mesh(pinProxyGeo, pinProxyMat);
    proxy.position.set(lp.x, 0.14, lp.z);
    proxy.userData = {
      selectionType: 'component',
      instanceId: comp.instanceId,
      pinInspect: {
        owner: def.name,
        pinName: lp.name,
        ref: `${comp.instanceId}:${lp.name}`,
        functions: lp.functions,
        worldPos: worldPos.clone(),
      },
    };
    pinLayer.add(proxy);
  });

  const addPinHeaders = (topY = 0.14, withCollar = true) => {
    const pinH = topY + 0.08;
    const pinGeo = new THREE.CylinderGeometry(0.025, 0.022, pinH, 8);
    const collarGeo = new THREE.BoxGeometry(0.15, 0.1, 0.15);
    for (const lp of localPins) {
      const pin = new THREE.Mesh(pinGeo, mats.goldPin);
      pin.position.set(lp.x, (topY - 0.06) / 2, lp.z);
      pinLayer.add(pin);
      if (withCollar) {
        const collar = new THREE.Mesh(collarGeo, mats.darkPlastic);
        collar.position.set(lp.x, 0.05, lp.z);
        pinLayer.add(collar);
      }
    }
  };

  let update: Component3DHandle['update'] = () => {};

  switch (def.model) {
    case 'led':
    case 'custom_led': {
      const hex = String(comp.params.color || def.params.color || '#ef4444');
      const baseColor = new THREE.Color(hex);
      const meanX =
        localPins.length > 0 ? localPins.reduce((s, p) => s + p.x, 0) / localPins.length : 0;
      const meanZ =
        localPins.length > 0 ? localPins.reduce((s, p) => s + p.z, 0) / localPins.length : 0;

      const collar = new THREE.Mesh(
        new THREE.CylinderGeometry(0.24, 0.26, 0.14, 24),
        new THREE.MeshPhysicalMaterial({
          color: baseColor,
          roughness: 0.15,
          metalness: 0.05,
          clearcoat: 0.8,
        })
      );
      collar.position.set(meanX, 0.26, meanZ);
      collar.castShadow = true;
      bodyLayer.add(collar);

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
      dome.position.set(meanX, -0.23, meanZ);
      dome.castShadow = !isMobileGpu;
      bodyLayer.add(dome);

      const dieMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: baseColor,
        emissiveIntensity: 0.12,
        metalness: 0.8,
        roughness: 0.2,
      });
      const die = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.14, 0.09), dieMat);
      die.position.set(meanX, 0.5, meanZ);
      bodyLayer.add(die);

      localPins.forEach((lp) => {
        const lead = new THREE.Mesh(
          new THREE.CylinderGeometry(0.024, 0.022, 0.28, 8),
          mats.metalBrushed
        );
        lead.position.set(lp.x, 0.09, lp.z);
        pinLayer.add(lead);
      });

      const ledLight =
        !isMobileGpu && !isSoftwareGl ? new THREE.PointLight(baseColor, 0, 3.0, 2) : null;
      if (ledLight) {
        ledLight.position.set(meanX, 0.74, meanZ);
        bodyLayer.add(ledLight);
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
      const meanX =
        localPins.length > 0 ? localPins.reduce((s, p) => s + p.x, 0) / localPins.length : 0;
      const meanZ =
        localPins.length > 0 ? localPins.reduce((s, p) => s + p.z, 0) / localPins.length : 0;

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
      dome.position.set(meanX, 0.62, meanZ);
      dome.castShadow = !isMobileGpu;
      bodyLayer.add(dome);

      const collar = new THREE.Mesh(
        new THREE.CylinderGeometry(0.28, 0.28, 0.12, 18),
        mats.darkPlastic
      );
      collar.position.set(meanX, 0.32, meanZ);
      bodyLayer.add(collar);

      localPins.forEach((lp) => {
        const startX = meanX + (lp.x - meanX) * 0.32;
        const curve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(startX, 0.28, meanZ),
          new THREE.Vector3(lp.x, 0.15, lp.z),
          new THREE.Vector3(lp.x, -0.04, lp.z),
        ]);
        const lead = new THREE.Mesh(
          new THREE.TubeGeometry(curve, 10, 0.022, 6, false),
          mats.metalBrushed
        );
        pinLayer.add(lead);
      });

      const rgbLight =
        !isMobileGpu && !isSoftwareGl ? new THREE.PointLight(0xffffff, 0, 3.0, 2) : null;
      if (rgbLight) {
        rgbLight.position.set(meanX, 0.84, meanZ);
        bodyLayer.add(rgbLight);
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
      const p1 = localPins[0] ?? { x: -0.6, z: 0 };
      const p2 = localPins[1] ?? { x: 0.6, z: 0 };
      const midX = (p1.x + p2.x) / 2;
      const midZ = (p1.z + p2.z) / 2;

      const pts = [
        new THREE.Vector2(0.0, -0.38),
        new THREE.Vector2(0.14, -0.38),
        new THREE.Vector2(0.15, -0.22),
        new THREE.Vector2(0.11, -0.1),
        new THREE.Vector2(0.11, 0.1),
        new THREE.Vector2(0.15, 0.22),
        new THREE.Vector2(0.14, 0.38),
        new THREE.Vector2(0.0, 0.38),
      ];
      const resMat = new THREE.MeshStandardMaterial({
        map: tex,
        roughness: 0.34,
        metalness: 0.05,
      });
      const body = new THREE.Mesh(new THREE.LatheGeometry(pts, 24), resMat);
      body.rotation.z = Math.PI / 2;
      body.position.set(midX, 0.22, midZ);
      body.castShadow = true;
      bodyLayer.add(body);

      const wireCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(p1.x, -0.04, p1.z),
        new THREE.Vector3(p1.x, 0.22, p1.z),
        new THREE.Vector3(p2.x, 0.22, p2.z),
        new THREE.Vector3(p2.x, -0.04, p2.z),
      ]);
      const leadMesh = new THREE.Mesh(
        new THREE.TubeGeometry(wireCurve, 24, 0.024, 8, false),
        mats.metalBrushed
      );
      leadMesh.castShadow = true;
      pinLayer.add(leadMesh);
      break;
    }

    case 'capacitor': {
      const meanX =
        localPins.length > 0 ? localPins.reduce((s, p) => s + p.x, 0) / localPins.length : 0;
      const meanZ =
        localPins.length > 0 ? localPins.reduce((s, p) => s + p.z, 0) / localPins.length : 0;
      const isElectrolytic = Boolean(comp.params.polarized || def.params.polarized || def.id.includes('electrolytic'));

      if (isElectrolytic) {
        const capUf = Number(comp.params.capacitanceUf ?? def.params.capacitanceUf ?? 100);
        const sleeveTex = createElectrolyticSleeveTexture(capUf, mats.maxAniso);
        const sleeveMat = new THREE.MeshStandardMaterial({
          map: sleeveTex,
          roughness: 0.32,
          metalness: 0.18,
        });
        const rubberBase = new THREE.Mesh(
          new THREE.CylinderGeometry(0.32, 0.32, 0.08, 24),
          mats.darkPlastic
        );
        rubberBase.position.set(meanX, 0.22, meanZ);
        bodyLayer.add(rubberBase);

        const can = new THREE.Mesh(
          new THREE.CylinderGeometry(0.32, 0.32, 0.68, 24),
          [sleeveMat, mats.metalBrushed, mats.darkPlastic]
        );
        can.position.set(meanX, 0.6, meanZ);
        can.castShadow = true;
        bodyLayer.add(can);

        // Top relief K-vent cross scoring
        const vent1 = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.02, 0.03), mats.darkPlastic);
        vent1.position.set(meanX, 0.945, meanZ);
        const vent2 = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.02, 0.42), mats.darkPlastic);
        vent2.position.set(meanX, 0.945, meanZ);
        bodyLayer.add(vent1, vent2);
      } else {
        // Ceramic Disc Capacitor (104 orange epoxy body)
        const discMat = new THREE.MeshPhysicalMaterial({
          color: 0xd97706,
          roughness: 0.28,
          metalness: 0.04,
          clearcoat: 0.65,
        });
        const disc = new THREE.Mesh(new THREE.SphereGeometry(0.28, 20, 16), discMat);
        disc.scale.set(1.0, 1.05, 0.42);
        disc.position.set(meanX, 0.44, meanZ);
        disc.castShadow = true;
        bodyLayer.add(disc);
      }

      localPins.forEach((lp) => {
        const lead = new THREE.Mesh(
          new THREE.CylinderGeometry(0.022, 0.02, 0.28, 8),
          mats.metalBrushed
        );
        lead.position.set(lp.x, 0.08, lp.z);
        pinLayer.add(lead);
      });
      break;
    }

    case 'diode': {
      const p1 = localPins[0] ?? { x: -0.5, z: 0 };
      const p2 = localPins[1] ?? { x: 0.5, z: 0 };
      const midX = (p1.x + p2.x) / 2;
      const midZ = (p1.z + p2.z) / 2;

      // DO-41 black epoxy body + silver cathode band on p2 side
      const body = new THREE.Mesh(
        new THREE.CylinderGeometry(0.13, 0.13, 0.54, 18),
        mats.darkPlastic
      );
      body.rotation.z = Math.PI / 2;
      body.position.set(midX, 0.22, midZ);
      body.castShadow = true;
      bodyLayer.add(body);

      const bandDir = p2.x >= p1.x ? 1 : -1;
      const cathodeBand = new THREE.Mesh(
        new THREE.CylinderGeometry(0.134, 0.134, 0.1, 18),
        new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.55, roughness: 0.3 })
      );
      cathodeBand.rotation.z = Math.PI / 2;
      cathodeBand.position.set(midX + bandDir * 0.16, 0.22, midZ);
      bodyLayer.add(cathodeBand);

      const leadCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(p1.x, -0.04, p1.z),
        new THREE.Vector3(p1.x, 0.22, p1.z),
        new THREE.Vector3(p2.x, 0.22, p2.z),
        new THREE.Vector3(p2.x, -0.04, p2.z),
      ]);
      const leads = new THREE.Mesh(
        new THREE.TubeGeometry(leadCurve, 20, 0.025, 8, false),
        mats.metalBrushed
      );
      pinLayer.add(leads);
      break;
    }

    case 'transistor': {
      const meanX =
        localPins.length > 0 ? localPins.reduce((s, p) => s + p.x, 0) / localPins.length : 0;
      const meanZ =
        localPins.length > 0 ? localPins.reduce((s, p) => s + p.z, 0) / localPins.length : 0;

      // Authentic TO-92 D-shaped epoxy package
      const domeBack = new THREE.Mesh(
        new THREE.CylinderGeometry(0.24, 0.24, 0.38, 16, 1, false, 0, Math.PI),
        mats.darkPlastic
      );
      domeBack.position.set(meanX, 0.45, meanZ);
      domeBack.castShadow = true;
      bodyLayer.add(domeBack);

      const flatFront = new THREE.Mesh(
        new THREE.BoxGeometry(0.48, 0.38, 0.12),
        mats.darkPlastic
      );
      flatFront.position.set(meanX, 0.45, meanZ - 0.06);
      flatFront.castShadow = true;
      bodyLayer.add(flatFront);

      localPins.forEach((lp) => {
        const startX = meanX + (lp.x - meanX) * 0.45;
        const curve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(startX, 0.28, meanZ),
          new THREE.Vector3(lp.x, 0.14, lp.z),
          new THREE.Vector3(lp.x, -0.04, lp.z),
        ]);
        const leg = new THREE.Mesh(
          new THREE.TubeGeometry(curve, 10, 0.022, 6, false),
          mats.metalBrushed
        );
        pinLayer.add(leg);
      });
      break;
    }

    case 'mosfet': {
      const meanX =
        localPins.length > 0 ? localPins.reduce((s, p) => s + p.x, 0) / localPins.length : 0;
      const meanZ =
        localPins.length > 0 ? localPins.reduce((s, p) => s + p.z, 0) / localPins.length : 0;

      // Authentic TO-220 package: black epoxy body + brushed aluminum heatsink tab w/ screw hole
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.56, 0.26), mats.darkPlastic);
      body.position.set(meanX, 0.58, meanZ - 0.06);
      body.castShadow = true;
      bodyLayer.add(body);

      const heatsinkTab = new THREE.Mesh(
        new THREE.BoxGeometry(0.76, 0.44, 0.09),
        mats.metalBrushed
      );
      heatsinkTab.position.set(meanX, 1.06, meanZ - 0.14);
      heatsinkTab.castShadow = true;
      bodyLayer.add(heatsinkTab);

      const holeRing = new THREE.Mesh(
        new THREE.CylinderGeometry(0.11, 0.11, 0.1, 16),
        mats.socketDark
      );
      holeRing.rotation.x = Math.PI / 2;
      holeRing.position.set(meanX, 1.08, meanZ - 0.14);
      bodyLayer.add(holeRing);

      localPins.forEach((lp) => {
        const curve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(lp.x, 0.34, meanZ - 0.06),
          new THREE.Vector3(lp.x, 0.15, lp.z),
          new THREE.Vector3(lp.x, -0.04, lp.z),
        ]);
        const leg = new THREE.Mesh(
          new THREE.TubeGeometry(curve, 10, 0.028, 6, false),
          mats.metalBrushed
        );
        pinLayer.add(leg);
      });
      break;
    }

    case 'potentiometer': {
      const meanZ =
        localPins.length > 0
          ? localPins.reduce((s, p) => s + p.z, 0) / localPins.length
          : 0.725;
      const bodyZ = meanZ - 0.5;
      const base = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.44, 1.0), mats.pcbBlue);
      base.position.set(0, 0.28, bodyZ);
      base.castShadow = true;
      bodyLayer.add(base);

      const nut = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.12, 6), mats.goldPin);
      nut.position.set(0, 0.54, bodyZ);
      bodyLayer.add(nut);

      const knobGroup = new THREE.Group();
      knobGroup.position.set(0, 0.6, bodyZ);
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
      bodyLayer.add(knobGroup);

      localPins.forEach((lp) => {
        const curve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(lp.x, 0.16, bodyZ + 0.45),
          new THREE.Vector3(lp.x, 0.16, lp.z),
          new THREE.Vector3(lp.x, -0.04, lp.z),
        ]);
        const pin = new THREE.Mesh(
          new THREE.TubeGeometry(curve, 12, 0.025, 8, false),
          mats.metalBrushed
        );
        pinLayer.add(pin);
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
      const meanX =
        localPins.length > 0 ? localPins.reduce((s, p) => s + p.x, 0) / localPins.length : 0;
      const meanZ =
        localPins.length > 0 ? localPins.reduce((s, p) => s + p.z, 0) / localPins.length : 0.55;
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
      head.position.set(meanX, 0.5, meanZ);
      head.castShadow = true;
      bodyLayer.add(head);

      localPins.forEach((lp) => {
        const startX = meanX + (lp.x - meanX) * 0.42;
        const curve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(startX, 0.45, meanZ),
          new THREE.Vector3(lp.x, 0.22, lp.z),
          new THREE.Vector3(lp.x, -0.04, lp.z),
        ]);
        const leg = new THREE.Mesh(
          new THREE.TubeGeometry(curve, 10, 0.022, 8, false),
          mats.metalBrushed
        );
        pinLayer.add(leg);
      });
      break;
    }

    case 'pushbutton': {
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.24, 0.86), mats.darkPlastic);
      body.position.y = 0.18;
      body.castShadow = true;
      bodyLayer.add(body);

      const bezel = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.08, 0.9), mats.metalBrushed);
      bezel.position.y = 0.29;
      bodyLayer.add(bezel);

      const capMat = new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.42 });
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.22, 24), capMat);
      cap.position.y = 0.41;
      cap.castShadow = true;
      cap.userData = {
        selectionType: 'component',
        interactiveType: 'pushbutton',
        instanceId: comp.instanceId,
      };
      bodyLayer.add(cap);

      localPins.forEach((lp) => {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.22, 0.06), mats.metalBrushed);
        leg.position.set(lp.x, 0.06, lp.z);
        pinLayer.add(leg);
      });

      let capY = 0.41;
      update = (c, delta) => {
        const pressed = Boolean(c.runtimeState?.pressed);
        const target = pressed ? 0.33 : 0.41;
        capY = THREE.MathUtils.damp(capY, target, 24, delta);
        cap.position.y = capY;
        capMat.color.setHex(pressed ? 0x14b8a6 : 0x0f766e);
      };
      break;
    }

    case 'toggleswitch': {
      const meanZ =
        localPins.length > 0 ? localPins.reduce((s, p) => s + p.z, 0) / localPins.length : 0.55;
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.38, 0.56), mats.pcbBlue);
      body.position.set(0, 0.28, meanZ);
      body.castShadow = true;
      bodyLayer.add(body);

      const bushing = new THREE.Mesh(
        new THREE.CylinderGeometry(0.16, 0.16, 0.22, 16),
        mats.metalBrushed
      );
      bushing.position.set(0, 0.58, meanZ);
      bodyLayer.add(bushing);

      const leverPivot = new THREE.Group();
      leverPivot.position.set(0, 0.65, meanZ);
      const lever = new THREE.Mesh(
        new THREE.CylinderGeometry(0.05, 0.07, 0.44, 16),
        mats.metalBrushed
      );
      lever.position.y = 0.21;
      lever.userData = {
        selectionType: 'component',
        interactiveType: 'toggleswitch',
        instanceId: comp.instanceId,
      };
      leverPivot.add(lever);
      bodyLayer.add(leverPivot);

      addPinHeaders(0.14, false);

      let tilt = -0.38;
      update = (c, delta) => {
        const on = Boolean(c.runtimeState?.toggled);
        tilt = THREE.MathUtils.damp(tilt, on ? 0.38 : -0.38, 16, delta);
        leverPivot.rotation.z = -tilt;
      };
      break;
    }

    case 'buzzer': {
      const meanX =
        localPins.length > 0 ? localPins.reduce((s, p) => s + p.x, 0) / localPins.length : 0;
      const meanZ =
        localPins.length > 0 ? localPins.reduce((s, p) => s + p.z, 0) / localPins.length : 0.575;
      const cylinder = new THREE.Mesh(
        new THREE.CylinderGeometry(0.52, 0.52, 0.48, 32),
        mats.darkPlastic
      );
      cylinder.position.set(meanX, 0.32, meanZ);
      cylinder.castShadow = true;
      bodyLayer.add(cylinder);

      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.03, 12, 24), mats.goldPin);
      ring.rotation.x = Math.PI / 2;
      ring.position.set(meanX, 0.565, meanZ);
      bodyLayer.add(ring);

      addPinHeaders(0.12, false);

      update = (c, delta) => {
        if (c.runtimeState?.buzzerOn) {
          cylinder.position.y = 0.32 + Math.sin(performance.now() * 0.08) * 0.012;
        } else {
          cylinder.position.y = THREE.MathUtils.damp(cylinder.position.y, 0.32, 16, delta);
        }
      };
      break;
    }

    case 'servo': {
      const meanZ =
        localPins.length > 0 ? localPins.reduce((s, p) => s + p.z, 0) / localPins.length : 0.725;
      const bodyZ = meanZ - 0.85;
      const labelTex = createServoLabelTexture(mats.maxAniso);
      const servoBodyMat = new THREE.MeshPhysicalMaterial({
        color: 0x1d4ed8,
        roughness: 0.24,
        metalness: 0.05,
        clearcoat: 0.5,
      });
      const body = new THREE.Mesh(new THREE.BoxGeometry(1.75, 1.35, 0.92), servoBodyMat);
      body.position.set(0, 0.68, bodyZ);
      body.castShadow = true;
      body.receiveShadow = true;
      bodyLayer.add(body);

      const ears = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.14, 0.92), servoBodyMat);
      ears.position.set(0, 0.94, bodyZ);
      bodyLayer.add(ears);

      const label = new THREE.Mesh(
        new THREE.PlaneGeometry(1.3, 0.65),
        new THREE.MeshStandardMaterial({ map: labelTex, roughness: 0.45 })
      );
      label.position.set(0, 0.62, bodyZ + 0.465);
      bodyLayer.add(label);

      const boss = new THREE.Mesh(
        new THREE.CylinderGeometry(0.42, 0.42, 0.26, 24),
        servoBodyMat
      );
      boss.position.set(-0.42, 1.46, bodyZ);
      bodyLayer.add(boss);

      const hornPivot = new THREE.Group();
      hornPivot.position.set(-0.42, 1.62, bodyZ);
      const hornMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35 });
      const hornHub = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.1, 20), hornMat);
      hornPivot.add(hornHub);
      const hornArm = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.08, 1.15), hornMat);
      hornArm.position.z = 0.42;
      hornArm.castShadow = true;
      hornPivot.add(hornArm);
      const screw = new THREE.Mesh(
        new THREE.CylinderGeometry(0.06, 0.06, 0.12, 12),
        mats.metalBrushed
      );
      hornPivot.add(screw);
      bodyLayer.add(hornPivot);

      const wireColors = [0x78350f, 0xdc2626, 0xf97316];
      localPins.forEach((lp, idx) => {
        const curve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(0.4 + idx * 0.08, 0.24, bodyZ + 0.45),
          new THREE.Vector3(lp.x, 0.22, (bodyZ + 0.45 + lp.z) / 2),
          new THREE.Vector3(lp.x, 0.16, lp.z),
        ]);
        const ribbon = new THREE.Mesh(
          new THREE.TubeGeometry(curve, 12, 0.032, 6, false),
          new THREE.MeshStandardMaterial({
            color: wireColors[idx % wireColors.length],
            roughness: 0.5,
          })
        );
        bodyLayer.add(ribbon);
      });
      addPinHeaders(0.16, true);

      let curDeg = 90;
      update = (c, delta) => {
        const target = Number(c.runtimeState?.angleDeg ?? 90);
        curDeg = THREE.MathUtils.damp(curDeg, target, 14, delta);
        hornPivot.rotation.y = THREE.MathUtils.degToRad(curDeg - 90);
      };
      break;
    }

    case 'dc_motor': {
      const pcb = new THREE.Mesh(
        new THREE.BoxGeometry(1.9, 0.12, 1.45),
        new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.38, metalness: 0.12 })
      );
      pcb.position.set(0, 0.16, 0.15);
      pcb.castShadow = true;
      bodyLayer.add(pcb);

      const heatsink = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.72, 0.65), mats.metalBrushed);
      heatsink.position.set(-0.2, 0.56, -0.05);
      heatsink.castShadow = true;
      bodyLayer.add(heatsink);

      const motorCan = new THREE.Mesh(
        new THREE.CylinderGeometry(0.42, 0.42, 1.1, 24),
        mats.metalBrushed
      );
      motorCan.rotation.z = Math.PI / 2;
      motorCan.position.set(1.05, 0.54, 0.15);
      motorCan.castShadow = true;
      bodyLayer.add(motorCan);

      const rotorPivot = new THREE.Group();
      rotorPivot.position.set(1.72, 0.54, 0.15);
      const blade = new THREE.Mesh(
        new THREE.BoxGeometry(0.08, 1.15, 0.18),
        new THREE.MeshStandardMaterial({ color: 0x0d9488, roughness: 0.3 })
      );
      rotorPivot.add(blade);
      const blade2 = blade.clone();
      blade2.rotation.x = Math.PI / 2;
      rotorPivot.add(blade2);
      bodyLayer.add(rotorPivot);

      addPinHeaders(0.16, true);

      update = (c, delta) => {
        const rpm = Number(c.runtimeState?.rpm ?? 0);
        rotorPivot.rotation.x += (rpm / 60) * Math.PI * 2 * delta;
      };
      break;
    }

    case 'stepper': {
      // ULN2003 Driver PCB + IC + 4 Status LEDs + 28BYJ-48 Brushed Aluminum Stepper Motor
      const drvPcb = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.11, 1.25), mats.pcbBlue);
      drvPcb.position.set(-0.55, 0.18, 0.15);
      drvPcb.castShadow = true;
      bodyLayer.add(drvPcb);

      const ulnIc = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.16, 0.42), mats.darkPlastic);
      ulnIc.position.set(-0.62, 0.31, 0.05);
      bodyLayer.add(ulnIc);

      const coilLedMats = [0, 1, 2, 3].map(
        () =>
          new THREE.MeshStandardMaterial({
            color: 0xef4444,
            emissive: 0xef4444,
            emissiveIntensity: 0.1,
          })
      );
      coilLedMats.forEach((m, i) => {
        const led = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.06, 0.08), m);
        led.position.set(-1.1 + i * 0.24, 0.26, -0.26);
        bodyLayer.add(led);
      });

      // 28BYJ-48 Stepped Motor Can
      const motorCan = new THREE.Mesh(
        new THREE.CylinderGeometry(0.72, 0.72, 0.76, 28),
        mats.metalBrushed
      );
      motorCan.position.set(0.98, 0.56, -0.05);
      motorCan.castShadow = true;
      bodyLayer.add(motorCan);

      const blueCap = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.52, 0.56), mats.pcbBlue);
      blueCap.position.set(0.45, 0.5, -0.05);
      bodyLayer.add(blueCap);

      const ears = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.06, 1.82), mats.metalBrushed);
      ears.position.set(0.98, 0.94, -0.05);
      bodyLayer.add(ears);

      // Rotating brass shaft + indicator pointer
      const shaftPivot = new THREE.Group();
      shaftPivot.position.set(0.98, 1.04, 0.12);
      const shaft = new THREE.Mesh(
        new THREE.CylinderGeometry(0.11, 0.11, 0.36, 16),
        mats.goldPin
      );
      shaftPivot.add(shaft);
      const pointer = new THREE.Mesh(
        new THREE.BoxGeometry(0.08, 0.05, 0.55),
        new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.35 })
      );
      pointer.position.set(0, 0.16, 0.22);
      shaftPivot.add(pointer);
      bodyLayer.add(shaftPivot);

      addPinHeaders(0.16, true);

      let curDeg = 0;
      update = (c, delta) => {
        const target = Number(c.runtimeState?.angleDeg ?? 0);
        curDeg = THREE.MathUtils.damp(curDeg, target, 14, delta);
        shaftPivot.rotation.y = THREE.MathUtils.degToRad(curDeg);
        const step = Math.abs(Math.round(c.runtimeState?.stepperSteps ?? 0)) % 4;
        coilLedMats.forEach((m, idx) => {
          m.emissiveIntensity = idx === step && target !== 0 ? 2.2 : 0.08;
        });
      };
      break;
    }

    case 'relay': {
      const pcb = new THREE.Mesh(
        new THREE.BoxGeometry(1.7, 0.12, 1.3),
        new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.4 })
      );
      pcb.position.set(0, 0.16, 0.1);
      bodyLayer.add(pcb);

      const cube = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.78, 0.86), mats.pcbBlue);
      cube.position.set(-0.1, 0.6, 0.05);
      cube.castShadow = true;
      bodyLayer.add(cube);

      const ledMat = new THREE.MeshStandardMaterial({
        color: 0xef4444,
        emissive: 0xef4444,
        emissiveIntensity: 0.1,
      });
      const led = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.08, 0.08), ledMat);
      led.position.set(0.55, 0.24, 0.35);
      bodyLayer.add(led);

      addPinHeaders(0.16, true);

      update = (c) => {
        ledMat.emissiveIntensity = c.runtimeState?.relayClosed ? 2.2 : 0.05;
      };
      break;
    }

    case 'ultrasonic': {
      const meanZ =
        localPins.length > 0 ? localPins.reduce((s, p) => s + p.z, 0) / localPins.length : 0.7;
      const pcb = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.12, 1.1), mats.pcbBlue);
      pcb.position.set(0, 0.72, meanZ);
      pcb.rotation.x = Math.PI / 2;
      pcb.castShadow = true;
      bodyLayer.add(pcb);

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
        cyl.position.set(tx, 0.75, meanZ + 0.34);
        cyl.castShadow = true;
        bodyLayer.add(cyl);
      });

      const crystal = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.16, 0.12), mats.metalBrushed);
      crystal.position.set(0, 1.03, meanZ + 0.12);
      bodyLayer.add(crystal);

      addPinHeaders(0.2, true);

      const targetBlock = new THREE.Mesh(
        new THREE.BoxGeometry(0.9, 0.9, 0.35),
        new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.48 })
      );
      targetBlock.position.set(0, 0.45, meanZ + 2.2);
      targetBlock.castShadow = true;
      bodyLayer.add(targetBlock);

      let curZ = meanZ + 2.2;
      update = (c, delta) => {
        const distCm = Number(c.runtimeState?.distanceCm ?? c.params.distanceCm ?? 42);
        const mappedZ = meanZ + THREE.MathUtils.clamp(0.95 + (distCm / 400) * 3.8, 0.95, 4.75);
        curZ = THREE.MathUtils.damp(curZ, mappedZ, 12, delta);
        targetBlock.position.z = curZ;
      };
      break;
    }

    case 'dht11': {
      const pcb = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.1, 1.4), mats.pcbBlue);
      pcb.position.set(0, 0.16, 0.1);
      bodyLayer.add(pcb);

      const grillTex = createDhtGrillTexture(mats.maxAniso);
      const blueSide = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.35 });
      const casing = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.88, 0.55), [
        blueSide,
        blueSide,
        blueSide,
        blueSide,
        new THREE.MeshStandardMaterial({ map: grillTex, roughness: 0.4 }),
        blueSide,
      ]);
      casing.position.set(0, 0.65, 0.0);
      casing.castShadow = true;
      bodyLayer.add(casing);

      addPinHeaders(0.16, true);
      break;
    }

    case 'pir': {
      const pcb = new THREE.Mesh(
        new THREE.BoxGeometry(1.5, 0.12, 1.5),
        new THREE.MeshStandardMaterial({ color: 0x047857, roughness: 0.38 })
      );
      pcb.position.set(0, 0.16, 0.05);
      bodyLayer.add(pcb);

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
      dome.position.set(0, 0.22, 0.05);
      dome.castShadow = true;
      dome.userData = {
        selectionType: 'component',
        interactiveType: 'pir',
        instanceId: comp.instanceId,
      };
      bodyLayer.add(dome);

      addPinHeaders(0.16, true);

      update = (c) => {
        domeMat.emissiveIntensity = c.runtimeState?.motionDetected ? 0.65 : 0;
      };
      break;
    }

    case 'lcd_i2c':
    case 'lcd_parallel': {
      const pcb = new THREE.Mesh(
        new THREE.BoxGeometry(3.8, 0.12, 1.9),
        new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.38 })
      );
      pcb.position.set(0, 0.16, 0.05);
      pcb.castShadow = true;
      bodyLayer.add(pcb);

      const bezel = new THREE.Mesh(new THREE.BoxGeometry(3.45, 0.34, 1.32), mats.darkPlastic);
      bezel.position.set(0, 0.36, -0.02);
      bezel.castShadow = true;
      bodyLayer.add(bezel);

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
      screen.position.set(0, 0.535, -0.02);
      bodyLayer.add(screen);

      addPinHeaders(0.16, true);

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
      pcb.position.set(0, 0.16, 0.02);
      pcb.castShadow = true;
      bodyLayer.add(pcb);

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
      screen.position.set(0, 0.25, -0.06);
      bodyLayer.add(screen);

      addPinHeaders(0.16, true);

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

    case 'tft_ili9341': {
      const redPcb = new THREE.Mesh(
        new THREE.BoxGeometry(3.45, 0.12, 2.35),
        new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.36, metalness: 0.12 })
      );
      redPcb.position.set(0, 0.16, -0.04);
      redPcb.castShadow = true;
      bodyLayer.add(redPcb);

      const bezel = new THREE.Mesh(new THREE.BoxGeometry(2.95, 0.2, 2.1), mats.darkPlastic);
      bezel.position.set(0, 0.28, -0.05);
      bezel.castShadow = true;
      bodyLayer.add(bezel);

      // Rear steel microSD card cage
      const sdCage = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.09, 1.05), mats.metalBrushed);
      sdCage.position.set(0.85, 0.07, -0.25);
      bodyLayer.add(sdCage);

      const tftCanvas = document.createElement('canvas');
      tftCanvas.width = 320;
      tftCanvas.height = 240;
      drawTftScreen(tftCanvas, ['ILI9341 320x240', 'SPI COLOR TFT'], true);
      const tftTex = new THREE.CanvasTexture(tftCanvas);
      tftTex.colorSpace = THREE.SRGBColorSpace;
      tftTex.anisotropy = mats.maxAniso;

      const screenMat = new THREE.MeshStandardMaterial({
        map: tftTex,
        emissiveMap: tftTex,
        emissive: 0xffffff,
        emissiveIntensity: 0.85,
        roughness: 0.14,
      });
      const screen = new THREE.Mesh(new THREE.PlaneGeometry(2.72, 1.88), screenMat);
      screen.rotation.x = -Math.PI / 2;
      screen.position.set(0, 0.385, -0.05);
      bodyLayer.add(screen);

      addPinHeaders(0.16, true);

      let lastKey = '';
      update = (c) => {
        const lines = c.runtimeState?.tftLines || ['ILI9341 320x240', 'SPI COLOR TFT'];
        const key = lines.join('|');
        if (key !== lastKey) {
          lastKey = key;
          drawTftScreen(tftCanvas, lines, true);
          tftTex.needsUpdate = true;
        }
      };
      break;
    }

    case 'seven_seg': {
      const box = new THREE.Mesh(new THREE.BoxGeometry(1.95, 0.36, 2.05), mats.darkPlastic);
      box.position.y = 0.28;
      box.castShadow = true;
      bodyLayer.add(box);

      const segDefs: [number, number, number, number][] = [
        [0, -0.64, 0.62, 0.11],
        [0.34, -0.32, 0.11, 0.54],
        [0.34, 0.32, 0.11, 0.54],
        [0, 0.64, 0.62, 0.11],
        [-0.34, 0.32, 0.11, 0.54],
        [-0.34, -0.32, 0.11, 0.54],
        [0, 0, 0.62, 0.11],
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
        seg.position.set(sx, 0.47, sz);
        bodyLayer.add(seg);
      });

      const dpMat = new THREE.MeshStandardMaterial({
        color: 0x334155,
        emissive: 0xef4444,
        emissiveIntensity: 0,
      });
      const dp = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.04, 16), dpMat);
      dp.position.set(0.52, 0.47, 0.64);
      bodyLayer.add(dp);

      addPinHeaders(0.14, false);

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
      const body = new THREE.Mesh(new THREE.BoxGeometry(3.1, 0.16, 2.55), [
        mats.darkPlastic,
        mats.darkPlastic,
        new THREE.MeshStandardMaterial({ map: tex, roughness: 0.45 }),
        mats.darkPlastic,
        mats.darkPlastic,
        mats.darkPlastic,
      ]);
      body.position.set(0, 0.14, -0.1);
      body.castShadow = true;
      bodyLayer.add(body);

      const ribbon = new THREE.Mesh(new THREE.BoxGeometry(2.9, 0.04, 0.35), mats.darkPlastic);
      ribbon.position.set(0, 0.11, 1.24);
      bodyLayer.add(ribbon);

      addPinHeaders(0.14, true);
      break;
    }

    case 'rfid_rc522': {
      const coilTex = createRfidCoilTexture(mats.maxAniso);
      const pcb = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.12, 1.98), [
        mats.pcbBlue,
        mats.pcbBlue,
        new THREE.MeshStandardMaterial({ map: coilTex, roughness: 0.35, metalness: 0.15 }),
        mats.pcbBlue,
        mats.pcbBlue,
        mats.pcbBlue,
      ]);
      pcb.position.set(0, 0.16, 0.02);
      pcb.castShadow = true;
      pcb.userData = {
        selectionType: 'component',
        interactiveType: 'rfid',
        instanceId: comp.instanceId,
      };
      bodyLayer.add(pcb);

      addPinHeaders(0.16, true);

      const card = new THREE.Mesh(
        new THREE.BoxGeometry(1.75, 0.04, 1.12),
        new THREE.MeshPhysicalMaterial({
          color: 0xf8fafc,
          roughness: 0.2,
          clearcoat: 0.9,
        })
      );
      card.position.set(-0.2, 0.72, 1.4);
      card.castShadow = true;
      card.userData = {
        selectionType: 'component',
        interactiveType: 'rfid',
        instanceId: comp.instanceId,
      };
      bodyLayer.add(card);

      let cardY = 0.72;
      let cardZ = 1.4;
      update = (c, delta) => {
        const present = Boolean(c.runtimeState?.rfidPresent);
        cardY = THREE.MathUtils.damp(cardY, present ? 0.3 : 0.72, 12, delta);
        cardZ = THREE.MathUtils.damp(cardZ, present ? 0.0 : 1.35, 12, delta);
        card.position.set(-0.2, cardY, cardZ);
      };
      break;
    }

    case 'ir_receiver': {
      const meanZ =
        localPins.length > 0 ? localPins.reduce((s, p) => s + p.z, 0) / localPins.length : 0.65;
      const dome = new THREE.Mesh(new THREE.SphereGeometry(0.24, 20, 16), mats.darkPlastic);
      dome.position.set(0, 0.45, meanZ + 0.08);
      bodyLayer.add(dome);
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.52, 0.34), mats.darkPlastic);
      body.position.set(0, 0.38, meanZ);
      body.castShadow = true;
      bodyLayer.add(body);
      addPinHeaders(0.16, false);
      break;
    }

    case 'battery': {
      const batTex = createBattery9VTexture(mats.maxAniso);
      const batMat = new THREE.MeshStandardMaterial({
        map: batTex,
        roughness: 0.34,
        metalness: 0.28,
      });
      const body = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.92, 1.05), [
        batMat,
        mats.metalBrushed,
        batMat,
        mats.darkPlastic,
        batMat,
        batMat,
      ]);
      body.position.set(0, 0.48, -0.2);
      body.castShadow = true;
      bodyLayer.add(body);

      const snapCap = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.48, 0.85), mats.darkPlastic);
      snapCap.position.set(0.95, 0.48, -0.2);
      bodyLayer.add(snapCap);

      // Red + Black insulated snap wires feeding into pins
      localPins.forEach((lp, idx) => {
        const curve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(0.98, 0.48, -0.35 + idx * 0.3),
          new THREE.Vector3(lp.x, 0.3, (lp.z - 0.1) / 2),
          new THREE.Vector3(lp.x, 0.08, lp.z),
        ]);
        const leadWire = new THREE.Mesh(
          new THREE.TubeGeometry(curve, 12, 0.036, 7, false),
          new THREE.MeshStandardMaterial({ color: idx === 0 ? 0xdc2626 : 0x18181b, roughness: 0.5 })
        );
        bodyLayer.add(leadWire);
      });
      addPinHeaders(0.14, true);
      break;
    }

    case 'power_supply': {
      const pcb = new THREE.Mesh(
        new THREE.BoxGeometry(2.1, 0.11, 1.25),
        new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.45, metalness: 0.12 })
      );
      pcb.position.set(0, 0.18, 0);
      pcb.castShadow = true;
      bodyLayer.add(pcb);

      const barrel = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.42, 0.46), mats.darkPlastic);
      barrel.position.set(-0.72, 0.44, -0.28);
      barrel.castShadow = true;
      bodyLayer.add(barrel);

      const usbA = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.34, 0.56), mats.metalBrushed);
      usbA.position.set(0.7, 0.4, -0.25);
      usbA.castShadow = true;
      bodyLayer.add(usbA);

      // Twin AMS1117 regulators + smoothing electrolytic caps + green power LED
      [-0.18, 0.18].forEach((rx) => {
        const reg = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.1, 0.24), mats.darkPlastic);
        reg.position.set(rx, 0.28, 0.12);
        bodyLayer.add(reg);
      });
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.36, 16), mats.metalBrushed);
      cap.position.set(-0.22, 0.4, -0.32);
      bodyLayer.add(cap);

      const jumper = new THREE.Mesh(
        new THREE.BoxGeometry(0.22, 0.18, 0.14),
        new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.4 })
      );
      jumper.position.set(0.38, 0.3, 0.3);
      bodyLayer.add(jumper);

      const pwrLed = new THREE.Mesh(
        new THREE.BoxGeometry(0.12, 0.06, 0.08),
        new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x16a34a, emissiveIntensity: 1.6 })
      );
      pwrLed.position.set(0, 0.26, -0.45);
      bodyLayer.add(pwrLed);

      addPinHeaders(0.16, true);
      break;
    }

    case 'bluetooth_hc05': {
      const carrier = new THREE.Mesh(new THREE.BoxGeometry(1.95, 0.1, 1.05), mats.pcbBlue);
      carrier.position.set(0, 0.18, 0.02);
      carrier.castShadow = true;
      bodyLayer.add(carrier);

      const daughter = new THREE.Mesh(
        new THREE.BoxGeometry(1.45, 0.09, 0.85),
        new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.38 })
      );
      daughter.position.set(0.12, 0.28, 0.02);
      bodyLayer.add(daughter);

      const rfIc = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.1, 0.44), mats.darkPlastic);
      rfIc.position.set(-0.15, 0.36, 0.02);
      bodyLayer.add(rfIc);

      // Meandering gold Bluetooth PCB trace antenna
      for (let i = 0; i < 4; i++) {
        const ant = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.02, 0.05), mats.goldPin);
        ant.position.set(0.65, 0.335, -0.26 + i * 0.17);
        bodyLayer.add(ant);
      }

      const statLedMat = new THREE.MeshStandardMaterial({
        color: 0xef4444,
        emissive: 0xef4444,
        emissiveIntensity: 0.4,
      });
      const statLed = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.06, 0.08), statLedMat);
      statLed.position.set(-0.68, 0.26, -0.28);
      bodyLayer.add(statLed);

      addPinHeaders(0.16, true);

      update = (c) => {
        const active = Boolean(c.runtimeState?.rfActive);
        statLedMat.emissiveIntensity = active
          ? 2.0
          : 0.35 + Math.abs(Math.sin(performance.now() * 0.004)) * 1.1;
      };
      break;
    }

    case 'wifi_esp01': {
      const pcb = new THREE.Mesh(
        new THREE.BoxGeometry(1.55, 0.1, 0.92),
        new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.42, metalness: 0.1 })
      );
      pcb.position.set(0, 0.18, 0.02);
      pcb.castShadow = true;
      bodyLayer.add(pcb);

      const espChip = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.09, 0.36), mats.darkPlastic);
      espChip.position.set(-0.22, 0.27, -0.08);
      bodyLayer.add(espChip);

      const flashChip = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.09, 0.24), mats.darkPlastic);
      flashChip.position.set(-0.22, 0.27, 0.25);
      bodyLayer.add(flashChip);

      for (let i = 0; i < 4; i++) {
        const ant = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.02, 0.045), mats.goldPin);
        ant.position.set(0.48, 0.235, -0.24 + i * 0.16);
        bodyLayer.add(ant);
      }

      const txLedMat = new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0284c7,
        emissiveIntensity: 0.25,
      });
      const txLed = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.06, 0.08), txLedMat);
      txLed.position.set(0.08, 0.26, -0.28);
      bodyLayer.add(txLed);

      addPinHeaders(0.16, true);

      update = (c) => {
        txLedMat.emissiveIntensity = c.runtimeState?.rfActive ? 2.2 : 0.25;
      };
      break;
    }

    default: {
      const box = new THREE.Mesh(
        new THREE.BoxGeometry(def.width * WORLD_SCALE * 0.85, 0.38, def.height * WORLD_SCALE * 0.85),
        mats.darkPlastic
      );
      box.position.y = 0.28;
      box.castShadow = true;
      bodyLayer.add(box);
      addPinHeaders(0.14, true);
      break;
    }
  }

  // Ensure every visible mesh inside bodyLayer & pinLayer supports component click-selection
  group.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh && !obj.userData.pinInspect) {
      obj.userData.selectionType = 'component';
      obj.userData.instanceId = comp.instanceId;
    }
  });

  return { group, pinPositions3D, update };
}

export function buildWires3D(
  wires: WireConnection[],
  pinLookup: Map<string, THREE.Vector3>,
  mats: Shared3DMaterials,
  isMobileGpu = false
): THREE.Group {
  const group = new THREE.Group();
  group.userData.explodeLayer = 4;
  const bootGeo = new THREE.BoxGeometry(0.14, 0.24, 0.14);
  const tipGeo = new THREE.CylinderGeometry(0.024, 0.02, 0.11, 8);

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

    const startTop = new THREE.Vector3(p1.x, p1.y + 0.18, p1.z);
    const endTop = new THREE.Vector3(p2.x, p2.y + 0.18, p2.z);

    const curve = new THREE.CatmullRomCurve3([
      startTop,
      new THREE.Vector3(p1.x, p1.y + 0.36, p1.z),
      mid1,
      mid2,
      new THREE.Vector3(p2.x, p2.y + 0.36, p2.z),
      endTop,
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

    const boot1 = new THREE.Mesh(bootGeo, mats.darkPlastic);
    boot1.position.set(p1.x, p1.y + 0.11, p1.z);
    const boot2 = new THREE.Mesh(bootGeo, mats.darkPlastic);
    boot2.position.set(p2.x, p2.y + 0.11, p2.z);

    const tip1 = new THREE.Mesh(tipGeo, mats.metalBrushed);
    tip1.position.set(p1.x, p1.y - 0.03, p1.z);
    const tip2 = new THREE.Mesh(tipGeo, mats.metalBrushed);
    tip2.position.set(p2.x, p2.y - 0.03, p2.z);

    group.add(boot1, boot2, tip1, tip2);
  });

  return group;
}
