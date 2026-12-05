import * as THREE from 'three';
import type { BoardDefinition } from '../boards/types';

function configureColorTex(tex: THREE.CanvasTexture, maxAniso: number): THREE.CanvasTexture {
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  tex.needsUpdate = true;
  return tex;
}

function configureDataTex(tex: THREE.CanvasTexture, maxAniso: number): THREE.CanvasTexture {
  tex.colorSpace = THREE.NoColorSpace;
  tex.anisotropy = maxAniso;
  tex.needsUpdate = true;
  return tex;
}

function shiftHexColor(hex: string, amount: number): string {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  if (Number.isNaN(n)) return '#0f766e';
  const r = Math.max(0, Math.min(255, ((n >> 16) & 255) + amount));
  const g = Math.max(0, Math.min(255, ((n >> 8) & 255) + amount));
  const b = Math.max(0, Math.min(255, (n & 255) + amount));
  return `rgb(${r},${g},${b})`;
}

export function createWorkbenchMatTextures(maxAniso: number): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const w = 1024;
  const h = 1024;

  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#14242b';
  ctx.fillRect(0, 0, w, h);

  for (let i = 0; i < 14000; i++) {
    const x = (i * 733) % w;
    const y = (i * 499 + Math.floor(i / 20) * 17) % h;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.07)';
    ctx.fillRect(x, y, 2, 2);
  }

  ctx.strokeStyle = 'rgba(148, 197, 204, 0.08)';
  ctx.lineWidth = 1;
  for (let x = 0; x <= w; x += 16) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
  }
  for (let y = 0; y <= h; y += 16) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }

  ctx.strokeStyle = 'rgba(148, 210, 214, 0.18)';
  ctx.lineWidth = 1.5;
  for (let x = 0; x <= w; x += 64) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
  }
  for (let y = 0; y <= h; y += 64) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }

  ctx.strokeStyle = 'rgba(45, 212, 191, 0.32)';
  ctx.lineWidth = 3;
  ctx.strokeRect(24, 24, w - 48, h - 48);

  ctx.fillStyle = 'rgba(153, 246, 228, 0.48)';
  ctx.font = 'bold 14px "JetBrains Mono", monospace';
  for (let cm = 0; cm <= 14; cm++) {
    const rx = 64 + cm * 64;
    ctx.fillRect(rx, h - 44, 2, 14);
    ctx.fillText(`${cm * 10}mm`, rx - 14, h - 52);
  }
  ctx.font = '600 16px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('ESD WORKBENCH MAT · METRIC CALIBRATION 10⁶–10⁹ Ω/sq', 42, 54);

  const b = document.createElement('canvas');
  b.width = 512;
  b.height = 512;
  const bctx = b.getContext('2d')!;
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 18000; i++) {
    const x = (i * 353) % 512;
    const y = (i * 211 + Math.floor(i / 15) * 13) % 512;
    bctx.fillStyle = i % 2 === 0 ? '#909090' : '#707070';
    bctx.fillRect(x, y, 2, 2);
  }

  const r = document.createElement('canvas');
  r.width = 512;
  r.height = 512;
  const rctx = r.getContext('2d')!;
  rctx.fillStyle = '#c8c8c8';
  rctx.fillRect(0, 0, 512, 512);
  rctx.strokeStyle = '#a8a8a8';
  rctx.lineWidth = 1;
  for (let i = 0; i <= 512; i += 32) {
    rctx.beginPath();
    rctx.moveTo(i, 0);
    rctx.lineTo(i, 512);
    rctx.stroke();
    rctx.beginPath();
    rctx.moveTo(0, i);
    rctx.lineTo(512, i);
    rctx.stroke();
  }

  return {
    map: configureColorTex(new THREE.CanvasTexture(c), maxAniso),
    bumpMap: configureDataTex(new THREE.CanvasTexture(b), maxAniso),
    roughnessMap: configureDataTex(new THREE.CanvasTexture(r), maxAniso),
  };
}

export function createBrushedMetalBumpMap(maxAniso: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y++) {
    const v = 115 + Math.floor(((Math.sin(y * 1.7) + 1) * 0.5) * 30);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(0, y, 256, 1);
  }
  return configureDataTex(new THREE.CanvasTexture(c), maxAniso);
}

export function createArduinoPcbTexture(
  board: BoardDefinition,
  maxAniso: number
): { map: THREE.CanvasTexture; bottomMap: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const w = 1024;
  const h = 720;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;

  const baseColor = board.pcbColor || '#0b5d61';
  const traceColor = shiftHexColor(baseColor, 18);

  // Top Solder Mask Base
  ctx.fillStyle = baseColor;
  ctx.fillRect(0, 0, w, h);

  // FR4 weave shimmer
  ctx.strokeStyle = 'rgba(255,255,255,0.03)';
  ctx.lineWidth = 1;
  for (let i = 0; i < w; i += 8) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, h);
    ctx.stroke();
  }
  for (let j = 0; j < h; j += 8) {
    ctx.beginPath();
    ctx.moveTo(0, j);
    ctx.lineTo(w, j);
    ctx.stroke();
  }

  // Realistic differential copper traces & vias under solder mask
  ctx.strokeStyle = traceColor;
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let i = 0; i < 15; i++) {
    const px = 96 + i * 58;
    ctx.beginPath();
    ctx.moveTo(px, 50);
    ctx.lineTo(px, 145);
    ctx.lineTo(420 + (i - 7) * 16, 275);
    ctx.lineTo(420 + (i - 7) * 16, 355);
    ctx.stroke();
  }
  for (let i = 0; i < 12; i++) {
    const px = 116 + i * 74;
    ctx.beginPath();
    ctx.moveTo(px, 670);
    ctx.lineTo(px, 548);
    ctx.lineTo(450 + (i - 6) * 18, 430);
    ctx.stroke();
  }

  // White Silkscreen Border & Manufacturer Graphics
  ctx.strokeStyle = 'rgba(248, 250, 252, 0.88)';
  ctx.lineWidth = 3;
  ctx.strokeRect(18, 18, w - 36, h - 36);

  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 34px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(board.name.toUpperCase(), 215, 224);

  ctx.font = '600 18px "JetBrains Mono", monospace';
  ctx.fillStyle = 'rgba(226, 232, 240, 0.92)';
  ctx.fillText(
    `${board.mcu.toUpperCase()} · ${(board.clockHz / 1e6).toFixed(0)}MHz · ${board.voltage}V LOGIC`,
    215,
    256
  );
  ctx.fillText(
    `${board.dimensionsMm.length}×${board.dimensionsMm.width}mm · FLASH ${board.flashKB}KB`,
    215,
    284
  );

  // Pin Header Gold ENIG Rings & White Silkscreen Labels (Top row)
  const topList = ['GND', ...board.digitalPins.slice(0, 14).map((p) => String(p))];
  const topStep = topList.length > 1 ? Math.min(58, (w - 196) / (topList.length - 1)) : 58;
  ctx.font = 'bold 17px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  topList.forEach((pin, idx) => {
    const px = 98 + idx * topStep;
    ctx.fillStyle = '#eab308';
    ctx.beginPath();
    ctx.arc(px, 50, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(px, 50, 6, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.fillText(pin, px, 90);
  });

  // Bottom Header Gold ENIG Rings & Silkscreen
  const analogList = board.analogPins.slice(0, 6);
  const extraDac = (board.dacPins || [])
    .map((d) => String(d))
    .filter((d) => !topList.includes(d) && !analogList.includes(d))
    .slice(0, 2);
  const botList = ['3.3V', '5V', 'GND', 'VIN', ...analogList, ...extraDac];
  const botStep = botList.length > 1 ? Math.min(80, (w - 220) / (botList.length - 1)) : 80;
  botList.forEach((pin, idx) => {
    const px = 110 + idx * botStep;
    ctx.fillStyle = '#eab308';
    ctx.beginPath();
    ctx.arc(px, 670, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(px, 670, 6, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.fillText(pin, px, 636);
  });

  // Mounting Holes
  const mounts = [
    [46, 50],
    [978, 50],
    [46, 670],
    [978, 670],
  ];
  mounts.forEach(([mx, my]) => {
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.arc(mx, my, 19, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(mx, my, 10, 0, Math.PI * 2);
    ctx.fill();
  });

  // Bottom PCB Texture (Copper Ground Pour + Through-hole Solder Joints + Certification Markings)
  const bot = document.createElement('canvas');
  bot.width = w;
  bot.height = h;
  const botCtx = bot.getContext('2d')!;
  botCtx.fillStyle = baseColor;
  botCtx.fillRect(0, 0, w, h);

  botCtx.strokeStyle = traceColor;
  botCtx.lineWidth = 4;
  for (let i = 0; i < 16; i++) {
    botCtx.beginPath();
    botCtx.moveTo(110 + i * 54, 120);
    botCtx.lineTo(180 + i * 44, 580);
    botCtx.stroke();
  }

  // Silver solder pads along bottom header rows
  topList.forEach((_, idx) => {
    const px = 98 + idx * topStep;
    botCtx.fillStyle = '#cbd5e1';
    botCtx.beginPath();
    botCtx.arc(px, 50, 13, 0, Math.PI * 2);
    botCtx.fill();
    botCtx.fillStyle = '#e2e8f0';
    botCtx.beginPath();
    botCtx.arc(px, 50, 7, 0, Math.PI * 2);
    botCtx.fill();
  });
  botList.forEach((_, idx) => {
    const px = 110 + idx * botStep;
    botCtx.fillStyle = '#cbd5e1';
    botCtx.beginPath();
    botCtx.arc(px, 670, 13, 0, Math.PI * 2);
    botCtx.fill();
  });

  botCtx.strokeStyle = 'rgba(248, 250, 252, 0.75)';
  botCtx.lineWidth = 2;
  botCtx.strokeRect(24, 24, w - 48, h - 48);
  botCtx.fillStyle = 'rgba(248, 250, 252, 0.85)';
  botCtx.font = 'bold 28px "Plus Jakarta Sans", sans-serif';
  botCtx.textAlign = 'center';
  botCtx.fillText(`${board.name.toUpperCase()} — BOTTOM COPPER LAYER`, w / 2, h / 2 - 14);
  botCtx.font = '600 18px "JetBrains Mono", monospace';
  botCtx.fillText(`CE · FCC · RoHS · ${board.mcu.toUpperCase()} (${board.accuracy.toUpperCase()})`, w / 2, h / 2 + 22);

  // Bump map highlighting traces & pads
  const b = document.createElement('canvas');
  b.width = 512;
  b.height = 360;
  const bctx = b.getContext('2d')!;
  bctx.fillStyle = '#7c7c7c';
  bctx.fillRect(0, 0, 512, 360);
  bctx.strokeStyle = '#a8a8a8';
  bctx.lineWidth = 3;
  for (let i = 0; i < 14; i++) {
    const px = 70 + i * 27;
    bctx.beginPath();
    bctx.moveTo(px, 27);
    bctx.lineTo(px, 80);
    bctx.lineTo(220 + (i - 7) * 7, 140);
    bctx.stroke();
  }

  return {
    map: configureColorTex(new THREE.CanvasTexture(c), maxAniso),
    bottomMap: configureColorTex(new THREE.CanvasTexture(bot), maxAniso),
    bumpMap: configureDataTex(new THREE.CanvasTexture(b), maxAniso),
  };
}

export function createRfShieldTexture(label: string, maxAniso: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#cfd6de';
  ctx.fillRect(0, 0, 256, 256);

  for (let y = 0; y < 256; y += 2) {
    ctx.fillStyle = y % 4 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.05)';
    ctx.fillRect(0, y, 256, 1);
  }
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 8;
  ctx.strokeRect(10, 10, 236, 236);

  ctx.fillStyle = '#334155';
  ctx.textAlign = 'center';
  ctx.font = 'bold 24px "JetBrains Mono", monospace';
  ctx.fillText(label.slice(0, 14), 128, 108);
  ctx.font = '600 16px "JetBrains Mono", monospace';
  ctx.fillText('2.4GHz RF SHIELD', 128, 142);
  ctx.fillText('FCC ID CERTIFIED', 128, 174);
  return configureColorTex(new THREE.CanvasTexture(c), maxAniso);
}

export function createBreadboardTextures(maxAniso: number): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const w = 1024;
  const h = 512;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#f1efe7';
  ctx.fillRect(0, 0, w, h);

  for (let i = 0; i < 9000; i++) {
    const x = (i * 613) % w;
    const y = (i * 397) % h;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(0,0,0,0.018)' : 'rgba(255,255,255,0.04)';
    ctx.fillRect(x, y, 2, 2);
  }

  ctx.fillStyle = '#dc2626';
  ctx.fillRect(24, 14, w - 48, 4);
  ctx.fillStyle = '#2563eb';
  ctx.fillRect(24, 72, w - 48, 4);

  ctx.fillStyle = '#dc2626';
  ctx.fillRect(24, 434, w - 48, 4);
  ctx.fillStyle = '#2563eb';
  ctx.fillRect(24, 492, w - 48, 4);

  ctx.font = 'bold 20px "JetBrains Mono", monospace';
  ctx.fillStyle = '#dc2626';
  ctx.fillText('+', 10, 38);
  ctx.fillText('+', w - 22, 38);
  ctx.fillText('+', 10, 458);
  ctx.fillText('+', w - 22, 458);

  ctx.fillStyle = '#2563eb';
  ctx.fillText('−', 10, 66);
  ctx.fillText('−', w - 22, 66);
  ctx.fillText('−', 10, 486);
  ctx.fillText('−', w - 22, 486);

  ctx.fillStyle = '#dedbd0';
  ctx.fillRect(18, 244, w - 36, 24);
  ctx.strokeStyle = '#c5c1b4';
  ctx.lineWidth = 2;
  ctx.strokeRect(18, 244, w - 36, 24);

  const topRows = ['a', 'b', 'c', 'd', 'e'];
  const botRows = ['f', 'g', 'h', 'i', 'j'];
  ctx.fillStyle = '#475569';
  ctx.font = 'bold 16px "JetBrains Mono", monospace';
  topRows.forEach((lbl, idx) => {
    const ry = 112 + idx * 29;
    ctx.fillText(lbl, 10, ry + 5);
    ctx.fillText(lbl, w - 20, ry + 5);
  });
  botRows.forEach((lbl, idx) => {
    const ry = 290 + idx * 29;
    ctx.fillText(lbl, 10, ry + 5);
    ctx.fillText(lbl, w - 20, ry + 5);
  });

  ctx.textAlign = 'center';
  ctx.font = 'bold 15px "JetBrains Mono", monospace';
  for (let col = 1; col <= 30; col++) {
    if (col === 1 || col % 5 === 0) {
      const cx = 48 + (col - 1) * 32;
      ctx.fillText(String(col), cx, 94);
      ctx.fillText(String(col), cx, 424);
    }
  }

  const b = document.createElement('canvas');
  b.width = 512;
  b.height = 256;
  const bctx = b.getContext('2d')!;
  bctx.fillStyle = '#909090';
  bctx.fillRect(0, 0, 512, 256);
  bctx.fillStyle = '#404040';
  bctx.fillRect(9, 122, 494, 12);

  return {
    map: configureColorTex(new THREE.CanvasTexture(c), maxAniso),
    bumpMap: configureDataTex(new THREE.CanvasTexture(b), maxAniso),
  };
}

const RESISTOR_COLORS = [
  '#1e293b',
  '#78350f',
  '#dc2626',
  '#ea580c',
  '#eab308',
  '#16a34a',
  '#2563eb',
  '#9333ea',
  '#64748b',
  '#f8fafc',
];

export function createResistorBandTexture(ohm: number, maxAniso: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#e7cfa0';
  ctx.fillRect(0, 0, 256, 128);

  const grad = ctx.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0, 'rgba(255,255,255,0.22)');
  grad.addColorStop(0.5, 'rgba(0,0,0,0)');
  grad.addColorStop(1, 'rgba(0,0,0,0.2)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 128);

  const val = Math.max(10, Math.round(ohm));
  const str = String(val);
  const d1 = Number(str[0]) || 1;
  const d2 = Number(str[1]) || 0;
  const mult = Math.max(0, Math.min(7, str.length - 2));

  const bands = [
    { x: 56, w: 16, col: RESISTOR_COLORS[d1] },
    { x: 90, w: 16, col: RESISTOR_COLORS[d2] },
    { x: 124, w: 16, col: RESISTOR_COLORS[mult] },
    { x: 184, w: 14, col: '#d4af37' },
  ];
  bands.forEach((b) => {
    ctx.fillStyle = b.col;
    ctx.fillRect(b.x, 0, b.w, 128);
  });

  return configureColorTex(new THREE.CanvasTexture(c), maxAniso);
}

export function createElectrolyticSleeveTexture(capUf: number, maxAniso: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#111827';
  ctx.fillRect(0, 0, 256, 128);

  // Polarity silver-grey negative stripe
  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(190, 0, 42, 128);
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 28px "JetBrains Mono", monospace';
  ctx.fillText('−', 202, 42);
  ctx.fillText('−', 202, 92);

  ctx.fillStyle = '#e2e8f0';
  ctx.font = 'bold 24px "JetBrains Mono", monospace';
  ctx.fillText(`${capUf}µF`, 24, 54);
  ctx.font = '600 18px "JetBrains Mono", monospace';
  ctx.fillText('25V 105°C', 24, 88);
  return configureColorTex(new THREE.CanvasTexture(c), maxAniso);
}

export function createBattery9VTexture(maxAniso: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#18181b';
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = '#d97706';
  ctx.fillRect(0, 0, 92, 256);
  ctx.fillStyle = '#fef3c7';
  ctx.font = 'bold 42px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('9V', 120, 108);
  ctx.font = 'bold 22px "JetBrains Mono", monospace';
  ctx.fillStyle = '#fbbf24';
  ctx.fillText('ALKALINE', 110, 146);
  ctx.fillStyle = '#f8fafc';
  ctx.font = '600 18px "JetBrains Mono", monospace';
  ctx.fillText('+    6LR61    −', 102, 210);
  return configureColorTex(new THREE.CanvasTexture(c), maxAniso);
}

export function createServoLabelTexture(maxAniso: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, 256, 128);
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 4;
  ctx.strokeRect(8, 8, 240, 112);
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 28px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('TowerPro SG90', 24, 52);
  ctx.fillStyle = '#38bdf8';
  ctx.font = '600 20px "JetBrains Mono", monospace';
  ctx.fillText('Micro Servo 9g', 24, 88);
  return configureColorTex(new THREE.CanvasTexture(c), maxAniso);
}

export function createAcousticMeshTexture(maxAniso: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(0, 0, 256, 256);

  ctx.fillStyle = '#94a3b8';
  for (let y = 16; y < 240; y += 14) {
    for (let x = 16; x < 240; x += 14) {
      const dx = x - 128;
      const dy = y - 128;
      if (dx * dx + dy * dy < 110 * 110) {
        ctx.beginPath();
        ctx.arc(x + ((y / 14) % 2) * 5, y, 3.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.arc(128, 128, 118, 0, Math.PI * 2);
  ctx.stroke();

  return configureColorTex(new THREE.CanvasTexture(c), maxAniso);
}

export function createDhtGrillTexture(maxAniso: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#0284c7';
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = '#0c4a6e';
  for (let row = 0; row < 5; row++) {
    for (let col = 0; col < 4; col++) {
      ctx.fillRect(28 + col * 54, 34 + row * 40, 38, 24);
    }
  }
  ctx.fillStyle = '#e0f2fe';
  ctx.font = 'bold 20px "JetBrains Mono", monospace';
  ctx.fillText('DHT11', 26, 244);
  return configureColorTex(new THREE.CanvasTexture(c), maxAniso);
}

export function createLdrFaceTexture(maxAniso: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#fef3c7';
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = '#b91c1c';
  ctx.lineWidth = 14;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(40, 64);
  for (let i = 0; i < 6; i++) {
    const y = 64 + i * 26;
    ctx.lineTo(i % 2 === 0 ? 216 : 40, y);
    if (i < 5) ctx.lineTo(i % 2 === 0 ? 216 : 40, y + 26);
  }
  ctx.stroke();
  return configureColorTex(new THREE.CanvasTexture(c), maxAniso);
}

export function createRfidCoilTexture(maxAniso: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 384;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#1d4ed8';
  ctx.fillRect(0, 0, 512, 384);

  ctx.strokeStyle = '#60a5fa';
  ctx.lineWidth = 5;
  for (let i = 0; i < 5; i++) {
    const pad = 28 + i * 14;
    ctx.strokeRect(pad, pad, 300 - pad * 2, 384 - pad * 2);
  }

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 26px "JetBrains Mono", monospace';
  ctx.fillText('RFID-RC522', 320, 74);
  ctx.font = '600 18px "JetBrains Mono", monospace';
  ctx.fillText('13.56 MHz SPI', 320, 108);
  return configureColorTex(new THREE.CanvasTexture(c), maxAniso);
}

export function createKeypadTexture(maxAniso: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, 512, 512);

  const keys = ['1', '2', '3', 'A', '4', '5', '6', 'B', '7', '8', '9', 'C', '*', '0', '#', 'D'];
  keys.forEach((k, idx) => {
    const r = Math.floor(idx / 4);
    const col = idx % 4;
    const x = 32 + col * 116;
    const y = 32 + r * 116;
    const isLetter = ['A', 'B', 'C', 'D'].includes(k);
    ctx.fillStyle = isLetter ? '#dc2626' : '#1e3a8a';
    ctx.fillRect(x, y, 100, 100);
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 3;
    ctx.strokeRect(x, y, 100, 100);
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 48px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(k, x + 50, y + 52);
  });

  return configureColorTex(new THREE.CanvasTexture(c), maxAniso);
}

export function drawLcdScreen(
  canvas: HTMLCanvasElement,
  lines: [string, string],
  backlight: boolean
) {
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = backlight ? '#74a116' : '#243018';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 16; col++) {
      ctx.fillStyle = backlight ? 'rgba(15, 28, 5, 0.08)' : 'rgba(0, 0, 0, 0.14)';
      ctx.fillRect(14 + col * 30, 16 + row * 48, 25, 38);
    }
  }

  ctx.fillStyle = backlight ? '#0f1c05' : '#4a5a38';
  ctx.font = 'bold 34px "JetBrains Mono", monospace';
  ctx.textBaseline = 'top';
  ctx.fillText((lines[0] || '').slice(0, 16), 16, 18);
  ctx.fillText((lines[1] || '').slice(0, 16), 16, 66);
}

export function drawOledScreen(canvas: HTMLCanvasElement, lines: string[]) {
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#020617';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#38bdf8';
  ctx.font = 'bold 20px "JetBrains Mono", monospace';
  ctx.textBaseline = 'top';
  lines.slice(0, 5).forEach((ln, idx) => {
    ctx.fillText(ln.slice(0, 18), 14, 14 + idx * 24);
  });
}

export function drawTftScreen(canvas: HTMLCanvasElement, lines: string[], lit: boolean) {
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = lit ? '#031525' : '#090d14';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  if (!lit) return;

  ctx.strokeStyle = '#0ea5e9';
  ctx.lineWidth = 4;
  ctx.strokeRect(8, 8, canvas.width - 16, canvas.height - 16);

  ctx.fillStyle = '#22d3ee';
  ctx.font = 'bold 22px "JetBrains Mono", monospace';
  ctx.textBaseline = 'top';
  const list = lines.length > 0 ? lines : ['ILI9341 320x240', 'SPI TFT PANEL'];
  list.slice(0, 6).forEach((ln, idx) => {
    ctx.fillText(ln.slice(0, 22), 20, 22 + idx * 30);
  });
}
