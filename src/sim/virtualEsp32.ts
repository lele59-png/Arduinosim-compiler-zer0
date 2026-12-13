import type {
  BoardDefinition,
  BusTrafficFrame,
  CompileResult,
  PlacedComponent,
  VirtualEsp32StorageFile,
  WirelessSimState,
} from '../types/models';
import type { BoardPinElectricalState } from './netlistSolver';

export type VirtualEsp32CapabilityStatus = 'SIMULATED' | 'STUB' | 'UNSUPPORTED';

export interface VirtualEsp32CapabilityRow {
  subsystem: string;
  status: VirtualEsp32CapabilityStatus;
  detailMs: string;
  detailEn: string;
}

export interface VirtualEsp32GpioEntry {
  gpio: number;
  label: string;
  mode: string;
  level: 'HIGH' | 'LOW';
  pwmDuty: number;
  analogMv: number;
  dacActive: boolean;
  adcChannel?: string;
}

export interface VirtualEsp32Snapshot {
  boardName: string;
  chipModel: string;
  isEspTarget: boolean;
  cpuFreqMhz: number;
  simRunning: boolean;
  uptimeMs: number;
  gpioMatrix: VirtualEsp32GpioEntry[];
  activePwmChannels: Array<{
    channel: number;
    pin: string;
    duty8Bit: number;
    dutyPct: number;
    freqHz: number;
  }>;
  timers: Array<{
    id: string;
    group: string;
    tickUs: number;
    active: boolean;
  }>;
  buses: {
    uart0Baud: number;
    uart1Pins: string;
    uart2Pins: string;
    i2cPins: string;
    i2cFrames: number;
    spiPins: string;
    spiFrames: number;
  };
  memory: {
    totalHeapBytes: number;
    freeHeapBytes: number;
    usedHeapBytes: number;
    psramTotalKB: number;
    flashTotalKB: number;
    sketchUsedBytes: number;
  };
  storageUsedBytes: number;
  storageQuotaBytes: number;
}

export const ESP32_CAPABILITY_MATRIX: VirtualEsp32CapabilityRow[] = [
  {
    subsystem: 'GPIO Digital Matrix (GPIO 0–39)',
    status: 'SIMULATED',
    detailMs: 'pinMode, digitalWrite, digitalRead dan status voltan 3.3V disimulasi bersama netlist litar.',
    detailEn: 'pinMode, digitalWrite, digitalRead and 3.3V netlist states simulated in real time.',
  },
  {
    subsystem: 'LEDC PWM & DAC / ADC1',
    status: 'SIMULATED',
    detailMs: 'analogWrite / ledcWrite (0–255), analogRead 12-bit (0–4095) dan DAC GPIO25/26 disimulasi.',
    detailEn: 'analogWrite / ledcWrite (0–255), 12-bit ADC reads (0–4095), and DAC GPIO25/26 are simulated.',
  },
  {
    subsystem: 'UART0/1/2, I2C (Wire) & SPI',
    status: 'SIMULATED',
    detailMs: 'Serial Monitor dua hala, bas I2C (LCD/OLED/sensor) dan paparan TFT/RFID SPI disimulasi.',
    detailEn: 'Bidirectional Serial Monitor, I2C bus (LCD/OLED/sensors), and SPI TFT/RFID traffic are simulated.',
  },
  {
    subsystem: 'Virtual Storage (SPIFFS / LittleFS & NVS)',
    status: 'SIMULATED',
    detailMs: 'Storan fail maya berterusan untuk imej/fail dari Wireless Lab dan paparan Virtual TFT.',
    detailEn: 'Persistent virtual file storage for Wireless Lab file transfers and Virtual TFT display rendering.',
  },
  {
    subsystem: 'Wi-Fi WebSocket, BLE & MCS-WP Lab',
    status: 'SIMULATED',
    detailMs: 'Sambungan sebenar ke APK melalui Wi-Fi WebSocket / BLE / RFCOMM dan mod maya tempatan.',
    detailEn: 'Real APK-to-Windows host bridge over Wi-Fi WebSocket / BLE / RFCOMM plus local virtual loopback.',
  },
  {
    subsystem: 'Hardware Timers / millis() / micros()',
    status: 'SIMULATED',
    detailMs: 'Pemasa VM bersepadu dengan kelajuan simulasi masa nyata.',
    detailEn: 'VM timer tick synchronized to real-time simulation speed.',
  },
  {
    subsystem: 'FreeRTOS Tasks / Preferences NVS / Deep Sleep',
    status: 'STUB',
    detailMs: 'Diparsing untuk keserasian kompilasi; penjadualan FreeRTOS dwi-teras & tidur perkakasan adalah stub.',
    detailEn: 'Accepted by compiler compatibility layer; dual-core FreeRTOS preemption & RTC deep sleep are stubs.',
  },
  {
    subsystem: 'Raw Xtensa/RISC-V ELF Binary & Hardware Crypto/DMA',
    status: 'UNSUPPORTED',
    detailMs: 'Tidak menjalankan binari ELF ESP-IDF terus pada tahap set arahan silikon sebenar.',
    detailEn: 'Does not execute raw Xtensa/RISC-V ELF machine instructions or hardware silicon DMA directly.',
  },
];

const VIRTUAL_STORAGE_KEY = 'microcontrolsim_virtual_esp32_storage_v1';
const STORAGE_QUOTA_BYTES = 1024 * 1024; // 1 MB virtual SPIFFS/LittleFS quota

export function loadVirtualEsp32Files(): VirtualEsp32StorageFile[] {
  try {
    const raw = localStorage.getItem(VIRTUAL_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (x): x is VirtualEsp32StorageFile =>
        Boolean(x && typeof x.id === 'string' && typeof x.path === 'string' && typeof x.sizeBytes === 'number')
    );
  } catch {
    return [];
  }
}

export function persistVirtualEsp32Files(files: VirtualEsp32StorageFile[]): void {
  try {
    localStorage.setItem(VIRTUAL_STORAGE_KEY, JSON.stringify(files.slice(0, 32)));
  } catch {
    // ignore storage quota overflow cleanly
  }
}

export function sanitizeVirtualPath(rawName: string): string {
  const clean = rawName
    .trim()
    .replace(/\\/g, '/')
    .replace(/\.\.+/g, '.')
    .replace(/[^a-zA-Z0-9._/-]/g, '_');
  if (!clean) return '/spiffs/file.bin';
  return clean.startsWith('/') ? clean : `/spiffs/${clean}`;
}

export function computeFnv1aChecksum(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).toUpperCase().padStart(8, '0');
}

const ESP32_CORE_GPIOS = [
  0, 2, 4, 5, 12, 13, 14, 15, 16, 17, 18, 19, 21, 22, 23, 25, 26, 27, 32, 33, 34, 35, 36, 39,
];

const ADC1_PINS: Record<number, string> = {
  36: 'ADC1_CH0',
  39: 'ADC1_CH3',
  32: 'ADC1_CH4',
  33: 'ADC1_CH5',
  34: 'ADC1_CH6',
  35: 'ADC1_CH7',
};

export function buildVirtualEsp32Snapshot(params: {
  board: BoardDefinition;
  pinStates: Record<string, BoardPinElectricalState>;
  busTraffic: BusTrafficFrame[];
  wireless: WirelessSimState;
  compileResult: CompileResult | null;
  components: PlacedComponent[];
  simRunning: boolean;
  simTimeMs: number;
  baudRate: number;
  virtualFiles: VirtualEsp32StorageFile[];
}): VirtualEsp32Snapshot {
  const {
    board,
    pinStates,
    busTraffic,
    compileResult,
    components,
    simRunning,
    simTimeMs,
    baudRate,
    virtualFiles,
  } = params;

  const isEspTarget = board.family === 'esp32' || board.id === 'esp8266';

  const gpioMatrix: VirtualEsp32GpioEntry[] = ESP32_CORE_GPIOS.map((gpio) => {
    const key = String(gpio);
    const st = pinStates[key] ?? pinStates[`D${gpio}`] ?? pinStates[`GPIO${gpio}`];
    const pwmDuty = st?.pwmDuty ?? 0;
    const digitalHigh = st ? st.digitalOut > 0 : false;
    const analogMv = st?.analogOutVoltage != null
      ? Math.round(st.analogOutVoltage * 1000)
      : pwmDuty > 0
      ? Math.round((pwmDuty / 255) * 3300)
      : digitalHigh
      ? 3300
      : 0;

    return {
      gpio,
      label: gpio === 2 ? 'GPIO2 (LED)' : gpio === 21 ? 'GPIO21 (SDA)' : gpio === 22 ? 'GPIO22 (SCL)' : `GPIO${gpio}`,
      mode: st?.mode ?? 'INPUT',
      level: digitalHigh || pwmDuty >= 128 ? 'HIGH' : 'LOW',
      pwmDuty,
      analogMv,
      dacActive: (gpio === 25 || gpio === 26) && pwmDuty > 0,
      adcChannel: ADC1_PINS[gpio],
    };
  });

  const activePwmChannels = gpioMatrix
    .filter((g) => g.pwmDuty > 0)
    .slice(0, 16)
    .map((g, idx) => ({
      channel: idx,
      pin: `GPIO${g.gpio}`,
      duty8Bit: g.pwmDuty,
      dutyPct: Math.round((g.pwmDuty / 255) * 100),
      freqHz: g.dacActive ? 0 : 5000,
    }));

  const i2cFrames = busTraffic.filter((b) => b.protocol === 'I2C').length;
  const spiFrames = busTraffic.filter((b) => b.protocol === 'SPI').length;
  const totalHeapBytes = isEspTarget ? 327680 : Math.max(2048, board.sramKB * 1024);
  const dynamicCompsMem = components.length * 640 + busTraffic.length * 48;
  const usedHeapBytes = Math.min(totalHeapBytes - 4096, 38400 + dynamicCompsMem);
  const freeHeapBytes = Math.max(0, totalHeapBytes - usedHeapBytes);
  const storageUsedBytes = virtualFiles.reduce((acc, f) => acc + f.sizeBytes, 0);

  return {
    boardName: board.name,
    chipModel: isEspTarget ? board.mcu : `Virtual ESP32 Bridge (${board.mcu})`,
    isEspTarget,
    cpuFreqMhz: isEspTarget ? Math.round(board.clockHz / 1_000_000) : 240,
    simRunning,
    uptimeMs: Math.round(simTimeMs),
    gpioMatrix,
    activePwmChannels,
    timers: [
      { id: 'TIM0', group: 'TIMG0_T0', tickUs: Math.round(simTimeMs * 1000), active: simRunning },
      { id: 'TIM1', group: 'TIMG0_T1', tickUs: Math.round(simTimeMs * 500), active: simRunning },
      { id: 'TIM2', group: 'TIMG1_T0', tickUs: activePwmChannels.length * 1250, active: activePwmChannels.length > 0 },
      { id: 'WDT', group: 'RTC_WDT', tickUs: 0, active: false },
    ],
    buses: {
      uart0Baud: baudRate,
      uart1Pins: 'RX=GPIO9 / TX=GPIO10',
      uart2Pins: 'RX=GPIO16 / TX=GPIO17',
      i2cPins: `SDA=${board.i2c.sda} / SCL=${board.i2c.scl}`,
      i2cFrames,
      spiPins: `MOSI=${board.spi.mosi} MISO=${board.spi.miso} SCK=${board.spi.sck} CS=${board.spi.ss}`,
      spiFrames,
    },
    memory: {
      totalHeapBytes,
      freeHeapBytes,
      usedHeapBytes,
      psramTotalKB: isEspTarget ? 4096 : 0,
      flashTotalKB: isEspTarget ? Math.max(4096, board.flashKB) : board.flashKB,
      sketchUsedBytes: compileResult?.flashBytes ?? 262144,
    },
    storageUsedBytes,
    storageQuotaBytes: STORAGE_QUOTA_BYTES,
  };
}
