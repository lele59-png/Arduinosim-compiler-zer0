export type PinDirection = 'power' | 'ground' | 'input' | 'output' | 'bidirectional' | 'analog' | 'passive';

export interface ComponentPinDef {
  name: string;
  type: PinDirection;
  x: number;
  y: number;
}

export type BehavioralModelType =
  | 'led'
  | 'led_rgb'
  | 'resistor'
  | 'potentiometer'
  | 'ldr'
  | 'pushbutton'
  | 'toggleswitch'
  | 'buzzer'
  | 'servo'
  | 'dc_motor'
  | 'relay'
  | 'ultrasonic'
  | 'dht11'
  | 'pir'
  | 'lcd_i2c'
  | 'lcd_parallel'
  | 'oled_ssd1306'
  | 'seven_seg'
  | 'keypad_4x4'
  | 'rfid_rc522'
  | 'ir_receiver'
  | 'custom_led';

export interface ComponentDefinition {
  id: string;
  name: string;
  nameMs: string;
  category: 'output' | 'input' | 'sensor' | 'display' | 'actuator' | 'passive' | 'plugin';
  width: number;
  height: number;
  pins: ComponentPinDef[];
  model: BehavioralModelType;
  params: Record<string, string | number | boolean>;
  svg: string;
  isCustomPlugin?: boolean;
}

export interface PlacedComponent {
  instanceId: string;
  defId: string;
  x: number;
  y: number;
  rotation: number; // 0, 90, 180, 270
  params: Record<string, string | number | boolean>;
  runtimeState: ComponentRuntimeState;
}

export interface ComponentRuntimeState {
  // Output indicators
  brightness?: number; // 0..1
  rgb?: [number, number, number]; // 0..255
  voltageDrop?: number;
  currentMa?: number;
  angleDeg?: number; // Servo 0..180
  rpm?: number; // DC Motor -300..300
  relayClosed?: boolean;
  buzzerFreq?: number;
  buzzerOn?: boolean;
  // Interactive input states
  pressed?: boolean;
  toggled?: boolean;
  knobPct?: number; // 0..100
  lightPct?: number; // 0..100
  distanceCm?: number; // 2..400
  temperatureC?: number; // 0..50
  humidityPct?: number; // 20..90
  motionDetected?: boolean;
  activeKey?: string | null;
  lastRfidUid?: string;
  rfidPresent?: boolean;
  lastIrCode?: number;
  // Display states
  lcdLines?: [string, string];
  lcdBacklight?: boolean;
  oledLines?: string[];
  oledBuffer?: number[]; // optional pixel ops or text lines
  sevenSegBits?: number; // bitmask a..g + dp
  // Diagnostics
  warning?: string;
}

export interface WireConnection {
  id: string;
  fromRef: string; // e.g. "board:13", "comp_1:A", "bb:col15_rowE"
  toRef: string;
  color: string;
}
