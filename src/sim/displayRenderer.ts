import type { DisplayDrawOp, DisplayFrameBuffer } from '../types/models';

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

export function freqToMusicalNote(freqHz: number): string {
  if (!Number.isFinite(freqHz) || freqHz < 16 || freqHz > 16000) return '';
  const midi = Math.round(69 + 12 * Math.log2(freqHz / 440));
  const noteIdx = ((midi % 12) + 12) % 12;
  const octave = Math.floor(midi / 12) - 1;
  return `${NOTE_NAMES[noteIdx]}${octave}`;
}

export function rgb565ToCss(val: number): string {
  const c = Math.trunc(val) & 0xffff;
  const r5 = (c >> 11) & 0x1f;
  const g6 = (c >> 5) & 0x3f;
  const b5 = c & 0x1f;
  const r = Math.round((r5 * 255) / 31);
  const g = Math.round((g6 * 255) / 63);
  const b = Math.round((b5 * 255) / 31);
  return `rgb(${r}, ${g}, ${b})`;
}

export function renderLcdToCanvas(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  lines: [string, string],
  backlight: boolean,
  customChars?: number[][]
): void {
  ctx.save();
  ctx.fillStyle = backlight ? '#84cc16' : '#263318';
  ctx.fillRect(x, y, w, h);

  const cols = 16;
  const rows = 2;
  const padX = Math.max(4, w * 0.03);
  const padY = Math.max(3, h * 0.08);
  const cw = (w - padX * 2) / cols;
  const ch = (h - padY * 2) / rows;

  const cellBg = backlight ? 'rgba(15, 23, 42, 0.11)' : 'rgba(0, 0, 0, 0.25)';
  const fgColor = backlight ? '#0f172a' : '#84a98c';
  const fontSize = Math.max(7, Math.min(cw * 1.15, ch * 0.72));

  ctx.font = `bold ${fontSize}px "JetBrains Mono", monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  for (let r = 0; r < rows; r++) {
    const lineStr = lines[r] ?? '';
    for (let c = 0; c < cols; c++) {
      const cx = x + padX + c * cw;
      const cy = y + padY + r * ch;
      ctx.fillStyle = cellBg;
      ctx.fillRect(cx + 1, cy + 1, Math.max(1, cw - 2), Math.max(1, ch - 2));

      const chVal = lineStr[c];
      if (!chVal || chVal === ' ') continue;
      const code = chVal.charCodeAt(0);
      ctx.fillStyle = fgColor;

      // Custom 5x8 HD44780 glyph stored at \uE000 .. \uE007
      if (code >= 0xe000 && code <= 0xe007 && customChars) {
        const slot = code - 0xe000;
        const bitmap = customChars[slot];
        if (bitmap && bitmap.length > 0) {
          const innerW = Math.max(2, cw - 3);
          const innerH = Math.max(2, ch - 4);
          const pxW = innerW / 5;
          const pxH = innerH / 8;
          for (let py = 0; py < 8; py++) {
            const rowByte = bitmap[py] ?? 0;
            for (let px = 0; px < 5; px++) {
              if ((rowByte & (1 << (4 - px))) !== 0) {
                ctx.fillRect(
                  cx + 1.5 + px * pxW,
                  cy + 2 + py * pxH,
                  Math.max(0.8, pxW * 0.9),
                  Math.max(0.8, pxH * 0.9)
                );
              }
            }
          }
          continue;
        }
      }

      ctx.fillText(chVal, cx + cw / 2, cy + ch / 2 + 0.5);
    }
  }
  ctx.restore();
}

function executeDrawOps(
  ctx: CanvasRenderingContext2D,
  ops: DisplayDrawOp[],
  logicalW: number,
  logicalH: number,
  sx: number,
  sy: number,
  defaultColor: string,
  defaultBg: string,
  isOled = false
): void {
  const scaleAvg = (sx + sy) / 2;

  for (const op of ops) {
    switch (op.op) {
      case 'clear': {
        ctx.fillStyle = op.color || defaultBg;
        ctx.fillRect(0, 0, logicalW * sx, logicalH * sy);
        break;
      }
      case 'pixel': {
        ctx.fillStyle = op.color || defaultColor;
        ctx.fillRect(op.x * sx, op.y * sy, Math.max(1, sx), Math.max(1, sy));
        break;
      }
      case 'line': {
        ctx.strokeStyle = op.color || defaultColor;
        ctx.lineWidth = Math.max(1, scaleAvg);
        ctx.beginPath();
        ctx.moveTo(op.x1 * sx + sx * 0.5, op.y1 * sy + sy * 0.5);
        ctx.lineTo(op.x2 * sx + sx * 0.5, op.y2 * sy + sy * 0.5);
        ctx.stroke();
        break;
      }
      case 'rect': {
        const rx = op.x * sx;
        const ry = op.y * sy;
        const rw = op.w * sx;
        const rh = op.h * sy;
        const rad = (op.r ?? 0) * scaleAvg;
        ctx.beginPath();
        if (rad > 0 && typeof ctx.roundRect === 'function') {
          ctx.roundRect(rx, ry, rw, rh, rad);
        } else {
          ctx.rect(rx, ry, rw, rh);
        }
        if (op.fill) {
          ctx.fillStyle = op.color || defaultColor;
          ctx.fill();
        } else {
          ctx.strokeStyle = op.color || defaultColor;
          ctx.lineWidth = Math.max(1, scaleAvg);
          ctx.stroke();
        }
        break;
      }
      case 'circle': {
        const cx = op.x * sx;
        const cy = op.y * sy;
        const rad = Math.max(0.5, op.r * scaleAvg);
        ctx.beginPath();
        ctx.arc(cx, cy, rad, 0, Math.PI * 2);
        if (op.fill) {
          ctx.fillStyle = op.color || defaultColor;
          ctx.fill();
        } else {
          ctx.strokeStyle = op.color || defaultColor;
          ctx.lineWidth = Math.max(1, scaleAvg);
          ctx.stroke();
        }
        break;
      }
      case 'triangle': {
        ctx.beginPath();
        ctx.moveTo(op.x1 * sx, op.y1 * sy);
        ctx.lineTo(op.x2 * sx, op.y2 * sy);
        ctx.lineTo(op.x3 * sx, op.y3 * sy);
        ctx.closePath();
        if (op.fill) {
          ctx.fillStyle = op.color || defaultColor;
          ctx.fill();
        } else {
          ctx.strokeStyle = op.color || defaultColor;
          ctx.lineWidth = Math.max(1, scaleAvg);
          ctx.stroke();
        }
        break;
      }
      case 'text': {
        const size = Math.max(1, op.size || 1);
        const pxH = Math.max(5, 7 * size * sy);
        if (op.bg) {
          ctx.fillStyle = op.bg;
          ctx.fillRect(op.x * sx, op.y * sy, Math.max(4, op.text.length * 6 * size * sx), pxH + sy);
        }
        ctx.fillStyle = op.color || defaultColor;
        // Classic SSD1306 two-tone yellow top-band look only when using monochrome WHITE default
        if (isOled && op.color === '#38bdf8' && op.y < 16) {
          ctx.fillStyle = '#fde047';
        }
        ctx.font = `bold ${pxH}px "JetBrains Mono", monospace`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText(op.text, op.x * sx, op.y * sy);
        break;
      }
      case 'bitmap': {
        const w = Math.max(0, Math.trunc(op.w));
        const h = Math.max(0, Math.trunc(op.h));
        const bytesPerRow = Math.ceil(w / 8);
        const msb = op.msbFirst !== false;
        if (op.bg) {
          ctx.fillStyle = op.bg;
          ctx.fillRect(op.x * sx, op.y * sy, w * sx, h * sy);
        }
        ctx.fillStyle = op.color || defaultColor;
        for (let py = 0; py < h; py++) {
          for (let px = 0; px < w; px++) {
            const byteIdx = py * bytesPerRow + (px >> 3);
            const byteVal = op.bytes[byteIdx] ?? 0;
            const bitMask = msb ? 0x80 >> (px & 7) : 1 << (px & 7);
            if ((byteVal & bitMask) !== 0) {
              ctx.fillRect(
                (op.x + px) * sx,
                (op.y + py) * sy,
                Math.max(0.9, sx),
                Math.max(0.9, sy)
              );
            }
          }
        }
        break;
      }
      case 'rgbBitmap': {
        const w = Math.max(0, Math.trunc(op.w));
        const h = Math.max(0, Math.trunc(op.h));
        for (let py = 0; py < h; py++) {
          for (let px = 0; px < w; px++) {
            const col = op.pixels[py * w + px];
            if (!col) continue;
            ctx.fillStyle = col;
            ctx.fillRect(
              (op.x + px) * sx,
              (op.y + py) * sy,
              Math.max(0.9, sx),
              Math.max(0.9, sy)
            );
          }
        }
        break;
      }
    }
  }
}

export function renderOledFrameToCanvas(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  frame?: DisplayFrameBuffer,
  fallbackLines?: string[]
): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.translate(x, y);

  const bg = frame?.inverted ? '#38bdf8' : frame?.bgColor || '#020617';
  const fg = frame?.inverted ? '#020617' : '#38bdf8';
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  const ops = frame?.ops ?? [];
  if (ops.length > 0) {
    const logicalW = frame?.width || 128;
    const logicalH = frame?.height || 64;
    executeDrawOps(ctx, ops, logicalW, logicalH, w / logicalW, h / logicalH, fg, bg, true);
    ctx.restore();
    return;
  }

  // Fallback for simple text-only or pre-run standby
  const lines =
    fallbackLines && fallbackLines.length > 0 ? fallbackLines : ['SSD1306 128x64', 'I2C 0x3C Ready'];
  const lineH = Math.max(9, Math.min(h / 4.4, w / 10));
  ctx.font = `bold ${Math.round(lineH * 0.78)}px "JetBrains Mono", monospace`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  lines.slice(0, 6).forEach((ln, idx) => {
    ctx.fillStyle = idx === 0 ? '#fde047' : fg;
    ctx.fillText(ln.slice(0, 21), Math.max(4, w * 0.04), Math.max(4, h * 0.07) + idx * lineH);
  });

  ctx.restore();
}

export function renderTftFrameToCanvas(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  frame?: DisplayFrameBuffer,
  fallbackLines?: string[],
  lit = true
): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.translate(x, y);

  if (!lit) {
    ctx.fillStyle = '#020617';
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
    return;
  }

  const ops = frame?.ops ?? [];
  if (ops.length > 0) {
    const logicalW = frame?.width || 320;
    const logicalH = frame?.height || 240;
    const bg = frame?.bgColor || '#020617';
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    executeDrawOps(ctx, ops, logicalW, logicalH, w / logicalW, h / logicalH, '#ffffff', bg, false);
    ctx.restore();
    return;
  }

  // Standby / legacy text fallback when sketch hasn't emitted TFT draw ops
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, w, h);

  if (!fallbackLines || fallbackLines.length === 0) {
    const barH = Math.max(12, h * 0.14);
    ctx.fillStyle = '#0284c7';
    ctx.fillRect(0, 0, w, barH);
    ctx.fillStyle = '#f8fafc';
    ctx.font = `bold ${Math.max(8, Math.round(barH * 0.56))}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('ILI9341 2.4" TFT', Math.max(4, w * 0.04), barH / 2);

    ctx.fillStyle = '#38bdf8';
    ctx.font = `bold ${Math.max(7, Math.round(h * 0.085))}px "JetBrains Mono", monospace`;
    ctx.fillText('SPI DISPLAY READY', Math.max(4, w * 0.04), barH + h * 0.14);
    ctx.fillText('320 x 240 RGB565', Math.max(4, w * 0.04), barH + h * 0.28);
  } else {
    const lineH = Math.max(9, Math.min(h / 6.5, w / 14));
    ctx.fillStyle = '#34d399';
    ctx.font = `bold ${Math.round(lineH * 0.78)}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    fallbackLines.slice(0, 8).forEach((ln, idx) => {
      ctx.fillText(ln.slice(0, 26), Math.max(4, w * 0.04), Math.max(4, h * 0.06) + idx * lineH);
    });
  }

  ctx.restore();
}
