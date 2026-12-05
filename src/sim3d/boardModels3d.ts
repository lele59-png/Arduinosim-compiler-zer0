import * as THREE from 'three';
import type { BoardDefinition } from '../boards/types';
import { BOARD_H, BOARD_W, BOARD_X, BOARD_Y, getBoardPins, type BoardPinPos } from '../sim/breadboardLayout';
import { createArduinoPcbTexture, createRfShieldTexture } from './proceduralTextures';
import type { Shared3DMaterials } from './models3d';

const WORLD_SCALE = 0.025;

function toWorldXZLocal(x2d: number, y2d: number): [number, number] {
  return [(x2d - 420) * WORLD_SCALE, (y2d - 310) * WORLD_SCALE];
}

export interface Board3DBuildResult {
  group: THREE.Group;
  pinPositions3D: Map<string, THREE.Vector3>;
  pinMetaMap: Map<string, BoardPinPos>;
  builtinLedMat: THREE.MeshStandardMaterial;
  builtinLedLight: THREE.PointLight;
}

export function buildMicrocontrollerBoard3D(
  board: BoardDefinition,
  mats: Shared3DMaterials,
  showcaseScale = false
): Board3DBuildResult {
  const root = new THREE.Group();
  root.userData.selectionType = 'board';
  root.userData.boardId = board.id;

  const [cx, cz] = showcaseScale
    ? [0, 0]
    : toWorldXZLocal(BOARD_X + BOARD_W / 2, BOARD_Y + BOARD_H / 2);

  // Preserve physical length/width aspect ratio around board footprint
  const baseW = BOARD_W * WORLD_SCALE;
  const aspectD = board.dimensionsMm.width / Math.max(1, board.dimensionsMm.length);
  const w =
    board.formFactor === 'mega'
      ? baseW * 1.18
      : board.formFactor === 'mini' || board.formFactor === 'esp32_module'
        ? baseW * 0.72
        : baseW;
  const d = THREE.MathUtils.clamp(w * aspectD, 1.55, BOARD_H * WORLD_SCALE * 1.05);
  const pcbH = Math.max(0.08, (board.dimensionsMm.pcbThickness / 1.6) * 0.14);

  const pcbTex = createArduinoPcbTexture(board, mats.maxAniso);

  // Layer 0: Main FR4 PCB Substrate (with authentic top solder mask + bottom copper layer + fiberglass edge)
  const pcbLayer = new THREE.Group();
  pcbLayer.userData.explodeLayer = 0;

  const pcbTopMat = new THREE.MeshStandardMaterial({
    map: pcbTex.map,
    bumpMap: pcbTex.bumpMap,
    bumpScale: 0.014,
    roughness: 0.34,
    metalness: 0.14,
  });
  const pcbBotMat = new THREE.MeshStandardMaterial({
    map: pcbTex.bottomMap,
    bumpMap: pcbTex.bumpMap,
    bumpScale: 0.01,
    roughness: 0.36,
    metalness: 0.22,
  });
  const pcbEdgeMat = new THREE.MeshStandardMaterial({
    color: 0xc2b280,
    roughness: 0.72,
    metalness: 0.05,
  });

  const pcbMesh = new THREE.Mesh(
    new THREE.BoxGeometry(w, pcbH, d),
    [pcbEdgeMat, pcbEdgeMat, pcbTopMat, pcbBotMat, pcbEdgeMat, pcbEdgeMat]
  );
  pcbMesh.position.set(cx, pcbH / 2 + 0.02, cz);
  pcbMesh.castShadow = true;
  pcbMesh.receiveShadow = true;
  pcbMesh.userData = { selectionType: 'board', boardId: board.id };
  pcbLayer.add(pcbMesh);
  root.add(pcbLayer);

  // High-detail vs Low-detail LOD container for ICs, connectors, RF shields & passives
  const detailLod = new THREE.LOD();
  const hiGroup = new THREE.Group();
  const loGroup = new THREE.Group();

  // Simplified distant LOD silhouette
  const loMcu = new THREE.Mesh(
    new THREE.BoxGeometry(w * 0.34, 0.24, d * 0.34),
    board.hasRfShield ? mats.metalBrushed : mats.darkPlastic
  );
  loMcu.position.set(cx + w * 0.06, pcbH + 0.14, cz);
  loGroup.add(loMcu);

  // Layer 2: Main MCU / RF Shield + Auxiliary Chips + Antenna
  const icLayer = new THREE.Group();
  icLayer.userData.explodeLayer = 2;

  if (board.hasRfShield) {
    const shieldW = w * 0.36;
    const shieldD = d * 0.56;
    const rfTex = createRfShieldTexture(board.rfShieldLabel || board.mcu, mats.maxAniso);
    const shieldMat = new THREE.MeshStandardMaterial({
      map: rfTex,
      roughness: 0.24,
      metalness: 0.88,
      bumpMap: mats.metalBump,
      bumpScale: 0.004,
    });
    const shield = new THREE.Mesh(
      new THREE.BoxGeometry(shieldW, 0.26, shieldD),
      [mats.metalBrushed, mats.metalBrushed, shieldMat, mats.metalBrushed, mats.metalBrushed, mats.metalBrushed]
    );
    shield.position.set(cx + w * 0.22, pcbH + 0.15, cz);
    shield.castShadow = true;
    icLayer.add(shield);

    // Antenna feature matched to board spec
    if (board.antennaType === 'pcb-meander') {
      const antSub = new THREE.Mesh(new THREE.BoxGeometry(w * 0.14, 0.05, shieldD * 0.86), mats.darkPlastic);
      antSub.position.set(cx + w * 0.45, pcbH + 0.045, cz);
      icLayer.add(antSub);
      for (let m = 0; m < 4; m++) {
        const arm = new THREE.Mesh(new THREE.BoxGeometry(w * 0.11, 0.02, 0.05), mats.goldPin);
        arm.position.set(cx + w * 0.45, pcbH + 0.075, cz - shieldD * 0.3 + m * (shieldD * 0.2));
        icLayer.add(arm);
      }
    } else if (board.antennaType === 'triangle-pcb') {
      const antTri = new THREE.Mesh(
        new THREE.ConeGeometry(d * 0.22, w * 0.14, 3),
        mats.goldPin
      );
      antTri.rotation.z = -Math.PI / 2;
      antTri.position.set(cx + w * 0.44, pcbH + 0.05, cz);
      icLayer.add(antTri);
    } else if (board.antennaType === 'ufl') {
      const uflBase = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.08, 12), mats.goldPin);
      uflBase.position.set(cx + w * 0.43, pcbH + 0.06, cz + 0.35);
      icLayer.add(uflBase);
    }
  } else {
    // Silicone QFP / DIP Microcontroller package + gull-wing silver lead arrays
    const isDip = board.id === 'uno';
    const icW = isDip ? 1.85 : Math.min(w * 0.3, 1.15);
    const icD = isDip ? 0.56 : Math.min(d * 0.42, 1.15);
    const icBody = new THREE.Mesh(new THREE.BoxGeometry(icW, 0.22, icD), mats.darkPlastic);
    icBody.position.set(cx + 0.22, pcbH + 0.13, cz + 0.04);
    icBody.castShadow = true;
    icLayer.add(icBody);

    // Chamfered pin-1 orientation dot
    const pin1Dot = new THREE.Mesh(
      new THREE.CylinderGeometry(0.04, 0.04, 0.02, 12),
      new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.4 })
    );
    pin1Dot.position.set(cx + 0.22 - icW * 0.36, pcbH + 0.245, cz + 0.04 - icD * 0.32);
    icLayer.add(pin1Dot);

    // Gull-wing lead strips on IC sides
    const leadStripZ = new THREE.Mesh(new THREE.BoxGeometry(icW * 0.9, 0.05, icD + 0.16), mats.metalBrushed);
    leadStripZ.position.set(cx + 0.22, pcbH + 0.055, cz + 0.04);
    icLayer.add(leadStripZ);
    if (!isDip) {
      const leadStripX = new THREE.Mesh(new THREE.BoxGeometry(icW + 0.16, 0.05, icD * 0.85), mats.metalBrushed);
      leadStripX.position.set(cx + 0.22, pcbH + 0.055, cz + 0.04);
      icLayer.add(leadStripX);
    }

    if (board.antennaType === 'ceramic-chip') {
      const chipAnt = new THREE.Mesh(
        new THREE.BoxGeometry(0.26, 0.1, 0.16),
        new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.35 })
      );
      chipAnt.position.set(cx + w * 0.42, pcbH + 0.07, cz);
      icLayer.add(chipAnt);
    }
  }

  // Secondary IC (USB-to-Serial CH340/CP2102/16U2 or RP2040 companion)
  if (board.usbType !== 'none') {
    const usbBridgeIc = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.1, 0.42), mats.darkPlastic);
    usbBridgeIc.position.set(cx - w * 0.22, pcbH + 0.07, cz - d * 0.16);
    icLayer.add(usbBridgeIc);
  }

  // Arduino Uno R4 WiFi 12x8 SMD LED Matrix Array
  if (board.hasLedMatrix) {
    const ledDotGeo = new THREE.BoxGeometry(0.06, 0.04, 0.04);
    const ledDotMat = new THREE.MeshStandardMaterial({
      color: 0xf87171,
      emissive: 0xef4444,
      emissiveIntensity: 0.9,
      roughness: 0.3,
    });
    const matInst = new THREE.InstancedMesh(ledDotGeo, ledDotMat, 96);
    const dObj = new THREE.Object3D();
    let idx = 0;
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 12; c++) {
        dObj.position.set(cx - 0.5 + c * 0.095, pcbH + 0.04, cz - 0.32 + r * 0.085);
        dObj.updateMatrix();
        matInst.setMatrixAt(idx++, dObj.matrix);
      }
    }
    matInst.instanceMatrix.needsUpdate = true;
    icLayer.add(matInst);
  }

  // ESP32-CAM OV2640 Camera Module + microSD cage
  if (board.hasCameraModule) {
    const camBox = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.32, 0.65), mats.darkPlastic);
    camBox.position.set(cx - 0.4, pcbH + 0.18, cz);
    camBox.castShadow = true;
    icLayer.add(camBox);
    const camLens = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 0.28, 20), mats.metalBrushed);
    camLens.position.set(cx - 0.4, pcbH + 0.45, cz);
    icLayer.add(camLens);
    const glass = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.14, 0.04, 16),
      new THREE.MeshPhysicalMaterial({ color: 0x0f172a, roughness: 0.08, clearcoat: 1.0 })
    );
    glass.position.set(cx - 0.4, pcbH + 0.59, cz);
    icLayer.add(glass);
  }

  if (board.hasMicroSd) {
    const sdCage = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.18, 0.85), mats.metalBrushed);
    sdCage.position.set(cx - w * 0.25, pcbH + 0.11, cz + d * 0.18);
    sdCage.castShadow = true;
    icLayer.add(sdCage);
  }

  hiGroup.add(icLayer);

  // Layer 3: USB Connectors, DC Barrel Jack, Voltage Regulator, Crystal, SMD Passives, LEDs, Buttons
  const connLayer = new THREE.Group();
  connLayer.userData.explodeLayer = 3;

  // USB Connector Geometry
  if (board.usbType === 'usb-b') {
    const usb = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.56, 0.85), mats.metalBrushed);
    usb.position.set(cx - w / 2 + 0.32, pcbH + 0.3, cz - d * 0.15);
    usb.castShadow = true;
    connLayer.add(usb);
    const inner = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.38, 0.62), mats.socketDark);
    inner.position.set(cx - w / 2 - 0.1, pcbH + 0.3, cz - d * 0.15);
    connLayer.add(inner);
  } else if (board.usbType === 'usb-c' || board.usbType === 'dual-usb-c') {
    const offsetsZ = board.usbType === 'dual-usb-c' ? [-0.36, 0.36] : [0];
    offsetsZ.forEach((oz) => {
      const shell = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.22, 0.58), mats.metalBrushed);
      shell.position.set(cx - w / 2 + 0.2, pcbH + 0.13, cz + oz);
      shell.castShadow = true;
      connLayer.add(shell);
      const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.44), mats.socketDark);
      mouth.position.set(cx - w / 2 - 0.04, pcbH + 0.13, cz + oz);
      connLayer.add(mouth);
    });
  } else if (board.usbType !== 'none') {
    const offsetsZ = board.usbType === 'dual-micro-usb' ? [-0.42, 0.32] : [0];
    offsetsZ.forEach((oz) => {
      const shell = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.2, 0.5), mats.metalBrushed);
      shell.position.set(cx - w / 2 + 0.16, pcbH + 0.12, cz + oz);
      shell.castShadow = true;
      connLayer.add(shell);
      const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.11, 0.38), mats.socketDark);
      mouth.position.set(cx - w / 2 - 0.03, pcbH + 0.12, cz + oz);
      connLayer.add(mouth);
    });
  }

  // DC Barrel Jack
  if (board.hasBarrelJack) {
    const dcJack = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.58, 0.58), mats.darkPlastic);
    dcJack.position.set(cx - w / 2 + 0.36, pcbH + 0.31, cz + d * 0.28);
    dcJack.castShadow = true;
    connLayer.add(dcJack);
    const dcPort = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.18, 16), mats.socketDark);
    dcPort.rotation.z = Math.PI / 2;
    dcPort.position.set(cx - w / 2 - 0.05, pcbH + 0.31, cz + d * 0.28);
    connLayer.add(dcPort);
  }

  // SOT-223 Voltage Regulator + Electrolytic / Ceramic SMD Caps + Resistors
  const vregBody = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.12, 0.28), mats.darkPlastic);
  vregBody.position.set(cx - w * 0.24, pcbH + 0.08, cz + d * 0.14);
  connLayer.add(vregBody);
  const vregTab = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.04, 0.26), mats.metalBrushed);
  vregTab.position.set(cx - w * 0.24 - 0.18, pcbH + 0.04, cz + d * 0.14);
  connLayer.add(vregTab);

  // Quartz Crystal Oscillator
  const crystal = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.5, 16), mats.metalBrushed);
  crystal.rotation.z = Math.PI / 2;
  crystal.position.set(cx - 0.65, pcbH + 0.12, cz - 0.28);
  connLayer.add(crystal);

  // SMD Resistors & MLCC Capacitors cluster
  const smdCapMat = new THREE.MeshStandardMaterial({ color: 0xc2935b, roughness: 0.35, metalness: 0.1 });
  const smdPositions = [
    [-0.25, -0.35],
    [-0.1, -0.35],
    [0.95, -0.32],
    [0.95, 0.3],
    [-0.45, 0.36],
  ];
  smdPositions.forEach(([sx, sz], i) => {
    const smd = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.06, 0.08),
      i % 2 === 0 ? smdCapMat : mats.darkPlastic
    );
    smd.position.set(cx + sx, pcbH + 0.05, cz + sz);
    connLayer.add(smd);
  });

  // Reset (+ Boot on ESP) Tactile Buttons
  const resetBase = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.12, 0.3), mats.metalBrushed);
  resetBase.position.set(cx - w * 0.34, pcbH + 0.08, cz - d * 0.32);
  connLayer.add(resetBase);
  const resetCap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.08, 0.11, 14),
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.45 })
  );
  resetCap.position.set(cx - w * 0.34, pcbH + 0.18, cz - d * 0.32);
  connLayer.add(resetCap);

  // On-board Power LED (Green) + TX/RX + Built-in LED (Amber)
  const onLed = new THREE.Mesh(
    new THREE.BoxGeometry(0.14, 0.08, 0.09),
    new THREE.MeshStandardMaterial({
      color: 0x22c55e,
      emissive: 0x16a34a,
      emissiveIntensity: 1.4,
      roughness: 0.25,
    })
  );
  onLed.position.set(cx + w * 0.32, pcbH + 0.06, cz - d * 0.22);
  connLayer.add(onLed);

  const builtinLedMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.05,
    roughness: 0.25,
  });
  const builtinLed = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.09, 0.1), builtinLedMat);
  builtinLed.position.set(cx + w * 0.32, pcbH + 0.06, cz + 0.02);
  connLayer.add(builtinLed);

  const builtinLedLight = new THREE.PointLight(0xfbbf24, 0, 1.8, 2);
  builtinLedLight.position.set(cx + w * 0.32, pcbH + 0.3, cz + 0.02);
  connLayer.add(builtinLedLight);

  hiGroup.add(connLayer);
  detailLod.addLevel(hiGroup, 0);
  detailLod.addLevel(loGroup, 19);
  root.add(detailLod);

  // Layer 1: Pin Headers (Instanced female sockets / male pins + bottom solder pins + interactive raycast proxies)
  const headerLayer = new THREE.Group();
  headerLayer.userData.explodeLayer = 1;

  const bPins = getBoardPins(board);
  const pinPositions3D = new Map<string, THREE.Vector3>();
  const pinMetaMap = new Map<string, BoardPinPos>();

  const isMaleHeaderBoard =
    board.formFactor === 'nano' ||
    board.formFactor === 'pico' ||
    board.formFactor === 'esp32_devkit' ||
    board.formFactor === 'dip_narrow' ||
    board.formFactor === 'mini';

  const headerGeo = isMaleHeaderBoard
    ? new THREE.BoxGeometry(0.2, 0.14, 0.2)
    : new THREE.BoxGeometry(0.23, 0.34, 0.23);
  const headerInst = new THREE.InstancedMesh(headerGeo, mats.darkPlastic, bPins.length);
  headerInst.castShadow = true;
  headerInst.receiveShadow = true;

  const pinMetalGeo = isMaleHeaderBoard
    ? new THREE.CylinderGeometry(0.032, 0.028, 0.44, 8)
    : new THREE.BoxGeometry(0.11, 0.38, 0.11);
  const pinMetalInst = new THREE.InstancedMesh(pinMetalGeo, mats.goldPin, bPins.length);

  // Underside solder tail tips visible when inspecting Bottom view
  const solderTailGeo = new THREE.CylinderGeometry(0.035, 0.015, 0.14, 8);
  const solderTailInst = new THREE.InstancedMesh(solderTailGeo, mats.metalBrushed, bPins.length);

  // Transparent raycast hit targets for individual pin identification & measurement
  const proxyGeo = new THREE.CylinderGeometry(0.14, 0.14, 0.46, 8);
  const proxyMat = new THREE.MeshBasicMaterial({ visible: false });

  const dummy = new THREE.Object3D();
  const baseBoardCx = (BOARD_X + BOARD_W / 2 - 420) * WORLD_SCALE;
  const baseBoardCz = (BOARD_Y + BOARD_H / 2 - 310) * WORLD_SCALE;

  bPins.forEach((bp, idx) => {
    const [wxRaw, wzRaw] = toWorldXZLocal(bp.x, bp.y);
    const relX = showcaseScale ? wxRaw - baseBoardCx : wxRaw;
    const relZ = showcaseScale ? (wzRaw - baseBoardCz) * (d / (BOARD_H * WORLD_SCALE)) : wzRaw;

    const py = isMaleHeaderBoard ? pcbH + 0.09 : pcbH + 0.19;
    dummy.position.set(relX, py, relZ);
    dummy.updateMatrix();
    headerInst.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(relX, isMaleHeaderBoard ? pcbH + 0.15 : pcbH + 0.19, relZ);
    dummy.updateMatrix();
    pinMetalInst.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(relX, -0.02, relZ);
    dummy.updateMatrix();
    solderTailInst.setMatrixAt(idx, dummy.matrix);

    const topSocket = new THREE.Vector3(relX, pcbH + 0.38, relZ);
    pinPositions3D.set(bp.ref, topSocket);
    pinMetaMap.set(bp.ref, bp);
    if (bp.pinName === 'GND') {
      pinPositions3D.set('board:GND', topSocket);
      pinMetaMap.set('board:GND', bp);
    }

    const proxy = new THREE.Mesh(proxyGeo, proxyMat);
    proxy.position.set(relX, pcbH + 0.2, relZ);
    proxy.userData = {
      pinInspect: {
        owner: board.name,
        pinName: bp.pinName,
        ref: bp.ref,
        functions: bp.functions,
        worldPos: topSocket.clone(),
      },
    };
    headerLayer.add(proxy);
  });

  headerInst.instanceMatrix.needsUpdate = true;
  pinMetalInst.instanceMatrix.needsUpdate = true;
  solderTailInst.instanceMatrix.needsUpdate = true;
  headerInst.computeBoundingSphere();
  pinMetalInst.computeBoundingSphere();
  solderTailInst.computeBoundingSphere();

  headerLayer.add(headerInst, pinMetalInst, solderTailInst);
  root.add(headerLayer);

  return { group: root, pinPositions3D, pinMetaMap, builtinLedMat, builtinLedLight };
}
