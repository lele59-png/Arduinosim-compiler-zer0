import React, { useMemo, useState } from 'react';
import {
  Binary,
  Check,
  Copy,
  Cpu,
  Download,
  FileCode2,
  HardDrive,
  Layers,
  Search,
  X,
} from 'lucide-react';
import { analyzeSketchStatistics } from '../compiler/sketchStatistics';
import { parseIntelHex } from '../hardware/webSerialAndUploader';
import { useIde } from '../state/useIdeStore';

interface MemorySegmentInfo {
  id: 'VECTORS' | 'TEXT' | 'RODATA' | 'DATA' | 'BSS';
  name: string;
  region: 'FLASH' | 'SRAM';
  startAddr: number;
  sizeBytes: number;
  colorBarClass: string;
  badgeClass: string;
  descriptionEn: string;
  descriptionMs: string;
}

interface ParsedHexRecordRow {
  lineNum: number;
  raw: string;
  byteCount: number;
  address16: number;
  fullAddress: number;
  recordType: number;
  recordLabel: string;
  dataBytes: number[];
  checksum: number;
  checksumOk: boolean;
}

function fmtHex(num: number, pad = 4): string {
  return `0x${(num >>> 0).toString(16).toUpperCase().padStart(pad, '0')}`;
}

function fmtByte(b: number): string {
  return (b & 0xff).toString(16).toUpperCase().padStart(2, '0');
}

function fmtAscii(b: number): string {
  const c = b & 0xff;
  return c >= 32 && c <= 126 ? String.fromCharCode(c) : '.';
}

function makeIntelHexRecord(address16: number, recType: number, data: number[]): string {
  const ll = data.length & 0xff;
  const hi = (address16 >> 8) & 0xff;
  const lo = address16 & 0xff;
  const tt = recType & 0xff;
  let sum = ll + hi + lo + tt;
  for (const b of data) sum += b & 0xff;
  const cc = (-sum) & 0xff;
  return `:${fmtByte(ll)}${fmtByte(hi)}${fmtByte(lo)}${fmtByte(tt)}${data.map(fmtByte).join('')}${fmtByte(cc)}`;
}

function encodeBytesToIntelHex(baseAddr: number, bytes: Uint8Array): string {
  const lines: string[] = [];
  let lastUpper = -1;
  for (let off = 0; off < bytes.length; off += 16) {
    const absAddr = baseAddr + off;
    const upper = (absAddr >>> 16) & 0xffff;
    if (upper !== lastUpper) {
      lines.push(makeIntelHexRecord(0x0000, 0x04, [(upper >> 8) & 0xff, upper & 0xff]));
      lastUpper = upper;
    }
    const chunk = Array.from(bytes.subarray(off, Math.min(off + 16, bytes.length)));
    lines.push(makeIntelHexRecord(absAddr & 0xffff, 0x00, chunk));
  }
  lines.push(':00000001FF');
  return lines.join('\n');
}

function parseHexRecordRows(hexText: string): ParsedHexRecordRow[] {
  const rows: ParsedHexRecordRow[] = [];
  const lines = hexText.split(/\r?\n/);
  let upperBase = 0;

  lines.forEach((rawLine, idx) => {
    const line = rawLine.trim();
    if (!line.startsWith(':') || line.length < 11) return;
    const byteCount = parseInt(line.slice(1, 3), 16);
    const address16 = parseInt(line.slice(3, 7), 16);
    const recordType = parseInt(line.slice(7, 9), 16);
    const checksum = parseInt(line.slice(line.length - 2), 16);
    if (Number.isNaN(byteCount) || Number.isNaN(address16) || Number.isNaN(recordType)) return;

    const dataBytes: number[] = [];
    for (let i = 0; i < byteCount; i++) {
      const start = 9 + i * 2;
      if (start + 2 <= line.length - 2) {
        dataBytes.push(parseInt(line.slice(start, start + 2), 16) || 0);
      }
    }

    let sum = 0;
    for (let i = 1; i + 1 < line.length; i += 2) {
      sum += parseInt(line.slice(i, i + 2), 16) || 0;
    }

    const fullAddress =
      recordType === 0x00 ? upperBase + address16 : address16;

    if (recordType === 0x02 && dataBytes.length >= 2) {
      upperBase = ((dataBytes[0] << 8) | dataBytes[1]) << 4;
    } else if (recordType === 0x04 && dataBytes.length >= 2) {
      upperBase = ((dataBytes[0] << 8) | dataBytes[1]) << 16;
    }

    const recordLabel =
      recordType === 0x00
        ? 'DATA'
        : recordType === 0x01
        ? 'EOF'
        : recordType === 0x02
        ? 'EXT_SEG'
        : recordType === 0x03
        ? 'START_SEG'
        : recordType === 0x04
        ? 'EXT_LIN'
        : recordType === 0x05
        ? 'START_LIN'
        : `0x${fmtByte(recordType)}`;

    rows.push({
      lineNum: idx + 1,
      raw: line,
      byteCount,
      address16,
      fullAddress,
      recordType,
      recordLabel,
      dataBytes,
      checksum: Number.isNaN(checksum) ? 0 : checksum,
      checksumOk: (sum & 0xff) === 0,
    });
  });

  return rows;
}

export const HexInspectorModal: React.FC = () => {
  const { state, selectedBoard, setShowHexInspector } = useIde();
  const isMs = state.lang === 'ms';

  const [viewMode, setViewMode] = useState<'MEMORY_DUMP' | 'INTEL_HEX'>('MEMORY_DUMP');
  const [segmentFilter, setSegmentFilter] = useState<'ALL' | MemorySegmentInfo['id']>('ALL');
  const [offsetQuery, setOffsetQuery] = useState('');
  const [copiedHex, setCopiedHex] = useState(false);

  const inspection = useMemo(() => {
    const stats = analyzeSketchStatistics(state.files, selectedBoard, state.compileResult);
    const isEsp32 = selectedBoard.family === 'esp32';
    const isRp2040 = selectedBoard.family === 'rp2040' || selectedBoard.id.includes('pico');
    const flashBase = isRp2040 ? 0x10000000 : isEsp32 ? 0x00010000 : 0x00000000;
    const sramBase = isRp2040 ? 0x20000000 : isEsp32 ? 0x3ffb0000 : 0x00800100;

    let binarySource: 'HARDWARE_HEX' | 'HARDWARE_BIN' | 'COMPILED_IMAGE' = 'COMPILED_IMAGE';
    let baseAddr = flashBase;
    let flatBytes: Uint8Array = new Uint8Array(0);
    let hexText = '';

    if (state.hardware.compiledHex) {
      try {
        const parsed = parseIntelHex(state.hardware.compiledHex);
        binarySource = 'HARDWARE_HEX';
        baseAddr = parsed.baseAddress;
        flatBytes = parsed.flatBinary;
        hexText = state.hardware.compiledHex;
      } catch {
        // Fallback to synthesized sketch image
      }
    }

    if (flatBytes.length === 0 && state.hardware.compiledBin && state.hardware.compiledBin.length > 0) {
      binarySource = 'HARDWARE_BIN';
      baseAddr = flashBase;
      flatBytes = state.hardware.compiledBin;
      hexText = encodeBytesToIntelHex(baseAddr, flatBytes);
    }

    const totalFlashUsed =
      flatBytes.length > 0
        ? flatBytes.length
        : Math.max(128, state.compileResult?.flashBytes || stats.memory.flashTotalBytes);
    const totalSramUsed = Math.max(32, state.compileResult?.sramBytes || stats.memory.sramTotalBytes);

    const vectorBytes = isEsp32 ? 1024 : isRp2040 ? 256 : selectedBoard.id === 'mega2560' ? 228 : 104;
    const rodataBytes = Math.min(
      Math.max(16, stats.memory.flashBreakdown.literalsAndProgmemBytes),
      Math.max(16, Math.round(totalFlashUsed * 0.22))
    );
    const dataInitBytes = Math.min(
      Math.max(8, stats.memory.sramBreakdown.globalsAndArraysBytes),
      Math.max(8, Math.round(totalFlashUsed * 0.14))
    );
    const textBytes = Math.max(
      32,
      totalFlashUsed - Math.min(totalFlashUsed - 32, vectorBytes + rodataBytes + dataInitBytes)
    );
    const bssBytes = Math.max(0, totalSramUsed - dataInitBytes);

    const segments: MemorySegmentInfo[] = [
      {
        id: 'VECTORS',
        name: '.vectors',
        region: 'FLASH',
        startAddr: baseAddr,
        sizeBytes: vectorBytes,
        colorBarClass: 'bg-amber-500',
        badgeClass: 'bg-amber-500/15 text-amber-500 border-amber-500/35',
        descriptionEn: 'Reset & interrupt vector table (ISR dispatch jumps)',
        descriptionMs: 'Jadual vektor reset & sampukan (ISR)',
      },
      {
        id: 'TEXT',
        name: '.text',
        region: 'FLASH',
        startAddr: baseAddr + vectorBytes,
        sizeBytes: textBytes,
        colorBarClass: 'bg-teal-500',
        badgeClass: 'bg-teal-500/15 text-teal-500 border-teal-500/35',
        descriptionEn: 'Compiled sketch machine code, core runtime & linked libraries',
        descriptionMs: 'Kod mesin sketch terkompil, teras & library',
      },
      {
        id: 'RODATA',
        name: '.rodata / PROGMEM',
        region: 'FLASH',
        startAddr: baseAddr + vectorBytes + textBytes,
        sizeBytes: rodataBytes,
        colorBarClass: 'bg-sky-500',
        badgeClass: 'bg-sky-500/15 text-sky-500 border-sky-500/35',
        descriptionEn: 'Read-only constants, F() strings & PROGMEM lookup tables',
        descriptionMs: 'Pemalar baca-sahaja, rentetan F() & jadual PROGMEM',
      },
      {
        id: 'DATA',
        name: '.data (LMA→SRAM)',
        region: 'FLASH',
        startAddr: baseAddr + vectorBytes + textBytes + rodataBytes,
        sizeBytes: dataInitBytes,
        colorBarClass: 'bg-violet-500',
        badgeClass: 'bg-violet-500/15 text-violet-400 border-violet-500/35',
        descriptionEn: 'Initialized global/static variables copied from Flash to SRAM on boot',
        descriptionMs: 'Pemboleh ubah global berinisial disalin dari Flash ke SRAM semasa but',
      },
      {
        id: 'BSS',
        name: '.bss (SRAM)',
        region: 'SRAM',
        startAddr: sramBase + dataInitBytes,
        sizeBytes: bssBytes,
        colorBarClass: 'bg-rose-500',
        badgeClass: 'bg-rose-500/15 text-rose-400 border-rose-500/35',
        descriptionEn: 'Zero-initialized buffers, Serial/Wire ring buffers & runtime RAM',
        descriptionMs: 'Penimbal sifar, penimbal cincin Serial/Wire & RAM masa larian',
      },
    ];

    if (flatBytes.length === 0) {
      // Build deterministic inspectable image reflecting compiled segment layout & sketch symbols
      const previewCap = Math.min(4096, Math.max(256, totalFlashUsed));
      const img = new Uint8Array(previewCap);
      const sourceText = state.files.map((f) => f.content).join('\n');
      const banner = `ARDUINOSIM|${selectedBoard.mcu}|${state.sketchName}|`;

      // 1. Vectors table prologue (AVR RJMP/JMP signature or ARM/Xtensa vector words)
      const vecEnd = Math.min(previewCap, vectorBytes);
      for (let i = 0; i < vecEnd; i += 4) {
        if (!isEsp32 && !isRp2040) {
          img[i] = 0x0c;
          if (i + 1 < vecEnd) img[i + 1] = 0x94;
          if (i + 2 < vecEnd) img[i + 2] = (0x20 + i) & 0xff;
          if (i + 3 < vecEnd) img[i + 3] = 0x00;
        } else {
          img[i] = 0x00;
          if (i + 1 < vecEnd) img[i + 1] = 0x20;
          if (i + 2 < vecEnd) img[i + 2] = (0x40 + i) & 0xff;
          if (i + 3 < vecEnd) img[i + 3] = 0x40;
        }
      }

      // 2. .text opcode stream hashed cleanly from compiled AST/source bytes
      const textStart = Math.min(previewCap, vecEnd);
      const rodataPreviewLen = Math.min(Math.max(48, rodataBytes), Math.floor(previewCap * 0.25));
      const textPreviewEnd = Math.max(textStart, previewCap - rodataPreviewLen);
      for (let i = textStart; i < textPreviewEnd; i++) {
        const ch = sourceText.charCodeAt((i * 7) % Math.max(1, sourceText.length)) || 0x24;
        img[i] = ((ch * 31) ^ (i * 17)) & 0xff;
      }

      // 3. .rodata / PROGMEM embedded printable constants & strings
      const literalMatches = Array.from(sourceText.matchAll(/"([^"\n]{2,48})"/g)).map((m) => m[1]);
      const roStr = [banner, ...literalMatches].join('\0') + '\0';
      for (let i = textPreviewEnd; i < previewCap; i++) {
        const idx = i - textPreviewEnd;
        img[i] = idx < roStr.length ? roStr.charCodeAt(idx) & 0xff : 0x00;
      }

      flatBytes = img;
      hexText = encodeBytesToIntelHex(baseAddr, flatBytes);
    }

    const hexRecords = parseHexRecordRows(hexText);

    const flashSegments = segments.filter((s) => s.region === 'FLASH');
    const flashMaxBytes = Math.max(1024, selectedBoard.flashKB * 1024);
    const sramMaxBytes = Math.max(256, selectedBoard.sramKB * 1024);

    return {
      binarySource,
      baseAddr,
      flatBytes,
      hexText,
      hexRecords,
      segments,
      flashSegments,
      totalFlashUsed,
      totalSramUsed,
      flashMaxBytes,
      sramMaxBytes,
      flashPct: Math.min(100, Math.round((totalFlashUsed / flashMaxBytes) * 1000) / 10),
      sramPct: Math.min(100, Math.round((totalSramUsed / sramMaxBytes) * 1000) / 10),
    };
  }, [state.files, selectedBoard, state.compileResult, state.hardware.compiledHex, state.hardware.compiledBin, state.sketchName]);

  const classifyOffsetSegment = (absAddr: number): MemorySegmentInfo['id'] => {
    const rel = absAddr - inspection.baseAddr;
    if (rel < inspection.segments[0].sizeBytes) return 'VECTORS';
    const textEnd = inspection.segments[0].sizeBytes + Math.min(inspection.flatBytes.length, inspection.segments[1].sizeBytes);
    if (rel < textEnd) return 'TEXT';
    const roEnd = textEnd + inspection.segments[2].sizeBytes;
    if (rel < roEnd) return 'RODATA';
    return 'DATA';
  };

  const memoryRows = useMemo(() => {
    const rows: Array<{
      offset: number;
      segmentId: MemorySegmentInfo['id'];
      bytes: number[];
    }> = [];
    const bytes = inspection.flatBytes;
    const maxRows = 256;
    for (let off = 0; off < bytes.length && rows.length < maxRows; off += 16) {
      const absAddr = inspection.baseAddr + off;
      const segId = classifyOffsetSegment(absAddr);
      if (segmentFilter !== 'ALL' && segId !== segmentFilter) continue;
      rows.push({
        offset: absAddr,
        segmentId: segId,
        bytes: Array.from(bytes.subarray(off, Math.min(off + 16, bytes.length))),
      });
    }
    const q = offsetQuery.trim().toLowerCase().replace(/^0x/, '');
    if (!q) return rows;
    return rows.filter((r) => {
      const addrStr = r.offset.toString(16).toLowerCase().padStart(8, '0');
      const hexLine = r.bytes.map(fmtByte).join(' ').toLowerCase();
      const ascii = r.bytes.map(fmtAscii).join('').toLowerCase();
      return addrStr.includes(q) || hexLine.includes(q) || ascii.includes(q);
    });
  }, [inspection, segmentFilter, offsetQuery]);

  const filteredRecords = useMemo(() => {
    const q = offsetQuery.trim().toLowerCase().replace(/^0x/, '');
    const list = inspection.hexRecords.slice(0, 250);
    if (!q) return list;
    return list.filter(
      (rec) =>
        rec.raw.toLowerCase().includes(q) ||
        rec.fullAddress.toString(16).toLowerCase().includes(q) ||
        rec.recordLabel.toLowerCase().includes(q)
    );
  }, [inspection.hexRecords, offsetQuery]);

  if (!state.showHexInspector) return null;

  const copyHexToClipboard = async () => {
    try {
      await navigator.clipboard.writeText(inspection.hexText);
      setCopiedHex(true);
      window.setTimeout(() => setCopiedHex(false), 1800);
    } catch {
      // ignore clipboard restrictions
    }
  };

  const downloadFile = (kind: 'hex' | 'bin') => {
    const safeName = state.sketchName.replace(/[^A-Za-z0-9_-]/g, '_') || 'sketch';
    const blob =
      kind === 'hex'
        ? new Blob([inspection.hexText], { type: 'text/plain;charset=utf-8' })
        : new Blob([new Uint8Array(inspection.flatBytes)], { type: 'application/octet-stream' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${safeName}.${kind}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4"
      onClick={() => setShowHexInspector(false)}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-5xl max-h-[90vh] rounded-2xl border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Modal Header */}
        <div className="px-4 py-2.5 bg-[var(--ide-header-surface)] border-b border-[var(--ide-border-subtle)] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-teal-500/15 border border-teal-500/35 text-teal-500 flex items-center justify-center shrink-0">
              <Binary className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="font-bold text-sm truncate flex items-center gap-2">
                <span>{isMs ? 'Pemeriksa HEX Binari Terkompil' : 'Compiled Binary HEX Inspector'}</span>
                <span className="px-1.5 py-0.5 rounded bg-teal-500/15 text-teal-600 dark:text-teal-300 font-mono-code text-[10px]">
                  {selectedBoard.mcu}
                </span>
                <span
                  className={`px-1.5 py-0.5 rounded font-mono-code text-[10px] border ${
                    inspection.binarySource === 'COMPILED_IMAGE'
                      ? 'bg-sky-500/10 text-sky-500 border-sky-500/30'
                      : 'bg-emerald-500/15 text-emerald-500 border-emerald-500/35'
                  }`}
                >
                  {inspection.binarySource === 'HARDWARE_HEX'
                    ? 'CLI Intel HEX'
                    : inspection.binarySource === 'HARDWARE_BIN'
                    ? 'CLI Binary'
                    : isMs
                    ? 'Imej Segmen Terkompil'
                    : 'Compiled Segment Image'}
                </span>
              </div>
              <div className="text-[11px] font-mono-code text-slate-500 truncate">
                {state.sketchName} · {selectedBoard.name} · Base {fmtHex(inspection.baseAddr, 8)} ·{' '}
                {inspection.flatBytes.length} B inspected
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => void copyHexToClipboard()}
              className="h-8 px-2.5 rounded-lg border border-[var(--ide-border-subtle)] hover:border-teal-500 text-xs font-mono-code font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              {copiedHex ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">{copiedHex ? (isMs ? 'Disalin' : 'Copied') : 'Copy HEX'}</span>
            </button>
            <button
              type="button"
              onClick={() => downloadFile('hex')}
              className="h-8 px-2.5 rounded-lg bg-teal-600 hover:bg-teal-500 text-white text-xs font-mono-code font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>.HEX</span>
            </button>
            <button
              type="button"
              onClick={() => downloadFile('bin')}
              className="h-8 px-2.5 rounded-lg border border-sky-500/40 bg-sky-500/10 hover:bg-sky-500/20 text-sky-600 dark:text-sky-300 text-xs font-mono-code font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>.BIN</span>
            </button>
            <button
              type="button"
              onClick={() => setShowHexInspector(false)}
              aria-label={isMs ? 'Tutup' : 'Close'}
              className="h-8 w-8 rounded-lg hover:bg-slate-200/70 dark:hover:bg-slate-800 flex items-center justify-center text-slate-500 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-3.5 space-y-3 text-xs">
          {/* Top Memory Overview & Segment Allocation Bar */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="p-3 rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] space-y-2">
              <div className="flex items-center justify-between text-[11px] font-semibold">
                <span className="flex items-center gap-1.5 text-teal-600 dark:text-teal-300">
                  <HardDrive className="w-3.5 h-3.5" />
                  <span>{isMs ? 'Peta Segmen Flash Program' : 'Program Flash Segment Map'}</span>
                </span>
                <span className="font-mono-code text-slate-500">
                  {inspection.totalFlashUsed} / {inspection.flashMaxBytes} B ({inspection.flashPct}%)
                </span>
              </div>
              <div className="h-3 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden flex">
                {inspection.flashSegments.map((seg) => {
                  const pct = Math.max(1.5, (seg.sizeBytes / Math.max(1, inspection.flashMaxBytes)) * 100);
                  return (
                    <div
                      key={seg.id}
                      style={{ width: `${pct}%` }}
                      title={`${seg.name}: ${seg.sizeBytes} B (${fmtHex(seg.startAddr, 8)})`}
                      className={`h-full ${seg.colorBarClass}`}
                    />
                  );
                })}
              </div>
              <div className="flex flex-wrap gap-2 text-[10.5px] font-mono-code text-slate-500">
                {inspection.flashSegments.map((seg) => (
                  <span key={seg.id} className="inline-flex items-center gap-1">
                    <span className={`w-2 h-2 rounded-full ${seg.colorBarClass}`} />
                    <span>
                      {seg.name} ({seg.sizeBytes}B)
                    </span>
                  </span>
                ))}
              </div>
            </div>

            <div className="p-3 rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] space-y-2">
              <div className="flex items-center justify-between text-[11px] font-semibold">
                <span className="flex items-center gap-1.5 text-sky-600 dark:text-sky-300">
                  <Cpu className="w-3.5 h-3.5" />
                  <span>{isMs ? 'Peruntukan SRAM & Pemboleh Ubah' : 'SRAM & Variable Allocation'}</span>
                </span>
                <span className="font-mono-code text-slate-500">
                  {inspection.totalSramUsed} / {inspection.sramMaxBytes} B ({inspection.sramPct}%)
                </span>
              </div>
              <div className="h-3 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden flex">
                {inspection.segments
                  .filter((s) => s.id === 'DATA' || s.id === 'BSS')
                  .map((seg) => {
                    const pct = Math.max(1.5, (seg.sizeBytes / Math.max(1, inspection.sramMaxBytes)) * 100);
                    return (
                      <div
                        key={seg.id}
                        style={{ width: `${pct}%` }}
                        title={`${seg.name}: ${seg.sizeBytes} B`}
                        className={`h-full ${seg.colorBarClass}`}
                      />
                    );
                  })}
              </div>
              <div className="text-[10.5px] font-mono-code text-slate-500 flex items-center justify-between">
                <span>
                  {isMs ? 'Baki Tindanan / Heap:' : 'Free Stack / Heap:'}{' '}
                  <strong className="text-emerald-500">
                    {Math.max(0, inspection.sramMaxBytes - inspection.totalSramUsed)} B
                  </strong>
                </span>
                <span>
                  {inspection.hexRecords.length} {isMs ? 'rekod HEX' : 'HEX records'}
                </span>
              </div>
            </div>
          </div>

          {/* Segment Offsets Table */}
          <div className="rounded-xl border border-[var(--ide-border-subtle)] bg-[var(--ide-canvas-bench)] overflow-x-auto">
            <table className="w-full text-left border-collapse font-mono-code text-[11px]">
              <thead className="bg-[var(--ide-header-surface)] border-b border-[var(--ide-border-subtle)] text-slate-500">
                <tr>
                  <th className="py-1.5 px-3">{isMs ? 'Segmen' : 'Segment'}</th>
                  <th className="py-1.5 px-2">{isMs ? 'Wilayah' : 'Region'}</th>
                  <th className="py-1.5 px-2">{isMs ? 'Ofset Mula' : 'Start Offset'}</th>
                  <th className="py-1.5 px-2">{isMs ? 'Ofset Tamat' : 'End Offset'}</th>
                  <th className="py-1.5 px-2">{isMs ? 'Saiz (Bait)' : 'Size (Bytes)'}</th>
                  <th className="py-1.5 px-3">{isMs ? 'Penerangan' : 'Purpose'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--ide-border-subtle)]/50">
                {inspection.segments.map((seg) => (
                  <tr key={seg.id} className="hover:bg-slate-200/30 dark:hover:bg-slate-800/35">
                    <td className="py-1.5 px-3">
                      <span className={`px-1.5 py-0.5 rounded border text-[10px] font-bold ${seg.badgeClass}`}>
                        {seg.name}
                      </span>
                    </td>
                    <td className="py-1.5 px-2 text-slate-500">{seg.region}</td>
                    <td className="py-1.5 px-2 font-semibold text-teal-600 dark:text-teal-300">
                      {fmtHex(seg.startAddr, 8)}
                    </td>
                    <td className="py-1.5 px-2 text-slate-500">
                      {fmtHex(seg.startAddr + Math.max(0, seg.sizeBytes - 1), 8)}
                    </td>
                    <td className="py-1.5 px-2 font-bold">{seg.sizeBytes} B</td>
                    <td className="py-1.5 px-3 font-sans text-[11px] text-slate-500 dark:text-slate-400">
                      {isMs ? seg.descriptionMs : seg.descriptionEn}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Hex Viewer Toolbar */}
          <div className="flex flex-wrap items-center gap-2 font-mono-code text-[11px]">
            <div className="flex items-center rounded-lg border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] overflow-hidden">
              <button
                type="button"
                onClick={() => setViewMode('MEMORY_DUMP')}
                className={`h-7 px-2.5 flex items-center gap-1 font-semibold cursor-pointer ${
                  viewMode === 'MEMORY_DUMP'
                    ? 'bg-teal-600 text-white'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                <span>{isMs ? 'Lambakan Memori (Hex + ASCII)' : 'Memory Dump (Hex + ASCII)'}</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('INTEL_HEX')}
                className={`h-7 px-2.5 flex items-center gap-1 font-semibold cursor-pointer ${
                  viewMode === 'INTEL_HEX'
                    ? 'bg-teal-600 text-white'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <FileCode2 className="w-3.5 h-3.5" />
                <span>Intel HEX Records</span>
              </button>
            </div>

            {viewMode === 'MEMORY_DUMP' && (
              <div className="flex flex-wrap items-center gap-1">
                {(['ALL', 'VECTORS', 'TEXT', 'RODATA'] as const).map((seg) => (
                  <button
                    key={seg}
                    type="button"
                    onClick={() => setSegmentFilter(seg)}
                    className={`h-7 px-2 rounded-md border text-[10.5px] font-semibold cursor-pointer ${
                      segmentFilter === seg
                        ? 'bg-teal-500/15 border-teal-500 text-teal-600 dark:text-teal-300'
                        : 'border-[var(--ide-border-subtle)] text-slate-500 hover:text-slate-700 dark:hover:text-slate-200'
                    }`}
                  >
                    {seg === 'ALL' ? (isMs ? 'Semua' : 'All') : `.${seg.toLowerCase()}`}
                  </button>
                ))}
              </div>
            )}

            <div className="relative flex items-center ml-auto min-w-[170px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2 pointer-events-none" />
              <input
                type="text"
                value={offsetQuery}
                onChange={(e) => setOffsetQuery(e.target.value)}
                placeholder={isMs ? 'Cari ofset 0x0040 / bait...' : 'Filter offset 0x0040 / byte...'}
                className="w-full h-7 pl-7 pr-2 rounded-md border border-[var(--ide-border-subtle)] bg-[var(--ide-editor-bg)] text-[11px] font-mono-code focus:outline-none focus:border-teal-500"
              />
            </div>
          </div>

          {/* Hex Dump / Intel HEX Viewport */}
          <div className="rounded-xl border border-[var(--ide-border-subtle)] bg-slate-950 text-slate-200 font-mono-code text-[11px] max-h-64 overflow-auto select-text">
            {viewMode === 'MEMORY_DUMP' ? (
              memoryRows.length === 0 ? (
                <div className="py-6 text-center text-slate-500">
                  {isMs ? 'Tiada bait sepadan ditemui.' : 'No matching memory offsets found.'}
                </div>
              ) : (
                <table className="w-full text-left border-collapse">
                  <thead className="sticky top-0 bg-slate-900 border-b border-slate-800 text-slate-400 text-[10px]">
                    <tr>
                      <th className="py-1 px-2.5">Offset</th>
                      <th className="py-1 px-2">Seg</th>
                      <th className="py-1 px-2">00 01 02 03 04 05 06 07  08 09 0A 0B 0C 0D 0E 0F</th>
                      <th className="py-1 px-2.5">ASCII</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-900">
                    {memoryRows.map((row) => {
                      const left = row.bytes.slice(0, 8).map(fmtByte).join(' ');
                      const right = row.bytes.slice(8, 16).map(fmtByte).join(' ');
                      const ascii = row.bytes.map(fmtAscii).join('');
                      const segCls =
                        row.segmentId === 'VECTORS'
                          ? 'text-amber-400'
                          : row.segmentId === 'RODATA'
                          ? 'text-sky-400'
                          : 'text-teal-400';
                      return (
                        <tr key={row.offset} className="hover:bg-slate-900/70">
                          <td className="py-0.5 px-2.5 text-teal-300 whitespace-nowrap">
                            {fmtHex(row.offset, 8)}
                          </td>
                          <td className={`py-0.5 px-2 whitespace-nowrap text-[10px] ${segCls}`}>
                            .{row.segmentId.toLowerCase()}
                          </td>
                          <td className="py-0.5 px-2 whitespace-pre text-slate-200">
                            {left.padEnd(23, ' ')}  {right.padEnd(23, ' ')}
                          </td>
                          <td className="py-0.5 px-2.5 whitespace-pre text-emerald-300/85">
                            |{ascii}|
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )
            ) : (
              <table className="w-full text-left border-collapse">
                <thead className="sticky top-0 bg-slate-900 border-b border-slate-800 text-slate-400 text-[10px]">
                  <tr>
                    <th className="py-1 px-2.5">#</th>
                    <th className="py-1 px-2">Type</th>
                    <th className="py-1 px-2">Address</th>
                    <th className="py-1 px-2">Len</th>
                    <th className="py-1 px-2">Payload (Hex)</th>
                    <th className="py-1 px-2.5">CS</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-900">
                  {filteredRecords.map((rec) => (
                    <tr key={rec.lineNum} className="hover:bg-slate-900/70">
                      <td className="py-0.5 px-2.5 text-slate-500">{rec.lineNum}</td>
                      <td className="py-0.5 px-2">
                        <span
                          className={`px-1 rounded text-[9.5px] font-bold ${
                            rec.recordType === 0x00
                              ? 'bg-teal-500/20 text-teal-300'
                              : rec.recordType === 0x01
                              ? 'bg-rose-500/20 text-rose-300'
                              : 'bg-amber-500/20 text-amber-300'
                          }`}
                        >
                          {rec.recordLabel}
                        </span>
                      </td>
                      <td className="py-0.5 px-2 text-sky-300 whitespace-nowrap">
                        {fmtHex(rec.fullAddress, 8)}
                      </td>
                      <td className="py-0.5 px-2 text-slate-400">{rec.byteCount}B</td>
                      <td className="py-0.5 px-2 text-slate-200 whitespace-nowrap">
                        {rec.dataBytes.length > 0 ? rec.dataBytes.map(fmtByte).join(' ') : '—'}
                      </td>
                      <td className="py-0.5 px-2.5 whitespace-nowrap">
                        <span className={rec.checksumOk ? 'text-emerald-400' : 'text-rose-400'}>
                          {fmtByte(rec.checksum)} ({rec.checksumOk ? 'OK' : 'ERR'})
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
