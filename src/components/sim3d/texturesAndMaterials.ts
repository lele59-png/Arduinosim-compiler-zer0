import * as THREE from 'three';
import type { BoardDefinition, BreadboardColor } from '../../types/models';
import {
  BB_COLS,
  BB_HEIGHT,
  BB_PITCH,
  BB_WIDTH,
  BOARD_H,
  BOARD_W,
  BOARD_X,
  BOARD_Y,
  getBoardPins,
} from '../../sim/breadboardLayout';

export function detectSoftwareWebGl(): boolean {
  if (typeof document === 'undefined') return true;
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export function detectLowPowerDevice(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  const coarse = Boolean(window.matchMedia?.('(pointer: coarse)').matches);
  const mobileUa = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(
    navigator.userAgent || ''
  );
  const lowCores = typeof navigator.hardwareConcurrency === 'number' && navigator.hardwareConcurrency <= 4;
  const mem = (navigator as unknown as { deviceMemory?: number }).deviceMemory;
  const lowMem = typeof mem === 'number' && mem <= 4;
  return coarse || mobileUa || lowCores || lowMem;
}

const SHARED_TEXTURE_CACHE = new Map<string, THREE.CanvasTexture>();

function getSharedTexture(
  key: string,
  maxAniso: number,
  build: () => THREE.CanvasTexture
): THREE.CanvasTexture {
  const existing = SHARED_TEXTURE_CACHE.get(key);
  if (existing) {
    const nextAniso = Math.max(1, maxAniso);
    if (existing.anisotropy < nextAniso) {
      existing.anisotropy = nextAniso;
      existing.needsUpdate = true;
    }
    return existing;
  }
  const tex = build();
  tex.userData = { ...(tex.userData || {}), shared: true };
  SHARED_TEXTURE_CACHE.set(key, tex);
  return tex;
}

export function createCanvasTexture(
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  maxAnisotropy: number,
  isColor = true
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    draw(ctx, width, height);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = Math.max(1, maxAnisotropy);
  tex.needsUpdate = true;
  return tex;
}

export function createNormalMapFromHeightCanvas(
  heightCanvas: HTMLCanvasElement,
  maxAniso: number,
  strength = 2.4,
  repeat?: [number, number]
): THREE.CanvasTexture {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const srcCtx = heightCanvas.getContext('2d');
  const outCanvas = document.createElement('canvas');
  outCanvas.width = w;
  outCanvas.height = h;
  const outCtx = outCanvas.getContext('2d');
  if (srcCtx && outCtx) {
    const srcData = srcCtx.getImageData(0, 0, w, h).data;
    const outImg = outCtx.createImageData(w, h);
    const dst = outImg.data;
    const sample = (x: number, y: number): number => {
      const cx = (x + w) % w;
      const cy = (y + h) % h;
      return srcData[(cy * w + cx) * 4] / 255;
    };
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const tl = sample(x - 1, y - 1);
        const l = sample(x - 1, y);
        const bl = sample(x - 1, y + 1);
        const t = sample(x, y - 1);
        const b = sample(x, y + 1);
        const tr = sample(x + 1, y - 1);
        const r = sample(x + 1, y);
        const br = sample(x + 1, y + 1);

        const dX = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
        const dY = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
        let nx = -dX;
        let ny = -dY;
        let nz = 1.0;
        const len = Math.hypot(nx, ny, nz) || 1;
        nx /= len;
        ny /= len;
        nz /= len;

        const idx = (y * w + x) * 4;
        dst[idx] = Math.round((nx * 0.5 + 0.5) * 255);
        dst[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
        dst[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
        dst[idx + 3] = 255;
      }
    }
    outCtx.putImageData(outImg, 0, 0);
  }
  const tex = new THREE.CanvasTexture(outCanvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.anisotropy = Math.max(1, maxAniso);
  if (repeat) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeat[0], repeat[1]);
  }
  tex.needsUpdate = true;
  return tex;
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  return getSharedTexture('contact_shadow', 2, () =>
    createCanvasTexture(
      192,
      192,
      (ctx, w, h) => {
        ctx.clearRect(0, 0, w, h);
        const cx = w / 2;
        const cy = h / 2;
        for (let i = 14; i >= 1; i--) {
          const t = i / 14;
          const pad = 12 + (1 - t) * 22;
          const alpha = (1 - t) * 0.065;
          ctx.fillStyle = `rgba(2, 6, 23, ${alpha.toFixed(4)})`;
          ctx.beginPath();
          ctx.roundRect(pad, pad, w - pad * 2, h - pad * 2, 20 + (1 - t) * 16);
          ctx.fill();
        }
        const radial = ctx.createRadialGradient(cx, cy, w * 0.14, cx, cy, w * 0.48);
        radial.addColorStop(0, 'rgba(2, 6, 23, 0.28)');
        radial.addColorStop(0.65, 'rgba(2, 6, 23, 0.11)');
        radial.addColorStop(1, 'rgba(2, 6, 23, 0)');
        ctx.fillStyle = radial;
        ctx.fillRect(0, 0, w, h);
      },
      2,
      true
    )
  );
}

export function createWorkbenchMatTexture(isDark: boolean, maxAniso: number): THREE.CanvasTexture {
  return getSharedTexture(`workbench_mat_${isDark ? 'dark' : 'light'}`, maxAniso, () => {
    const tex = createCanvasTexture(
      1024,
      1024,
      (ctx, w, h) => {
        const grad = ctx.createLinearGradient(0, 0, w, h);
        if (isDark) {
          grad.addColorStop(0, '#0d1826');
          grad.addColorStop(0.5, '#111f2e');
          grad.addColorStop(1, '#0b1521');
        } else {
          grad.addColorStop(0, '#d7e1ec');
          grad.addColorStop(0.5, '#e2e9f1');
          grad.addColorStop(1, '#cfdbe8');
        }
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);

        // Subtle anti-static ESD rubber grain
        for (let i = 0; i < 6000; i++) {
          const x = (i * 197.3) % w;
          const y = (i * 431.7) % h;
          ctx.fillStyle = isDark
            ? i % 2 === 0
              ? 'rgba(255,255,255,0.022)'
              : 'rgba(0,0,0,0.08)'
            : i % 2 === 0
            ? 'rgba(255,255,255,0.24)'
            : 'rgba(15,23,42,0.032)';
          ctx.fillRect(x, y, 2, 2);
        }

        // Precision cutting mat grid
        const major = 128;
        const minor = 32;

        ctx.strokeStyle = isDark ? 'rgba(56, 189, 248, 0.085)' : 'rgba(15, 23, 42, 0.065)';
        ctx.lineWidth = 1;
        for (let x = 0; x <= w; x += minor) {
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x, h);
          ctx.stroke();
        }
        for (let y = 0; y <= h; y += minor) {
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(w, y);
          ctx.stroke();
        }

        ctx.strokeStyle = isDark ? 'rgba(45, 212, 191, 0.19)' : 'rgba(15, 118, 110, 0.18)';
        ctx.lineWidth = 1.6;
        for (let x = 0; x <= w; x += major) {
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x, h);
          ctx.stroke();
          for (let y = 0; y <= h; y += major) {
            ctx.beginPath();
            ctx.moveTo(x - 6, y);
            ctx.lineTo(x + 6, y);
            ctx.moveTo(x, y - 6);
            ctx.lineTo(x, y + 6);
            ctx.stroke();
          }
        }
        for (let y = 0; y <= h; y += major) {
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(w, y);
          ctx.stroke();
        }

        // Subtle millimeter border ruler ticks on mat seam
        ctx.fillStyle = isDark ? 'rgba(148, 163, 184, 0.28)' : 'rgba(51, 65, 85, 0.3)';
        ctx.font = 'bold 14px "JetBrains Mono", monospace';
        for (let i = 1; i < 8; i++) {
          ctx.fillText(`${i * 10}`, i * major + 6, 18);
        }
      },
      maxAniso,
      true
    );
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(3, 3);
    return tex;
  });
}

export function createWorkbenchBumpTexture(maxAniso: number): THREE.CanvasTexture {
  const tex = createCanvasTexture(
    512,
    512,
    (ctx, w, h) => {
      ctx.fillStyle = '#808080';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 7000; i++) {
        const x = (i * 139.7) % w;
        const y = (i * 317.3) % h;
        const v = 112 + ((i * 53) % 34);
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect(x, y, 2, 2);
      }
      ctx.strokeStyle = '#6f6f6f';
      ctx.lineWidth = 1;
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
    },
    maxAniso,
    false
  );
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 6);
  return tex;
}

export function createWorkbenchNormalTexture(maxAniso: number): THREE.CanvasTexture {
  return getSharedTexture('workbench_normal', maxAniso, () => {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#808080';
      ctx.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 3200; i++) {
        const x = (i * 139.7) % 256;
        const y = (i * 317.3) % 256;
        const v = 114 + ((i * 53) % 30);
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect(x, y, 2, 2);
      }
      ctx.strokeStyle = '#5a5a5a';
      ctx.lineWidth = 1.5;
      for (let x = 0; x <= 256; x += 64) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, 256);
        ctx.stroke();
      }
      for (let y = 0; y <= 256; y += 64) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(256, y);
        ctx.stroke();
      }
    }
    return createNormalMapFromHeightCanvas(c, maxAniso, 1.8, [8, 8]);
  });
}

export function createPlasticRoughnessTexture(maxAniso: number): THREE.CanvasTexture {
  return getSharedTexture('plastic_roughness', maxAniso, () => {
    const tex = createCanvasTexture(
      128,
      128,
      (ctx, w, h) => {
        ctx.fillStyle = '#929292';
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 2000; i++) {
          const x = (i * 89.7) % w;
          const y = (i * 151.3) % h;
          const v = 118 + ((i * 37) % 58);
          ctx.fillStyle = `rgb(${v},${v},${v})`;
          ctx.fillRect(x, y, 2, 2);
        }
      },
      maxAniso,
      false
    );
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(4, 2);
    return tex;
  });
}

export function createPlasticBumpTexture(maxAniso: number): THREE.CanvasTexture {
  return getSharedTexture('plastic_bump', maxAniso, () => {
    const tex = createCanvasTexture(
      128,
      128,
      (ctx, w, h) => {
        ctx.fillStyle = '#808080';
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 2200; i++) {
          const x = (i * 73.1) % w;
          const y = (i * 193.7) % h;
          const v = 115 + ((i * 29) % 26);
          ctx.fillStyle = `rgb(${v},${v},${v})`;
          ctx.fillRect(x, y, 1.5, 1.5);
        }
      },
      maxAniso,
      false
    );
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(4, 3);
    return tex;
  });
}

export function createPlasticNormalTexture(maxAniso: number): THREE.CanvasTexture {
  return getSharedTexture('plastic_normal', maxAniso, () => {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#808080';
      ctx.fillRect(0, 0, 128, 128);
      for (let i = 0; i < 2400; i++) {
        const x = (i * 73.1) % 128;
        const y = (i * 193.7) % 128;
        const v = 112 + ((i * 29) % 32);
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect(x, y, 2, 2);
      }
    }
    return createNormalMapFromHeightCanvas(c, maxAniso, 1.25, [4, 3]);
  });
}

export function createBrushedMetalBumpTexture(maxAniso: number): THREE.CanvasTexture {
  return getSharedTexture('brushed_metal_bump', maxAniso, () => {
    const tex = createCanvasTexture(
      128,
      128,
      (ctx, w, h) => {
        ctx.fillStyle = '#808080';
        ctx.fillRect(0, 0, w, h);
        for (let y = 0; y < h; y++) {
          const shade = 114 + ((y * 37 + (y % 7) * 19) % 30);
          ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
          ctx.fillRect(0, y, w, 1);
        }
        for (let i = 0; i < 160; i++) {
          const x = (i * 61.3) % w;
          const y = (i * 97.1) % h;
          const len = 24 + ((i * 23) % 60);
          ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.12)';
          ctx.fillRect(x, y, len, 1);
        }
      },
      maxAniso,
      false
    );
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    return tex;
  });
}

export function createBrushedMetalNormalTexture(maxAniso: number): THREE.CanvasTexture {
  return getSharedTexture('brushed_metal_normal', maxAniso, () => {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#808080';
      ctx.fillRect(0, 0, 128, 128);
      for (let y = 0; y < 128; y++) {
        const shade = 114 + ((y * 37 + (y % 7) * 19) % 30);
        ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
        ctx.fillRect(0, y, 128, 1);
      }
      for (let i = 0; i < 180; i++) {
        const x = (i * 61.3) % 128;
        const y = (i * 97.1) % 128;
        const len = 20 + ((i * 23) % 60);
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.16)' : 'rgba(0,0,0,0.16)';
        ctx.fillRect(x, y, len, 1);
      }
    }
    return createNormalMapFromHeightCanvas(c, maxAniso, 1.35, [1, 1]);
  });
}

const BB_3D_TEX_PALETTES: Record<
  BreadboardColor,
  {
    gradTop: string;
    gradMid: string;
    gradBot: string;
    grainLight: string;
    grainDark: string;
    redRail: string;
    blueRail: string;
    rowLabel: string;
    colLabel: string;
    socketRim: string;
  }
> = {
  WHITE: {
    gradTop: '#f5f4ee',
    gradMid: '#edece4',
    gradBot: '#e6e4da',
    grainLight: 'rgba(255,255,255,0.22)',
    grainDark: 'rgba(0,0,0,0.025)',
    redRail: '#dc2626',
    blueRail: '#2563eb',
    rowLabel: '#334155',
    colLabel: '#475569',
    socketRim: 'rgba(15, 23, 42, 0.22)',
  },
  BLACK: {
    gradTop: '#242936',
    gradMid: '#1c212b',
    gradBot: '#161a22',
    grainLight: 'rgba(255,255,255,0.04)',
    grainDark: 'rgba(0,0,0,0.18)',
    redRail: '#f87171',
    blueRail: '#60a5fa',
    rowLabel: '#94a3b8',
    colLabel: '#cbd5e1',
    socketRim: 'rgba(2, 6, 23, 0.72)',
  },
  BLUE: {
    gradTop: '#244d8f',
    gradMid: '#1d4078',
    gradBot: '#173463',
    grainLight: 'rgba(255,255,255,0.06)',
    grainDark: 'rgba(0,0,0,0.14)',
    redRail: '#fb7185',
    blueRail: '#7dd3fc',
    rowLabel: '#dbeafe',
    colLabel: '#bfdbfe',
    socketRim: 'rgba(6, 16, 38, 0.65)',
  },
  GREEN: {
    gradTop: '#206b49',
    gradMid: '#18573b',
    gradBot: '#134730',
    grainLight: 'rgba(255,255,255,0.06)',
    grainDark: 'rgba(0,0,0,0.14)',
    redRail: '#f87171',
    blueRail: '#60a5fa',
    rowLabel: '#dcfce7',
    colLabel: '#bbf7d0',
    socketRim: 'rgba(4, 24, 14, 0.65)',
  },
};

export function createBreadboardBankTexture(
  bank: 'top' | 'bot',
  maxAniso: number,
  breadboardColor: BreadboardColor = 'WHITE'
): THREE.CanvasTexture {
  const pal = BB_3D_TEX_PALETTES[breadboardColor] ?? BB_3D_TEX_PALETTES.WHITE;
  return getSharedTexture(`bb_bank_${bank}_${breadboardColor}`, maxAniso, () =>
    createCanvasTexture(
      1024,
      256,
      (ctx, w, h) => {
        const bankSpan = BB_HEIGHT * 0.47;
        const yMin = bank === 'top' ? 0 : BB_HEIGHT - bankSpan;
        const sx = w / BB_WIDTH;
        const sy = h / bankSpan;

        const grad = ctx.createLinearGradient(0, 0, 0, h);
        grad.addColorStop(0, pal.gradTop);
        grad.addColorStop(0.5, pal.gradMid);
        grad.addColorStop(1, pal.gradBot);
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);

        for (let i = 0; i < 1600; i++) {
          const x = (i * 137.1) % w;
          const y = (i * 271.9) % h;
          ctx.fillStyle = i % 2 === 0 ? pal.grainLight : pal.grainDark;
          ctx.fillRect(x, y, 2, 2);
        }

        // Power rail colored stripes
        const rails: Array<{ yOffset: number; color: string }> =
          bank === 'top'
            ? [
                { yOffset: 6, color: pal.redRail },
                { yOffset: 38, color: pal.blueRail },
              ]
            : [
                { yOffset: 226, color: pal.redRail },
                { yOffset: 258, color: pal.blueRail },
              ];
        for (const r of rails) {
          ctx.strokeStyle = r.color;
          ctx.lineWidth = 3.5;
          ctx.beginPath();
          ctx.moveTo(24, (r.yOffset - yMin) * sy);
          ctx.lineTo(w - 24, (r.yOffset - yMin) * sy);
          ctx.stroke();
        }

        ctx.font = 'bold 19px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const plusY = ((bank === 'top' ? 14 : 234) - yMin) * sy;
        const minusY = ((bank === 'top' ? 30 : 250) - yMin) * sy;
        ctx.fillStyle = pal.redRail;
        ctx.fillText('+', 13, plusY);
        ctx.fillText('+', w - 13, plusY);
        ctx.fillStyle = pal.blueRail;
        ctx.fillText('-', 13, minusY);
        ctx.fillText('-', w - 13, minusY);

        const rows =
          bank === 'top'
            ? [
                { lbl: 'A', y: 54 },
                { lbl: 'B', y: 70 },
                { lbl: 'C', y: 86 },
                { lbl: 'D', y: 102 },
                { lbl: 'E', y: 118 },
              ]
            : [
                { lbl: 'F', y: 146 },
                { lbl: 'G', y: 162 },
                { lbl: 'H', y: 178 },
                { lbl: 'I', y: 194 },
                { lbl: 'J', y: 210 },
              ];
        ctx.fillStyle = pal.rowLabel;
        ctx.font = 'bold 13px "JetBrains Mono", monospace';
        for (const r of rows) {
          const py = (r.y - yMin) * sy;
          ctx.fillText(r.lbl, 13, py);
          ctx.fillText(r.lbl, w - 13, py);
        }

        const numY = ((bank === 'top' ? 43 : 221) - yMin) * sy;
        ctx.fillStyle = pal.colLabel;
        for (let c = 1; c <= BB_COLS; c++) {
          if (c === 1 || c % 5 === 0) {
            const cx = (16 + (c - 1) * BB_PITCH) * sx;
            ctx.fillText(String(c), cx, numY);
          }
        }

        // Outer chamfer rim shading around each socket entry
        const rowOffsets =
          bank === 'top' ? [14, 30, 54, 70, 86, 102, 118] : [146, 162, 178, 194, 210, 234, 250];
        for (let c = 1; c <= BB_COLS; c++) {
          const cx = (16 + (c - 1) * BB_PITCH) * sx;
          for (const dy of rowOffsets) {
            const cy = (dy - yMin) * sy;
            ctx.fillStyle = pal.socketRim;
            ctx.fillRect(cx - 7.5, cy - 7.5, 15, 15);
          }
        }
      },
      maxAniso,
      true
    )
  );
}

export function createBreadboardBankNormalTexture(
  bank: 'top' | 'bot',
  maxAniso: number
): THREE.CanvasTexture {
  return getSharedTexture(`bb_bank_norm_${bank}`, maxAniso, () => {
    const c = document.createElement('canvas');
    c.width = 768;
    c.height = 192;
    const ctx = c.getContext('2d');
  if (ctx) {
    const bankSpan = BB_HEIGHT * 0.47;
    const yMin = bank === 'top' ? 0 : BB_HEIGHT - bankSpan;
    const sx = c.width / BB_WIDTH;
    const sy = c.height / bankSpan;

    ctx.fillStyle = '#a4a4a4';
    ctx.fillRect(0, 0, c.width, c.height);

    for (let i = 0; i < 2400; i++) {
      const x = (i * 173.1) % c.width;
      const y = (i * 293.7) % c.height;
      const v = 154 + ((i * 29) % 20);
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(x, y, 2, 2);
    }

    const rowOffsets =
      bank === 'top' ? [14, 30, 54, 70, 86, 102, 118] : [146, 162, 178, 194, 210, 234, 250];
    for (let cIdx = 1; cIdx <= BB_COLS; cIdx++) {
      const cx = (16 + (cIdx - 1) * BB_PITCH) * sx;
      for (const dy of rowOffsets) {
        const cy = (dy - yMin) * sy;
        // Two-step funnel chamfer for crisp normal catchlights around every socket!
        ctx.fillStyle = '#686868';
        ctx.fillRect(cx - 8, cy - 8, 16, 16);
        ctx.fillStyle = '#202020';
        ctx.fillRect(cx - 5.5, cy - 5.5, 11, 11);
      }
    }
    }
    return createNormalMapFromHeightCanvas(c, maxAniso, 2.8);
  });
}

export function createPcbTexture(board: BoardDefinition, maxAniso: number): THREE.CanvasTexture {
  return getSharedTexture(`pcb_tex_${board.id}`, maxAniso, () =>
    createCanvasTexture(
      1024,
      720,
    (ctx, w, h) => {
      const sx = w / BOARD_W;
      const sy = h / BOARD_H;
      const baseColor = board.pcbColor || (board.family === 'esp32' ? '#1b2638' : '#006d77');

      ctx.fillStyle = baseColor;
      ctx.fillRect(0, 0, w, h);

      // Subtle copper ground-pour shading & FR4 fiberglass crosshatch weave
      ctx.strokeStyle = 'rgba(255,255,255,0.038)';
      ctx.lineWidth = 1;
      for (let x = 0; x < w; x += 6) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
      }
      for (let y = 0; y < h; y += 6) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }

      // Copper PCB bus traces under solder mask (realistic 45-degree bends)
      ctx.strokeStyle = 'rgba(255,255,255,0.14)';
      ctx.lineWidth = 3;
      const pins = getBoardPins(board);
      for (let i = 0; i < pins.length; i++) {
        const bp = pins[i];
        const px = (bp.x - BOARD_X) * sx;
        const py = (bp.y - BOARD_Y) * sy;
        const dir = bp.side === 'top' ? 1 : -1;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(px, py + dir * 68);
        ctx.lineTo(w * 0.52 + (i - pins.length / 2) * 8, h * 0.5 + dir * 24);
        ctx.stroke();

        // Tiny gold via holes along trace routes
        ctx.fillStyle = '#eab308';
        ctx.beginPath();
        ctx.arc(px, py + dir * 68, 3.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#090d16';
        ctx.beginPath();
        ctx.arc(px, py + dir * 68, 1.5, 0, Math.PI * 2);
        ctx.fill();
      }

      // Silkscreen frame & mounting holes (gold ENIG rings)
      ctx.strokeStyle = 'rgba(255,255,255,0.62)';
      ctx.lineWidth = 2.5;
      ctx.strokeRect(12, 12, w - 24, h - 24);

      const mountHoles: Array<[number, number]> = [
        [30, 30],
        [w - 30, 30],
        [w - 30, h - 30],
        [30, h - 30],
      ];
      for (const [mx, my] of mountHoles) {
        ctx.fillStyle = '#facc15';
        ctx.beginPath();
        ctx.arc(mx, my, 15, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#090d16';
        ctx.beginPath();
        ctx.arc(mx, my, 8, 0, Math.PI * 2);
        ctx.fill();
      }

      // Board Silkscreen Labels
      ctx.fillStyle = 'rgba(255,255,255,0.95)';
      ctx.font = 'bold 28px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(board.name.slice(0, 22), 115, h * 0.44);

      ctx.fillStyle = 'rgba(255,255,255,0.78)';
      ctx.font = 'bold 17px "JetBrains Mono", monospace';
      ctx.fillText(
        `${board.mcu} · ${Math.round(board.clockHz / 1e6)}MHz · ${board.voltage}V`,
        115,
        h * 0.50
      );

      // Pinout silkscreen labels tucked cleanly beside header strip
      ctx.font = 'bold 14px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      for (const bp of pins) {
        const px = (bp.x - BOARD_X) * sx;
        const py = (bp.y - BOARD_Y) * sy;
        ctx.fillStyle = 'rgba(255,255,255,0.92)';
        ctx.fillText(bp.pinName, px, bp.side === 'top' ? py + 32 : py - 24);
      }

      // SMD LED silkscreen labels
      ctx.fillStyle = 'rgba(255,255,255,0.88)';
      ctx.font = 'bold 13px "JetBrains Mono", monospace';
      ctx.textAlign = 'left';
      ctx.fillText('ON', 72 * sx, 27 * sy);
      ctx.fillText('L', 72 * sx, 46 * sy);
      ctx.fillText('TX', 72 * sx, 64 * sy);
      ctx.fillText('RX', 72 * sx, 82 * sy);
    },
    maxAniso,
    true
    )
  );
}

export function createPcbNormalTexture(board: BoardDefinition, maxAniso: number): THREE.CanvasTexture {
  return getSharedTexture(`pcb_norm_${board.id}`, maxAniso, () => {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 360;
    const ctx = c.getContext('2d');
  if (ctx) {
    const sx = c.width / BOARD_W;
    const sy = c.height / BOARD_H;
    ctx.fillStyle = '#707070';
    ctx.fillRect(0, 0, c.width, c.height);

    ctx.strokeStyle = '#848484';
    ctx.lineWidth = 1;
    for (let x = 0; x < c.width; x += 6) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, c.height);
      ctx.stroke();
    }
    for (let y = 0; y < c.height; y += 6) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(c.width, y);
      ctx.stroke();
    }

    ctx.strokeStyle = '#c4c4c4';
    ctx.lineWidth = 3.5;
    const pins = getBoardPins(board);
    for (let i = 0; i < pins.length; i++) {
      const bp = pins[i];
      const px = (bp.x - BOARD_X) * sx;
      const py = (bp.y - BOARD_Y) * sy;
      const dir = bp.side === 'top' ? 1 : -1;
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(px, py + dir * 68);
      ctx.lineTo(c.width * 0.52 + (i - pins.length / 2) * 8, c.height * 0.5 + dir * 24);
      ctx.stroke();

      ctx.fillStyle = '#dcdcdc';
      ctx.beginPath();
      ctx.arc(px, py + dir * 68, 4.4, 0, Math.PI * 2);
      ctx.fill();
    }
    }
    return createNormalMapFromHeightCanvas(c, maxAniso, 2.1);
  });
}

export function createRfShieldTexture(title: string, subtitle: string, maxAniso: number): THREE.CanvasTexture {
  return getSharedTexture(`rf_shield_${title}_${subtitle}`, maxAniso, () =>
    createCanvasTexture(
      512,
      512,
    (ctx, w, h) => {
      const g = ctx.createLinearGradient(0, 0, w, h);
      g.addColorStop(0, '#d8dee6');
      g.addColorStop(0.5, '#c5cdd8');
      g.addColorStop(1, '#aeb7c4');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);

      // Subtle brushed streaks
      for (let y = 0; y < h; y += 2) {
        ctx.fillStyle = y % 4 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.04)';
        ctx.fillRect(0, y, w, 1);
      }

      // Stamped perimeter bevel
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.25)';
      ctx.lineWidth = 6;
      ctx.strokeRect(20, 20, w - 40, h - 40);

      // Wi-Fi arc badge
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 8;
      for (let r = 24; r <= 72; r += 24) {
        ctx.beginPath();
        ctx.arc(w / 2, 165, r, Math.PI * 1.25, Math.PI * 1.75);
        ctx.stroke();
      }
      ctx.fillStyle = '#334155';
      ctx.beginPath();
      ctx.arc(w / 2, 175, 8, 0, Math.PI * 2);
      ctx.fill();

      // Laser-etched engraving
      ctx.fillStyle = '#1e293b';
      ctx.font = 'bold 42px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(title, w / 2, 265);
      ctx.font = 'bold 24px "JetBrains Mono", monospace';
      ctx.fillStyle = '#334155';
      ctx.fillText(subtitle, w / 2, 315);
      ctx.font = '20px "JetBrains Mono", monospace';
      ctx.fillText('FCC ID · CE · ISM 2.4GHz', w / 2, 375);

      // Pin 1 dimple
      ctx.fillStyle = '#475569';
      ctx.beginPath();
      ctx.arc(62, 62, 12, 0, Math.PI * 2);
      ctx.fill();
    },
    maxAniso,
    true
    )
  );
}

export function createIcPackageTexture(label: string, sub: string, maxAniso: number): THREE.CanvasTexture {
  return getSharedTexture(`ic_pkg_${label}_${sub}`, maxAniso, () =>
    createCanvasTexture(
      512,
      256,
    (ctx, w, h) => {
      ctx.fillStyle = '#141923';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 2200; i++) {
        const x = (i * 137.9) % w;
        const y = (i * 89.3) % h;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.08)';
        ctx.fillRect(x, y, 2, 2);
      }

      // Pin-1 semicircular notch & dot
      ctx.fillStyle = '#090d14';
      ctx.beginPath();
      ctx.arc(0, h / 2, 30, -Math.PI / 2, Math.PI / 2);
      ctx.fill();
      ctx.fillStyle = '#475569';
      ctx.beginPath();
      ctx.arc(54, h - 42, 11, 0, Math.PI * 2);
      ctx.fill();

      // Laser-etched matte silver typography
      ctx.fillStyle = '#cbd5e1';
      ctx.font = 'bold 34px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, w / 2 + 8, h * 0.42);
      ctx.fillStyle = '#94a3b8';
      ctx.font = '22px "JetBrains Mono", monospace';
      ctx.fillText(sub, w / 2 + 8, h * 0.68);
    },
    maxAniso,
    true
    )
  );
}

const EIA_BAND_COLORS = [
  '#111827', // 0 Black
  '#78350f', // 1 Brown
  '#dc2626', // 2 Red
  '#f97316', // 3 Orange
  '#facc15', // 4 Yellow
  '#16a34a', // 5 Green
  '#2563eb', // 6 Blue
  '#9333ea', // 7 Violet
  '#64748b', // 8 Grey
  '#f8fafc', // 9 White
];

/**
 * NOTE: LatheGeometry maps U circumferentially (0..2pi) and V along the profile (canvas Y top..bottom).
 * Therefore color bands MUST be drawn horizontally across full width [0..w] along Y!
 */
export function createResistorBandTexture(ohms: number, maxAniso: number): THREE.CanvasTexture {
  const safeOhms = Math.max(1, Math.round(ohms));
  const str = String(safeOhms);
  const d1 = Math.min(9, Math.max(0, Number(str[0] || 2)));
  const d2 = Math.min(9, Math.max(0, Number(str[1] || 0)));
  const mult = Math.max(0, Math.min(7, str.length - 2));

  const bands = [
    EIA_BAND_COLORS[d1],
    EIA_BAND_COLORS[d2],
    EIA_BAND_COLORS[mult],
    '#eab308', // 5% Gold tolerance
  ];

  return getSharedTexture(`resistor_${d1}_${d2}_${mult}`, maxAniso, () =>
    createCanvasTexture(
      256,
      256,
      (ctx, w, h) => {
        // Beige 1/4W carbon film body with realistic end-cap ceramic shading along length (Y)
        const g = ctx.createLinearGradient(0, 0, 0, h);
        g.addColorStop(0, '#c6a772');
        g.addColorStop(0.18, '#ead6ae');
        g.addColorStop(0.5, '#dfc38d');
        g.addColorStop(0.82, '#ead6ae');
        g.addColorStop(1, '#c6a772');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);

        // Subtle ceramic lacquer grain
        for (let i = 0; i < 600; i++) {
          ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.03)';
          ctx.fillRect((i * 71) % w, (i * 113) % h, 2, 2);
        }

        // Circumferential color bands along V (Y axis)
        const yPositions = [46, 86, 122, 188];
        bands.forEach((col, idx) => {
          ctx.fillStyle = col;
          ctx.fillRect(0, yPositions[idx], w, 18);
          // Subtle glossy highlight strip inside band
          ctx.fillStyle = 'rgba(255,255,255,0.14)';
          ctx.fillRect(0, yPositions[idx] + 3, w, 4);
        });
      },
      maxAniso,
      true
    )
  );
}

export function createLdrTexture(maxAniso: number): THREE.CanvasTexture {
  return getSharedTexture('ldr', maxAniso, () =>
    createCanvasTexture(
      256,
      256,
      (ctx, w, h) => {
        const grad = ctx.createRadialGradient(w / 2, h / 2, 12, w / 2, h / 2, w / 2);
        grad.addColorStop(0, '#edd1a8');
        grad.addColorStop(0.85, '#dfba86');
        grad.addColorStop(1, '#b88e58');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);

        ctx.strokeStyle = '#b9380b';
        ctx.lineWidth = 13;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        for (let i = 0; i < 6; i++) {
          const y = 44 + i * 32;
          if (i === 0) ctx.moveTo(46, y);
          else ctx.lineTo(i % 2 === 0 ? 46 : w - 46, y);
          ctx.lineTo(i % 2 === 0 ? w - 46 : 46, y);
        }
        ctx.stroke();

        // Tiny metallic terminal edge electrodes
        ctx.fillStyle = '#cbd5e1';
        ctx.fillRect(38, 12, 24, 18);
        ctx.fillRect(w - 62, h - 30, 24, 18);
      },
      maxAniso,
      true
    )
  );
}

export function createUltrasonicMeshTexture(maxAniso: number): THREE.CanvasTexture {
  return getSharedTexture('ultrasonic_mesh', maxAniso, () =>
    createCanvasTexture(
      256,
      256,
      (ctx, w, h) => {
        const cx = w / 2;
        const cy = h / 2;
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(0, 0, w, h);

        // Perforated honeycomb grille holes
        ctx.fillStyle = '#020617';
        for (let y = 14; y < h; y += 20) {
          for (let x = 14; x < w; x += 20) {
            const offset = (Math.floor(y / 20) % 2) * 10;
            ctx.beginPath();
            ctx.arc((x + offset) % w, y, 6.2, 0, Math.PI * 2);
            ctx.fill();
          }
        }

        // Metallic acoustic mesh ring outline
        ctx.strokeStyle = '#94a3b8';
        ctx.lineWidth = 16;
        ctx.beginPath();
        ctx.arc(cx, cy, w * 0.45, 0, Math.PI * 2);
        ctx.stroke();

        // Inner silver piezo cone glint
        ctx.strokeStyle = 'rgba(226, 232, 240, 0.32)';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(cx, cy, w * 0.24, 0, Math.PI * 2);
        ctx.stroke();
      },
      maxAniso,
      true
    )
  );
}

export function createUltrasonicPcbTexture(isBack: boolean, maxAniso: number): THREE.CanvasTexture {
  return getSharedTexture(`ultrasonic_pcb_${isBack ? 'back' : 'front'}`, maxAniso, () =>
    createCanvasTexture(
      512,
      256,
      (ctx, w, h) => {
        ctx.fillStyle = '#1d4ed8';
        ctx.fillRect(0, 0, w, h);

        // Subtle copper traces
        ctx.strokeStyle = 'rgba(147, 197, 253, 0.2)';
        ctx.lineWidth = 3;
        ctx.strokeRect(12, 12, w - 24, h - 24);
        for (let i = 0; i < 6; i++) {
          ctx.beginPath();
          ctx.moveTo(64 + i * 70, 20);
          ctx.lineTo(84 + i * 70, h - 20);
          ctx.stroke();
        }

        ctx.fillStyle = '#f8fafc';
        ctx.textAlign = 'center';
        if (!isBack) {
          ctx.font = 'bold 34px "JetBrains Mono", monospace';
          ctx.fillText('HC-SR04', w / 2, 48);
          ctx.font = 'bold 26px "JetBrains Mono", monospace';
          ctx.fillText('T', 68, 44);
          ctx.fillText('R', w - 68, 44);
          ctx.font = 'bold 18px "JetBrains Mono", monospace';
          ctx.fillText('VCC  TRIG  ECHO  GND', w / 2, h - 22);
        } else {
          ctx.font = 'bold 22px "JetBrains Mono", monospace';
          ctx.fillText('4.000MHz', w / 2, 42);
          ctx.font = 'bold 18px "JetBrains Mono", monospace';
          ctx.fillText('VCC  TRIG  ECHO  GND', w / 2, h - 22);
        }
      },
      maxAniso,
      true
    )
  );
}

export function createDhtGrilleTexture(maxAniso: number): THREE.CanvasTexture {
  return getSharedTexture('dht_grille', maxAniso, () =>
    createCanvasTexture(
      256,
      256,
      (ctx, w, h) => {
        ctx.fillStyle = '#0284c7';
        ctx.fillRect(0, 0, w, h);
        const pad = 26;
        const cell = (w - pad * 2) / 5;
        for (let r = 0; r < 5; r++) {
          for (let c = 0; c < 5; c++) {
            ctx.fillStyle = '#082f49';
            ctx.fillRect(pad + c * cell + 5, pad + r * cell + 5, cell - 10, cell - 10);
            ctx.strokeStyle = '#38bdf8';
            ctx.lineWidth = 1.5;
            ctx.strokeRect(pad + c * cell + 5, pad + r * cell + 5, cell - 10, cell - 10);
          }
        }
      },
      maxAniso,
      true
    )
  );
}

export function createRfidAntennaTexture(maxAniso: number): THREE.CanvasTexture {
  return getSharedTexture('rfid_antenna', maxAniso, () =>
    createCanvasTexture(
      512,
      360,
      (ctx, w, h) => {
        ctx.fillStyle = '#1e40af';
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = 'rgba(191, 219, 254, 0.8)';
        ctx.lineWidth = 4;
        for (let i = 0; i < 7; i++) {
          const inset = 18 + i * 10;
          ctx.strokeRect(inset, inset, w * 0.54 - inset * 2, h - inset * 2);
        }
        ctx.fillStyle = '#f8fafc';
        ctx.font = 'bold 26px "JetBrains Mono", monospace';
        ctx.fillText('RFID-RC522', w * 0.57, 66);
        ctx.font = 'bold 16px "JetBrains Mono", monospace';
        ctx.fillStyle = '#bfdbfe';
        ctx.fillText('13.56 MHz SPI', w * 0.57, 98);
        ctx.font = '14px "JetBrains Mono", monospace';
        ctx.fillText('SDA SCK MOSI MISO IRQ GND RST 3.3V', 26, h - 18);
      },
      maxAniso,
      true
    )
  );
}

export function createRelayTopTexture(maxAniso: number): THREE.CanvasTexture {
  return getSharedTexture('relay_top', maxAniso, () =>
    createCanvasTexture(
      256,
      256,
      (ctx, w, h) => {
        ctx.fillStyle = '#0284c7';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#f8fafc';
        ctx.font = 'bold 34px "Plus Jakarta Sans", sans-serif';
        ctx.fillText('SONGLE', 24, 58);
        ctx.font = 'bold 20px "JetBrains Mono", monospace';
        ctx.fillText('SRD-05VDC-SL-C', 24, 102);
        ctx.font = '18px "JetBrains Mono", monospace';
        ctx.fillText('10A 250VAC / 30VDC', 24, 148);
        ctx.strokeStyle = '#f8fafc';
        ctx.lineWidth = 3;
        ctx.strokeRect(22, 174, 62, 42);
      },
      maxAniso,
      true
    )
  );
}

export function createServoLabelTexture(maxAniso: number): THREE.CanvasTexture {
  return getSharedTexture('servo_label', maxAniso, () =>
    createCanvasTexture(
      256,
      128,
      (ctx, w, h) => {
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 4;
        ctx.strokeRect(4, 4, w - 8, h - 8);
        ctx.fillStyle = '#f8fafc';
        ctx.font = 'bold 28px "Plus Jakarta Sans", sans-serif';
        ctx.fillText('TowerPro™', 18, 44);
        ctx.fillStyle = '#38bdf8';
        ctx.font = 'bold 26px "JetBrains Mono", monospace';
        ctx.fillText('SG90', 18, 86);
        ctx.fillStyle = '#cbd5e1';
        ctx.font = 'bold 18px "JetBrains Mono", monospace';
        ctx.fillText('Micro Servo 9g', 96, 86);
      },
      maxAniso,
      true
    )
  );
}

export function createBatterySideTexture(maxAniso: number): THREE.CanvasTexture {
  return getSharedTexture('battery_side', maxAniso, () =>
    createCanvasTexture(
      256,
      256,
      (ctx, w, h) => {
        ctx.fillStyle = '#18181b';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#d97706';
        ctx.fillRect(0, 0, w, 78);
        ctx.fillStyle = '#f59e0b';
        ctx.fillRect(0, 74, w, 6);
        ctx.fillStyle = '#f8fafc';
        ctx.font = 'bold 54px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillText('9V', w / 2, 152);
        ctx.font = 'bold 19px "Plus Jakarta Sans", sans-serif';
        ctx.fillStyle = '#fbbf24';
        ctx.fillText('ALKALINE 6LR61', w / 2, 194);
        ctx.fillStyle = '#94a3b8';
        ctx.font = 'bold 14px "JetBrains Mono", monospace';
        ctx.fillText('+    6F22    -', w / 2, 232);
      },
      maxAniso,
      true
    )
  );
}

export function createBatteryTopTexture(maxAniso: number): THREE.CanvasTexture {
  return getSharedTexture('battery_top', maxAniso, () =>
    createCanvasTexture(
      256,
      160,
      (ctx, w, h) => {
        ctx.fillStyle = '#18181b';
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = '#3f3f46';
        ctx.lineWidth = 4;
        ctx.strokeRect(8, 8, w - 16, h - 16);
        ctx.fillStyle = '#facc15';
        ctx.font = 'bold 28px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('+', w * 0.25, h - 28);
        ctx.fillStyle = '#94a3b8';
        ctx.fillText('-', w * 0.75, h - 28);
      },
      maxAniso,
      true
    )
  );
}

export function createCapacitorTexture(maxAniso: number): THREE.CanvasTexture {
  return getSharedTexture('capacitor', maxAniso, () =>
    createCanvasTexture(
      256,
      256,
      (ctx, w, h) => {
        ctx.fillStyle = '#1e3a8a';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#cbd5e1';
        ctx.fillRect(w * 0.7, 0, 36, h);
        ctx.fillStyle = '#0f172a';
        ctx.font = 'bold 26px "JetBrains Mono", monospace';
        for (let y = 34; y < h; y += 52) {
          ctx.fillText('-', w * 0.7 + 11, y);
        }
        ctx.fillStyle = '#e2e8f0';
        ctx.font = 'bold 24px "JetBrains Mono", monospace';
        ctx.fillText('100µF', 22, 104);
        ctx.fillText('25V', 22, 142);
        ctx.font = '16px "JetBrains Mono", monospace';
        ctx.fillStyle = '#93c5fd';
        ctx.fillText('105°C', 22, 180);
      },
      maxAniso,
      true
    )
  );
}

export function createPotBodyTexture(maxAniso: number): THREE.CanvasTexture {
  return getSharedTexture('pot_body', maxAniso, () =>
    createCanvasTexture(
      256,
      256,
      (ctx, w, h) => {
        ctx.fillStyle = '#0369a1';
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = 'rgba(255,255,255,0.22)';
        ctx.lineWidth = 4;
        ctx.strokeRect(12, 12, w - 24, h - 24);
        ctx.fillStyle = '#e0f2fe';
        ctx.font = 'bold 34px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillText('B10K', w / 2, h - 34);
      },
      maxAniso,
      true
    )
  );
}

export function createSingleKeycapTexture(
  label: string,
  isLetter: boolean,
  isActive: boolean,
  maxAniso: number
): THREE.CanvasTexture {
  return getSharedTexture(`keycap_${label}_${isLetter}_${isActive}`, maxAniso, () =>
    createCanvasTexture(
      96,
      96,
      (ctx, w, h) => {
        ctx.fillStyle = isActive ? '#14b8a6' : isLetter ? '#b91c1c' : '#1e40af';
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = 'rgba(255,255,255,0.28)';
        ctx.lineWidth = 5;
        ctx.strokeRect(5, 5, w - 10, h - 10);
        ctx.fillStyle = '#f8fafc';
        ctx.font = 'bold 50px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, w / 2, h / 2 + 3);
      },
      maxAniso,
      true
    )
  );
}

export function createKeypadTexture(activeKey: string | null, maxAniso: number): THREE.CanvasTexture {
  const keys = [
    ['1', '2', '3', 'A'],
    ['4', '5', '6', 'B'],
    ['7', '8', '9', 'C'],
    ['*', '0', '#', 'D'],
  ];
  return getSharedTexture(`keypad_${activeKey ?? 'none'}`, maxAniso, () =>
    createCanvasTexture(
      512,
      512,
      (ctx, w, h) => {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, w, h);
      const pad = 28;
      const cellW = (w - pad * 2) / 4;
      const cellH = (h - pad * 2) / 4;
      for (let r = 0; r < 4; r++) {
        for (let c = 0; c < 4; c++) {
          const ch = keys[r][c];
          const isLetter = ['A', 'B', 'C', 'D'].includes(ch);
          const isActive = activeKey === ch;
          const x = pad + c * cellW + 8;
          const y = pad + r * cellH + 8;
          const kw = cellW - 16;
          const kh = cellH - 16;
          ctx.fillStyle = isActive ? '#14b8a6' : isLetter ? '#b91c1c' : '#1d4ed8';
          ctx.beginPath();
          ctx.roundRect(x, y, kw, kh, 14);
          ctx.fill();
          ctx.strokeStyle = 'rgba(255,255,255,0.34)';
          ctx.lineWidth = 3;
          ctx.stroke();
          ctx.fillStyle = '#f8fafc';
          ctx.font = 'bold 46px "JetBrains Mono", monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(ch, x + kw / 2, y + kh / 2 + 2);
        }
      }
    },
    maxAniso,
    true
    )
  );
}

export function drawLcdCanvas(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  lines: [string, string],
  backlight: boolean
): void {
  ctx.fillStyle = backlight ? '#84cc16' : '#2f3d1d';
  ctx.fillRect(0, 0, w, h);

  const cols = 16;
  const rows = 2;
  const cw = (w - 24) / cols;
  const ch = (h - 24) / rows;
  ctx.fillStyle = backlight ? 'rgba(15, 23, 42, 0.11)' : 'rgba(0,0,0,0.25)';
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      ctx.fillRect(12 + c * cw + 2, 12 + r * ch + 4, cw - 4, ch - 8);
    }
  }

  ctx.fillStyle = backlight ? '#0f172a' : '#84a98c';
  ctx.font = 'bold 34px "JetBrains Mono", monospace';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText((lines[0] || '').slice(0, 16), 16, 12 + ch * 0.5);
  ctx.fillText((lines[1] || '').slice(0, 16), 16, 12 + ch * 1.5);
}

export function drawOledCanvas(ctx: CanvasRenderingContext2D, w: number, h: number, lines: string[]): void {
  ctx.fillStyle = '#030712';
  ctx.fillRect(0, 0, w, h);

  const displayLines = lines.length > 0 ? lines.slice(0, 4) : ['SSD1306 128x64', 'I2C 0x3C Ready'];
  ctx.font = 'bold 28px "JetBrains Mono", monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  displayLines.forEach((ln, idx) => {
    ctx.fillStyle = idx === 0 ? '#fde047' : '#38bdf8';
    ctx.fillText(ln.slice(0, 18), 16, 16 + idx * 34);
  });
}

export function drawTftCanvas(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  lines: string[],
  lit: boolean
): void {
  ctx.fillStyle = lit ? '#0f172a' : '#020617';
  ctx.fillRect(0, 0, w, h);
  if (!lit) return;

  ctx.fillStyle = '#0284c7';
  ctx.fillRect(0, 0, w, 46);
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 24px "JetBrains Mono", monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('ILI9341 2.4" TFT', 16, 24);

  const body = lines.length > 0 ? lines.slice(0, 5) : ['SPI DISPLAY READY', '320 x 240 RGB565'];
  ctx.font = 'bold 22px "JetBrains Mono", monospace';
  ctx.fillStyle = '#38bdf8';
  body.forEach((ln, i) => {
    ctx.fillText(ln.slice(0, 22), 16, 72 + i * 32);
  });
}

export function drawSevenSegCanvas(ctx: CanvasRenderingContext2D, w: number, h: number, bits: number): void {
  ctx.fillStyle = '#18181b';
  ctx.fillRect(0, 0, w, h);

  const onCol = '#ef4444';
  const offCol = '#27272a';
  const segs: Array<{ bit: number; x: number; y: number; sw: number; sh: number }> = [
    { bit: 0, x: 56, y: 26, sw: 112, sh: 22 },
    { bit: 1, x: 168, y: 50, sw: 22, sh: 90 },
    { bit: 2, x: 168, y: 164, sw: 22, sh: 90 },
    { bit: 3, x: 56, y: 256, sw: 112, sh: 22 },
    { bit: 4, x: 34, y: 164, sw: 22, sh: 90 },
    { bit: 5, x: 34, y: 50, sw: 22, sh: 90 },
    { bit: 6, x: 56, y: 141, sw: 112, sh: 22 },
  ];

  for (const s of segs) {
    const lit = (bits & (1 << s.bit)) !== 0;
    ctx.fillStyle = lit ? onCol : offCol;
    ctx.beginPath();
    ctx.roundRect(s.x, s.y, s.sw, s.sh, 8);
    ctx.fill();
  }
  const dpLit = (bits & (1 << 7)) !== 0;
  ctx.fillStyle = dpLit ? onCol : offCol;
  ctx.beginPath();
  ctx.arc(216, 266, 13, 0, Math.PI * 2);
  ctx.fill();
}
