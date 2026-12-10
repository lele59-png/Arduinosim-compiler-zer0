import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import {
  BB_COLS,
  BB_HEIGHT,
  BB_ORIGIN_X,
  BB_ORIGIN_Y,
  BB_PITCH,
  BB_WIDTH,
  BOARD_H,
  BOARD_W,
  BOARD_X,
  BOARD_Y,
  getBoardPins,
} from '../../sim/breadboardLayout';
import type { NetlistResult, BoardPinElectricalState } from '../../sim/netlistSolver';
import type {
  BoardDefinition,
  BreadboardColor,
  ComponentDefinition,
  PlacedComponent,
  WireConnection,
} from '../../types/models';
import { parseHexColor, resolvePinWorldPos } from '../componentArtworkCanvas';
import {
  createBatterySideTexture,
  createBatteryTopTexture,
  createBreadboardBankNormalTexture,
  createBreadboardBankTexture,
  createBrushedMetalNormalTexture,
  createCapacitorTexture,
  createContactShadowTexture,
  createIcPackageTexture,
  createLdrTexture,
  createPcbNormalTexture,
  createPcbTexture,
  createPlasticNormalTexture,
  createPlasticRoughnessTexture,
  createPotBodyTexture,
  createRelayTopTexture,
  createResistorBandTexture,
  createRfShieldTexture,
  createRfidAntennaTexture,
  createServoLabelTexture,
  createSingleKeycapTexture,
  createUltrasonicMeshTexture,
  createUltrasonicPcbTexture,
  drawLcdCanvas,
  drawOledCanvas,
  drawSevenSegCanvas,
  drawTftCanvas,
} from './texturesAndMaterials';

export const SCALE_3D = 0.05;
export const WORLD_CENTER_X = 410;
export const WORLD_CENTER_Y = 415;

export const toSceneX = (wx: number): number => (wx - WORLD_CENTER_X) * SCALE_3D;
export const toSceneZ = (wy: number): number => (wy - WORLD_CENTER_Y) * SCALE_3D;
export const toSceneY = (wz: number): number => wz * SCALE_3D;

export function getSupportSurfaceY(wx: number, wy: number): number {
  if (
    wx >= BB_ORIGIN_X - 8 &&
    wx <= BB_ORIGIN_X + BB_WIDTH + 8 &&
    wy >= BB_ORIGIN_Y - 8 &&
    wy <= BB_ORIGIN_Y + BB_HEIGHT + 8
  ) {
    return 0.7;
  }
  return 0.0;
}

export function disposeObject3D(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry && !mesh.geometry.userData?.shared) {
      mesh.geometry.dispose();
    }
    const mat = (mesh as { material?: THREE.Material | THREE.Material[] }).material;
    if (mat) {
      const mats = Array.isArray(mat) ? mat : [mat];
      for (const m of mats) {
        if (m.userData?.shared) continue;
        const record = m as unknown as Record<string, unknown>;
        for (const k of [
          'map',
          'bumpMap',
          'roughnessMap',
          'metalnessMap',
          'normalMap',
          'emissiveMap',
          'alphaMap',
        ]) {
          const tex = record[k];
          if (tex && tex instanceof THREE.Texture && !tex.userData?.shared) {
            tex.dispose();
          }
        }
        m.dispose();
      }
    }
  });
}

function makeRoundedBoardGeometry(
  w: number,
  h: number,
  depth: number,
  radius = 0.16
): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  const hw = w / 2;
  const hh = h / 2;
  const r = Math.min(radius, hw * 0.4, hh * 0.4);
  shape.moveTo(-hw + r, -hh);
  shape.lineTo(hw - r, -hh);
  shape.quadraticCurveTo(hw, -hh, hw, -hh + r);
  shape.lineTo(hw, hh - r);
  shape.quadraticCurveTo(hw, hh, hw - r, hh);
  shape.lineTo(-hw + r, hh);
  shape.quadraticCurveTo(-hw, hh, -hw, hh - r);
  shape.lineTo(-hw, -hh + r);
  shape.quadraticCurveTo(-hw, -hh, -hw + r, -hh);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.025,
    bevelSegments: 2,
  });
  geo.rotateX(-Math.PI / 2);
  return geo;
}

function addContactShadowPlane(
  parent: THREE.Group,
  width: number,
  depth: number,
  y = 0.004,
  opacity = 0.55
): THREE.Mesh {
  const tex = createContactShadowTexture();
  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    opacity,
    depthWrite: false,
  });
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), mat);
  plane.rotation.x = -Math.PI / 2;
  plane.position.y = y;
  parent.add(plane);
  return plane;
}

function makeBentLeadTube(
  lx: number,
  lz: number,
  bodyY: number,
  exitDx: number,
  exitDz: number,
  radius = 0.032,
  mat: THREE.Material,
  sinkDepth = 0.05
): THREE.Mesh {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(exitDx, bodyY, exitDz),
    new THREE.Vector3(THREE.MathUtils.lerp(exitDx, lx, 0.72), bodyY * 0.88, THREE.MathUtils.lerp(exitDz, lz, 0.72)),
    new THREE.Vector3(lx, bodyY * 0.52, lz),
    new THREE.Vector3(lx, -sinkDepth, lz),
  ]);
  const geo = new THREE.TubeGeometry(curve, 12, radius, 8, false);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  return mesh;
}

function addDisplayBezelAndGlass(
  group: THREE.Group,
  cx: number,
  cy: number,
  cz: number,
  screenW: number,
  screenD: number,
  bezelThickness: number,
  bezelHeight: number,
  frameMat: THREE.Material
): void {
  const rimW = screenW + bezelThickness * 2;
  const rimD = screenD + bezelThickness * 2;

  const topRail = new THREE.Mesh(
    new RoundedBoxGeometry(rimW, bezelHeight, bezelThickness, 2, 0.02),
    frameMat
  );
  topRail.position.set(cx, cy, cz - screenD / 2 - bezelThickness / 2);
  topRail.castShadow = true;

  const botRail = new THREE.Mesh(
    new RoundedBoxGeometry(rimW, bezelHeight, bezelThickness, 2, 0.02),
    frameMat
  );
  botRail.position.set(cx, cy, cz + screenD / 2 + bezelThickness / 2);
  botRail.castShadow = true;

  const leftRail = new THREE.Mesh(
    new RoundedBoxGeometry(bezelThickness, bezelHeight, screenD, 2, 0.02),
    frameMat
  );
  leftRail.position.set(cx - screenW / 2 - bezelThickness / 2, cy, cz);
  leftRail.castShadow = true;

  const rightRail = new THREE.Mesh(
    new RoundedBoxGeometry(bezelThickness, bezelHeight, screenD, 2, 0.02),
    frameMat
  );
  rightRail.position.set(cx + screenW / 2 + bezelThickness / 2, cy, cz);
  rightRail.castShadow = true;

  // Anti-reflective protective glass overlay catching specular highlights
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    roughness: 0.06,
    metalness: 0.05,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    transparent: true,
    opacity: 0.14,
    depthWrite: false,
  });
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(screenW, screenD), glassMat);
  glass.rotation.x = -Math.PI / 2;
  glass.position.set(cx, cy + bezelHeight * 0.42, cz);

  group.add(topRail, botRail, leftRail, rightRail, glass);
}

export interface Board3DHandle {
  group: THREE.Group;
  builtinLedMat: THREE.MeshStandardMaterial;
  builtinLedLight: THREE.PointLight | null;
  pinRefs: string[];
  pinTipInst: THREE.InstancedMesh;
}

export function buildMcuBoard3D(
  board: BoardDefinition,
  maxAniso: number,
  lowQuality: boolean
): Board3DHandle {
  const group = new THREE.Group();
  const bw = BOARD_W * SCALE_3D;
  const bh = BOARD_H * SCALE_3D;
  const cx = toSceneX(BOARD_X + BOARD_W / 2);
  const cz = toSceneZ(BOARD_Y + BOARD_H / 2);
  group.position.set(cx, 0, cz);

  // Soft grounding shadow directly on the cutting mat
  addContactShadowPlane(group, bw + 1.4, bh + 1.4, 0.004, 0.62);

  const pcbBaseY = 0.08;
  const pcbThick = 0.15;
  const pcbTopY = pcbBaseY + pcbThick + 0.025;

  // 4 rubber standoff feet with tiny metallic washer collars
  const footGeo = new THREE.CylinderGeometry(0.18, 0.22, pcbBaseY, 14);
  const footMat = new THREE.MeshStandardMaterial({
    color: 0x111827,
    roughness: 0.85,
    metalness: 0.05,
  });
  for (const [fx, fz] of [
    [-bw / 2 + 0.45, -bh / 2 + 0.45],
    [bw / 2 - 0.45, -bh / 2 + 0.45],
    [bw / 2 - 0.45, bh / 2 - 0.45],
    [-bw / 2 + 0.45, bh / 2 - 0.45],
  ]) {
    const foot = new THREE.Mesh(footGeo, footMat);
    foot.position.set(fx, pcbBaseY / 2, fz);
    foot.castShadow = true;
    group.add(foot);
  }

  // Main FR4 Beveled PCB Slab
  const pcbGeo = makeRoundedBoardGeometry(bw, bh, pcbThick, 0.22);
  const pcbEdgeMat = new THREE.MeshStandardMaterial({
    color: parseHexColor(board.pcbColor, board.family === 'esp32' ? '#1e293b' : '#006d77'),
    roughness: 0.42,
    metalness: 0.12,
  });
  const pcbMesh = new THREE.Mesh(pcbGeo, pcbEdgeMat);
  pcbMesh.position.y = pcbBaseY;
  pcbMesh.castShadow = true;
  pcbMesh.receiveShadow = true;
  group.add(pcbMesh);

  // Crisp Top Silkscreen & Copper Trace Plate with tangent-space normal relief
  const pcbTex = createPcbTexture(board, maxAniso);
  const pcbNormal = createPcbNormalTexture(board, maxAniso);
  const pcbTopMat = new THREE.MeshStandardMaterial({
    map: pcbTex,
    normalMap: pcbNormal,
    normalScale: new THREE.Vector2(1.0, 1.0),
    roughness: 0.34,
    metalness: 0.14,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const pcbTopPlane = new THREE.Mesh(new THREE.PlaneGeometry(bw - 0.08, bh - 0.08), pcbTopMat);
  pcbTopPlane.rotation.x = -Math.PI / 2;
  pcbTopPlane.position.y = pcbTopY + 0.008;
  pcbTopPlane.receiveShadow = true;
  group.add(pcbTopPlane);

  const brushedNormal = createBrushedMetalNormalTexture(maxAniso);
  const plasticNormal = createPlasticNormalTexture(maxAniso);
  const metalMat = lowQuality
    ? new THREE.MeshStandardMaterial({
        color: 0xdbe2ea,
        metalness: 0.92,
        roughness: 0.24,
        normalMap: brushedNormal,
        normalScale: new THREE.Vector2(0.75, 0.75),
      })
    : new THREE.MeshPhysicalMaterial({
        color: 0xdbe2ea,
        metalness: 0.94,
        roughness: 0.24,
        anisotropy: 0.85,
        normalMap: brushedNormal,
        normalScale: new THREE.Vector2(0.75, 0.75),
      });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    metalness: 0.92,
    roughness: 0.2,
  });
  const blackPlasticMat = new THREE.MeshStandardMaterial({
    color: 0x111827,
    roughness: 0.52,
    metalness: 0.06,
    normalMap: plasticNormal,
    normalScale: new THREE.Vector2(0.7, 0.7),
  });

  // 3D Gold ENIG corner mounting hole collars + drill holes
  const collarGeo = new THREE.TorusGeometry(0.14, 0.032, 8, 18);
  collarGeo.rotateX(Math.PI / 2);
  const drillGeo = new THREE.CylinderGeometry(0.1, 0.1, 0.03, 14);
  const drillMat = new THREE.MeshStandardMaterial({ color: 0x05080f, roughness: 0.9 });
  for (const [mx, mz] of [
    [-bw / 2 + 0.34, -bh / 2 + 0.34],
    [bw / 2 - 0.34, -bh / 2 + 0.34],
    [bw / 2 - 0.34, bh / 2 - 0.34],
    [-bw / 2 + 0.34, bh / 2 - 0.34],
  ]) {
    const ring = new THREE.Mesh(collarGeo, goldMat);
    ring.position.set(mx, pcbTopY + 0.014, mz);
    const drill = new THREE.Mesh(drillGeo, drillMat);
    drill.position.set(mx, pcbTopY + 0.01, mz);
    group.add(ring, drill);
  }

  // Hollow Open-Front Brushed Stainless USB Port(s) matching board.usbType
  const addUsbPort = (zPos: number, kind: 'usb-b' | 'usb-c' | 'micro-usb' | 'mini-usb') => {
    const isTypeB = kind === 'usb-b';
    const isUsbC = kind === 'usb-c';
    const isMini = kind === 'mini-usb';
    const usbW = isTypeB ? 1.48 : isMini ? 0.98 : isUsbC ? 0.92 : 0.74;
    const usbD = isTypeB ? 1.52 : isMini ? 0.94 : isUsbC ? 0.92 : 0.82;
    const usbH = isTypeB ? 0.94 : isMini ? 0.42 : isUsbC ? 0.34 : 0.28;
    const usbX = -bw / 2 + usbW * 0.34;
    const wallT = isTypeB ? 0.07 : 0.05;

    const usbGroup = new THREE.Group();
    usbGroup.position.set(usbX, pcbTopY, zPos);

    const usbTop = new THREE.Mesh(
      new RoundedBoxGeometry(usbW, wallT, usbD, 2, isUsbC ? 0.035 : 0.015),
      metalMat
    );
    usbTop.position.y = usbH - wallT / 2;
    const usbBot = new THREE.Mesh(new THREE.BoxGeometry(usbW, wallT, usbD), metalMat);
    usbBot.position.y = wallT / 2;
    const usbBack = new THREE.Mesh(new THREE.BoxGeometry(wallT, usbH, usbD), metalMat);
    usbBack.position.set(usbW / 2 - wallT / 2, usbH / 2, 0);
    const usbSideL = new THREE.Mesh(new THREE.BoxGeometry(usbW, usbH, wallT), metalMat);
    usbSideL.position.set(0, usbH / 2, -usbD / 2 + wallT / 2);
    const usbSideR = new THREE.Mesh(new THREE.BoxGeometry(usbW, usbH, wallT), metalMat);
    usbSideR.position.set(0, usbH / 2, usbD / 2 - wallT / 2);
    const usbCavity = new THREE.Mesh(
      new THREE.BoxGeometry(usbW - wallT * 2, usbH - wallT * 2, usbD - wallT * 2),
      new THREE.MeshStandardMaterial({ color: 0x05080f, roughness: 0.9 })
    );
    usbCavity.position.set(0.05, usbH / 2, 0);
    const usbTongue = new THREE.Mesh(
      new THREE.BoxGeometry(usbW * 0.65, usbH * 0.24, usbD * 0.56),
      new THREE.MeshStandardMaterial({
        color: isTypeB ? 0xf8fafc : isUsbC ? 0x0f172a : 0x0284c7,
        roughness: 0.35,
      })
    );
    usbTongue.position.set(-usbW * 0.08, usbH * 0.48, 0);

    for (const m of [usbTop, usbBot, usbBack, usbSideL, usbSideR]) {
      m.castShadow = true;
    }
    usbGroup.add(usbTop, usbBot, usbBack, usbSideL, usbSideR, usbCavity, usbTongue);
    group.add(usbGroup);
  };

  if (board.usbType === 'usb-b') {
    addUsbPort(-0.35, 'usb-b');
  } else if (board.usbType === 'usb-c') {
    addUsbPort(-0.2, 'usb-c');
  } else if (board.usbType === 'micro-usb') {
    addUsbPort(-0.15, 'micro-usb');
  } else if (board.usbType === 'mini-usb') {
    addUsbPort(-0.15, 'mini-usb');
  } else if (board.usbType === 'dual-usb-c') {
    addUsbPort(-0.78, 'usb-c');
    addUsbPort(0.78, 'usb-c');
  } else if (board.usbType === 'dual-micro-usb') {
    addUsbPort(-0.82, 'micro-usb');
    addUsbPort(0.82, 'micro-usb');
  }

  // Optional DC Barrel Power Jack (Uno / Mega / Leonardo / Due)
  if (board.hasBarrelJack) {
    const jackGroup = new THREE.Group();
    jackGroup.position.set(-bw / 2 + 0.52, pcbTopY, bh / 2 - 1.25);

    const jackBody = new THREE.Mesh(
      new RoundedBoxGeometry(1.38, 0.94, 0.94, 2, 0.04),
      blackPlasticMat
    );
    jackBody.position.y = 0.47;
    jackBody.castShadow = true;

    const jackCollar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.32, 0.14, 18),
      blackPlasticMat
    );
    jackCollar.rotation.z = Math.PI / 2;
    jackCollar.position.set(-0.68, 0.47, 0);

    const jackBore = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.24, 0.16, 16),
      new THREE.MeshStandardMaterial({ color: 0x05070b, roughness: 0.95 })
    );
    jackBore.rotation.z = Math.PI / 2;
    jackBore.position.set(-0.7, 0.47, 0);

    const jackPin = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.08, 0.26, 12),
      metalMat
    );
    jackPin.rotation.z = Math.PI / 2;
    jackPin.position.set(-0.64, 0.47, 0);

    jackGroup.add(jackBody, jackCollar, jackBore, jackPin);
    group.add(jackGroup);
  }

  // MCU IC Package or Stamped Engraved ESP RF Shield
  const chipMat = new THREE.MeshStandardMaterial({
    color: 0x161b26,
    roughness: 0.45,
    metalness: 0.12,
    normalMap: plasticNormal,
    normalScale: new THREE.Vector2(0.7, 0.7),
  });

  if (board.hasRfShield || board.family === 'esp32' || board.family === 'esp8266') {
    const shieldTitle =
      board.rfShieldLabel || (board.family === 'esp8266' ? 'ESP-12F' : 'ESP-WROOM-32');
    const rfTex = createRfShieldTexture(shieldTitle, board.mcu.slice(0, 14), maxAniso);
    const rfTopMat = lowQuality
      ? new THREE.MeshStandardMaterial({
          map: rfTex,
          metalness: 0.86,
          roughness: 0.24,
          normalMap: brushedNormal,
          normalScale: new THREE.Vector2(0.7, 0.7),
        })
      : new THREE.MeshPhysicalMaterial({
          map: rfTex,
          metalness: 0.88,
          roughness: 0.24,
          anisotropy: 0.7,
          normalMap: brushedNormal,
          normalScale: new THREE.Vector2(0.7, 0.7),
        });
    const shieldX = board.hasLedMatrix ? -0.45 : board.hasCameraModule ? 0.55 : 1.5;
    const shieldW = board.hasLedMatrix ? 1.85 : 2.55;
    const shieldD = board.hasLedMatrix ? 1.85 : 2.45;
    const shieldBody = new THREE.Mesh(
      new RoundedBoxGeometry(shieldW, 0.38, shieldD, 2, 0.04),
      metalMat
    );
    shieldBody.position.set(shieldX, pcbTopY + 0.19, -0.2);
    shieldBody.castShadow = true;
    const shieldPlate = new THREE.Mesh(new THREE.PlaneGeometry(shieldW - 0.16, shieldD - 0.16), rfTopMat);
    shieldPlate.rotation.x = -Math.PI / 2;
    shieldPlate.position.set(shieldX, pcbTopY + 0.386, -0.2);
    group.add(shieldBody, shieldPlate);

    // CP2102 / CH340 USB-UART IC
    if (board.usbType !== 'none') {
      const uartChip = new THREE.Mesh(
        new RoundedBoxGeometry(0.72, 0.14, 0.72, 2, 0.02),
        chipMat
      );
      uartChip.position.set(-2.35, pcbTopY + 0.07, -0.25);
      group.add(uartChip);
    }
  } else {
    // Classic ATmega DIP-28 (Uno) vs QFP/LQFP Surface-Mount MCU
    const icTex = createIcPackageTexture(board.mcu.slice(0, 14), board.family.toUpperCase(), maxAniso);
    const icTopMat = new THREE.MeshStandardMaterial({
      map: icTex,
      roughness: 0.42,
      metalness: 0.08,
    });

    if (board.id === 'uno') {
      const icSocket = new THREE.Mesh(
        new RoundedBoxGeometry(3.62, 0.18, 1.48, 2, 0.02),
        blackPlasticMat
      );
      icSocket.position.set(0.6, pcbTopY + 0.09, 0.25);
      icSocket.castShadow = true;

      const icPkg = new THREE.Mesh(
        new RoundedBoxGeometry(3.38, 0.22, 1.24, 2, 0.03),
        chipMat
      );
      icPkg.position.set(0.6, pcbTopY + 0.28, 0.25);
      icPkg.castShadow = true;

      const icFace = new THREE.Mesh(new THREE.PlaneGeometry(3.26, 1.12), icTopMat);
      icFace.rotation.x = -Math.PI / 2;
      icFace.position.set(0.6, pcbTopY + 0.395, 0.25);
      group.add(icSocket, icPkg, icFace);

      const pinGeo = new THREE.BoxGeometry(0.085, 0.24, 0.2);
      const legInst = new THREE.InstancedMesh(pinGeo, metalMat, 28);
      const dummy = new THREE.Object3D();
      let legIdx = 0;
      for (let i = 0; i < 14; i++) {
        const px = -1.05 + i * 0.252;
        for (const pz of [-0.68, 0.68]) {
          dummy.position.set(px, pcbTopY + 0.14, 0.25 + pz);
          dummy.updateMatrix();
          legInst.setMatrixAt(legIdx++, dummy.matrix);
        }
      }
      legInst.instanceMatrix.needsUpdate = true;
      legInst.computeBoundingSphere();
      group.add(legInst);
    } else {
      // QFP Surface-Mount Processor Package with fine gull-wing pins on all 4 sides
      const qfpSize = 1.68;
      const icPkg = new THREE.Mesh(
        new RoundedBoxGeometry(qfpSize, 0.18, qfpSize, 2, 0.03),
        chipMat
      );
      icPkg.position.set(0.35, pcbTopY + 0.09, 0.1);
      icPkg.castShadow = true;
      const icFace = new THREE.Mesh(new THREE.PlaneGeometry(qfpSize - 0.14, qfpSize - 0.14), icTopMat);
      icFace.rotation.x = -Math.PI / 2;
      icFace.position.set(0.35, pcbTopY + 0.184, 0.1);
      group.add(icPkg, icFace);

      const leadGeoA = new THREE.BoxGeometry(0.055, 0.05, 0.16);
      const qfpInst = new THREE.InstancedMesh(leadGeoA, metalMat, 32);
      const dummy = new THREE.Object3D();
      let qIdx = 0;
      for (let i = 0; i < 8; i++) {
        const off = -0.62 + i * 0.177;
        for (const s of [-0.88, 0.88]) {
          dummy.rotation.set(0, 0, 0);
          dummy.position.set(0.35 + off, pcbTopY + 0.028, 0.1 + s);
          dummy.updateMatrix();
          qfpInst.setMatrixAt(qIdx++, dummy.matrix);

          dummy.rotation.set(0, Math.PI / 2, 0);
          dummy.position.set(0.35 + s, pcbTopY + 0.028, 0.1 + off);
          dummy.updateMatrix();
          qfpInst.setMatrixAt(qIdx++, dummy.matrix);
        }
      }
      qfpInst.instanceMatrix.needsUpdate = true;
      qfpInst.computeBoundingSphere();
      group.add(qfpInst);
    }

    // USB-UART QFP IC (ATmega16U2 / CH340) near USB connector
    if (board.usbType !== 'none') {
      const uartPkg = new THREE.Mesh(
        new RoundedBoxGeometry(0.82, 0.15, 0.82, 2, 0.02),
        chipMat
      );
      uartPkg.position.set(-2.5, pcbTopY + 0.08, -0.35);
      uartPkg.castShadow = true;
      group.add(uartPkg);
    }

    // Dual Electrolytic Filter Capacitors next to Barrel Jack on Uno / Mega / Due
    if (board.hasBarrelJack) {
      const capBodyMat = new THREE.MeshStandardMaterial({
        color: 0x0f172a,
        roughness: 0.35,
        metalness: 0.25,
      });
      for (const czOff of [0.15, 0.92]) {
        const eCap = new THREE.Mesh(
          new THREE.CylinderGeometry(0.32, 0.32, 0.68, 16),
          capBodyMat
        );
        eCap.position.set(-bw / 2 + 1.9, pcbTopY + 0.34, bh / 2 - 1.25 - czOff);
        eCap.castShadow = true;
        const eTop = new THREE.Mesh(
          new THREE.CylinderGeometry(0.29, 0.29, 0.02, 16),
          metalMat
        );
        eTop.position.set(-bw / 2 + 1.9, pcbTopY + 0.69, bh / 2 - 1.25 - czOff);
        group.add(eCap, eTop);
      }
    }

    // 2x3 ICSP Gold Header Pins on Right Edge (Instanced)
    const icspBase = new THREE.Mesh(
      new RoundedBoxGeometry(0.55, 0.16, 0.82, 2, 0.02),
      blackPlasticMat
    );
    icspBase.position.set(bw / 2 - 0.65, pcbTopY + 0.08, 0.15);
    group.add(icspBase);
    const icspInst = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.04, 0.04, 0.42, 8),
      goldMat,
      6
    );
    const dummy = new THREE.Object3D();
    let pIdx = 0;
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 2; c++) {
        dummy.position.set(bw / 2 - 0.77 + c * 0.24, pcbTopY + 0.22, -0.09 + r * 0.24);
        dummy.updateMatrix();
        icspInst.setMatrixAt(pIdx++, dummy.matrix);
      }
    }
    icspInst.instanceMatrix.needsUpdate = true;
    icspInst.computeBoundingSphere();
    group.add(icspInst);
  }

  // Board-Specific RF Antenna Geometry
  if (board.antennaType === 'pcb-meander') {
    for (let i = 0; i < 4; i++) {
      const seg = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.032, 0.1), goldMat);
      seg.position.set(bw / 2 - 0.68, pcbTopY + 0.022, -0.75 + i * 0.42);
      group.add(seg);
    }
  } else if (board.antennaType === 'triangle-pcb') {
    // Pico W triangular resonant PCB antenna copper motif
    for (let i = 0; i < 3; i++) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.7 - i * 0.18, 0.032, 0.12), goldMat);
      bar.position.set(bw / 2 - 0.56, pcbTopY + 0.022, -0.35 + i * 0.34);
      group.add(bar);
    }
  } else if (board.antennaType === 'ceramic-chip') {
    const antBody = new THREE.Mesh(
      new RoundedBoxGeometry(0.46, 0.18, 0.24, 2, 0.02),
      new THREE.MeshStandardMaterial({ color: 0xf1ece1, roughness: 0.35 })
    );
    antBody.position.set(bw / 2 - 0.55, pcbTopY + 0.09, -0.2);
    const antCap = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.19, 0.25), metalMat);
    antCap.position.set(bw / 2 - 0.74, pcbTopY + 0.09, -0.2);
    group.add(antBody, antCap);
  } else if (board.antennaType === 'ufl') {
    const uflBase = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.08, 0.32),
      new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.4 })
    );
    uflBase.position.set(bw / 2 - 0.65, pcbTopY + 0.04, -0.45);
    const uflRing = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.12, 16), goldMat);
    uflRing.position.set(bw / 2 - 0.65, pcbTopY + 0.1, -0.45);
    group.add(uflBase, uflRing);
  }

  // Uno R4 WiFi: 12x8 Red SMD LED Matrix Array
  if (board.hasLedMatrix) {
    const matPad = new THREE.Mesh(
      new RoundedBoxGeometry(2.6, 0.04, 1.75, 2, 0.02),
      new THREE.MeshStandardMaterial({ color: 0x0b111c, roughness: 0.5 })
    );
    matPad.position.set(2.05, pcbTopY + 0.02, 0.15);
    group.add(matPad);

    const smdGeo = new THREE.BoxGeometry(0.11, 0.055, 0.08);
    const smdMat = new THREE.MeshStandardMaterial({
      color: 0xfef2f2,
      emissive: new THREE.Color(0xef4444),
      emissiveIntensity: 0.35,
      roughness: 0.25,
    });
    const matrixInst = new THREE.InstancedMesh(smdGeo, smdMat, 96);
    const dummy = new THREE.Object3D();
    let k = 0;
    for (let c = 0; c < 12; c++) {
      for (let r = 0; r < 8; r++) {
        dummy.position.set(0.96 + c * 0.195, pcbTopY + 0.06, -0.52 + r * 0.19);
        dummy.updateMatrix();
        matrixInst.setMatrixAt(k++, dummy.matrix);
      }
    }
    matrixInst.instanceMatrix.needsUpdate = true;
    matrixInst.computeBoundingSphere();
    group.add(matrixInst);
  }

  // microSD Card Metal Cage (ESP32-CAM / Teensy 4.1)
  if (board.hasMicroSd) {
    const sdCage = new THREE.Mesh(
      new RoundedBoxGeometry(1.42, 0.24, 1.38, 2, 0.02),
      metalMat
    );
    sdCage.position.set(-1.65, pcbTopY + 0.12, 0.95);
    sdCage.castShadow = true;
    const sdCard = new THREE.Mesh(
      new THREE.BoxGeometry(0.95, 0.07, 1.05),
      blackPlasticMat
    );
    sdCard.position.set(-2.05, pcbTopY + 0.1, 0.95);
    group.add(sdCage, sdCard);
  }

  // OV2640 Camera Module + Kapton Ribbon + Flash LED (ESP32-CAM)
  if (board.hasCameraModule) {
    const ribbon = new THREE.Mesh(
      new RoundedBoxGeometry(1.15, 0.05, 0.92, 2, 0.01),
      new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.42, metalness: 0.15 })
    );
    ribbon.position.set(2.35, pcbTopY + 0.06, 0.15);

    const camHousing = new THREE.Mesh(
      new RoundedBoxGeometry(1.22, 0.38, 1.22, 2, 0.03),
      blackPlasticMat
    );
    camHousing.position.set(2.55, pcbTopY + 0.26, 0.15);
    camHousing.castShadow = true;

    const lensBarrel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.46, 0.5, 0.44, 24),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.32, metalness: 0.45 })
    );
    lensBarrel.position.set(2.55, pcbTopY + 0.62, 0.15);
    lensBarrel.castShadow = true;

    const lensGlass = new THREE.Mesh(
      new THREE.SphereGeometry(0.32, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2),
      new THREE.MeshPhysicalMaterial({
        color: 0x0b162c,
        emissive: new THREE.Color(0x1e3a8a),
        emissiveIntensity: 0.3,
        roughness: 0.05,
        metalness: 0.15,
        clearcoat: 1.0,
      })
    );
    lensGlass.scale.set(1, 0.35, 1);
    lensGlass.position.set(2.55, pcbTopY + 0.82, 0.15);

    const flashDome = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.28, 0.18, 16),
      new THREE.MeshStandardMaterial({
        color: 0xfef08a,
        emissive: new THREE.Color(0xfef9c3),
        emissiveIntensity: 0.4,
        roughness: 0.25,
      })
    );
    flashDome.position.set(2.55, pcbTopY + 0.12, -1.25);

    group.add(ribbon, camHousing, lensBarrel, lensGlass, flashDome);
  }

  // AMS1117 SOT-223 Voltage Regulator + Heatsink Tab
  const regBody = new THREE.Mesh(new RoundedBoxGeometry(0.56, 0.14, 0.44, 2, 0.015), chipMat);
  regBody.position.set(-2.35, pcbTopY + 0.07, 1.45);
  const regTab = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.06, 0.26), metalMat);
  regTab.position.set(-2.35, pcbTopY + 0.04, 1.72);
  group.add(regBody, regTab);

  // 16MHz Metallic HC-49S Quartz Crystal
  const xtal = new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 0.48, 6, 14), metalMat);
  xtal.rotation.z = Math.PI / 2;
  xtal.position.set(-1.35, pcbTopY + 0.15, -0.65);
  xtal.castShadow = true;
  group.add(xtal);

  // Tactile Reset Switch (Stainless Plate + Red Plunger)
  const resetX = -bw / 2 + 1.15;
  const resetZ = -bh / 2 + 1.1;
  const resetBase = new THREE.Mesh(
    new RoundedBoxGeometry(0.58, 0.2, 0.58, 2, 0.02),
    metalMat
  );
  resetBase.position.set(resetX, pcbTopY + 0.1, resetZ);
  resetBase.castShadow = true;
  const resetCap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.17, 0.18, 0.16, 16),
    new THREE.MeshStandardMaterial({ color: 0xe11d48, roughness: 0.38 })
  );
  resetCap.position.set(resetX, pcbTopY + 0.25, resetZ);
  group.add(resetBase, resetCap);

  // SMD Power LED ("ON") & Built-in Programmable LED ("L")
  const onLed = new THREE.Mesh(
    new RoundedBoxGeometry(0.24, 0.12, 0.14, 2, 0.015),
    new THREE.MeshStandardMaterial({
      color: 0x22c55e,
      emissive: new THREE.Color(0x22c55e),
      emissiveIntensity: 1.4,
      roughness: 0.25,
    })
  );
  onLed.position.set(-2.05, pcbTopY + 0.07, -1.6);
  group.add(onLed);

  const builtinLedMat = new THREE.MeshStandardMaterial({
    color: 0x92400e,
    emissive: new THREE.Color(0xfbbf24),
    emissiveIntensity: 0,
    roughness: 0.25,
  });
  const builtinLed = new THREE.Mesh(
    new RoundedBoxGeometry(0.28, 0.14, 0.18, 2, 0.015),
    builtinLedMat
  );
  builtinLed.position.set(-2.05, pcbTopY + 0.08, -0.95);
  group.add(builtinLed);

  const builtinLedLight = lowQuality ? null : new THREE.PointLight(0xfbbf24, 0, 5.0, 2);
  if (builtinLedLight) {
    builtinLedLight.position.set(-2.05, pcbTopY + 0.55, -0.95);
    group.add(builtinLedLight);
  }

  // Continuous Black Female Header Housing Bars + Instanced Pin Sockets & Tips (2 draw calls total!)
  const allBoardPins = getBoardPins(board);
  const topPins = allBoardPins.filter((p) => p.side === 'top');
  const botPins = allBoardPins.filter((p) => p.side === 'bottom');

  for (const rowPins of [topPins, botPins]) {
    if (rowPins.length === 0) continue;
    const minX = Math.min(...rowPins.map((p) => toSceneX(p.x) - cx));
    const maxX = Math.max(...rowPins.map((p) => toSceneX(p.x) - cx));
    const zPos = toSceneZ(rowPins[0].y) - cz;
    const barW = Math.max(0.55, maxX - minX + 0.48);
    const bar = new THREE.Mesh(
      new RoundedBoxGeometry(barW, 0.54, 0.44, 2, 0.02),
      blackPlasticMat
    );
    bar.position.set((minX + maxX) / 2, pcbTopY + 0.27, zPos);
    bar.castShadow = !lowQuality;
    bar.receiveShadow = true;
    group.add(bar);
  }

  const socketWellGeo = new THREE.BoxGeometry(0.24, 0.04, 0.24);
  const socketWellMat = new THREE.MeshStandardMaterial({ color: 0x04070c, roughness: 0.9 });
  const tipGeo = new THREE.CylinderGeometry(0.08, 0.08, 0.08, 10);
  const tipMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    metalness: 0.85,
    roughness: 0.24,
  });

  const pinCount = Math.max(1, allBoardPins.length);
  const wellInst = new THREE.InstancedMesh(socketWellGeo, socketWellMat, pinCount);
  const pinTipInst = new THREE.InstancedMesh(tipGeo, tipMat, pinCount);
  const pinRefs: string[] = [];
  const dummy = new THREE.Object3D();
  const baseGold = new THREE.Color(0xd4a338);

  allBoardPins.forEach((bp, i) => {
    const lx = toSceneX(bp.x) - cx;
    const lz = toSceneZ(bp.y) - cz;
    dummy.position.set(lx, pcbTopY + 0.545, lz);
    dummy.updateMatrix();
    wellInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(lx, pcbTopY + 0.555, lz);
    dummy.updateMatrix();
    pinTipInst.setMatrixAt(i, dummy.matrix);
    pinTipInst.setColorAt(i, baseGold);
    pinRefs.push(bp.ref);
  });
  wellInst.instanceMatrix.needsUpdate = true;
  wellInst.computeBoundingSphere();
  pinTipInst.instanceMatrix.needsUpdate = true;
  if (pinTipInst.instanceColor) pinTipInst.instanceColor.needsUpdate = true;
  pinTipInst.computeBoundingSphere();
  group.add(wellInst, pinTipInst);

  return { group, builtinLedMat, builtinLedLight, pinRefs, pinTipInst };
}

const _tipShortColor = new THREE.Color(0xef4444);
const _tipActiveColor = new THREE.Color(0xfacc15);
const _tipConnColor = new THREE.Color(0x2dd4bf);
const _tipIdleColor = new THREE.Color(0xd4a338);

export function updateMcuBoard3D(
  handle: Board3DHandle,
  board: BoardDefinition,
  pinStates: Record<string, BoardPinElectricalState>,
  netlist: NetlistResult
): void {
  const st = pinStates[board.ledBuiltin];
  const litLevel = st ? (st.pwmDuty > 0 && st.pwmDuty < 1 ? st.pwmDuty : st.digitalOut > 0 ? 1 : 0) : 0;
  handle.builtinLedMat.color.setHex(litLevel > 0.05 ? 0xfbbf24 : 0x78350f);
  handle.builtinLedMat.emissiveIntensity = litLevel * 2.2;
  if (handle.builtinLedLight) {
    handle.builtinLedLight.intensity = litLevel * 1.4;
  }

  for (let i = 0; i < handle.pinRefs.length; i++) {
    const info = netlist.getRefInfo(handle.pinRefs[i]);
    if (info.shortCircuit) {
      handle.pinTipInst.setColorAt(i, _tipShortColor);
    } else if (info.voltage !== null && info.voltage > 1.5) {
      handle.pinTipInst.setColorAt(i, _tipActiveColor);
    } else if (info.connected) {
      handle.pinTipInst.setColorAt(i, _tipConnColor);
    } else {
      handle.pinTipInst.setColorAt(i, _tipIdleColor);
    }
  }
  if (handle.pinTipInst.instanceColor) {
    handle.pinTipInst.instanceColor.needsUpdate = true;
  }
}

const BB_3D_SHELL_COLORS: Record<BreadboardColor, { side: number; trough: number }> = {
  WHITE: { side: 0xe6e4dc, trough: 0xc9c6ba },
  BLACK: { side: 0x1a1f28, trough: 0x0d1118 },
  BLUE: { side: 0x1b3c73, trough: 0x11264a },
  GREEN: { side: 0x175237, trough: 0x0d3322 },
};

export function buildBreadboard3D(
  maxAniso: number,
  lowQuality = false,
  breadboardColor: BreadboardColor = 'WHITE'
): THREE.Group {
  const group = new THREE.Group();
  const bw = BB_WIDTH * SCALE_3D;
  const bd = BB_HEIGHT * SCALE_3D;
  const bh = 0.70;
  const cx = toSceneX(BB_ORIGIN_X + BB_WIDTH / 2);
  const cz = toSceneZ(BB_ORIGIN_Y + BB_HEIGHT / 2);
  group.position.set(cx, 0, cz);
  const shellHex = BB_3D_SHELL_COLORS[breadboardColor] ?? BB_3D_SHELL_COLORS.WHITE;

  // Soft contact shadow underneath aluminum backing plate
  addContactShadowPlane(group, bw + 1.5, bd + 1.5, 0.003, 0.65);

  const roughMap = createPlasticRoughnessTexture(maxAniso);
  const plasticNormal = createPlasticNormalTexture(maxAniso);
  const topBankTex = createBreadboardBankTexture('top', maxAniso, breadboardColor);
  const botBankTex = createBreadboardBankTexture('bot', maxAniso, breadboardColor);
  const topBankNorm = createBreadboardBankNormalTexture('top', maxAniso);
  const botBankNorm = createBreadboardBankNormalTexture('bot', maxAniso);
  const brushedNormal = createBrushedMetalNormalTexture(maxAniso);

  const sideMat = new THREE.MeshStandardMaterial({
    color: shellHex.side,
    roughness: 0.46,
    roughnessMap: roughMap,
    normalMap: plasticNormal,
    normalScale: new THREE.Vector2(0.75, 0.75),
    metalness: 0.02,
  });

  // Lower solid core (floor of center DIP ravine at y = 0.56)
  const core = new THREE.Mesh(new RoundedBoxGeometry(bw, 0.56, bd, 2, 0.04), sideMat);
  core.position.y = 0.28;
  core.castShadow = true;
  core.receiveShadow = true;
  group.add(core);

  // Subtle recessed trough floor along the physical center DIP channel
  const troughFloor = new THREE.Mesh(
    new THREE.PlaneGeometry(bw - 0.16, bd * 0.062),
    new THREE.MeshStandardMaterial({ color: shellHex.trough, roughness: 0.6, metalness: 0.02 })
  );
  troughFloor.rotation.x = -Math.PI / 2;
  troughFloor.position.set(0, 0.562, 0);
  troughFloor.receiveShadow = true;
  group.add(troughFloor);

  // Sculpted Upper & Lower ABS Banks leaving a REAL physically open center DIP trough!
  const bankTopD = bd * 0.47;
  const bankBotD = bd * 0.47;
  const topBank = new THREE.Mesh(
    new RoundedBoxGeometry(bw, 0.16, bankTopD, 2, 0.03),
    sideMat
  );
  topBank.position.set(0, 0.62, -bd / 2 + bankTopD / 2);
  topBank.castShadow = true;
  topBank.receiveShadow = true;

  const botBank = new THREE.Mesh(
    new RoundedBoxGeometry(bw, 0.16, bankBotD, 2, 0.03),
    sideMat
  );
  botBank.position.set(0, 0.62, bd / 2 - bankBotD / 2);
  botBank.castShadow = true;
  botBank.receiveShadow = true;
  group.add(topBank, botBank);

  // Two split top graphic plates (keeping center DIP channel uncovered!)
  const topBankMat = new THREE.MeshStandardMaterial({
    map: topBankTex,
    normalMap: topBankNorm,
    normalScale: new THREE.Vector2(1.25, 1.25),
    roughness: 0.42,
    roughnessMap: roughMap,
    metalness: 0.02,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const topBankPlate = new THREE.Mesh(
    new THREE.PlaneGeometry(bw - 0.08, bankTopD - 0.04),
    topBankMat
  );
  topBankPlate.rotation.x = -Math.PI / 2;
  topBankPlate.position.set(0, bh + 0.002, -bd / 2 + bankTopD / 2);
  topBankPlate.receiveShadow = true;

  const botBankMat = new THREE.MeshStandardMaterial({
    map: botBankTex,
    normalMap: botBankNorm,
    normalScale: new THREE.Vector2(1.25, 1.25),
    roughness: 0.42,
    roughnessMap: roughMap,
    metalness: 0.02,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const botBankPlate = new THREE.Mesh(
    new THREE.PlaneGeometry(bw - 0.08, bankBotD - 0.04),
    botBankMat
  );
  botBankPlate.rotation.x = -Math.PI / 2;
  botBankPlate.position.set(0, bh + 0.002, bd / 2 - bankBotD / 2);
  botBankPlate.receiveShadow = true;
  group.add(topBankPlate, botBankPlate);

  // Dovetail Interlocking Tabs along Breadboard Edges
  const tabGeo = new RoundedBoxGeometry(0.32, 0.28, 0.42, 2, 0.02);
  for (const tx of [-bw * 0.34, 0, bw * 0.34]) {
    const tab = new THREE.Mesh(tabGeo, sideMat);
    tab.position.set(tx, 0.24, bd / 2 + 0.12);
    tab.castShadow = true;
    group.add(tab);
  }

  // Brushed Aluminum Adhesive Backing Plate Rim
  const basePlate = new THREE.Mesh(
    new RoundedBoxGeometry(bw + 0.16, 0.06, bd + 0.16, 2, 0.02),
    lowQuality
      ? new THREE.MeshStandardMaterial({
          color: 0xa3b1c2,
          metalness: 0.78,
          roughness: 0.32,
          normalMap: brushedNormal,
          normalScale: new THREE.Vector2(0.75, 0.75),
        })
      : new THREE.MeshPhysicalMaterial({
          color: 0xa3b1c2,
          metalness: 0.78,
          roughness: 0.32,
          anisotropy: 0.65,
          normalMap: brushedNormal,
          normalScale: new THREE.Vector2(0.75, 0.75),
        })
  );
  basePlate.position.y = 0.03;
  basePlate.receiveShadow = true;
  group.add(basePlate);

  // 420 Instanced Recessed Socket Cavities + 420 Inner Phosphor-Bronze Contact Clips
  const rowOffsets = [14, 30, 54, 70, 86, 102, 118, 146, 162, 178, 194, 210, 234, 250];
  const totalHoles = BB_COLS * rowOffsets.length;

  const holeGeo = new THREE.BoxGeometry(0.24, 0.024, 0.24);
  const holeMat = new THREE.MeshStandardMaterial({
    color: 0x05080f,
    roughness: 0.92,
    metalness: 0.04,
  });
  const holeInst = new THREE.InstancedMesh(holeGeo, holeMat, totalHoles);

  const clipGeo = new THREE.BoxGeometry(0.10, 0.014, 0.15);
  const clipMat = new THREE.MeshStandardMaterial({
    color: 0xdba974,
    metalness: 0.92,
    roughness: 0.22,
  });
  const clipInst = new THREE.InstancedMesh(clipGeo, clipMat, totalHoles);

  const dummy = new THREE.Object3D();
  let idx = 0;
  for (let c = 1; c <= BB_COLS; c++) {
    const wx = BB_ORIGIN_X + 16 + (c - 1) * BB_PITCH;
    const lx = toSceneX(wx) - cx;
    for (const dy of rowOffsets) {
      const wy = BB_ORIGIN_Y + dy;
      const lz = toSceneZ(wy) - cz;

      dummy.position.set(lx, bh - 0.004, lz);
      dummy.updateMatrix();
      holeInst.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(lx, bh + 0.001, lz);
      dummy.updateMatrix();
      clipInst.setMatrixAt(idx, dummy.matrix);
      idx++;
    }
  }
  holeInst.instanceMatrix.needsUpdate = true;
  clipInst.instanceMatrix.needsUpdate = true;
  holeInst.computeBoundingSphere();
  clipInst.computeBoundingSphere();
  group.add(holeInst, clipInst);

  return group;
}

export interface Component3DHandle {
  instanceId: string;
  defId: string;
  model: string;
  group: THREE.Group;
  selectionRing: THREE.Mesh;
  update: (comp: PlacedComponent, def: ComponentDefinition, simRunning: boolean) => void;
}

const SHARED_LEAD_MAT = new THREE.MeshStandardMaterial({
  color: 0xdce2ea,
  metalness: 0.9,
  roughness: 0.24,
});
SHARED_LEAD_MAT.userData = { shared: true };

const SHARED_CARRIER_MAT = new THREE.MeshStandardMaterial({
  color: 0x111827,
  roughness: 0.52,
  metalness: 0.06,
});
SHARED_CARRIER_MAT.userData = { shared: true };

function addComponentLeads(
  parent: THREE.Group,
  def: ComponentDefinition,
  leadTopY: number,
  radius = 0.036,
  sinkDepth = 0.06,
  options?: {
    exitScaleX?: number;
    maxExitAbsZ?: number;
    headerCarrier?: boolean;
    pcbEdgeZ?: number;
  }
): void {
  const leadMat = SHARED_LEAD_MAT;
  const exitScaleX = options?.exitScaleX ?? 0.65;
  const maxExitAbsZ = options?.maxExitAbsZ ?? 0.28;

  if (options?.headerCarrier && def.pins.length > 0) {
    const lxList = def.pins.map((p) => (p.x - def.width / 2) * SCALE_3D);
    const lzList = def.pins.map((p) => (p.y - def.height / 2) * SCALE_3D);
    const minLx = Math.min(...lxList);
    const maxLx = Math.max(...lxList);
    const avgLz = lzList.reduce((a, b) => a + b, 0) / lzList.length;
    const carrierMat = SHARED_CARRIER_MAT;
    const carrierW = Math.max(0.45, maxLx - minLx + 0.34);
    const carrier = new THREE.Mesh(
      new RoundedBoxGeometry(carrierW, 0.14, 0.24, 1, 0.02),
      carrierMat
    );
    carrier.position.set((minLx + maxLx) / 2, 0.18, avgLz);
    parent.add(carrier);

    // Optional horizontal bridge bar connecting a vertical/inset PCB to the header carrier
    if (options.pcbEdgeZ !== undefined && Math.abs(avgLz - options.pcbEdgeZ) > 0.15) {
      const bridgeDepth = Math.abs(avgLz - options.pcbEdgeZ) + 0.18;
      const bridgeZ = (avgLz + options.pcbEdgeZ) / 2;
      const bridge = new THREE.Mesh(
        new RoundedBoxGeometry(carrierW * 0.96, 0.08, bridgeDepth, 1, 0.015),
        carrierMat
      );
      bridge.position.set((minLx + maxLx) / 2, leadTopY - 0.02, bridgeZ);
      parent.add(bridge);
    }
  }

  for (const p of def.pins) {
    const lx = (p.x - def.width / 2) * SCALE_3D;
    const lz = (p.y - def.height / 2) * SCALE_3D;
    const exitX = lx * exitScaleX;
    const exitZ =
      options?.pcbEdgeZ !== undefined
        ? options.pcbEdgeZ
        : Math.sign(lz) * Math.min(Math.abs(lz) * 0.45, maxExitAbsZ);
    parent.add(
      makeBentLeadTube(lx, lz, leadTopY, exitX, exitZ, radius, leadMat, sinkDepth)
    );
  }
}

export function buildComponent3D(
  comp: PlacedComponent,
  def: ComponentDefinition,
  maxAniso: number,
  lowQuality: boolean
): Component3DHandle {
  const group = new THREE.Group();
  const cx = comp.x + def.width / 2;
  const cy = comp.y + def.height / 2;
  const baseY = getSupportSurfaceY(cx, cy);
  const pinSink = baseY > 0 ? 0.06 : 0.0;
  group.position.set(toSceneX(cx), baseY, toSceneZ(cy));
  group.rotation.y = -((comp.rotation ?? 0) * Math.PI) / 180;

  const w3 = Math.max(0.8, def.width * SCALE_3D);
  const d3 = Math.max(0.8, def.height * SCALE_3D);

  if (baseY === 0) {
    addContactShadowPlane(group, w3 + 0.9, d3 + 0.9, 0.004, 0.56);
  }

  // Subtle selection indicator ring at base
  const selGeo = new THREE.RingGeometry(
    Math.max(w3, d3) * 0.48,
    Math.max(w3, d3) * 0.56,
    24
  );
  selGeo.rotateX(-Math.PI / 2);
  const selMat = new THREE.MeshBasicMaterial({
    color: 0x2dd4bf,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
  });
  const selectionRing = new THREE.Mesh(selGeo, selMat);
  selectionRing.position.y = 0.025;
  selectionRing.visible = false;
  group.add(selectionRing);

  const plasticBump = createPlasticNormalTexture(maxAniso);
  const brushedBump = createBrushedMetalNormalTexture(maxAniso);

  const blackPlasticMat = new THREE.MeshStandardMaterial({
    color: 0x18181b,
    roughness: 0.5,
    metalness: 0.06,
    normalMap: plasticBump,
    normalScale: new THREE.Vector2(0.75, 0.75),
  });
  const silverMetalMat = lowQuality
    ? new THREE.MeshStandardMaterial({
        color: 0xdbe2ea,
        metalness: 0.92,
        roughness: 0.24,
        normalMap: brushedBump,
        normalScale: new THREE.Vector2(0.75, 0.75),
      })
    : new THREE.MeshPhysicalMaterial({
        color: 0xdbe2ea,
        metalness: 0.94,
        roughness: 0.24,
        anisotropy: 0.85,
        normalMap: brushedBump,
        normalScale: new THREE.Vector2(0.75, 0.75),
      });
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xd9a05b,
    metalness: 0.88,
    roughness: 0.24,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    metalness: 0.92,
    roughness: 0.2,
  });

  let updateFn: Component3DHandle['update'] = () => {};

  const tagInteractive = (obj: THREE.Object3D, kind: string, extra?: Record<string, string>) => {
    obj.traverse((child) => {
      child.userData.interactCompId = comp.instanceId;
      child.userData.interactKind = kind;
      if (extra) Object.assign(child.userData, extra);
    });
  };

  switch (def.model) {
    case 'led':
    case 'custom_led': {
      const hex = parseHexColor(comp.params.color ?? def.params.color, '#ef4444');
      addComponentLeads(group, def, 0.48, 0.034, pinSink, {
        exitScaleX: 0.55,
        maxExitAbsZ: 0.12,
      });

      // Lathe sculpted 5mm epoxy LED envelope (base flange + cylindrical barrel + hemispherical lens)
      const pts: THREE.Vector2[] = [
        new THREE.Vector2(0.01, 0.45),
        new THREE.Vector2(0.43, 0.45),
        new THREE.Vector2(0.43, 0.57),
        new THREE.Vector2(0.36, 0.59),
        new THREE.Vector2(0.35, 1.02),
      ];
      for (let i = 1; i <= 10; i++) {
        const a = (i / 10) * (Math.PI / 2);
        pts.push(new THREE.Vector2(Math.cos(a) * 0.35, 1.02 + Math.sin(a) * 0.35));
      }
      const ledMat = new THREE.MeshPhysicalMaterial({
        color: hex,
        emissive: new THREE.Color(hex),
        emissiveIntensity: 0,
        roughness: 0.12,
        metalness: 0.02,
        clearcoat: 1.0,
        clearcoatRoughness: 0.06,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
      });
      const epoxyLens = new THREE.Mesh(new THREE.LatheGeometry(pts, 28), ledMat);
      epoxyLens.castShadow = true;
      epoxyLens.renderOrder = 4;

      // Internal cathode reflector cup (anvil), anode post, glowing semiconductor die & gold bond wire
      const anvil = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.36, 0.07), silverMetalMat);
      anvil.position.set(0.11, 0.72, 0);
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.05, 0.1, 14), silverMetalMat);
      cup.position.set(0.11, 0.93, 0);
      const anodePost = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.32, 0.06), silverMetalMat);
      anodePost.position.set(-0.12, 0.70, 0);

      const dieMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: new THREE.Color(hex),
        emissiveIntensity: 0.1,
        roughness: 0.2,
      });
      const die = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.06, 0.07), dieMat);
      die.position.set(0.11, 0.98, 0);

      const wireCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.11, 1.0, 0),
        new THREE.Vector3(0, 1.09, 0),
        new THREE.Vector3(-0.12, 0.87, 0),
      ]);
      const bondWire = new THREE.Mesh(
        new THREE.TubeGeometry(wireCurve, 8, 0.012, 6, false),
        goldMat
      );

      const light = new THREE.PointLight(hex, 0, 5.8, 2);
      light.position.set(0, 1.38, 0);
      group.add(light, anvil, cup, anodePost, die, bondWire, epoxyLens);
      tagInteractive(group, 'select');

      updateFn = (nextComp) => {
        const nextHex = parseHexColor(nextComp.params.color ?? def.params.color, '#ef4444');
        const br = Math.max(0, Math.min(1, nextComp.runtimeState.brightness));
        ledMat.color.set(nextHex);
        ledMat.emissive.set(nextHex);
        ledMat.emissiveIntensity = br * 2.6;
        ledMat.opacity = 0.68 + br * 0.28;
        dieMat.emissive.set(nextHex);
        dieMat.emissiveIntensity = br * 4.5;
        light.color.set(nextHex);
        light.intensity = br * 2.2;
      };
      break;
    }

    case 'led_rgb': {
      addComponentLeads(group, def, 0.46, 0.03, pinSink, {
        exitScaleX: 0.42,
        maxExitAbsZ: 0.14,
      });
      const pts: THREE.Vector2[] = [
        new THREE.Vector2(0.01, 0.44),
        new THREE.Vector2(0.46, 0.44),
        new THREE.Vector2(0.46, 0.56),
        new THREE.Vector2(0.39, 0.58),
        new THREE.Vector2(0.38, 1.02),
      ];
      for (let i = 1; i <= 10; i++) {
        const a = (i / 10) * (Math.PI / 2);
        pts.push(new THREE.Vector2(Math.cos(a) * 0.38, 1.02 + Math.sin(a) * 0.38));
      }
      const rgbMat = new THREE.MeshPhysicalMaterial({
        color: 0xf8fafc,
        emissive: new THREE.Color(0x000000),
        emissiveIntensity: 0,
        roughness: 0.14,
        clearcoat: 1.0,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
      });
      const lens = new THREE.Mesh(new THREE.LatheGeometry(pts, 28), rgbMat);
      lens.castShadow = true;
      lens.renderOrder = 4;

      const emitterCore = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18, 0.12, 0.16, 12),
        silverMetalMat
      );
      emitterCore.position.y = 0.76;

      const light = new THREE.PointLight(0xffffff, 0, 6.2, 2);
      light.position.set(0, 1.38, 0);
      group.add(light, emitterCore, lens);
      tagInteractive(group, 'select');

      updateFn = (nextComp) => {
        const [r, g, b] = nextComp.runtimeState.rgb;
        const maxC = Math.max(r, g, b);
        if (maxC > 4) {
          rgbMat.emissive.setRGB(r / 255, g / 255, b / 255);
          rgbMat.color.setRGB(
            0.4 + 0.6 * (r / 255),
            0.4 + 0.6 * (g / 255),
            0.4 + 0.6 * (b / 255)
          );
          rgbMat.emissiveIntensity = 2.4;
          light.color.setRGB(r / 255, g / 255, b / 255);
          light.intensity = (maxC / 255) * 2.4;
        } else {
          rgbMat.emissive.setHex(0x000000);
          rgbMat.color.setHex(0xe2e8f0);
          rgbMat.emissiveIntensity = 0;
          light.intensity = 0;
        }
      };
      break;
    }

    case 'resistor': {
      // Smooth curved tinned copper leads entering breadboard holes cleanly
      const p0 = def.pins[0];
      const p1 = def.pins[1] || def.pins[0];
      const lx0 = (p0.x - def.width / 2) * SCALE_3D;
      const lz0 = (p0.y - def.height / 2) * SCALE_3D;
      const lx1 = (p1.x - def.width / 2) * SCALE_3D;
      const lz1 = (p1.y - def.height / 2) * SCALE_3D;
      const sinkY = baseY > 0 ? -0.05 : 0.0;
      const wireCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(lx0, sinkY, lz0),
        new THREE.Vector3(lx0, 0.25, lz0),
        new THREE.Vector3(lx0 * 0.72, 0.34, lz0 * 0.72),
        new THREE.Vector3(lx1 * 0.72, 0.34, lz1 * 0.72),
        new THREE.Vector3(lx1, 0.25, lz1),
        new THREE.Vector3(lx1, sinkY, lz1),
      ]);
      const leadMesh = new THREE.Mesh(
        new THREE.TubeGeometry(wireCurve, 26, 0.032, 8, false),
        silverMetalMat
      );
      leadMesh.castShadow = true;
      group.add(leadMesh);

      // Lathe ceramic dog-bone resistor profile (bands run horizontally across canvas Y -> along lathe V)
      const pts = [
        new THREE.Vector2(0.034, -0.78),
        new THREE.Vector2(0.245, -0.70),
        new THREE.Vector2(0.245, -0.50),
        new THREE.Vector2(0.185, -0.36),
        new THREE.Vector2(0.185, 0.36),
        new THREE.Vector2(0.245, 0.50),
        new THREE.Vector2(0.245, 0.70),
        new THREE.Vector2(0.034, 0.78),
      ];
      const latheGeo = new THREE.LatheGeometry(pts, 24);
      latheGeo.rotateZ(-Math.PI / 2);

      let lastOhms = Number(comp.params.resistanceOhm ?? def.params.resistanceOhm ?? 220);
      const resMat = new THREE.MeshPhysicalMaterial({
        map: createResistorBandTexture(lastOhms, maxAniso),
        roughness: 0.3,
        metalness: 0.04,
        clearcoat: 0.5,
        clearcoatRoughness: 0.18,
      });
      const resBody = new THREE.Mesh(latheGeo, resMat);
      resBody.position.y = 0.34;
      resBody.castShadow = true;
      group.add(resBody);
      tagInteractive(group, 'select');

      updateFn = (nextComp) => {
        const ohms = Number(nextComp.params.resistanceOhm ?? def.params.resistanceOhm ?? 220);
        if (ohms !== lastOhms) {
          lastOhms = ohms;
          resMat.map?.dispose();
          resMat.map = createResistorBandTexture(ohms, maxAniso);
          resMat.needsUpdate = true;
        }
      };
      break;
    }

    case 'capacitor': {
      addComponentLeads(group, def, 0.38, 0.032, pinSink, {
        exitScaleX: 0.62,
        maxExitAbsZ: 0.14,
      });
      const polarized = Boolean(comp.params.polarized ?? def.params.polarized);
      if (polarized) {
        const capMat = new THREE.MeshStandardMaterial({
          map: createCapacitorTexture(maxAniso),
          roughness: 0.28,
          metalness: 0.18,
        });
        const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 1.15, 28), capMat);
        cyl.position.y = 0.92;
        cyl.castShadow = true;

        // Crimp top sleeve lip + brushed aluminum vent-scored top plate
        const crimp = new THREE.Mesh(
          new THREE.TorusGeometry(0.405, 0.028, 10, 28),
          new THREE.MeshStandardMaterial({ color: 0x1e3a8a, roughness: 0.3 })
        );
        crimp.rotation.x = Math.PI / 2;
        crimp.position.y = 1.49;

        const topCap = new THREE.Mesh(new THREE.CylinderGeometry(0.39, 0.39, 0.03, 24), silverMetalMat);
        topCap.position.y = 1.50;

        // Scored aluminum explosion-vent cross grooves
        const ventMat = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.7, roughness: 0.5 });
        const v1 = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.015, 0.035), ventMat);
        v1.position.y = 1.515;
        const v2 = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.015, 0.62), ventMat);
        v2.position.y = 1.515;

        const baseRing = new THREE.Mesh(new THREE.CylinderGeometry(0.43, 0.43, 0.1, 24), blackPlasticMat);
        baseRing.position.y = 0.38;
        group.add(cyl, crimp, topCap, v1, v2, baseRing);
      } else {
        const discMat = new THREE.MeshPhysicalMaterial({
          color: 0xd97706,
          roughness: 0.22,
          clearcoat: 0.65,
          metalness: 0.04,
        });
        const disc = new THREE.Mesh(new THREE.SphereGeometry(0.38, 24, 18), discMat);
        disc.scale.set(1, 1, 0.42);
        disc.position.y = 0.68;
        disc.castShadow = true;
        group.add(disc);
      }
      tagInteractive(group, 'select');
      break;
    }

    case 'diode':
    case 'diode_zener': {
      const p0 = def.pins[0];
      const p1 = def.pins[1] || def.pins[0];
      const lx0 = (p0.x - def.width / 2) * SCALE_3D;
      const lz0 = (p0.y - def.height / 2) * SCALE_3D;
      const lx1 = (p1.x - def.width / 2) * SCALE_3D;
      const lz1 = (p1.y - def.height / 2) * SCALE_3D;
      const sinkY = baseY > 0 ? -0.05 : 0.0;
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(lx0, sinkY, lz0),
        new THREE.Vector3(lx0, 0.24, lz0),
        new THREE.Vector3(lx0 * 0.7, 0.32, lz0 * 0.7),
        new THREE.Vector3(lx1 * 0.7, 0.32, lz1 * 0.7),
        new THREE.Vector3(lx1, 0.24, lz1),
        new THREE.Vector3(lx1, sinkY, lz1),
      ]);
      const leadTube = new THREE.Mesh(
        new THREE.TubeGeometry(curve, 24, 0.032, 8, false),
        silverMetalMat
      );
      leadTube.castShadow = true;

      const isZener = def.model === 'diode_zener';
      const bodyMat = isZener
        ? new THREE.MeshPhysicalMaterial({
            color: 0xf97316,
            roughness: 0.16,
            clearcoat: 0.9,
            transparent: true,
            opacity: 0.88,
          })
        : blackPlasticMat;
      const body = new THREE.Mesh(
        new THREE.CylinderGeometry(isZener ? 0.18 : 0.22, isZener ? 0.18 : 0.22, 1.25, 24),
        bodyMat
      );
      body.rotation.z = Math.PI / 2;
      body.position.y = 0.32;
      body.castShadow = true;
      const band = new THREE.Mesh(
        new THREE.CylinderGeometry(isZener ? 0.186 : 0.226, isZener ? 0.186 : 0.226, 0.24, 24),
        isZener ? blackPlasticMat : silverMetalMat
      );
      band.rotation.z = Math.PI / 2;
      band.position.set(0.38, 0.32, 0);
      group.add(leadTube, body, band);
      tagInteractive(group, 'select');
      break;
    }

    case 'transistor':
    case 'transistor_pnp':
    case 'ds18b20': {
      addComponentLeads(group, def, 0.45, 0.028, pinSink, {
        exitScaleX: 0.45,
        maxExitAbsZ: 0.1,
      });
      const shape = new THREE.Shape();
      shape.absarc(0, 0, 0.36, 0, Math.PI, false);
      shape.closePath();
      const geo = new THREE.ExtrudeGeometry(shape, {
        depth: 0.68,
        bevelEnabled: true,
        bevelSize: 0.025,
        bevelThickness: 0.025,
      });
      geo.rotateX(-Math.PI / 2);
      const pkg = new THREE.Mesh(geo, blackPlasticMat);
      pkg.position.y = 0.44;
      pkg.castShadow = true;
      group.add(pkg);
      tagInteractive(group, 'select');
      break;
    }

    case 'mosfet':
    case 'voltage_reg_7805': {
      addComponentLeads(group, def, 0.48, 0.04, pinSink, {
        exitScaleX: 0.58,
        maxExitAbsZ: 0.1,
      });
      const body = new THREE.Mesh(
        new RoundedBoxGeometry(1.1, 0.92, 0.46, 2, 0.03),
        blackPlasticMat
      );
      body.position.set(0, 0.94, 0);
      body.castShadow = true;
      const tab = new THREE.Mesh(
        new RoundedBoxGeometry(1.1, 0.72, 0.14, 2, 0.02),
        silverMetalMat
      );
      tab.position.set(0, 1.72, -0.16);
      tab.castShadow = true;
      const hole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18, 0.18, 0.16, 18),
        blackPlasticMat
      );
      hole.rotation.x = Math.PI / 2;
      hole.position.set(0, 1.78, -0.16);
      group.add(body, tab, hole);
      tagInteractive(group, 'select');
      break;
    }

    case 'potentiometer': {
      addComponentLeads(group, def, 0.38, 0.036, pinSink, {
        exitScaleX: 0.85,
        maxExitAbsZ: 0.55,
      });
      const potTex = createPotBodyTexture(maxAniso);
      const bodyMat = new THREE.MeshStandardMaterial({
        map: potTex,
        roughness: 0.4,
        metalness: 0.1,
        normalMap: plasticBump,
        normalScale: new THREE.Vector2(0.7, 0.7),
      });
      const body = new THREE.Mesh(new RoundedBoxGeometry(1.65, 0.72, 1.65, 2, 0.05), bodyMat);
      body.position.y = 0.72;
      body.castShadow = true;

      // Brass threaded bushing + hex mounting nut
      const bushing = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.3, 18), brassMat);
      bushing.position.y = 1.2;
      const hexNut = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.14, 6), brassMat);
      hexNut.position.y = 1.15;

      const knobGroup = new THREE.Group();
      knobGroup.position.y = 1.32;
      const knobMat = new THREE.MeshStandardMaterial({
        color: 0x1e293b,
        roughness: 0.46,
        metalness: 0.16,
        normalMap: plasticBump,
        normalScale: new THREE.Vector2(0.75, 0.75),
      });
      const knobCap = new THREE.Mesh(
        new THREE.CylinderGeometry(0.46, 0.52, 0.78, 28),
        knobMat
      );
      knobCap.position.y = 0.39;
      knobCap.castShadow = true;

      // Fluted grip ribs around rotary knob
      const ribGeo = new THREE.BoxGeometry(0.05, 0.68, 0.06);
      for (let i = 0; i < 16; i++) {
        const ang = (i / 16) * Math.PI * 2;
        const rib = new THREE.Mesh(ribGeo, knobMat);
        rib.position.set(Math.cos(ang) * 0.48, 0.39, Math.sin(ang) * 0.48);
        rib.rotation.y = -ang;
        knobGroup.add(rib);
      }

      const pointer = new THREE.Mesh(
        new RoundedBoxGeometry(0.1, 0.12, 0.44, 2, 0.015),
        new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.25 })
      );
      pointer.position.set(0, 0.78, -0.2);
      knobGroup.add(knobCap, pointer);

      group.add(body, bushing, hexNut, knobGroup);
      tagInteractive(group, 'potentiometer');

      updateFn = (nextComp) => {
        const pct = Math.max(0, Math.min(100, nextComp.runtimeState.knobPct));
        const angle = THREE.MathUtils.degToRad(135 - (pct / 100) * 270);
        knobGroup.rotation.y = angle;
      };
      break;
    }

    case 'ldr': {
      addComponentLeads(group, def, 0.56, 0.032, pinSink, {
        exitScaleX: 0.55,
        maxExitAbsZ: 0.16,
      });
      const discMat = new THREE.MeshPhysicalMaterial({
        map: createLdrTexture(maxAniso),
        roughness: 0.2,
        clearcoat: 0.85,
        metalness: 0.04,
      });
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.56, 0.22, 28), discMat);
      disc.position.y = 0.65;
      disc.castShadow = true;
      group.add(disc);
      tagInteractive(group, 'select');
      break;
    }

    case 'pushbutton': {
      // Curved gull-wing Omron B3F style pins descending into breadboard
      for (const p of def.pins) {
        const lx = (p.x - def.width / 2) * SCALE_3D;
        const lz = (p.y - def.height / 2) * SCALE_3D;
        group.add(makeBentLeadTube(lx, lz, 0.28, lx * 0.76, lz * 0.76, 0.032, silverMetalMat, pinSink));
      }

      const housing = new THREE.Mesh(
        new RoundedBoxGeometry(1.56, 0.4, 1.56, 2, 0.04),
        blackPlasticMat
      );
      housing.position.y = 0.26;
      housing.castShadow = true;

      const plate = new THREE.Mesh(
        new RoundedBoxGeometry(1.60, 0.08, 1.60, 2, 0.02),
        silverMetalMat
      );
      plate.position.y = 0.48;

      const rivetGeo = new THREE.CylinderGeometry(0.09, 0.09, 0.12, 12);
      for (const [rx, rz] of [
        [-0.58, -0.58],
        [0.58, -0.58],
        [-0.58, 0.58],
        [0.58, 0.58],
      ]) {
        const r = new THREE.Mesh(rivetGeo, blackPlasticMat);
        r.position.set(rx, 0.52, rz);
        group.add(r);
      }

      const plungerMat = new THREE.MeshStandardMaterial({
        color: 0x1e293b,
        roughness: 0.36,
        normalMap: plasticBump,
        normalScale: new THREE.Vector2(0.7, 0.7),
      });
      const plunger = new THREE.Mesh(
        new THREE.CylinderGeometry(0.4, 0.44, 0.34, 28),
        plungerMat
      );
      plunger.position.y = 0.68;
      plunger.castShadow = true;

      group.add(housing, plate, plunger);
      tagInteractive(group, 'pushbutton');

      updateFn = (nextComp) => {
        const down = nextComp.runtimeState.pressed;
        plunger.position.y = down ? 0.56 : 0.68;
        plungerMat.color.setHex(down ? 0x14b8a6 : 0x1e293b);
      };
      break;
    }

    case 'toggleswitch': {
      addComponentLeads(group, def, 0.30, 0.036, pinSink, {
        exitScaleX: 0.85,
        maxExitAbsZ: 0.28,
      });
      const housing = new THREE.Mesh(
        new RoundedBoxGeometry(1.45, 0.72, 0.95, 2, 0.04),
        new THREE.MeshStandardMaterial({
          color: 0x0284c7,
          roughness: 0.4,
          metalness: 0.08,
          normalMap: plasticBump,
          normalScale: new THREE.Vector2(0.75, 0.75),
        })
      );
      housing.position.y = 0.56;
      housing.castShadow = true;

      const bushing = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.28, 18), brassMat);
      bushing.position.y = 1.02;
      const nut = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.14, 6), silverMetalMat);
      nut.position.y = 1.02;

      const batPivot = new THREE.Group();
      batPivot.position.y = 1.12;
      const batPts = [
        new THREE.Vector2(0.06, 0),
        new THREE.Vector2(0.08, 0.18),
        new THREE.Vector2(0.14, 0.72),
        new THREE.Vector2(0.11, 0.84),
        new THREE.Vector2(0.01, 0.87),
      ];
      const bat = new THREE.Mesh(new THREE.LatheGeometry(batPts, 18), silverMetalMat);
      bat.castShadow = true;
      batPivot.add(bat);

      group.add(housing, bushing, nut, batPivot);
      tagInteractive(group, 'toggleswitch');

      updateFn = (nextComp) => {
        batPivot.rotation.z = nextComp.runtimeState.toggled ? -0.45 : 0.45;
      };
      break;
    }

    case 'buzzer': {
      addComponentLeads(group, def, 0.28, 0.034, pinSink, {
        exitScaleX: 0.65,
        maxExitAbsZ: 0.35,
      });
      const pts = [
        new THREE.Vector2(0.01, 0.2),
        new THREE.Vector2(0.76, 0.2),
        new THREE.Vector2(0.76, 1.1),
        new THREE.Vector2(0.70, 1.16),
        new THREE.Vector2(0.28, 1.16),
        new THREE.Vector2(0.26, 1.04),
        new THREE.Vector2(0.01, 1.04),
      ];
      const body = new THREE.Mesh(new THREE.LatheGeometry(pts, 32), blackPlasticMat);
      body.castShadow = true;

      const cavity = new THREE.Mesh(
        new THREE.CylinderGeometry(0.25, 0.25, 0.04, 24),
        new THREE.MeshStandardMaterial({ color: 0x05070a, roughness: 0.9 })
      );
      cavity.position.y = 1.05;
      const piezo = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.03, 24), brassMat);
      piezo.position.y = 1.07;

      const ringMat = new THREE.MeshBasicMaterial({
        color: 0xf59e0b,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const soundRing = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.72, 32), ringMat);
      soundRing.rotation.x = -Math.PI / 2;
      soundRing.position.y = 1.24;

      group.add(body, cavity, piezo, soundRing);
      tagInteractive(group, 'select');

      updateFn = (nextComp) => {
        const on = nextComp.runtimeState.buzzerOn;
        ringMat.opacity = on ? 0.65 : 0;
        if (on) {
          const pulse = 1 + 0.22 * Math.sin(performance.now() * 0.025);
          soundRing.scale.setScalar(pulse);
        } else {
          soundRing.scale.setScalar(1);
        }
      };
      break;
    }

    case 'servo': {
      addComponentLeads(group, def, 0.30, 0.032, pinSink, {
        exitScaleX: 1,
        headerCarrier: true,
        pcbEdgeZ: 0.55,
      });
      const sgMat = new THREE.MeshPhysicalMaterial({
        color: 0x0284c7,
        roughness: 0.22,
        clearcoat: 0.8,
        metalness: 0.04,
        transparent: true,
        opacity: 0.84,
      });
      const body = new THREE.Mesh(new RoundedBoxGeometry(2.6, 1.35, 1.3, 2, 0.05), sgMat);
      body.position.y = 0.95;
      body.castShadow = true;

      const ears = new THREE.Mesh(new RoundedBoxGeometry(3.45, 0.18, 1.3, 2, 0.03), sgMat);
      ears.position.y = 1.32;
      ears.castShadow = true;

      // Side TowerPro SG90 label sticker
      const stickerMat = new THREE.MeshStandardMaterial({
        map: createServoLabelTexture(maxAniso),
        roughness: 0.35,
      });
      const sticker = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 0.85), stickerMat);
      sticker.position.set(0, 0.82, 0.655);

      // Translucent gearbox dome + visible internal nylon gears inside!
      const gearBox = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.58, 0.38, 24), sgMat);
      gearBox.position.set(0.65, 1.78, 0);
      const subGearBox = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.26, 18), sgMat);
      subGearBox.position.set(0.05, 1.72, 0);

      const nylonMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.35 });
      const gear1 = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.14, 16), nylonMat);
      gear1.position.set(0.65, 1.74, 0);
      const gear2 = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.14, 12), nylonMat);
      gear2.position.set(0.08, 1.72, 0);

      // 3-wire flat servo ribbon cable emerging from lower case
      const ribbonColors = [0x78350f, 0xdc2626, 0xf97316];
      ribbonColors.forEach((col, i) => {
        const strand = new THREE.Mesh(
          new THREE.CylinderGeometry(0.045, 0.045, 0.85, 8),
          new THREE.MeshStandardMaterial({ color: col, roughness: 0.4 })
        );
        strand.rotation.z = Math.PI / 2;
        strand.position.set(-1.62, 0.42, (i - 1) * 0.1);
        group.add(strand);
      });

      const hornPivot = new THREE.Group();
      hornPivot.position.set(0.65, 2.04, 0);
      const hornHub = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.16, 20), nylonMat);
      const hornArm = new THREE.Mesh(new RoundedBoxGeometry(1.55, 0.12, 0.34, 2, 0.03), nylonMat);
      hornArm.position.x = 0.62;
      hornArm.castShadow = true;
      const hornScrew = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.2, 12), silverMetalMat);
      hornPivot.add(hornHub, hornArm, hornScrew);

      group.add(body, ears, sticker, gearBox, subGearBox, gear1, gear2, hornPivot);
      tagInteractive(group, 'select');

      updateFn = (nextComp) => {
        const rad = THREE.MathUtils.degToRad(90 - nextComp.runtimeState.angleDeg);
        hornPivot.rotation.y = rad;
      };
      break;
    }

    case 'dc_motor': {
      addComponentLeads(group, def, 0.30, 0.034, pinSink, {
        exitScaleX: 1,
        headerCarrier: true,
        pcbEdgeZ: d3 * 0.38,
      });
      const pcb = new THREE.Mesh(
        new RoundedBoxGeometry(w3 * 0.92, 0.16, d3 * 0.85, 2, 0.03),
        new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.4 })
      );
      pcb.position.set(0, 0.34, 0);
      pcb.castShadow = true;

      // Multi-fin extruded aluminum heatsink (5 actual cooling fins)
      const hsBase = new THREE.Mesh(
        new THREE.BoxGeometry(1.25, 0.2, 0.92),
        new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4, metalness: 0.65 })
      );
      hsBase.position.set(-0.95, 0.52, -0.3);
      group.add(hsBase);
      for (let f = 0; f < 5; f++) {
        const fin = new THREE.Mesh(
          new THREE.BoxGeometry(0.12, 0.72, 0.92),
          new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.38, metalness: 0.7 })
        );
        fin.position.set(-1.45 + f * 0.25, 0.9, -0.3);
        fin.castShadow = true;
        group.add(fin);
      }

      // Blue L298N 2-way screw terminal block
      const blueTerm = new THREE.Mesh(
        new RoundedBoxGeometry(0.55, 0.42, 0.85, 2, 0.02),
        new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.4 })
      );
      blueTerm.position.set(-0.1, 0.6, 0.75);
      group.add(blueTerm);

      // Cylindrical Brushed Aluminum DC Motor Can + Endbell
      const motor = new THREE.Mesh(new THREE.CylinderGeometry(0.82, 0.82, 1.65, 28), silverMetalMat);
      motor.rotation.z = Math.PI / 2;
      motor.position.set(0.85, 1.15, 0);
      motor.castShadow = true;
      const endBell = new THREE.Mesh(new THREE.CylinderGeometry(0.76, 0.8, 0.22, 24), blackPlasticMat);
      endBell.rotation.z = Math.PI / 2;
      endBell.position.set(-0.02, 1.15, 0);
      const boss = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.16, 18), brassMat);
      boss.rotation.z = Math.PI / 2;
      boss.position.set(1.72, 1.15, 0);

      // Spinning Rotor Hub + 3-Blade Prop
      const shaftPivot = new THREE.Group();
      shaftPivot.position.set(1.88, 1.15, 0);
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.5, 12), brassMat);
      shaft.rotation.z = Math.PI / 2;
      shaftPivot.add(shaft);

      const bladeMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.32 });
      const hubCap = new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 12), bladeMat);
      hubCap.position.x = 0.24;
      shaftPivot.add(hubCap);
      for (let i = 0; i < 3; i++) {
        const blade = new THREE.Mesh(new RoundedBoxGeometry(0.08, 1.25, 0.26, 2, 0.02), bladeMat);
        blade.position.x = 0.2;
        blade.rotation.x = (i * Math.PI * 2) / 3;
        blade.rotation.y = 0.26; // Realistic airfoil pitch!
        blade.castShadow = true;
        shaftPivot.add(blade);
      }

      group.add(pcb, motor, endBell, boss, shaftPivot);
      tagInteractive(group, 'select');

      updateFn = (nextComp) => {
        shaftPivot.rotation.x = THREE.MathUtils.degToRad(nextComp.runtimeState.angleDeg);
      };
      break;
    }

    case 'stepper': {
      addComponentLeads(group, def, 0.30, 0.032, pinSink, {
        exitScaleX: 1,
        headerCarrier: true,
        pcbEdgeZ: 1.25,
      });
      const ulnPcb = new THREE.Mesh(
        new RoundedBoxGeometry(w3 * 0.9, 0.14, 1.45, 2, 0.03),
        new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.4 })
      );
      ulnPcb.position.set(0, 0.34, 0.6);
      ulnPcb.castShadow = true;

      // ULN2003 IC + 4 status LEDs
      const ulnIc = new THREE.Mesh(new RoundedBoxGeometry(1.1, 0.16, 0.48, 2, 0.02), blackPlasticMat);
      ulnIc.position.set(-0.3, 0.48, 0.62);
      group.add(ulnIc);
      for (let i = 0; i < 4; i++) {
        const sLed = new THREE.Mesh(
          new THREE.BoxGeometry(0.14, 0.08, 0.1),
          new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: new THREE.Color(0xef4444), emissiveIntensity: 0.4 })
        );
        sLed.position.set(0.65 + i * 0.24, 0.44, 0.42);
        group.add(sLed);
      }

      const can = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.15, 0.95, 32), silverMetalMat);
      can.position.set(0, 0.92, -0.45);
      can.castShadow = true;
      const mountTab = new THREE.Mesh(
        new RoundedBoxGeometry(3.0, 0.1, 0.56, 2, 0.02),
        silverMetalMat
      );
      mountTab.position.set(0, 1.32, -0.45);

      const cap = new THREE.Mesh(
        new RoundedBoxGeometry(0.95, 0.38, 0.95, 2, 0.04),
        new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.42 })
      );
      cap.position.set(0, 0.95, 0.65);

      const rotorPivot = new THREE.Group();
      rotorPivot.position.set(0, 1.5, -0.65);
      const brassShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.3, 14), brassMat);
      const pointer = new THREE.Mesh(
        new RoundedBoxGeometry(0.24, 0.14, 1.15, 2, 0.02),
        new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.35 })
      );
      pointer.position.z = -0.35;
      pointer.castShadow = true;
      rotorPivot.add(brassShaft, pointer);

      group.add(ulnPcb, can, mountTab, cap, rotorPivot);
      tagInteractive(group, 'select');

      updateFn = (nextComp) => {
        rotorPivot.rotation.y = THREE.MathUtils.degToRad(-nextComp.runtimeState.angleDeg);
      };
      break;
    }

    case 'relay': {
      addComponentLeads(group, def, 0.30, 0.034, pinSink, {
        exitScaleX: 1,
        headerCarrier: true,
        pcbEdgeZ: d3 * 0.36,
      });
      const pcb = new THREE.Mesh(
        new RoundedBoxGeometry(w3 * 0.92, 0.14, d3 * 0.85, 2, 0.03),
        new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.45 })
      );
      pcb.position.y = 0.34;
      pcb.castShadow = true;

      const relayTopMat = new THREE.MeshStandardMaterial({
        map: createRelayTopTexture(maxAniso),
        roughness: 0.35,
      });
      const cubeSideMat = new THREE.MeshStandardMaterial({
        color: 0x0284c7,
        roughness: 0.35,
        normalMap: plasticBump,
        normalScale: new THREE.Vector2(0.75, 0.75),
      });
      const cube = new THREE.Mesh(
        new RoundedBoxGeometry(1.65, 1.15, 1.35, 2, 0.04),
        cubeSideMat
      );
      cube.position.set(-0.3, 0.98, -0.1);
      cube.castShadow = true;
      const relaySticker = new THREE.Mesh(new THREE.PlaneGeometry(1.52, 1.22), relayTopMat);
      relaySticker.rotation.x = -Math.PI / 2;
      relaySticker.position.set(-0.3, 1.56, -0.1);

      const ledMat = new THREE.MeshStandardMaterial({
        color: 0x16a34a,
        emissive: new THREE.Color(0x22c55e),
        emissiveIntensity: 0,
      });
      const indLed = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.1, 0.14), ledMat);
      indLed.position.set(1.05, 0.46, 0.45);

      const term = new THREE.Mesh(
        new RoundedBoxGeometry(0.65, 0.65, 1.4, 2, 0.03),
        new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.4 })
      );
      term.position.set(1.25, 0.72, -0.1);
      term.castShadow = true;
      for (const sz of [-0.42, 0, 0.42]) {
        const screw = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.06, 12), brassMat);
        screw.position.set(1.25, 1.06, -0.1 + sz);
        group.add(screw);
      }

      group.add(pcb, cube, relaySticker, indLed, term);
      tagInteractive(group, 'select');

      updateFn = (nextComp) => {
        ledMat.emissiveIntensity = nextComp.runtimeState.relayClosed ? 2.2 : 0;
      };
      break;
    }

    case 'ultrasonic': {
      addComponentLeads(group, def, 0.36, 0.034, pinSink, {
        exitScaleX: 1,
        headerCarrier: true,
        pcbEdgeZ: 0.02,
      });

      const pcbFrontTex = createUltrasonicPcbTexture(false, maxAniso);
      const pcbBackTex = createUltrasonicPcbTexture(true, maxAniso);
      const bluePcbEdge = new THREE.MeshStandardMaterial({
        color: 0x1d4ed8,
        roughness: 0.38,
        metalness: 0.1,
      });
      const pcbFrontMat = new THREE.MeshStandardMaterial({
        map: pcbFrontTex,
        roughness: 0.36,
        metalness: 0.1,
      });
      const pcbBackMat = new THREE.MeshStandardMaterial({
        map: pcbBackTex,
        roughness: 0.36,
        metalness: 0.1,
      });
      const pcb = new THREE.Mesh(
        new THREE.BoxGeometry(w3 * 0.95, 1.68, 0.16),
        [bluePcbEdge, bluePcbEdge, bluePcbEdge, bluePcbEdge, pcbFrontMat, pcbBackMat]
      );
      pcb.position.set(0, 1.18, 0);
      pcb.castShadow = true;
      pcb.receiveShadow = true;
      group.add(pcb);

      // Rear 4.000MHz Crystal + 3 Black SOIC ICs
      const rearXtal = new THREE.Mesh(new THREE.CapsuleGeometry(0.14, 0.38, 6, 12), silverMetalMat);
      rearXtal.rotation.z = Math.PI / 2;
      rearXtal.position.set(0, 1.56, -0.15);
      group.add(rearXtal);

      const icGeo = new THREE.BoxGeometry(0.55, 0.36, 0.12);
      for (const [ix, iy] of [
        [-1.05, 1.12],
        [0, 1.02],
        [1.05, 1.12],
      ]) {
        const ic = new THREE.Mesh(icGeo, blackPlasticMat);
        ic.position.set(ix, iy, -0.13);
        group.add(ic);
      }

      // Solid double-walled Lathe aluminum barrels (never disappear when orbiting!)
      const barrelPts: THREE.Vector2[] = [
        new THREE.Vector2(0.01, -0.44),
        new THREE.Vector2(0.75, -0.44),
        new THREE.Vector2(0.75, 0.42),
        new THREE.Vector2(0.72, 0.45),
        new THREE.Vector2(0.66, 0.45),
        new THREE.Vector2(0.65, -0.34),
        new THREE.Vector2(0.01, -0.34),
      ];
      const barrelGeo = new THREE.LatheGeometry(barrelPts, 32);
      barrelGeo.rotateX(Math.PI / 2);

      const meshCapMat = new THREE.MeshStandardMaterial({
        map: createUltrasonicMeshTexture(maxAniso),
        roughness: 0.38,
        metalness: 0.65,
        side: THREE.DoubleSide,
      });
      const cupMat = new THREE.MeshStandardMaterial({ color: 0x090d14, roughness: 0.85 });
      const coneGeo = new THREE.CylinderGeometry(0.16, 0.46, 0.18, 20);
      coneGeo.rotateX(Math.PI / 2);
      const capGeo = new THREE.CircleGeometry(0.65, 28);

      for (const tx of [-1.25, 1.25]) {
        const barrel = new THREE.Mesh(barrelGeo, silverMetalMat);
        barrel.position.set(tx, 1.22, 0.52);
        barrel.castShadow = true;

        const innerCup = new THREE.Mesh(capGeo, cupMat);
        innerCup.position.set(tx, 1.22, 0.24);

        const piezoCone = new THREE.Mesh(coneGeo, silverMetalMat);
        piezoCone.position.set(tx, 1.22, 0.42);

        const frontMesh = new THREE.Mesh(capGeo, meshCapMat);
        frontMesh.position.set(tx, 1.22, 0.91);

        group.add(barrel, innerCup, piezoCone, frontMesh);
      }
      tagInteractive(group, 'select');
      break;
    }

    case 'dht11':
    case 'dht22': {
      addComponentLeads(group, def, 0.34, 0.032, pinSink, {
        exitScaleX: 1,
        headerCarrier: true,
        pcbEdgeZ: 0.72,
      });
      const pcb = new THREE.Mesh(
        new RoundedBoxGeometry(1.9, 0.14, 1.75, 2, 0.03),
        blackPlasticMat
      );
      pcb.position.y = 0.36;
      pcb.castShadow = true;

      const blueAbsMat = new THREE.MeshStandardMaterial({
        color: def.model === 'dht22' ? 0xf8fafc : 0x0284c7,
        roughness: 0.34,
        normalMap: plasticBump,
        normalScale: new THREE.Vector2(0.75, 0.75),
      });
      // Recessed dark sensing cavity inside sky-blue ABS louver frame (no broken multi-material arrays!)
      const innerCore = new THREE.Mesh(
        new RoundedBoxGeometry(1.24, 0.94, 1.14, 2, 0.02),
        new THREE.MeshStandardMaterial({ color: 0x071a2b, roughness: 0.85 })
      );
      innerCore.position.set(0, 0.94, -0.1);

      const frameOuter = new THREE.Mesh(
        new RoundedBoxGeometry(1.36, 0.18, 1.26, 2, 0.03),
        blueAbsMat
      );
      frameOuter.position.set(0, 0.50, -0.1);
      const frameTop = new THREE.Mesh(
        new RoundedBoxGeometry(1.36, 0.18, 1.26, 2, 0.03),
        blueAbsMat
      );
      frameTop.position.set(0, 1.38, -0.1);
      const sideL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.88, 1.24), blueAbsMat);
      sideL.position.set(-0.61, 0.94, -0.1);
      const sideR = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.88, 1.24), blueAbsMat);
      sideR.position.set(0.61, 0.94, -0.1);
      const backWall = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.88, 0.16), blueAbsMat);
      backWall.position.set(0, 0.94, -0.64);
      backWall.castShadow = true;

      group.add(pcb, innerCore, frameOuter, frameTop, sideL, sideR, backWall);

      // Physical 3D horizontal & vertical louver slats on front & top
      for (let i = -2; i <= 2; i++) {
        const hBar = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.07, 0.12), blueAbsMat);
        hBar.position.set(0, 0.94 + i * 0.17, 0.48);
        const vBar = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.86, 0.12), blueAbsMat);
        vBar.position.set(i * 0.22, 0.94, 0.48);
        group.add(hBar, vBar);
      }
      tagInteractive(group, 'select');
      break;
    }

    case 'pir': {
      addComponentLeads(group, def, 0.34, 0.032, pinSink, {
        exitScaleX: 1,
        headerCarrier: true,
        pcbEdgeZ: d3 * 0.35,
      });
      const pcb = new THREE.Mesh(
        new RoundedBoxGeometry(w3 * 0.88, 0.16, d3 * 0.82, 2, 0.03),
        new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.4 })
      );
      pcb.position.y = 0.36;
      pcb.castShadow = true;

      // Twin orange trimpots on PIR PCB
      const trimMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.4 });
      for (const tx of [-0.65, 0.65]) {
        const pot = new THREE.Mesh(new RoundedBoxGeometry(0.32, 0.22, 0.32, 2, 0.02), trimMat);
        pot.position.set(tx, 0.5, d3 * 0.28);
        group.add(pot);
      }

      // Square white ABS retaining collar + upper hemisphere faceted Fresnel dome (no underside clipping!)
      const collar = new THREE.Mesh(
        new RoundedBoxGeometry(1.94, 0.16, 1.94, 2, 0.04),
        new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.35 })
      );
      collar.position.set(0, 0.5, -0.1);
      collar.castShadow = true;

      const domeMat = new THREE.MeshPhysicalMaterial({
        color: 0xf8fafc,
        emissive: new THREE.Color(0xf59e0b),
        emissiveIntensity: 0,
        roughness: 0.24,
        clearcoat: 0.85,
        flatShading: true,
        transparent: true,
        opacity: 0.92,
      });
      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(0.88, 12, 5, 0, Math.PI * 2, 0, Math.PI / 2),
        domeMat
      );
      dome.scale.set(1, 0.82, 1);
      dome.position.set(0, 0.56, -0.1);
      dome.castShadow = true;
      group.add(pcb, collar, dome);
      tagInteractive(group, 'pir');

      updateFn = (nextComp) => {
        domeMat.emissiveIntensity = nextComp.runtimeState.motionDetected ? 1.15 : 0;
      };
      break;
    }

    case 'lcd_i2c':
    case 'lcd_parallel': {
      addComponentLeads(group, def, 0.30, 0.03, pinSink, {
        exitScaleX: 1,
        headerCarrier: true,
        pcbEdgeZ: d3 * 0.4,
      });
      const pcb = new THREE.Mesh(
        new RoundedBoxGeometry(w3 * 0.96, 0.16, d3 * 0.9, 2, 0.03),
        new THREE.MeshStandardMaterial({ color: 0x166534, roughness: 0.42 })
      );
      pcb.position.y = 0.36;
      pcb.castShadow = true;

      // Rear PCF8574 I2C backpack + blue contrast trimpot on lcd_i2c
      if (def.model === 'lcd_i2c') {
        const i2cBack = new THREE.Mesh(
          new RoundedBoxGeometry(2.15, 0.12, 1.05, 2, 0.02),
          blackPlasticMat
        );
        i2cBack.position.set(-w3 * 0.22, 0.22, d3 * 0.28);
        const trimPot = new THREE.Mesh(
          new THREE.BoxGeometry(0.32, 0.16, 0.32),
          new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.38 })
        );
        trimPot.position.set(-w3 * 0.42, 0.22, d3 * 0.28);
        group.add(i2cBack, trimPot);
      }

      // 4 gold corner mounting holes
      for (const [mx, mz] of [
        [-w3 * 0.43, -d3 * 0.39],
        [w3 * 0.43, -d3 * 0.39],
        [-w3 * 0.43, d3 * 0.39],
        [w3 * 0.43, d3 * 0.39],
      ]) {
        const ring = new THREE.Mesh(new THREE.RingGeometry(0.08, 0.15, 16), goldMat);
        ring.rotation.x = -Math.PI / 2;
        ring.position.set(mx, 0.445, mz);
        group.add(ring);
      }

      const screenW = w3 * 0.78;
      const screenD = d3 * 0.54;
      const bezelMat = new THREE.MeshStandardMaterial({
        color: 0x0f172a,
        roughness: 0.34,
        metalness: 0.35,
      });
      addDisplayBezelAndGlass(group, 0, 0.64, -0.12, screenW, screenD, 0.24, 0.42, bezelMat);

      // Matte black steel bezel crimp tabs
      const tabGeo = new THREE.BoxGeometry(0.28, 0.08, 0.14);
      for (const tx of [-screenW * 0.3, screenW * 0.3]) {
        const tabF = new THREE.Mesh(tabGeo, bezelMat);
        tabF.position.set(tx, 0.46, screenD / 2 + 0.16);
        const tabB = new THREE.Mesh(tabGeo, bezelMat);
        tabB.position.set(tx, 0.46, -screenD / 2 - 0.38);
        group.add(tabF, tabB);
      }

      const screenCanvas = document.createElement('canvas');
      screenCanvas.width = 512;
      screenCanvas.height = 176;
      const screenCtx = screenCanvas.getContext('2d')!;
      drawLcdCanvas(screenCtx, 512, 176, ['', ''], true);
      const screenTex = new THREE.CanvasTexture(screenCanvas);
      screenTex.colorSpace = THREE.SRGBColorSpace;
      screenTex.anisotropy = maxAniso;

      const screenMat = new THREE.MeshStandardMaterial({
        map: screenTex,
        emissive: new THREE.Color(0x84cc16),
        emissiveMap: screenTex,
        emissiveIntensity: 0.55,
        roughness: 0.22,
      });
      const screen = new THREE.Mesh(new THREE.PlaneGeometry(screenW, screenD), screenMat);
      screen.rotation.x = -Math.PI / 2;
      screen.position.set(0, 0.74, -0.12);

      group.add(pcb, screen);
      tagInteractive(group, 'select');

      let prevKey = '';
      updateFn = (nextComp) => {
        const customKey = nextComp.runtimeState.lcdCustomChars?.length ?? 0;
        const key = `${nextComp.runtimeState.lcdBacklight}|${nextComp.runtimeState.lcdLines[0]}|${nextComp.runtimeState.lcdLines[1]}|${customKey}`;
        if (key === prevKey) return;
        prevKey = key;
        drawLcdCanvas(
          screenCtx,
          512,
          176,
          nextComp.runtimeState.lcdLines,
          nextComp.runtimeState.lcdBacklight,
          nextComp.runtimeState.lcdCustomChars
        );
        screenTex.needsUpdate = true;
        screenMat.emissiveIntensity = nextComp.runtimeState.lcdBacklight ? 0.65 : 0.05;
      };
      break;
    }

    case 'oled_ssd1306': {
      addComponentLeads(group, def, 0.30, 0.03, pinSink, {
        exitScaleX: 1,
        headerCarrier: true,
        pcbEdgeZ: d3 * 0.38,
      });
      const pcb = new THREE.Mesh(
        new RoundedBoxGeometry(w3 * 0.9, 0.14, d3 * 0.85, 2, 0.03),
        new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.38 })
      );
      pcb.position.y = 0.34;
      pcb.castShadow = true;

      const screenW = w3 * 0.74;
      const screenD = d3 * 0.52;
      addDisplayBezelAndGlass(group, 0, 0.49, -0.15, screenW, screenD, 0.16, 0.18, blackPlasticMat);

      const canvas = document.createElement('canvas');
      canvas.width = 384;
      canvas.height = 192;
      const ctx = canvas.getContext('2d')!;
      drawOledCanvas(ctx, 384, 192, []);
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = maxAniso;

      const mat = new THREE.MeshStandardMaterial({
        map: tex,
        emissive: new THREE.Color(0xffffff),
        emissiveMap: tex,
        emissiveIntensity: 0.9,
        roughness: 0.15,
      });
      const screen = new THREE.Mesh(new THREE.PlaneGeometry(screenW, screenD), mat);
      screen.rotation.x = -Math.PI / 2;
      screen.position.set(0, 0.52, -0.15);
      group.add(pcb, screen);
      tagInteractive(group, 'select');

      let prevKey = '';
      updateFn = (nextComp) => {
        const rev = nextComp.runtimeState.oledFrame?.revision ?? 0;
        const key = `${rev}|${nextComp.runtimeState.oledLines.join('|')}`;
        if (key === prevKey) return;
        prevKey = key;
        drawOledCanvas(
          ctx,
          384,
          192,
          nextComp.runtimeState.oledLines,
          nextComp.runtimeState.oledFrame
        );
        tex.needsUpdate = true;
      };
      break;
    }

    case 'tft_ili9341': {
      addComponentLeads(group, def, 0.30, 0.03, pinSink, {
        exitScaleX: 1,
        headerCarrier: true,
        pcbEdgeZ: d3 * 0.4,
      });
      const pcb = new THREE.Mesh(
        new RoundedBoxGeometry(w3 * 0.94, 0.16, d3 * 0.9, 2, 0.03),
        new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.4 })
      );
      pcb.position.y = 0.36;
      pcb.castShadow = true;

      // MicroSD card metal cage on side edge of TFT PCB
      const sdSlot = new THREE.Mesh(
        new RoundedBoxGeometry(1.1, 0.16, 1.05, 2, 0.02),
        silverMetalMat
      );
      sdSlot.position.set(-w3 * 0.32, 0.22, 0);
      group.add(sdSlot);

      const screenW = w3 * 0.78;
      const screenD = d3 * 0.64;
      addDisplayBezelAndGlass(group, 0, 0.53, -0.12, screenW, screenD, 0.18, 0.22, blackPlasticMat);

      const canvas = document.createElement('canvas');
      canvas.width = 512;
      canvas.height = 384;
      const ctx = canvas.getContext('2d')!;
      drawTftCanvas(ctx, 512, 384, [], true);
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = maxAniso;

      const mat = new THREE.MeshStandardMaterial({
        map: tex,
        emissive: new THREE.Color(0xffffff),
        emissiveMap: tex,
        emissiveIntensity: 0.75,
        roughness: 0.18,
      });
      const screen = new THREE.Mesh(new THREE.PlaneGeometry(screenW, screenD), mat);
      screen.rotation.x = -Math.PI / 2;
      screen.position.set(0, 0.58, -0.12);
      group.add(pcb, screen);
      tagInteractive(group, 'select');

      let prevKey = '';
      updateFn = (nextComp) => {
        const rev = nextComp.runtimeState.tftFrame?.revision ?? 0;
        const key = `${nextComp.runtimeState.lcdBacklight}|${rev}|${nextComp.runtimeState.tftLines.join('|')}`;
        if (key === prevKey) return;
        prevKey = key;
        drawTftCanvas(
          ctx,
          512,
          384,
          nextComp.runtimeState.tftLines,
          nextComp.runtimeState.lcdBacklight,
          nextComp.runtimeState.tftFrame
        );
        tex.needsUpdate = true;
      };
      break;
    }

    case 'seven_seg': {
      addComponentLeads(group, def, 0.36, 0.03, pinSink, {
        exitScaleX: 0.92,
        maxExitAbsZ: d3 * 0.34,
      });
      const body = new THREE.Mesh(
        new RoundedBoxGeometry(w3 * 0.76, 0.56, d3 * 0.8, 2, 0.03),
        blackPlasticMat
      );
      body.position.y = 0.58;
      body.castShadow = true;

      const sW = w3 * 0.66;
      const sD = d3 * 0.70;
      addDisplayBezelAndGlass(group, 0, 0.86, 0, sW, sD, 0.08, 0.1, blackPlasticMat);

      const canvas = document.createElement('canvas');
      canvas.width = 256;
      canvas.height = 300;
      const ctx = canvas.getContext('2d')!;
      drawSevenSegCanvas(ctx, 256, 300, 0);
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = maxAniso;

      const mat = new THREE.MeshStandardMaterial({
        map: tex,
        emissive: new THREE.Color(0xffffff),
        emissiveMap: tex,
        emissiveIntensity: 0.95,
        roughness: 0.2,
      });
      const face = new THREE.Mesh(new THREE.PlaneGeometry(sW, sD), mat);
      face.rotation.x = -Math.PI / 2;
      face.position.y = 0.865;
      group.add(body, face);
      tagInteractive(group, 'select');

      let prevBits = -1;
      updateFn = (nextComp) => {
        if (nextComp.runtimeState.sevenSegBits === prevBits) return;
        prevBits = nextComp.runtimeState.sevenSegBits;
        drawSevenSegCanvas(ctx, 256, 300, prevBits);
        tex.needsUpdate = true;
      };
      break;
    }

    case 'keypad_4x4': {
      addComponentLeads(group, def, 0.28, 0.028, pinSink, {
        exitScaleX: 1,
        headerCarrier: true,
        pcbEdgeZ: d3 * 0.24,
      });
      const padW = w3 * 0.92;
      const padD = d3 * 0.84;
      const baseFrame = new THREE.Mesh(
        new RoundedBoxGeometry(padW, 0.16, padD, 2, 0.03),
        blackPlasticMat
      );
      baseFrame.position.set(0, 0.30, -0.18);
      baseFrame.castShadow = true;
      group.add(baseFrame);

      // 8-strand ribbon tail extending cleanly from keypad base toward header pins
      const ribbonBase = new THREE.Mesh(
        new THREE.BoxGeometry(padW * 0.55, 0.04, 0.45),
        new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45 })
      );
      ribbonBase.position.set(0, 0.26, padD / 2 - 0.02);
      group.add(ribbonBase);

      const keys = [
        ['1', '2', '3', 'A'],
        ['4', '5', '6', 'B'],
        ['7', '8', '9', 'C'],
        ['*', '0', '#', 'D'],
      ];
      const cellW = (padW - 0.32) / 4;
      const cellD = (padD - 0.32) / 4;
      const keyGeo = new RoundedBoxGeometry(cellW * 0.84, 0.14, cellD * 0.84, 2, 0.03);
      const keyItems: Array<{ ch: string; mesh: THREE.Mesh; mat: THREE.MeshStandardMaterial }> = [];

      for (let r = 0; r < 4; r++) {
        for (let c = 0; c < 4; c++) {
          const ch = keys[r][c];
          const isLetter = ['A', 'B', 'C', 'D'].includes(ch);
          const tex = createSingleKeycapTexture(ch, isLetter, false, maxAniso);
          const kMat = new THREE.MeshStandardMaterial({
            map: tex,
            roughness: 0.32,
            metalness: 0.05,
            emissive: new THREE.Color(0x14b8a6),
            emissiveIntensity: 0,
          });
          const keyMesh = new THREE.Mesh(keyGeo, kMat);
          keyMesh.position.set(
            -padW / 2 + 0.16 + (c + 0.5) * cellW,
            0.41,
            -0.18 - padD / 2 + 0.16 + (r + 0.5) * cellD
          );
          keyMesh.castShadow = true;
          group.add(keyMesh);
          keyItems.push({ ch, mesh: keyMesh, mat: kMat });
        }
      }
      tagInteractive(group, 'select');

      let lastActiveKey: string | null = null;
      updateFn = (nextComp) => {
        if (nextComp.runtimeState.activeKey !== lastActiveKey) {
          lastActiveKey = nextComp.runtimeState.activeKey;
          for (const item of keyItems) {
            const active = item.ch === lastActiveKey;
            item.mesh.position.y = active ? 0.365 : 0.41;
            item.mat.emissiveIntensity = active ? 0.65 : 0;
          }
        }
      };
      break;
    }

    case 'rfid_rc522': {
      addComponentLeads(group, def, 0.30, 0.03, pinSink, {
        exitScaleX: 1,
        headerCarrier: true,
        pcbEdgeZ: d3 * 0.3,
      });
      const pcbMat = new THREE.MeshStandardMaterial({
        map: createRfidAntennaTexture(maxAniso),
        roughness: 0.36,
      });
      const pcb = new THREE.Mesh(
        new RoundedBoxGeometry(w3 * 0.94, 0.14, d3 * 0.85, 2, 0.03),
        pcbMat
      );
      pcb.position.set(0, 0.36, -0.1);
      pcb.castShadow = true;

      // MFRC522 QFN IC + 27.12MHz silver crystal
      const mfrc = new THREE.Mesh(new RoundedBoxGeometry(0.54, 0.1, 0.54, 2, 0.02), blackPlasticMat);
      mfrc.position.set(0.75, 0.46, -0.1);
      const rfXtal = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.08, 0.18), silverMetalMat);
      rfXtal.position.set(0.75, 0.45, 0.38);

      const card = new THREE.Mesh(
        new RoundedBoxGeometry(2.8, 0.08, 1.85, 2, 0.04),
        new THREE.MeshPhysicalMaterial({ color: 0xf8fafc, roughness: 0.22, clearcoat: 0.6 })
      );
      card.position.set(-0.6, 0.92, -0.1);
      card.rotation.y = 0.16;
      card.castShadow = true;
      card.visible = false;

      group.add(pcb, mfrc, rfXtal, card);
      tagInteractive(group, 'rfid');

      updateFn = (nextComp) => {
        card.visible = nextComp.runtimeState.rfidPresent;
      };
      break;
    }

    case 'battery': {
      addComponentLeads(group, def, 0.30, 0.034, pinSink, {
        exitScaleX: 0.85,
        headerCarrier: true,
        pcbEdgeZ: 0.65,
      });
      const sideMat = new THREE.MeshStandardMaterial({
        map: createBatterySideTexture(maxAniso),
        roughness: 0.32,
        metalness: 0.18,
      });
      const topMat = new THREE.MeshStandardMaterial({
        map: createBatteryTopTexture(maxAniso),
        roughness: 0.45,
        metalness: 0.08,
      });
      const botMat = new THREE.MeshStandardMaterial({
        color: 0x27272a,
        roughness: 0.6,
        metalness: 0.2,
      });
      // Multi-material face assignment [+X, -X, +Y(top), -Y(bot), +Z(front), -Z(back)]
      const cell = new THREE.Mesh(new THREE.BoxGeometry(2.65, 1.15, 1.65), [
        sideMat,
        sideMat,
        topMat,
        botMat,
        sideMat,
        sideMat,
      ]);
      cell.position.y = 0.86;
      cell.castShadow = true;

      // Positive Hex Snap Terminal + Negative Flared Circular Snap Cup on Top Face
      const posStud = new THREE.Mesh(
        new THREE.CylinderGeometry(0.22, 0.22, 0.22, 6),
        silverMetalMat
      );
      posStud.position.set(-0.66, 1.54, 0);
      const negCup = new THREE.Mesh(
        new THREE.CylinderGeometry(0.26, 0.2, 0.2, 18),
        silverMetalMat
      );
      negCup.position.set(0.66, 1.53, 0);

      group.add(cell, posStud, negCup);
      tagInteractive(group, 'select');
      break;
    }

    case 'battery_lipo': {
      const p0 = def.pins[0];
      const p1 = def.pins[1] || def.pins[0];
      const lx0 = (p0.x - def.width / 2) * SCALE_3D;
      const lz0 = (p0.y - def.height / 2) * SCALE_3D;
      const lx1 = (p1.x - def.width / 2) * SCALE_3D;
      const lz1 = (p1.y - def.height / 2) * SCALE_3D;
      const sinkY = baseY > 0 ? -0.05 : 0.0;

      // Red (+) and Black (-) JST insulated wire leads
      const redWire = new THREE.Mesh(
        new THREE.TubeGeometry(
          new THREE.CatmullRomCurve3([
            new THREE.Vector3(lx0, sinkY, lz0),
            new THREE.Vector3(lx0, 0.34, lz0),
            new THREE.Vector3(-0.36, 0.52, d3 * 0.35),
          ]),
          16,
          0.036,
          8,
          false
        ),
        new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.42 })
      );
      const blkWire = new THREE.Mesh(
        new THREE.TubeGeometry(
          new THREE.CatmullRomCurve3([
            new THREE.Vector3(lx1, sinkY, lz1),
            new THREE.Vector3(lx1, 0.34, lz1),
            new THREE.Vector3(0.36, 0.52, d3 * 0.35),
          ]),
          16,
          0.036,
          8,
          false
        ),
        blackPlasticMat
      );
      group.add(redWire, blkWire);

      // Metallic foil Li-Po pouch body
      const pouchMat = new THREE.MeshStandardMaterial({
        color: 0xcbd5e1,
        metalness: 0.72,
        roughness: 0.28,
      });
      const labelMat = new THREE.MeshStandardMaterial({
        map: createIcPackageTexture('3.7V Li-Po', '1200mAh PCM', maxAniso),
        metalness: 0.25,
        roughness: 0.35,
      });
      const pouch = new THREE.Mesh(
        new RoundedBoxGeometry(w3 * 0.92, 0.62, d3 * 0.72, 2, 0.09),
        [pouchMat, pouchMat, labelMat, pouchMat, pouchMat, pouchMat]
      );
      pouch.position.set(0, 0.46, -0.14);
      pouch.castShadow = true;

      // Amber Kapton protection tape & PCM protection board strip
      const kaptonStrip = new THREE.Mesh(
        new RoundedBoxGeometry(w3 * 0.94, 0.44, 0.32, 1, 0.03),
        new THREE.MeshPhysicalMaterial({
          color: 0xd97706,
          roughness: 0.22,
          clearcoat: 0.85,
          transparent: true,
          opacity: 0.86,
        })
      );
      kaptonStrip.position.set(0, 0.48, d3 * 0.24);

      const jstHeader = new THREE.Mesh(
        new RoundedBoxGeometry(0.55, 0.24, 0.28, 1, 0.02),
        new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.45 })
      );
      jstHeader.position.set(0, 0.48, d3 * 0.38);

      group.add(pouch, kaptonStrip, jstHeader);
      tagInteractive(group, 'select');
      break;
    }

    case 'power_supply': {
      addComponentLeads(group, def, 0.30, 0.032, pinSink, {
        exitScaleX: 1,
        headerCarrier: true,
        pcbEdgeZ: d3 * 0.34,
      });
      const pcb = new THREE.Mesh(
        new RoundedBoxGeometry(w3 * 0.9, 0.16, d3 * 0.8, 2, 0.03),
        blackPlasticMat
      );
      pcb.position.y = 0.36;
      const jack = new THREE.Mesh(
        new RoundedBoxGeometry(1.1, 0.72, 0.8, 2, 0.03),
        blackPlasticMat
      );
      jack.position.set(-1.1, 0.76, 0);
      const cap = new THREE.Mesh(
        new THREE.CylinderGeometry(0.28, 0.28, 0.65, 18),
        blackPlasticMat
      );
      cap.position.set(0.3, 0.74, -0.35);
      const pwrLed = new THREE.Mesh(
        new THREE.BoxGeometry(0.2, 0.12, 0.14),
        new THREE.MeshStandardMaterial({
          color: 0x22c55e,
          emissive: new THREE.Color(0x22c55e),
          emissiveIntensity: 1.5,
        })
      );
      pwrLed.position.set(1.1, 0.5, 0.35);
      group.add(pcb, jack, cap, pwrLed);
      tagInteractive(group, 'select');
      break;
    }

    case 'mic_sound': {
      addComponentLeads(group, def, 0.32, 0.032, pinSink, {
        exitScaleX: 1,
        headerCarrier: true,
        pcbEdgeZ: d3 * 0.34,
      });
      const pcb = new THREE.Mesh(
        new RoundedBoxGeometry(w3 * 0.92, 0.2, d3 * 0.78, 2, 0.03),
        new THREE.MeshStandardMaterial({
          color: 0xb91c1c,
          roughness: 0.42,
          metalness: 0.08,
          normalMap: plasticBump,
          normalScale: new THREE.Vector2(0.75, 0.75),
        })
      );
      pcb.position.y = 0.36;
      pcb.castShadow = true;

      const capsule = new THREE.Mesh(
        new THREE.CylinderGeometry(0.54, 0.54, 0.62, 24),
        new THREE.MeshStandardMaterial({
          color: 0xcbd5e1,
          roughness: 0.24,
          metalness: 0.85,
        })
      );
      capsule.position.set(-w3 * 0.24, 0.74, -0.15);
      capsule.castShadow = true;

      const grille = new THREE.Mesh(
        new THREE.CylinderGeometry(0.4, 0.4, 0.04, 20),
        blackPlasticMat
      );
      grille.position.set(-w3 * 0.24, 1.05, -0.15);

      const trimPot = new THREE.Mesh(
        new RoundedBoxGeometry(0.68, 0.42, 0.68, 2, 0.02),
        new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.38 })
      );
      trimPot.position.set(0.28, 0.66, -0.22);

      const trimScrew = new THREE.Mesh(
        new THREE.CylinderGeometry(0.16, 0.16, 0.06, 16),
        goldMat
      );
      trimScrew.position.set(0.28, 0.88, -0.22);

      const icChip = new THREE.Mesh(
        new RoundedBoxGeometry(0.52, 0.16, 0.38, 2, 0.02),
        blackPlasticMat
      );
      icChip.position.set(0.28, 0.54, 0.42);

      const pwrLedMat = new THREE.MeshStandardMaterial({
        color: 0x22c55e,
        emissive: new THREE.Color(0x22c55e),
        emissiveIntensity: 1.1,
      });
      const pwrLed = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.12, 0.14), pwrLedMat);
      pwrLed.position.set(w3 * 0.34, 0.5, -0.35);

      const doLedMat = new THREE.MeshStandardMaterial({
        color: 0x10b981,
        emissive: new THREE.Color(0x10b981),
        emissiveIntensity: 0.1,
      });
      const doLed = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.12, 0.16), doLedMat);
      doLed.position.set(w3 * 0.34, 0.5, 0.1);

      group.add(pcb, capsule, grille, trimPot, trimScrew, icChip, pwrLed, doLed);
      tagInteractive(group, 'mic_sound');
      updateFn = (nextComp) => {
        const lvl = nextComp.runtimeState.soundLevelPct ?? 25;
        const thr = nextComp.runtimeState.soundThresholdPct ?? 55;
        doLedMat.emissiveIntensity = lvl >= thr ? 2.1 : 0.12;
      };
      break;
    }

    case 'neopixel':
    case 'neopixel_strip': {
      addComponentLeads(group, def, 0.32, 0.032, pinSink, {
        exitScaleX: 1,
        headerCarrier: true,
        pcbEdgeZ: d3 * 0.34,
      });
      const pcb = new THREE.Mesh(
        new RoundedBoxGeometry(w3 * 0.92, 0.16, d3 * 0.74, 2, 0.025),
        blackPlasticMat
      );
      pcb.position.y = 0.34;
      pcb.castShadow = true;
      group.add(pcb);

      const count = def.model === 'neopixel_strip' ? 8 : 1;
      const lensMats: THREE.MeshStandardMaterial[] = [];
      const ledLights: THREE.PointLight[] = [];
      for (let i = 0; i < count; i++) {
        const px = count === 1 ? 0 : -w3 * 0.39 + i * ((w3 * 0.78) / 7);
        const housing = new THREE.Mesh(
          new RoundedBoxGeometry(0.46, 0.14, 0.46, 1, 0.02),
          new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.28 })
        );
        housing.position.set(px, 0.47, -0.04);
        const emitterMat = new THREE.MeshStandardMaterial({
          color: 0xcbd5e1,
          emissive: new THREE.Color(0x000000),
          emissiveIntensity: 0,
          roughness: 0.18,
        });
        const emitter = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.04, 16), emitterMat);
        emitter.position.set(px, 0.545, -0.04);
        group.add(housing, emitter);
        lensMats.push(emitterMat);
        if (count === 1 || i === 3) {
          const light = new THREE.PointLight(0xffffff, 0, 4.5, 2);
          light.position.set(px, 0.9, -0.04);
          group.add(light);
          ledLights.push(light);
        }
      }
      tagInteractive(group, 'select');
      updateFn = (nextComp) => {
        if (count === 1) {
          const [r, g, b] = nextComp.runtimeState.rgb;
          const lit = r > 4 || g > 4 || b > 4;
          const m = lensMats[0];
          if (lit) {
            m.color.setRGB(r / 255, g / 255, b / 255);
            m.emissive.setRGB(r / 255, g / 255, b / 255);
            m.emissiveIntensity = 2.4;
            if (ledLights[0]) {
              ledLights[0].color.setRGB(r / 255, g / 255, b / 255);
              ledLights[0].intensity = 1.6;
            }
          } else {
            m.color.setHex(0xcbd5e1);
            m.emissive.setHex(0x000000);
            m.emissiveIntensity = 0;
            if (ledLights[0]) ledLights[0].intensity = 0;
          }
        } else {
          const pixels = nextComp.runtimeState.stripRgbs ?? [];
          let avgR = 0;
          let avgG = 0;
          let avgB = 0;
          let activeCnt = 0;
          for (let i = 0; i < 8; i++) {
            const [r, g, b] = pixels[i] ?? [0, 0, 0];
            const lit = r > 4 || g > 4 || b > 4;
            const m = lensMats[i];
            if (lit) {
              m.color.setRGB(r / 255, g / 255, b / 255);
              m.emissive.setRGB(r / 255, g / 255, b / 255);
              m.emissiveIntensity = 2.2;
              avgR += r;
              avgG += g;
              avgB += b;
              activeCnt++;
            } else {
              m.color.setHex(0xcbd5e1);
              m.emissive.setHex(0x000000);
              m.emissiveIntensity = 0;
            }
          }
          if (ledLights[0]) {
            if (activeCnt > 0) {
              ledLights[0].color.setRGB(avgR / (activeCnt * 255), avgG / (activeCnt * 255), avgB / (activeCnt * 255));
              ledLights[0].intensity = 1.8;
            } else {
              ledLights[0].intensity = 0;
            }
          }
        }
      };
      break;
    }

    case 'led_matrix_8x8': {
      addComponentLeads(group, def, 0.34, 0.032, pinSink, {
        exitScaleX: 1,
        headerCarrier: true,
        pcbEdgeZ: d3 * 0.38,
      });
      const pcb = new THREE.Mesh(
        new RoundedBoxGeometry(w3 * 0.92, 0.16, d3 * 0.84, 2, 0.03),
        new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.38 })
      );
      pcb.position.y = 0.36;
      pcb.castShadow = true;

      const matrixCanvas = document.createElement('canvas');
      matrixCanvas.width = 256;
      matrixCanvas.height = 256;
      const matrixCtx = matrixCanvas.getContext('2d')!;
      const matrixTex = new THREE.CanvasTexture(matrixCanvas);
      matrixTex.colorSpace = THREE.SRGBColorSpace;
      const drawMatrix = (rows: number[]) => {
        matrixCtx.fillStyle = '#090d16';
        matrixCtx.fillRect(0, 0, 256, 256);
        const step = 256 / 8;
        for (let r = 0; r < 8; r++) {
          const mask = rows[r] ?? 0;
          for (let c = 0; c < 8; c++) {
            const on = (mask & (1 << (7 - c))) !== 0;
            matrixCtx.fillStyle = on ? '#ff2d2d' : '#2b3342';
            matrixCtx.beginPath();
            matrixCtx.arc(c * step + step / 2, r * step + step / 2, 11, 0, Math.PI * 2);
            matrixCtx.fill();
          }
        }
        matrixTex.needsUpdate = true;
      };
      drawMatrix(comp.runtimeState.matrixRows ?? [0, 0, 0, 0, 0, 0, 0, 0]);

      const moduleBox = new THREE.Mesh(
        new RoundedBoxGeometry(w3 * 0.82, 0.42, d3 * 0.72, 2, 0.03),
        blackPlasticMat
      );
      moduleBox.position.set(0, 0.64, -0.06);
      moduleBox.castShadow = true;
      const screen = new THREE.Mesh(
        new THREE.PlaneGeometry(w3 * 0.78, d3 * 0.68),
        new THREE.MeshBasicMaterial({ map: matrixTex })
      );
      screen.rotation.x = -Math.PI / 2;
      screen.position.set(0, 0.855, -0.06);
      group.add(pcb, moduleBox, screen);
      tagInteractive(group, 'select');

      let lastSig = '';
      updateFn = (nextComp) => {
        const rows = nextComp.runtimeState.matrixRows ?? [0, 0, 0, 0, 0, 0, 0, 0];
        const sig = rows.join(',');
        if (sig !== lastSig) {
          lastSig = sig;
          drawMatrix(rows);
        }
      };
      break;
    }

    case 'tm1637_4digit': {
      addComponentLeads(group, def, 0.34, 0.032, pinSink, {
        exitScaleX: 1,
        headerCarrier: true,
        pcbEdgeZ: d3 * 0.36,
      });
      const pcb = new THREE.Mesh(
        new RoundedBoxGeometry(w3 * 0.94, 0.16, d3 * 0.78, 2, 0.03),
        new THREE.MeshStandardMaterial({ color: 0x0369a1, roughness: 0.38 })
      );
      pcb.position.y = 0.36;
      pcb.castShadow = true;
      const housing = new THREE.Mesh(
        new RoundedBoxGeometry(w3 * 0.84, 0.46, d3 * 0.62, 2, 0.03),
        blackPlasticMat
      );
      housing.position.set(0, 0.65, -0.06);
      housing.castShadow = true;

      const tmCanvas = document.createElement('canvas');
      tmCanvas.width = 512;
      tmCanvas.height = 192;
      const tmCtx = tmCanvas.getContext('2d')!;
      const tmTex = new THREE.CanvasTexture(tmCanvas);
      tmTex.colorSpace = THREE.SRGBColorSpace;
      const drawTm = (digits: number[]) => {
        tmCtx.fillStyle = '#0b1019';
        tmCtx.fillRect(0, 0, 512, 192);
        const segIds = [0, 1, 2, 3, 4, 5, 6];
        for (let d = 0; d < 4; d++) {
          const bits = digits[d] ?? 0;
          const dx = 32 + d * 116 + (d >= 2 ? 18 : 0);
          const wSeg = 78;
          const top = 26;
          const mid = 96;
          const bot = 166;
          tmCtx.lineWidth = 14;
          tmCtx.lineCap = 'round';
          const lines: Array<[number, number, number, number]> = [
            [dx + 8, top, dx + wSeg - 8, top],
            [dx + wSeg, top + 8, dx + wSeg, mid - 8],
            [dx + wSeg, mid + 8, dx + wSeg, bot - 8],
            [dx + 8, bot, dx + wSeg - 8, bot],
            [dx, mid + 8, dx, bot - 8],
            [dx, top + 8, dx, mid - 8],
            [dx + 8, mid, dx + wSeg - 8, mid],
          ];
          for (const b of segIds) {
            tmCtx.strokeStyle = (bits & (1 << b)) !== 0 ? '#ef4444' : '#252d3b';
            tmCtx.beginPath();
            tmCtx.moveTo(lines[b][0], lines[b][1]);
            tmCtx.lineTo(lines[b][2], lines[b][3]);
            tmCtx.stroke();
          }
        }
        const colon = ((digits[1] ?? 0) & 0x80) !== 0;
        tmCtx.fillStyle = colon ? '#ef4444' : '#252d3b';
        tmCtx.beginPath();
        tmCtx.arc(256, 68, 9, 0, Math.PI * 2);
        tmCtx.arc(256, 124, 9, 0, Math.PI * 2);
        tmCtx.fill();
        tmTex.needsUpdate = true;
      };
      drawTm(comp.runtimeState.tm1637Digits ?? [0, 0, 0, 0]);

      const face = new THREE.Mesh(
        new THREE.PlaneGeometry(w3 * 0.80, d3 * 0.56),
        new THREE.MeshBasicMaterial({ map: tmTex })
      );
      face.rotation.x = -Math.PI / 2;
      face.position.set(0, 0.885, -0.06);
      group.add(pcb, housing, face);
      tagInteractive(group, 'select');

      let lastTmSig = '';
      updateFn = (nextComp) => {
        const digs = nextComp.runtimeState.tm1637Digits ?? [0, 0, 0, 0];
        const sig = digs.join(',');
        if (sig !== lastTmSig) {
          lastTmSig = sig;
          drawTm(digs);
        }
      };
      break;
    }

    case 'laser_ky008': {
      addComponentLeads(group, def, 0.34, 0.032, pinSink, {
        exitScaleX: 1,
        headerCarrier: true,
        pcbEdgeZ: d3 * 0.35,
      });
      const pcb = new THREE.Mesh(
        new RoundedBoxGeometry(w3 * 0.9, 0.14, d3 * 0.72, 2, 0.025),
        blackPlasticMat
      );
      pcb.position.y = 0.36;
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 1.4, 20), brassMat);
      barrel.rotation.z = Math.PI / 2;
      barrel.position.set(0.15, 0.65, -0.06);
      barrel.castShadow = true;
      const beamMat = new THREE.MeshBasicMaterial({ color: 0xff2020, transparent: true, opacity: 0.85 });
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 3.6, 10), beamMat);
      beam.rotation.z = Math.PI / 2;
      beam.position.set(2.65, 0.65, -0.06);
      beam.visible = Boolean(comp.runtimeState.laserOn);
      group.add(pcb, barrel, beam);
      tagInteractive(group, 'select');
      updateFn = (nextComp) => {
        beam.visible = Boolean(nextComp.runtimeState.laserOn);
      };
      break;
    }

    case 'joystick_ky023': {
      addComponentLeads(group, def, 0.34, 0.032, pinSink, {
        exitScaleX: 1,
        headerCarrier: true,
        pcbEdgeZ: d3 * 0.38,
      });
      const pcb = new THREE.Mesh(
        new RoundedBoxGeometry(w3 * 0.92, 0.16, d3 * 0.82, 2, 0.03),
        blackPlasticMat
      );
      pcb.position.y = 0.36;
      pcb.castShadow = true;
      const gimbal = new THREE.Mesh(
        new RoundedBoxGeometry(1.8, 0.72, 1.8, 2, 0.04),
        silverMetalMat
      );
      gimbal.position.set(0, 0.78, -0.1);
      gimbal.castShadow = true;

      const pivot = new THREE.Group();
      pivot.position.set(0, 1.05, -0.1);
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.65, 14), blackPlasticMat);
      shaft.position.y = 0.32;
      const thumbMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.42 });
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.76, 0.56, 0.34, 24), thumbMat);
      cap.position.y = 0.72;
      cap.castShadow = true;
      pivot.add(shaft, cap);
      group.add(pcb, gimbal, pivot);
      tagInteractive(group, 'joystick_ky023');

      updateFn = (nextComp) => {
        const jx = ((nextComp.runtimeState.joyX ?? 50) - 50) / 50;
        const jy = ((nextComp.runtimeState.joyY ?? 50) - 50) / 50;
        pivot.rotation.z = -jx * 0.38;
        pivot.rotation.x = jy * 0.38;
        pivot.position.y = nextComp.runtimeState.pressed ? 0.96 : 1.05;
        thumbMat.color.setHex(nextComp.runtimeState.pressed ? 0x0d9488 : 0x1e293b);
      };
      break;
    }

    case 'rotary_encoder': {
      addComponentLeads(group, def, 0.34, 0.032, pinSink, {
        exitScaleX: 1,
        headerCarrier: true,
        pcbEdgeZ: d3 * 0.36,
      });
      const pcb = new THREE.Mesh(
        new RoundedBoxGeometry(w3 * 0.92, 0.16, d3 * 0.76, 2, 0.03),
        blackPlasticMat
      );
      pcb.position.y = 0.36;
      const body = new THREE.Mesh(new RoundedBoxGeometry(1.5, 0.52, 1.4, 2, 0.03), silverMetalMat);
      body.position.set(0, 0.68, -0.08);
      const bushing = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.35, 18), silverMetalMat);
      bushing.position.set(0, 1.08, -0.08);
      const shaftGroup = new THREE.Group();
      shaftGroup.position.set(0, 1.25, -0.08);
      const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.58, 0.58, 22), blackPlasticMat);
      knob.position.y = 0.28;
      knob.castShadow = true;
      const pointer = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 0.45), new THREE.MeshBasicMaterial({ color: 0x2dd4bf }));
      pointer.position.set(0, 0.58, -0.2);
      shaftGroup.add(knob, pointer);
      group.add(pcb, body, bushing, shaftGroup);
      tagInteractive(group, 'rotary_encoder');

      updateFn = (nextComp) => {
        shaftGroup.rotation.y = -((nextComp.runtimeState.rotaryPos ?? 0) * Math.PI) / 10;
        shaftGroup.position.y = nextComp.runtimeState.pressed ? 1.18 : 1.25;
      };
      break;
    }

    case 'dip_switch_4': {
      addComponentLeads(group, def, 0.34, 0.03, pinSink, {
        exitScaleX: 0.9,
        maxExitAbsZ: 0.75,
      });
      const redMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.35 });
      const body = new THREE.Mesh(new RoundedBoxGeometry(w3 * 0.9, 0.52, d3 * 0.64, 2, 0.03), redMat);
      body.position.y = 0.58;
      body.castShadow = true;
      group.add(body);
      const switches: THREE.Mesh[] = [];
      const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.32 });
      for (let i = 0; i < 4; i++) {
        const sx = (-1.5 + i) * 0.72;
        const slot = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.14, 0.85), blackPlasticMat);
        slot.position.set(sx, 0.82, 0);
        const toggle = new THREE.Mesh(new RoundedBoxGeometry(0.28, 0.26, 0.36, 1, 0.02), whiteMat);
        toggle.position.set(sx, 0.92, 0.22);
        toggle.userData.dipIndex = i;
        group.add(slot, toggle);
        switches.push(toggle);
      }
      tagInteractive(group, 'dip_switch_4');
      updateFn = (nextComp) => {
        const dips = nextComp.runtimeState.dipStates ?? [false, false, false, false];
        for (let i = 0; i < 4; i++) {
          switches[i].position.z = dips[i] ? -0.22 : 0.22;
        }
      };
      break;
    }

    case 'tilt_switch': {
      addComponentLeads(group, def, 0.36, 0.03, pinSink, {
        exitScaleX: 0.55,
        maxExitAbsZ: 0.1,
      });
      const cylPivot = new THREE.Group();
      cylPivot.position.set(0, 0.48, 0);
      const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 1.05, 18), goldMat);
      cyl.position.y = 0.5;
      cyl.castShadow = true;
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 0.14, 18), blackPlasticMat);
      cap.position.y = 0.05;
      cylPivot.add(cyl, cap);
      group.add(cylPivot);
      tagInteractive(group, 'tilt_switch');
      updateFn = (nextComp) => {
        cylPivot.rotation.z = nextComp.runtimeState.toggled ? 0.85 : 0;
      };
      break;
    }

    case 'ir_obstacle':
    case 'flame_sensor': {
      const isFlame = def.model === 'flame_sensor';
      addComponentLeads(group, def, 0.34, 0.032, pinSink, {
        exitScaleX: 1,
        headerCarrier: true,
        pcbEdgeZ: d3 * 0.36,
      });
      const pcb = new THREE.Mesh(
        new RoundedBoxGeometry(w3 * 0.9, 0.16, d3 * 0.78, 2, 0.03),
        new THREE.MeshStandardMaterial({ color: isFlame ? 0xb91c1c : 0x0284c7, roughness: 0.36 })
      );
      pcb.position.y = 0.36;
      pcb.castShadow = true;
      const pot = new THREE.Mesh(new RoundedBoxGeometry(0.56, 0.48, 0.56, 1, 0.02), new THREE.MeshStandardMaterial({ color: 0x1d4ed8 }));
      pot.position.set(0.25, 0.66, -0.05);
      const statusLedMat = new THREE.MeshStandardMaterial({ color: 0x10b981, emissive: new THREE.Color(0x10b981), emissiveIntensity: 0.1 });
      const statusLed = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.1, 0.14), statusLedMat);
      statusLed.position.set(w3 * 0.3, 0.48, 0.25);

      if (isFlame) {
        const photodiode = new THREE.Mesh(new THREE.SphereGeometry(0.24, 14, 12), blackPlasticMat);
        photodiode.position.set(-w3 * 0.35, 0.62, -0.35);
        group.add(photodiode);
      } else {
        const irTx = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.52, 12), new THREE.MeshStandardMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.75 }));
        irTx.rotation.x = Math.PI / 2;
        irTx.position.set(-0.32, 0.6, -d3 * 0.44);
        const irRx = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.52, 12), blackPlasticMat);
        irRx.rotation.x = Math.PI / 2;
        irRx.position.set(0.18, 0.6, -d3 * 0.44);
        group.add(irTx, irRx);
      }
      group.add(pcb, pot, statusLed);
      tagInteractive(group, def.model);
      updateFn = (nextComp) => {
        const on = isFlame ? nextComp.runtimeState.flameDetected : nextComp.runtimeState.obstacleDetected;
        statusLedMat.emissiveIntensity = on ? 2.2 : 0.1;
      };
      break;
    }

    case 'gas_mq2': {
      addComponentLeads(group, def, 0.34, 0.032, pinSink, {
        exitScaleX: 1,
        headerCarrier: true,
        pcbEdgeZ: d3 * 0.36,
      });
      const pcb = new THREE.Mesh(
        new RoundedBoxGeometry(w3 * 0.9, 0.16, d3 * 0.78, 2, 0.03),
        new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.36 })
      );
      pcb.position.y = 0.36;
      const baseRing = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.68, 0.28, 24), blackPlasticMat);
      baseRing.position.set(0, 0.56, -0.1);
      const meshDome = new THREE.Mesh(
        new THREE.CylinderGeometry(0.56, 0.62, 0.75, 24),
        new THREE.MeshStandardMaterial({
          color: 0xdbe2ea,
          metalness: 0.85,
          roughness: 0.35,
          map: createUltrasonicMeshTexture(maxAniso),
        })
      );
      meshDome.position.set(0, 1.06, -0.1);
      meshDome.castShadow = true;
      const heaterMat = new THREE.MeshStandardMaterial({ color: 0xf97316, emissive: new THREE.Color(0xf97316), emissiveIntensity: 0.4 });
      const heaterCore = new THREE.Mesh(new THREE.SphereGeometry(0.26, 12, 10), heaterMat);
      heaterCore.position.set(0, 1.05, -0.1);
      group.add(pcb, baseRing, meshDome, heaterCore);
      tagInteractive(group, 'select');
      updateFn = (nextComp) => {
        const ppm = nextComp.runtimeState.gasPpm ?? 180;
        heaterMat.emissiveIntensity = ppm > 500 ? 2.0 : 0.4;
      };
      break;
    }

    case 'water_level': {
      addComponentLeads(group, def, 0.34, 0.032, pinSink, {
        exitScaleX: 1,
        headerCarrier: true,
        pcbEdgeZ: d3 * 0.38,
      });
      const pcb = new THREE.Mesh(
        new RoundedBoxGeometry(w3 * 0.9, 0.14, d3 * 0.84, 2, 0.03),
        new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.35 })
      );
      pcb.position.y = 0.36;
      pcb.castShadow = true;
      group.add(pcb);
      for (let i = -3; i <= 3; i++) {
        const trace = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.03, d3 * 0.56), goldMat);
        trace.position.set(i * 0.24, 0.44, -0.2);
        group.add(trace);
      }
      const waterMat = new THREE.MeshPhysicalMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.52,
        roughness: 0.1,
      });
      const waterFilm = new THREE.Mesh(new THREE.BoxGeometry(w3 * 0.82, 0.04, d3 * 0.54), waterMat);
      waterFilm.position.set(0, 0.455, -0.2);
      group.add(waterFilm);
      tagInteractive(group, 'select');
      updateFn = (nextComp) => {
        const pct = Math.max(0, Math.min(100, nextComp.runtimeState.waterLevelPct ?? 0));
        waterFilm.visible = pct > 2;
        waterFilm.scale.z = Math.max(0.05, pct / 100);
      };
      break;
    }

    case 'hall_sensor': {
      addComponentLeads(group, def, 0.34, 0.032, pinSink, {
        exitScaleX: 1,
        headerCarrier: true,
        pcbEdgeZ: d3 * 0.35,
      });
      const pcb = new THREE.Mesh(new RoundedBoxGeometry(w3 * 0.88, 0.14, d3 * 0.72, 2, 0.025), blackPlasticMat);
      pcb.position.y = 0.36;
      const ic = new THREE.Mesh(new RoundedBoxGeometry(0.36, 0.32, 0.22, 1, 0.02), blackPlasticMat);
      ic.position.set(0, 0.58, -0.2);
      const ledMat = new THREE.MeshStandardMaterial({ color: 0x10b981, emissive: new THREE.Color(0x10b981), emissiveIntensity: 0.1 });
      const led = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.1, 0.14), ledMat);
      led.position.set(w3 * 0.28, 0.48, 0.12);
      group.add(pcb, ic, led);
      tagInteractive(group, 'hall_sensor');
      updateFn = (nextComp) => {
        ledMat.emissiveIntensity = nextComp.runtimeState.magneticDetected ? 2.2 : 0.1;
      };
      break;
    }

    case 'bme280':
    case 'bh1750':
    case 'mpu6050': {
      addComponentLeads(group, def, 0.34, 0.032, pinSink, {
        exitScaleX: 1,
        headerCarrier: true,
        pcbEdgeZ: d3 * 0.36,
      });
      const pcbColor =
        def.model === 'bme280' ? 0x7e22ce : def.model === 'bh1750' ? 0x0369a1 : 0x1d4ed8;
      const pcb = new THREE.Mesh(
        new RoundedBoxGeometry(w3 * 0.9, 0.16, d3 * 0.74, 2, 0.03),
        new THREE.MeshStandardMaterial({ color: pcbColor, roughness: 0.36 })
      );
      pcb.position.y = 0.36;
      pcb.castShadow = true;
      group.add(pcb);

      if (def.model === 'bme280') {
        const lid = new THREE.Mesh(new RoundedBoxGeometry(0.68, 0.22, 0.68, 1, 0.02), silverMetalMat);
        lid.position.set(0, 0.54, -0.1);
        group.add(lid);
      } else if (def.model === 'bh1750') {
        const dome = new THREE.Mesh(
          new THREE.CylinderGeometry(0.55, 0.6, 0.38, 20),
          new THREE.MeshPhysicalMaterial({ color: 0xf8fafc, roughness: 0.18, transparent: true, opacity: 0.85 })
        );
        dome.position.set(0, 0.62, -0.1);
        group.add(dome);
      } else {
        const qfn = new THREE.Mesh(new RoundedBoxGeometry(0.65, 0.14, 0.65, 1, 0.015), blackPlasticMat);
        qfn.position.set(0, 0.5, -0.1);
        const led = new THREE.Mesh(
          new THREE.BoxGeometry(0.16, 0.1, 0.12),
          new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: new THREE.Color(0x22c55e), emissiveIntensity: 1.2 })
        );
        led.position.set(w3 * 0.28, 0.48, -0.2);
        group.add(qfn, led);
      }
      tagInteractive(group, 'select');
      break;
    }

    case 'touch_ttp223': {
      addComponentLeads(group, def, 0.34, 0.032, pinSink, {
        exitScaleX: 1,
        headerCarrier: true,
        pcbEdgeZ: d3 * 0.36,
      });
      const pcb = new THREE.Mesh(
        new RoundedBoxGeometry(w3 * 0.9, 0.16, d3 * 0.78, 2, 0.03),
        new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.36 })
      );
      pcb.position.y = 0.36;
      const padMat = new THREE.MeshStandardMaterial({
        color: 0xfacc15,
        emissive: new THREE.Color(0xfacc15),
        emissiveIntensity: 0.05,
        roughness: 0.25,
      });
      const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.68, 0.04, 24), padMat);
      pad.position.set(0, 0.45, -0.12);
      group.add(pcb, pad);
      tagInteractive(group, 'touch_ttp223');
      updateFn = (nextComp) => {
        padMat.emissiveIntensity = nextComp.runtimeState.pressed ? 1.5 : 0.05;
      };
      break;
    }

    case 'soil_moisture': {
      addComponentLeads(group, def, 0.34, 0.032, pinSink, {
        exitScaleX: 1,
        headerCarrier: true,
        pcbEdgeZ: d3 * 0.38,
      });
      const pcb = new THREE.Mesh(new RoundedBoxGeometry(w3 * 0.88, 0.16, d3 * 0.84, 2, 0.03), blackPlasticMat);
      pcb.position.y = 0.36;
      const p1 = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.03, d3 * 0.56), goldMat);
      p1.position.set(-0.46, 0.45, -0.18);
      const p2 = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.03, d3 * 0.56), goldMat);
      p2.position.set(0.46, 0.45, -0.18);
      group.add(pcb, p1, p2);
      tagInteractive(group, 'select');
      break;
    }

    case 'rtc_ds3231': {
      addComponentLeads(group, def, 0.34, 0.032, pinSink, {
        exitScaleX: 1,
        headerCarrier: true,
        pcbEdgeZ: d3 * 0.36,
      });
      const pcb = new THREE.Mesh(
        new RoundedBoxGeometry(w3 * 0.92, 0.16, d3 * 0.78, 2, 0.03),
        new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.36 })
      );
      pcb.position.y = 0.36;
      const holder = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 0.28, 22), blackPlasticMat);
      holder.position.set(-0.65, 0.56, -0.1);
      const coin = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.14, 22), silverMetalMat);
      coin.position.set(-0.65, 0.72, -0.1);
      const chip = new THREE.Mesh(new RoundedBoxGeometry(0.95, 0.16, 0.65, 1, 0.02), blackPlasticMat);
      chip.position.set(0.92, 0.5, -0.1);
      group.add(pcb, holder, coin, chip);
      tagInteractive(group, 'select');
      break;
    }

    case 'gps_neo6m': {
      addComponentLeads(group, def, 0.34, 0.032, pinSink, {
        exitScaleX: 1,
        headerCarrier: true,
        pcbEdgeZ: d3 * 0.38,
      });
      const pcb = new THREE.Mesh(
        new RoundedBoxGeometry(w3 * 0.92, 0.16, d3 * 0.8, 2, 0.03),
        new THREE.MeshStandardMaterial({ color: 0x0369a1, roughness: 0.36 })
      );
      pcb.position.y = 0.36;
      const patch = new THREE.Mesh(
        new RoundedBoxGeometry(1.45, 0.36, 1.45, 2, 0.03),
        new THREE.MeshStandardMaterial({ color: 0xf5e6c8, roughness: 0.25 })
      );
      patch.position.set(-0.72, 0.6, -0.1);
      patch.castShadow = true;
      const patchDot = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.04, 12), goldMat);
      patchDot.position.set(-0.72, 0.79, -0.1);
      const shield = new THREE.Mesh(new RoundedBoxGeometry(1.1, 0.22, 1.15, 2, 0.02), silverMetalMat);
      shield.position.set(0.96, 0.53, -0.1);
      group.add(pcb, patch, patchDot, shield);
      tagInteractive(group, 'select');
      break;
    }

    case 'inductor': {
      const p0 = def.pins[0];
      const p1 = def.pins[1] || def.pins[0];
      const lx0 = (p0.x - def.width / 2) * SCALE_3D;
      const lz0 = (p0.y - def.height / 2) * SCALE_3D;
      const lx1 = (p1.x - def.width / 2) * SCALE_3D;
      const lz1 = (p1.y - def.height / 2) * SCALE_3D;
      const sinkY = baseY > 0 ? -0.05 : 0.0;
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(lx0, sinkY, lz0),
        new THREE.Vector3(lx0, 0.24, lz0),
        new THREE.Vector3(lx0 * 0.7, 0.34, lz0 * 0.7),
        new THREE.Vector3(lx1 * 0.7, 0.34, lz1 * 0.7),
        new THREE.Vector3(lx1, 0.24, lz1),
        new THREE.Vector3(lx1, sinkY, lz1),
      ]);
      const leadTube = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.032, 8, false), silverMetalMat);
      const body = new THREE.Mesh(
        new THREE.CylinderGeometry(0.28, 0.28, 1.35, 20),
        new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.32 })
      );
      body.rotation.z = Math.PI / 2;
      body.position.y = 0.34;
      body.castShadow = true;
      group.add(leadTube, body);
      tagInteractive(group, 'select');
      break;
    }

    case 'ic_74hc595': {
      addComponentLeads(group, def, 0.32, 0.03, pinSink, {
        exitScaleX: 0.96,
        maxExitAbsZ: 0.9,
      });
      const pkg = new THREE.Mesh(
        new RoundedBoxGeometry(w3 * 0.92, 0.36, d3 * 0.54, 2, 0.025),
        new THREE.MeshStandardMaterial({
          color: 0x18181b,
          roughness: 0.42,
          map: createIcPackageTexture('74HC595N', '8-BIT SHIFT', maxAniso),
        })
      );
      pkg.position.y = 0.44;
      pkg.castShadow = true;
      group.add(pkg);
      tagInteractive(group, 'select');
      break;
    }

    case 'sd_card_module': {
      addComponentLeads(group, def, 0.34, 0.032, pinSink, {
        exitScaleX: 1,
        headerCarrier: true,
        pcbEdgeZ: d3 * 0.38,
      });
      const pcb = new THREE.Mesh(
        new RoundedBoxGeometry(w3 * 0.92, 0.16, d3 * 0.78, 2, 0.03),
        new THREE.MeshStandardMaterial({ color: 0x0369a1, roughness: 0.36 })
      );
      pcb.position.y = 0.36;
      const cage = new THREE.Mesh(new RoundedBoxGeometry(w3 * 0.56, 0.24, d3 * 0.56, 1, 0.02), silverMetalMat);
      cage.position.set(0, 0.56, -0.05);
      cage.castShadow = true;
      const card = new THREE.Mesh(new RoundedBoxGeometry(w3 * 0.4, 0.08, 0.85, 1, 0.015), blackPlasticMat);
      card.position.set(0, 0.54, -d3 * 0.36);
      const actMat = new THREE.MeshStandardMaterial({ color: 0x10b981, emissive: new THREE.Color(0x10b981), emissiveIntensity: 0.1 });
      const actLed = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.1, 0.14), actMat);
      actLed.position.set(-w3 * 0.36, 0.48, -0.2);
      group.add(pcb, cage, card, actLed);
      tagInteractive(group, 'select');
      updateFn = (nextComp) => {
        actMat.emissiveIntensity = nextComp.runtimeState.sdActive ? 2.2 : 0.1;
      };
      break;
    }

    case 'gsm_sim800l': {
      addComponentLeads(group, def, 0.32, 0.032, pinSink, {
        exitScaleX: 0.92,
        headerCarrier: true,
        pcbEdgeZ: d3 * 0.34,
      });
      const redPcb = new THREE.Mesh(
        new RoundedBoxGeometry(w3 * 0.92, 0.16, d3 * 0.82, 2, 0.03),
        new THREE.MeshStandardMaterial({
          color: 0xb91c1c,
          roughness: 0.36,
          metalness: 0.12,
          normalMap: plasticBump,
          normalScale: new THREE.Vector2(0.75, 0.75),
        })
      );
      redPcb.position.y = 0.38;
      redPcb.castShadow = true;

      const shieldTex = createRfShieldTexture('SIM800L', 'GSM/GPRS', maxAniso);
      const rfShield = new THREE.Mesh(
        new RoundedBoxGeometry(w3 * 0.56, 0.2, d3 * 0.52, 1, 0.02),
        [
          silverMetalMat,
          silverMetalMat,
          new THREE.MeshStandardMaterial({ map: shieldTex, metalness: 0.68, roughness: 0.26 }),
          silverMetalMat,
          silverMetalMat,
          silverMetalMat,
        ]
      );
      rfShield.position.set(-0.08, 0.54, -0.05);
      rfShield.castShadow = true;

      // Brass IPEX connector + helical copper coil spring antenna
      const ipex = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.12, 12), brassMat);
      ipex.position.set(w3 * 0.34, 0.50, -d3 * 0.28);
      const helixPts: THREE.Vector3[] = [];
      const turns = 5.5;
      const steps = lowQuality ? 26 : 44;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const ang = t * Math.PI * 2 * turns;
        helixPts.push(
          new THREE.Vector3(
            w3 * 0.34 + Math.cos(ang) * 0.15,
            0.56 + t * 0.92,
            -d3 * 0.28 + Math.sin(ang) * 0.15
          )
        );
      }
      const coilAnt = new THREE.Mesh(
        new THREE.TubeGeometry(new THREE.CatmullRomCurve3(helixPts), steps, 0.024, 6, false),
        brassMat
      );

      // Nano-SIM metal cage peeking on left edge
      const simCage = new THREE.Mesh(
        new RoundedBoxGeometry(w3 * 0.44, 0.07, d3 * 0.46, 1, 0.01),
        silverMetalMat
      );
      simCage.position.set(-0.08, 0.27, -0.06);

      const netMat = new THREE.MeshStandardMaterial({
        color: 0x22c55e,
        emissive: new THREE.Color(0x22c55e),
        emissiveIntensity: 0.2,
      });
      const netLed = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.08, 0.14), netMat);
      netLed.position.set(w3 * 0.32, 0.48, d3 * 0.14);

      group.add(redPcb, rfShield, ipex, coilAnt, simCage, netLed);
      tagInteractive(group, 'select');
      updateFn = (nextComp) => {
        const active = nextComp.runtimeState.gsmActiveTx;
        const reg = nextComp.runtimeState.gsmRegistered;
        netMat.color.setHex(active ? 0x38bdf8 : reg ? 0x22c55e : 0xf59e0b);
        netMat.emissive.setHex(active ? 0x38bdf8 : reg ? 0x22c55e : 0xf59e0b);
        netMat.emissiveIntensity = active ? 2.8 : reg ? 1.2 : 0.4;
      };
      break;
    }

    case 'lora_sx1278': {
      addComponentLeads(group, def, 0.32, 0.032, pinSink, {
        exitScaleX: 0.92,
        headerCarrier: true,
        pcbEdgeZ: d3 * 0.34,
      });
      const bluePcb = new THREE.Mesh(
        new RoundedBoxGeometry(w3 * 0.94, 0.16, d3 * 0.82, 2, 0.03),
        new THREE.MeshStandardMaterial({
          color: 0x1e3a8a,
          roughness: 0.36,
          metalness: 0.14,
          normalMap: plasticBump,
          normalScale: new THREE.Vector2(0.75, 0.75),
        })
      );
      bluePcb.position.y = 0.38;
      bluePcb.castShadow = true;

      const shieldTex = createRfShieldTexture('Ra-02', 'SX1278 LoRa', maxAniso);
      const rfShield = new THREE.Mesh(
        new RoundedBoxGeometry(w3 * 0.56, 0.2, d3 * 0.56, 1, 0.02),
        [
          silverMetalMat,
          silverMetalMat,
          new THREE.MeshStandardMaterial({ map: shieldTex, metalness: 0.7, roughness: 0.25 }),
          silverMetalMat,
          silverMetalMat,
          silverMetalMat,
        ]
      );
      rfShield.position.set(-0.08, 0.54, 0);
      rfShield.castShadow = true;

      // Gold SMA/IPEX collar + vertical dipole RF whip mast
      const smaBase = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.16, 12), goldMat);
      smaBase.position.set(w3 * 0.34, 0.50, -d3 * 0.26);
      const rfMast = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.095, 1.65, 12), blackPlasticMat);
      rfMast.position.set(w3 * 0.34, 1.38, -d3 * 0.26);
      rfMast.castShadow = true;

      const txMat = new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: new THREE.Color(0x38bdf8),
        emissiveIntensity: 0.15,
      });
      const txLed = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.08, 0.14), txMat);
      txLed.position.set(w3 * 0.32, 0.48, d3 * 0.18);

      group.add(bluePcb, rfShield, smaBase, rfMast, txLed);
      tagInteractive(group, 'select');
      updateFn = (nextComp) => {
        txMat.emissiveIntensity = nextComp.runtimeState.loraActiveTx ? 3.0 : 0.25;
      };
      break;
    }

    case 'bluetooth_hc05':
    case 'wifi_esp01':
    case 'ir_receiver':
    default: {
      addComponentLeads(group, def, 0.32, 0.032, pinSink, {
        exitScaleX: 1,
        headerCarrier: true,
        pcbEdgeZ: d3 * 0.34,
      });
      const color =
        def.model === 'wifi_esp01'
          ? 0x0f172a
          : def.model === 'bluetooth_hc05'
          ? 0x0369a1
          : 0x334155;
      const body = new THREE.Mesh(
        new RoundedBoxGeometry(w3 * 0.88, 0.24, d3 * 0.78, 2, 0.03),
        new THREE.MeshStandardMaterial({
          color,
          roughness: 0.38,
          metalness: 0.1,
          normalMap: plasticBump,
          normalScale: new THREE.Vector2(0.75, 0.75),
        })
      );
      body.position.y = 0.40;
      body.castShadow = true;

      const chip = new THREE.Mesh(
        new RoundedBoxGeometry(w3 * 0.36, 0.18, d3 * 0.36, 2, 0.02),
        blackPlasticMat
      );
      chip.position.set(0, 0.60, -0.1);
      group.add(body, chip);

      if (def.model === 'bluetooth_hc05') {
        const subBoard = new THREE.Mesh(
          new RoundedBoxGeometry(w3 * 0.68, 0.08, d3 * 0.58, 2, 0.02),
          new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.4 })
        );
        subBoard.position.set(0, 0.54, -0.08);
        const antZig = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.03, 0.12), goldMat);
        antZig.position.set(0, 0.59, -0.45);
        group.add(subBoard, antZig);
      } else if (def.model === 'wifi_esp01') {
        for (let i = 0; i < 3; i++) {
          const ant = new THREE.Mesh(new THREE.BoxGeometry(w3 * 0.52, 0.025, 0.08), goldMat);
          ant.position.set(0, 0.53, -d3 * 0.24 + i * 0.16);
          group.add(ant);
        }
      } else if (def.model === 'ir_receiver') {
        const dome = new THREE.Mesh(
          new THREE.SphereGeometry(0.24, 16, 12),
          new THREE.MeshPhysicalMaterial({ color: 0x090d16, roughness: 0.12, clearcoat: 1 })
        );
        dome.position.set(0, 0.72, -0.04);
        group.add(dome);
      }
      tagInteractive(group, 'select');
      break;
    }
  }

  // Thermal overheat / permanent burnout 3D indicator halo at component footprint
  const thermalGeo = new THREE.RingGeometry(
    Math.max(w3, d3) * 0.38,
    Math.max(w3, d3) * 0.47,
    lowQuality ? 16 : 24
  );
  thermalGeo.rotateX(-Math.PI / 2);
  const thermalMat = new THREE.MeshBasicMaterial({
    color: 0xf97316,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
  });
  const thermalRing = new THREE.Mesh(thermalGeo, thermalMat);
  thermalRing.position.y = 0.035;
  thermalRing.visible = false;
  group.add(thermalRing);

  const baseUpdateFn = updateFn;
  const wrappedUpdateFn: Component3DHandle['update'] = (nextComp, nextDef, simRunning) => {
    baseUpdateFn(nextComp, nextDef, simRunning);
    const rt = nextComp.runtimeState;
    if (rt.damaged) {
      thermalRing.visible = true;
      thermalMat.color.setHex(0xef4444);
      thermalMat.opacity = 0.92;
    } else if (rt.overheated || (rt.temperatureC ?? 25) >= 65) {
      thermalRing.visible = true;
      thermalMat.color.setHex(0xf97316);
      thermalMat.opacity = 0.78;
    } else {
      thermalRing.visible = false;
    }
  };

  return {
    instanceId: comp.instanceId,
    defId: comp.defId,
    model: def.model,
    group,
    selectionRing,
    update: wrappedUpdateFn,
  };
}

export interface Wire3DHandle {
  wireId: string;
  fromRef: string;
  curve: THREE.CatmullRomCurve3;
  pulseMesh: THREE.Mesh;
}

export function buildWires3DGroup(
  wires: WireConnection[],
  board: BoardDefinition,
  components: PlacedComponent[],
  definitions: ComponentDefinition[],
  lowQuality = false
): { group: THREE.Group; handles: Wire3DHandle[] } {
  const group = new THREE.Group();
  const handles: Wire3DHandle[] = [];

  const resolvedEnds: Array<{
    wire: WireConnection;
    v1: THREE.Vector3;
    v2: THREE.Vector3;
    wireColor: string;
  }> = [];

  for (const w of wires) {
    const p1 = resolvePinWorldPos(w.fromRef, board, components, definitions);
    const p2 = resolvePinWorldPos(w.toRef, board, components, definitions);
    if (!p1 || !p2) continue;

    const isFromBoard = w.fromRef.startsWith('board:');
    const isToBoard = w.toRef.startsWith('board:');
    const y1 = isFromBoard
      ? 0.795
      : w.fromRef.startsWith('bb:')
      ? 0.70
      : getSupportSurfaceY(p1[0], p1[1]) > 0
      ? 0.70
      : 0.24;
    const y2 = isToBoard
      ? 0.795
      : w.toRef.startsWith('bb:')
      ? 0.70
      : getSupportSurfaceY(p2[0], p2[1]) > 0
      ? 0.70
      : 0.24;

    resolvedEnds.push({
      wire: w,
      v1: new THREE.Vector3(toSceneX(p1[0]), y1, toSceneZ(p1[1])),
      v2: new THREE.Vector3(toSceneX(p2[0]), y2, toSceneZ(p2[1])),
      wireColor: parseHexColor(w.color, '#22c55e'),
    });
  }

  if (resolvedEnds.length === 0) {
    return { group, handles };
  }

  const endCount = resolvedEnds.length * 2;
  const bootMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.52, metalness: 0.08 });
  const crimpMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.9, roughness: 0.22 });
  const collarBaseMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.38 });
  const pinTipMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.9, roughness: 0.2 });

  const bootInst = new THREE.InstancedMesh(new RoundedBoxGeometry(0.24, 0.52, 0.24, 1, 0.02), bootMat, endCount);
  const crimpInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.1, 0.12, 0.25), crimpMat, endCount);
  const collarInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.105, 0.115, 0.14, 10), collarBaseMat, endCount);
  const tipInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.04, 0.04, 0.22, 8), pinTipMat, endCount);

  const pulseGeo = new THREE.SphereGeometry(0.16, 10, 10);
  const pulseMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
  const matByColor = new Map<string, THREE.Material>();

  const dummy = new THREE.Object3D();
  const tmpColor = new THREE.Color();
  let endIdx = 0;

  const tubularSegments = lowQuality ? 18 : 28;
  const radialSegments = lowQuality ? 7 : 9;

  for (const item of resolvedEnds) {
    const { wire: w, v1, v2, wireColor } = item;
    const dist = v1.distanceTo(v2);
    const horizDist = Math.hypot(v2.x - v1.x, v2.z - v1.z);
    const isShortVertical = horizDist < 2.1 && Math.abs(v2.x - v1.x) < 0.55;
    const archHeight = isShortVertical
      ? Math.max(1.1, horizDist * 0.48 + 0.7)
      : Math.min(6.4, Math.max(2.25, dist * 0.34));
    const sideBow = isShortVertical ? (v2.z >= v1.z ? 0.34 : -0.34) : 0;

    const e1 = new THREE.Vector3(v1.x, v1.y + 0.64, v1.z);
    const m1 = new THREE.Vector3(
      THREE.MathUtils.lerp(v1.x, v2.x, 0.16) + sideBow * 0.6,
      v1.y + archHeight * 0.84,
      THREE.MathUtils.lerp(v1.z, v2.z, 0.16)
    );
    const mid = new THREE.Vector3(
      (v1.x + v2.x) / 2 + sideBow,
      Math.max(v1.y, v2.y) + archHeight,
      (v1.z + v2.z) / 2
    );
    const m2 = new THREE.Vector3(
      THREE.MathUtils.lerp(v1.x, v2.x, 0.84) + sideBow * 0.6,
      v2.y + archHeight * 0.84,
      THREE.MathUtils.lerp(v1.z, v2.z, 0.84)
    );
    const e2 = new THREE.Vector3(v2.x, v2.y + 0.64, v2.z);

    const curve = new THREE.CatmullRomCurve3([e1, m1, mid, m2, e2]);
    const tubeGeo = new THREE.TubeGeometry(curve, tubularSegments, 0.075, radialSegments, false);

    let tubeMat = matByColor.get(wireColor);
    if (!tubeMat) {
      tubeMat = lowQuality
        ? new THREE.MeshStandardMaterial({
            color: wireColor,
            roughness: 0.28,
            metalness: 0.06,
          })
        : new THREE.MeshPhysicalMaterial({
            color: wireColor,
            roughness: 0.3,
            metalness: 0.05,
            clearcoat: 0.35,
            clearcoatRoughness: 0.25,
          });
      matByColor.set(wireColor, tubeMat);
    }

    const wireMesh = new THREE.Mesh(tubeGeo, tubeMat);
    wireMesh.castShadow = !lowQuality;
    group.add(wireMesh);

    tmpColor.set(wireColor);
    for (const pt of [v1, v2]) {
      dummy.position.set(pt.x, pt.y + 0.25, pt.z);
      dummy.updateMatrix();
      bootInst.setMatrixAt(endIdx, dummy.matrix);

      dummy.position.set(pt.x, pt.y + 0.27, pt.z);
      dummy.updateMatrix();
      crimpInst.setMatrixAt(endIdx, dummy.matrix);

      dummy.position.set(pt.x, pt.y + 0.55, pt.z);
      dummy.updateMatrix();
      collarInst.setMatrixAt(endIdx, dummy.matrix);
      collarInst.setColorAt(endIdx, tmpColor);

      dummy.position.set(pt.x, pt.y - 0.02, pt.z);
      dummy.updateMatrix();
      tipInst.setMatrixAt(endIdx, dummy.matrix);

      endIdx++;
    }

    const pulseMesh = new THREE.Mesh(pulseGeo, pulseMat);
    pulseMesh.visible = false;
    group.add(pulseMesh);

    handles.push({ wireId: w.id, fromRef: w.fromRef, curve, pulseMesh });
  }

  bootInst.instanceMatrix.needsUpdate = true;
  crimpInst.instanceMatrix.needsUpdate = true;
  collarInst.instanceMatrix.needsUpdate = true;
  if (collarInst.instanceColor) collarInst.instanceColor.needsUpdate = true;
  tipInst.instanceMatrix.needsUpdate = true;
  bootInst.computeBoundingSphere();
  crimpInst.computeBoundingSphere();
  collarInst.computeBoundingSphere();
  tipInst.computeBoundingSphere();
  group.add(bootInst, crimpInst, collarInst, tipInst);

  return { group, handles };
}
