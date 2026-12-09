import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Cpu,
  Download,
  Eraser,
  Pause,
  Play,
  Radar,
  Search,
} from 'lucide-react';
import { useIde } from '../state/useIdeStore';
import type { BusDirection, BusProtocol, BusTrafficFrame, ComponentParams } from '../types/models';

const BUS_DEVICE_META: Record<
  string,
  {
    protocol: BusProtocol;
    defaultAddr: string;
    label: string;
    pins: string[];
  }
> = {
  bme280: { protocol: 'I2C', defaultAddr: '0x76', label: 'BME280', pins: ['SDA', 'SCL'] },
  mpu6050: { protocol: 'I2C', defaultAddr: '0x68', label: 'MPU6050', pins: ['SDA', 'SCL'] },
  oled_ssd1306: { protocol: 'I2C', defaultAddr: '0x3C', label: 'SSD1306', pins: ['SDA', 'SCL'] },
  lcd_i2c: { protocol: 'I2C', defaultAddr: '0x27', label: 'LCD1602', pins: ['SDA', 'SCL'] },
  rfid_rc522: { protocol: 'SPI', defaultAddr: 'SS', label: 'MFRC522', pins: ['SCK', 'MOSI', 'MISO'] },
  tft_ili9341: { protocol: 'SPI', defaultAddr: 'CS', label: 'ILI9341', pins: ['SCK', 'MOSI'] },
};

function fmtHexByte(b: number): string {
  return (b & 0xff).toString(16).toUpperCase().padStart(2, '0');
}

function fmtBinByte(b: number): string {
  return (b & 0xff).toString(2).padStart(8, '0');
}

function fmtAsciiByte(b: number): string {
  const c = b & 0xff;
  return c >= 32 && c <= 126 ? String.fromCharCode(c) : '.';
}

function fmtTimeMs(ms: number): string {
  if (ms >= 1000) return `${(ms / 1000).toFixed(3)}s`;
  return `${ms.toFixed(1)}ms`;
}

function fmtClockHz(hz?: number): string {
  if (!hz || !Number.isFinite(hz)) return '—';
  if (hz >= 1_000_000) return `${(hz / 1_000_000).toFixed(1)} MHz`;
  if (hz >= 1_000) return `${Math.round(hz / 1_000)} kHz`;
  return `${hz} Hz`;
}

function normalizeHexAddress(raw: unknown, fallback: string): string {
  if (typeof raw === 'string' && raw.trim()) {
    const clean = raw.trim();
    if (/^0x[0-9a-f]+$/i.test(clean)) {
      return `0x${clean.slice(2).toUpperCase().padStart(2, '0')}`;
    }
    const n = Number(clean);
    if (Number.isFinite(n)) {
      return `0x${(Math.trunc(n) & 0x7f).toString(16).toUpperCase().padStart(2, '0')}`;
    }
  }
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return `0x${(Math.trunc(raw) & 0x7f).toString(16).toUpperCase().padStart(2, '0')}`;
  }
  return fallback;
}

function explainRegister(frame: BusTrafficFrame, isMs: boolean): string {
  const dev = frame.deviceName.toUpperCase();
  const reg = frame.registerName || frame.registerHex || '';

  if (dev.includes('BME280')) {
    if (reg.includes('ID') || frame.registerHex === '0xD0') {
      const id = frame.rxBytes[0] ?? 0x60;
      return isMs
        ? `Bacaan ID cip BME280 = 0x${fmtHexByte(id)} (sahkan sensor Bosch BME280)`
        : `BME280 chip_id = 0x${fmtHexByte(id)} (validates Bosch BME280 presence)`;
    }
    if (reg.includes('PRESS') || reg.includes('TEMP') || reg.includes('HUM') || frame.registerHex === '0xF7') {
      return isMs
        ? 'Bacaan daftar pengukuran mentah 20-bit Tekanan / Suhu / Kelembapan (0xF7..0xFE)'
        : 'Burst read of raw uncompensated Pressure / Temp / Humidity registers (0xF7..0xFE)';
    }
    if (reg.includes('CTRL_MEAS') || frame.registerHex === '0xF4') {
      return isMs
        ? 'Konfigurasi oversampling suhu/tekanan & mod kuasa normal/forced'
        : 'Configures temp/pressure oversampling & normal/forced power mode';
    }
  }

  if (dev.includes('MPU6050')) {
    if (reg.includes('WHO_AM_I') || frame.registerHex === '0x75') {
      const id = frame.rxBytes[0] ?? 0x68;
      return isMs
        ? `Daftar WHO_AM_I memulangkan 0x${fmtHexByte(id)}`
        : `WHO_AM_I register returned 0x${fmtHexByte(id)}`;
    }
    if (reg.includes('PWR_MGMT') || frame.registerHex === '0x6B') {
      return isMs
        ? 'Pengurusan kuasa IMU (bangunkan daripada mod tidur & sumber jam)'
        : 'IMU power management (wake from sleep & clock source selection)';
    }
    if (reg.includes('ACCEL') || reg.includes('GYRO') || frame.registerHex === '0x3B') {
      return isMs
        ? 'Bacaan IMU 14-bait pecutan XYZ, suhu teras, dan giroskop XYZ (0x3B..0x48)'
        : '14-byte IMU burst read: Accel XYZ, Temp, and Gyro XYZ (0x3B..0x48)';
    }
  }

  if (dev.includes('SSD1306')) {
    return frame.registerHex === '0x00'
      ? isMs
        ? 'Bait kawalan 0x00: strim arahan paparan OLED'
        : 'Control byte 0x00: OLED command stream'
      : isMs
      ? 'Bait kawalan 0x40: strim piksel GDDRAM paparan OLED'
      : 'Control byte 0x40: OLED GDDRAM framebuffer pixel write';
  }

  if (dev.includes('LCD')) {
    return isMs
      ? 'Pemacu nibble 4-bit PCF8574 I2C (RS / EN / D4..D7 / Backlight)'
      : 'PCF8574 I2C 4-bit nibble expander frame (RS / EN / D4..D7 / Backlight)';
  }

  if (dev.includes('MFRC522')) {
    if (reg.includes('VersionReg')) {
      return isMs
        ? `Versi perkakasan RFID RC522 = 0x${fmtHexByte(frame.rxBytes[0] ?? 0x92)} (v2.0)`
        : `MFRC522 silicon revision = 0x${fmtHexByte(frame.rxBytes[0] ?? 0x92)} (v2.0)`;
    }
    if (reg.includes('FIFO')) {
      return isMs
        ? 'Pemindahan penimbal FIFO antara Arduino & kad PICC/UID'
        : 'FIFO buffer exchange between Arduino & RFID tag UID';
    }
  }

  if (dev.includes('ILI9341') || dev.includes('ST7735')) {
    return isMs
      ? 'Arahan/data SPI skrin TFT warna (tetingkap alamat & piksel RGB565)'
      : 'Color TFT SPI command/pixel transfer (address window & RGB565 pixels)';
  }

  return frame.summary;
}

export const BusProtocolSnifferPane: React.FC = () => {
  const { state, selectedBoard, appendBusTrafficFrame, clearBusTraffic } = useIde();
  const isMs = state.lang === 'ms';

  const [protocolFilter, setProtocolFilter] = useState<'ALL' | BusProtocol>('ALL');
  const [directionFilter, setDirectionFilter] = useState<'ALL' | BusDirection>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [frozenFrames, setFrozenFrames] = useState<BusTrafficFrame[] | null>(null);
  const [autoScroll, setAutoScroll] = useState(true);
  const [selectedFrameId, setSelectedFrameId] = useState<string | null>(null);

  const tableScrollRef = useRef<HTMLDivElement | null>(null);

  const isFrozen = frozenFrames !== null;
  const activeFrames = frozenFrames ?? state.busTraffic;

  const detectedBusDevices = useMemo(() => {
    const items: Array<{
      instanceId: string;
      typeId: string;
      label: string;
      protocol: BusProtocol;
      addressHex: string;
      wiredPins: number;
      expectedPins: number;
      params: ComponentParams;
    }> = [];

    for (const comp of state.components) {
      const meta = BUS_DEVICE_META[comp.defId];
      if (!meta) continue;
      const addressHex = normalizeHexAddress(comp.params.address, meta.defaultAddr);
      let wiredPins = 0;
      for (const pinName of meta.pins) {
        const ref = `comp:${comp.instanceId}:${pinName}`;
        const hasWire = state.wires.some((w) => w.fromRef === ref || w.toRef === ref);
        if (hasWire) wiredPins++;
      }
      items.push({
        instanceId: comp.instanceId,
        typeId: comp.defId,
        label: comp.label || meta.label,
        protocol: meta.protocol,
        addressHex,
        wiredPins,
        expectedPins: meta.pins.length,
        params: comp.params,
      });
    }
    return items;
  }, [state.components, state.wires]);

  const filteredFrames = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return activeFrames.filter((frame) => {
      if (protocolFilter !== 'ALL' && frame.protocol !== protocolFilter) return false;
      if (directionFilter !== 'ALL' && frame.direction !== directionFilter) return false;
      if (!q) return true;
      const haystack = [
        frame.protocol,
        frame.direction,
        frame.addressHex,
        frame.deviceName,
        frame.registerHex ?? '',
        frame.registerName ?? '',
        frame.summary,
        frame.txBytes.map(fmtHexByte).join(' '),
        frame.rxBytes.map(fmtHexByte).join(' '),
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [activeFrames, protocolFilter, directionFilter, searchQuery]);

  const selectedFrame = useMemo(() => {
    if (filteredFrames.length === 0) return null;
    if (selectedFrameId) {
      const exact = filteredFrames.find((f) => f.id === selectedFrameId);
      if (exact) return exact;
    }
    return filteredFrames[filteredFrames.length - 1];
  }, [filteredFrames, selectedFrameId]);

  useEffect(() => {
    if (autoScroll && !isFrozen && tableScrollRef.current) {
      tableScrollRef.current.scrollTop = tableScrollRef.current.scrollHeight;
    }
  }, [filteredFrames.length, autoScroll, isFrozen]);

  const toggleFreeze = () => {
    if (isFrozen) {
      setFrozenFrames(null);
    } else {
      setFrozenFrames([...state.busTraffic]);
    }
  };

  const runI2cScanAndProbe = () => {
    const baseMs = state.simTimeMs > 0 ? state.simTimeMs : Date.now() % 10000;
    const i2cDevs = detectedBusDevices.filter((d) => d.protocol === 'I2C');
    const spiDevs = detectedBusDevices.filter((d) => d.protocol === 'SPI');

    if (i2cDevs.length === 0 && spiDevs.length === 0) {
      appendBusTrafficFrame({
        timeMs: baseMs,
        protocol: 'I2C',
        direction: 'W',
        addressHex: '0x76',
        deviceName: 'I2C Scan (No Breadboard Device)',
        txBytes: [],
        rxBytes: [],
        ack: false,
        clockHz: 100000,
        summary: isMs
          ? 'Imbas bas I2C selesai: tiada peranti I2C dikesan di breadboard (NACK)'
          : 'I2C bus scan complete: no wired I2C device found on breadboard (NACK)',
      });
      return;
    }

    let offset = 0;
    for (const dev of i2cDevs) {
      appendBusTrafficFrame({
        timeMs: baseMs + offset,
        protocol: 'I2C',
        direction: 'W',
        addressHex: dev.addressHex,
        deviceName: dev.label,
        txBytes: [],
        rxBytes: [],
        ack: true,
        clockHz: 400000,
        summary: `I2C Probe ${dev.addressHex} -> ACK (${dev.label})`,
      });
      offset += 0.4;

      if (dev.typeId === 'bme280') {
        const tempC = Number(dev.params.temperatureC ?? 27);
        const hum = Number(dev.params.humidityPct ?? 60);
        const press = Number(dev.params.pressureHpa ?? 1013);
        const rawT = Math.round((tempC + 40) * 100);
        const rawP = Math.round(press * 10);
        const rawH = Math.round(hum * 100);
        appendBusTrafficFrame({
          timeMs: baseMs + offset,
          protocol: 'I2C',
          direction: 'WR',
          addressHex: dev.addressHex,
          deviceName: 'BME280',
          registerHex: '0xD0',
          registerName: 'ID (chip_id)',
          txBytes: [0xd0],
          rxBytes: [0x60],
          ack: true,
          clockHz: 400000,
          summary: 'Read chip_id=0x60 (BME280)',
        });
        offset += 0.4;
        appendBusTrafficFrame({
          timeMs: baseMs + offset,
          protocol: 'I2C',
          direction: 'WR',
          addressHex: dev.addressHex,
          deviceName: 'BME280',
          registerHex: '0xF7',
          registerName: 'PRESS_TEMP_HUM',
          txBytes: [0xf7],
          rxBytes: [
            (rawP >> 8) & 0xff,
            rawP & 0xff,
            0x00,
            (rawT >> 8) & 0xff,
            rawT & 0xff,
            0x00,
            (rawH >> 8) & 0xff,
            rawH & 0xff,
          ],
          ack: true,
          clockHz: 400000,
          summary: `T=${tempC.toFixed(1)}C RH=${hum.toFixed(0)}% P=${press.toFixed(1)}hPa`,
        });
        offset += 0.5;
      } else if (dev.typeId === 'mpu6050') {
        appendBusTrafficFrame({
          timeMs: baseMs + offset,
          protocol: 'I2C',
          direction: 'WR',
          addressHex: dev.addressHex,
          deviceName: 'MPU6050',
          registerHex: '0x75',
          registerName: 'WHO_AM_I',
          txBytes: [0x75],
          rxBytes: [0x68],
          ack: true,
          clockHz: 400000,
          summary: 'WHO_AM_I=0x68 (MPU6050 Ready)',
        });
        offset += 0.4;
        appendBusTrafficFrame({
          timeMs: baseMs + offset,
          protocol: 'I2C',
          direction: 'WR',
          addressHex: dev.addressHex,
          deviceName: 'MPU6050',
          registerHex: '0x3B',
          registerName: 'ACCEL_XOUT_H..GYRO',
          txBytes: [0x3b],
          rxBytes: [0x00, 0x2a, 0xff, 0xf2, 0x40, 0x00],
          ack: true,
          clockHz: 400000,
          summary: 'Read Accel XYZ (0x3B..0x40)',
        });
        offset += 0.5;
      } else if (dev.typeId === 'oled_ssd1306') {
        appendBusTrafficFrame({
          timeMs: baseMs + offset,
          protocol: 'I2C',
          direction: 'W',
          addressHex: dev.addressHex,
          deviceName: 'SSD1306 OLED',
          registerHex: '0x00',
          registerName: 'CMD_STREAM',
          txBytes: [0x00, 0xaf],
          rxBytes: [],
          ack: true,
          clockHz: 400000,
          summary: 'DISPLAYON (0xAF) Probe',
        });
        offset += 0.4;
      } else if (dev.typeId === 'lcd_i2c') {
        appendBusTrafficFrame({
          timeMs: baseMs + offset,
          protocol: 'I2C',
          direction: 'W',
          addressHex: dev.addressHex,
          deviceName: 'PCF8574 LCD1602',
          registerHex: '0x08',
          registerName: 'BACKLIGHT_PROBE',
          txBytes: [0x08],
          rxBytes: [],
          ack: true,
          clockHz: 100000,
          summary: 'PCF8574 Expander Ping (BL=ON)',
        });
        offset += 0.4;
      }
    }

    for (const dev of spiDevs) {
      if (dev.typeId === 'rfid_rc522') {
        appendBusTrafficFrame({
          timeMs: baseMs + offset,
          protocol: 'SPI',
          direction: 'WR',
          addressHex: `SS:${selectedBoard.spi.ss}`,
          deviceName: 'MFRC522',
          registerHex: '0xEE',
          registerName: 'VersionReg',
          txBytes: [0xee, 0x00],
          rxBytes: [0x00, 0x92],
          ack: true,
          clockHz: 4000000,
          summary: 'SPI Read VersionReg=0x92 (MFRC522 v2.0)',
        });
        offset += 0.4;
      } else {
        appendBusTrafficFrame({
          timeMs: baseMs + offset,
          protocol: 'SPI',
          direction: 'W',
          addressHex: `SS:${selectedBoard.spi.ss}`,
          deviceName: dev.label,
          registerHex: '0x29',
          registerName: 'DISPON',
          txBytes: [0x29],
          rxBytes: [0x00],
          ack: true,
          clockHz: 8000000,
          summary: 'SPI TFT Probe DISPON (0x29)',
        });
        offset += 0.4;
      }
    }
  };

  const exportFramesJson = () => {
    if (filteredFrames.length === 0) return;
    const blob = new Blob([JSON.stringify(filteredFrames, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `arduinosim_bus_sniffer_${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const i2cCount = activeFrames.filter((f) => f.protocol === 'I2C').length;
  const spiCount = activeFrames.filter((f) => f.protocol === 'SPI').length;

  return (
    <div className="flex-1 flex flex-col p-2 gap-1.5 min-h-0 text-xs">
      {/* Top Toolbar */}
      <div className="shrink-0 flex flex-wrap items-center gap-1.5 font-mono-code text-[11px]">
        <div className="flex items-center rounded-md border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] overflow-hidden">
          {(['ALL', 'I2C', 'SPI'] as const).map((proto) => (
            <button
              key={proto}
              type="button"
              onClick={() => setProtocolFilter(proto)}
              className={`h-6 px-2 text-[10.5px] font-semibold cursor-pointer ${
                protocolFilter === proto
                  ? 'bg-teal-600 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/50 dark:hover:bg-slate-800/50'
              }`}
            >
              {proto === 'ALL'
                ? `ALL (${activeFrames.length})`
                : proto === 'I2C'
                ? `I2C (${i2cCount})`
                : `SPI (${spiCount})`}
            </button>
          ))}
        </div>

        <select
          value={directionFilter}
          onChange={(e) => setDirectionFilter(e.target.value as 'ALL' | BusDirection)}
          aria-label={isMs ? 'Tapis Arah Bas' : 'Bus Direction Filter'}
          className="h-6 px-1.5 rounded-md border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] text-[10.5px] text-slate-700 dark:text-slate-200 cursor-pointer"
        >
          <option value="ALL">{isMs ? 'Semua Arah' : 'All Dir'}</option>
          <option value="W">WRITE (W)</option>
          <option value="R">READ (R)</option>
          <option value="WR">REG READ (W→R)</option>
          <option value="INIT">INIT</option>
        </select>

        <div className="relative flex items-center min-w-[130px] flex-1 max-w-[230px]">
          <Search className="w-3 h-3 text-slate-400 absolute left-2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={isMs ? 'Cari alamat, daftar, sensor...' : 'Filter addr, reg, device...'}
            className="w-full h-6 pl-6 pr-2 rounded-md border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] text-[10.5px] text-slate-800 dark:text-slate-100 focus:outline-none focus:border-teal-500"
          />
        </div>

        <button
          type="button"
          onClick={runI2cScanAndProbe}
          title={
            isMs
              ? 'Imbas bas I2C/SPI & baca daftar peranti di breadboard'
              : 'Scan I2C/SPI bus & probe device registers on breadboard'
          }
          className="h-6 px-2 rounded-md border border-teal-500/45 bg-teal-500/12 hover:bg-teal-500/22 text-teal-600 dark:text-teal-300 flex items-center gap-1 text-[10.5px] font-semibold cursor-pointer"
        >
          <Radar className="w-3 h-3" />
          <span>{isMs ? 'Imbas Bas' : 'Scan Bus'}</span>
        </button>

        <div className="ml-auto flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={toggleFreeze}
            className={`h-6 px-2 rounded-md border flex items-center gap-1 text-[10.5px] cursor-pointer ${
              isFrozen
                ? 'bg-amber-500/15 border-amber-500/45 text-amber-500 font-semibold'
                : 'border-[var(--ide-border-subtle)] text-slate-600 dark:text-slate-300 hover:text-teal-500'
            }`}
          >
            {isFrozen ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
            <span>{isFrozen ? (isMs ? 'Beku' : 'Frozen') : isMs ? 'Langsung' : 'Live'}</span>
          </button>

          <button
            type="button"
            onClick={() => setAutoScroll((v) => !v)}
            className={`h-6 px-2 rounded-md border text-[10.5px] cursor-pointer ${
              autoScroll
                ? 'bg-teal-500/12 border-teal-500/40 text-teal-600 dark:text-teal-300'
                : 'border-[var(--ide-border-subtle)] text-slate-500'
            }`}
          >
            Auto
          </button>

          <button
            type="button"
            onClick={exportFramesJson}
            disabled={filteredFrames.length === 0}
            title={isMs ? 'Eksport log paket ke JSON' : 'Export captured packets as JSON'}
            className="h-6 px-2 rounded-md border border-[var(--ide-border-subtle)] text-slate-600 dark:text-slate-300 hover:text-teal-500 disabled:opacity-40 flex items-center gap-1 text-[10.5px] cursor-pointer"
          >
            <Download className="w-3 h-3" />
            <span>JSON</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setFrozenFrames(null);
              clearBusTraffic();
            }}
            title={isMs ? 'Kosongkan sniffer bas' : 'Clear bus sniffer log'}
            className="h-6 px-2 rounded-md border border-[var(--ide-border-subtle)] text-slate-500 hover:text-rose-500 flex items-center gap-1 text-[10.5px] cursor-pointer"
          >
            <Eraser className="w-3 h-3" />
            <span>{isMs ? 'Padam' : 'Clear'}</span>
          </button>
        </div>
      </div>

      {/* Board Bus Pin Map & Detected Breadboard Devices */}
      <div className="shrink-0 flex flex-wrap items-center gap-1.5 px-2 py-1 rounded-md border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] font-mono-code text-[10.5px]">
        <span className="flex items-center gap-1 text-sky-600 dark:text-sky-300 font-semibold">
          <Cpu className="w-3 h-3" />
          I2C: SDA={selectedBoard.i2c.sda} SCL={selectedBoard.i2c.scl}
        </span>
        <span className="text-slate-400">|</span>
        <span className="flex items-center gap-1 text-violet-600 dark:text-violet-300 font-semibold">
          <Activity className="w-3 h-3" />
          SPI: SCK={selectedBoard.spi.sck} MOSI={selectedBoard.spi.mosi} MISO={selectedBoard.spi.miso} SS={selectedBoard.spi.ss}
        </span>
        {detectedBusDevices.length > 0 && (
          <>
            <span className="text-slate-400">|</span>
            {detectedBusDevices.map((dev) => (
              <span
                key={dev.instanceId}
                className={`px-1.5 py-0.5 rounded border text-[10px] ${
                  dev.wiredPins >= dev.expectedPins
                    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300'
                    : 'border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-300'
                }`}
                title={
                  dev.wiredPins >= dev.expectedPins
                    ? isMs
                      ? 'Disambung pada bas breadboard'
                      : 'Wired on breadboard bus'
                    : isMs
                    ? 'Sebahagian pin bas belum disambung'
                    : 'Some bus pins not wired yet'
                }
              >
                {dev.protocol} {dev.label} ({dev.addressHex})
              </span>
            ))}
          </>
        )}
      </div>

      {/* Main Split: Transaction Table + Byte/Register Inspector */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row gap-1.5">
        <div
          ref={tableScrollRef}
          className="flex-1 min-h-0 overflow-auto rounded-md border border-[var(--ide-border-subtle)] bg-[var(--ide-canvas-bench)]"
        >
          {filteredFrames.length === 0 ? (
            <div className="h-full min-h-[92px] flex flex-col items-center justify-center text-center px-4 text-slate-500 gap-1">
              <span className="font-medium">
                {isMs
                  ? 'Tiada trafik bas I2C atau SPI dirakam lagi.'
                  : 'No I2C or SPI bus traffic captured yet.'}
              </span>
              <span className="text-[11px] text-slate-400">
                {isMs
                  ? 'Jalankan kod Wire / SPI / BME280 / MPU6050 / OLED / MFRC522 atau klik "Imbas Bas".'
                  : 'Run a sketch using Wire / SPI / BME280 / MPU6050 / OLED / MFRC522 or click "Scan Bus".'}
              </span>
            </div>
          ) : (
            <table className="w-full text-left border-collapse font-mono-code text-[10.5px]">
              <thead className="sticky top-0 z-10 bg-[var(--ide-header-surface)] border-b border-[var(--ide-border-subtle)] text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="py-1 px-2">Time</th>
                  <th className="py-1 px-1.5">Bus</th>
                  <th className="py-1 px-1.5">Dir</th>
                  <th className="py-1 px-1.5">Addr/CS</th>
                  <th className="py-1 px-1.5">Device</th>
                  <th className="py-1 px-1.5">Reg</th>
                  <th className="py-1 px-1.5">TX</th>
                  <th className="py-1 px-1.5">RX</th>
                  <th className="py-1 px-1.5">ACK</th>
                  <th className="py-1 px-2">Decoded / Summary</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--ide-border-subtle)]/50">
                {filteredFrames.map((frame) => {
                  const isSelected = selectedFrame?.id === frame.id;
                  const dirCls =
                    frame.direction === 'R'
                      ? 'bg-emerald-500/15 text-emerald-500'
                      : frame.direction === 'WR'
                      ? 'bg-sky-500/15 text-sky-400'
                      : frame.direction === 'INIT'
                      ? 'bg-violet-500/15 text-violet-400'
                      : 'bg-amber-500/15 text-amber-500';
                  return (
                    <tr
                      key={frame.id}
                      onClick={() => setSelectedFrameId(frame.id)}
                      className={`cursor-pointer transition-colors ${
                        isSelected
                          ? 'bg-teal-500/18 text-slate-900 dark:text-white'
                          : 'hover:bg-slate-200/40 dark:hover:bg-slate-800/40 text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      <td className="py-1 px-2 whitespace-nowrap text-slate-500 dark:text-slate-400">
                        {fmtTimeMs(frame.timeMs)}
                      </td>
                      <td className="py-1 px-1.5 whitespace-nowrap">
                        <span
                          className={`px-1 rounded text-[9.5px] font-bold ${
                            frame.protocol === 'I2C'
                              ? 'bg-sky-500/15 text-sky-500'
                              : 'bg-violet-500/15 text-violet-400'
                          }`}
                        >
                          {frame.protocol}
                        </span>
                      </td>
                      <td className="py-1 px-1.5 whitespace-nowrap">
                        <span className={`px-1 rounded text-[9.5px] font-bold ${dirCls}`}>
                          {frame.direction}
                        </span>
                      </td>
                      <td className="py-1 px-1.5 whitespace-nowrap font-bold text-teal-600 dark:text-teal-300">
                        {frame.addressHex}
                      </td>
                      <td className="py-1 px-1.5 whitespace-nowrap">{frame.deviceName}</td>
                      <td className="py-1 px-1.5 whitespace-nowrap text-amber-600 dark:text-amber-300">
                        {frame.registerHex
                          ? frame.registerName
                            ? `${frame.registerHex} (${frame.registerName})`
                            : frame.registerHex
                          : '—'}
                      </td>
                      <td className="py-1 px-1.5 whitespace-nowrap">
                        {frame.txBytes.length > 0
                          ? frame.txBytes.slice(0, 6).map(fmtHexByte).join(' ') +
                            (frame.txBytes.length > 6 ? ' …' : '')
                          : '—'}
                      </td>
                      <td className="py-1 px-1.5 whitespace-nowrap text-emerald-600 dark:text-emerald-300">
                        {frame.rxBytes.length > 0
                          ? frame.rxBytes.slice(0, 6).map(fmtHexByte).join(' ') +
                            (frame.rxBytes.length > 6 ? ' …' : '')
                          : '—'}
                      </td>
                      <td className="py-1 px-1.5 whitespace-nowrap">
                        <span
                          className={
                            frame.ack
                              ? 'text-emerald-500 font-semibold'
                              : 'text-rose-500 font-semibold'
                          }
                        >
                          {frame.ack ? 'ACK' : 'NACK'}
                        </span>
                      </td>
                      <td className="py-1 px-2 max-w-[260px] truncate">{frame.summary}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        {/* Selected Frame Register & Byte Breakdown */}
        {selectedFrame && (
          <div className="lg:w-[310px] shrink-0 rounded-md border border-[var(--ide-border-subtle)] bg-[var(--ide-panel-surface)] p-2 overflow-y-auto font-mono-code text-[10.5px] space-y-1.5">
            <div className="flex items-center justify-between gap-2 border-b border-[var(--ide-border-subtle)] pb-1">
              <span className="font-bold text-teal-600 dark:text-teal-300">
                {selectedFrame.protocol} • {selectedFrame.addressHex} ({selectedFrame.deviceName})
              </span>
              <span className="text-slate-400">{fmtClockHz(selectedFrame.clockHz)}</span>
            </div>

            <div className="text-slate-600 dark:text-slate-300 leading-snug font-sans text-[11px]">
              {explainRegister(selectedFrame, isMs)}
            </div>

            {selectedFrame.txBytes.length > 0 && (
              <div className="space-y-0.5">
                <div className="text-[10px] font-bold text-amber-500 uppercase">
                  TX ({selectedFrame.txBytes.length}B)
                </div>
                <div className="space-y-0.5 max-h-20 overflow-y-auto">
                  {selectedFrame.txBytes.slice(0, 16).map((b, i) => (
                    <div
                      key={`tx_${i}`}
                      className="flex items-center justify-between gap-2 px-1.5 py-0.5 rounded bg-[var(--ide-canvas-bench)]"
                    >
                      <span className="text-slate-400">[{i}]</span>
                      <span className="font-bold">0x{fmtHexByte(b)}</span>
                      <span className="text-slate-500">{fmtBinByte(b)}</span>
                      <span className="text-slate-400">'{fmtAsciiByte(b)}'</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {selectedFrame.rxBytes.length > 0 && (
              <div className="space-y-0.5">
                <div className="text-[10px] font-bold text-emerald-500 uppercase">
                  RX ({selectedFrame.rxBytes.length}B)
                </div>
                <div className="space-y-0.5 max-h-24 overflow-y-auto">
                  {selectedFrame.rxBytes.slice(0, 16).map((b, i) => (
                    <div
                      key={`rx_${i}`}
                      className="flex items-center justify-between gap-2 px-1.5 py-0.5 rounded bg-[var(--ide-canvas-bench)]"
                    >
                      <span className="text-slate-400">[{i}]</span>
                      <span className="font-bold text-emerald-600 dark:text-emerald-300">
                        0x{fmtHexByte(b)}
                      </span>
                      <span className="text-slate-500">{fmtBinByte(b)}</span>
                      <span className="text-slate-400">{b & 0xff}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
