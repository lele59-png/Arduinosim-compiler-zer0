export type PinDirection = 'power' | 'ground' | 'input' | 'output' | 'bidirectional' | 'analog' | 'passive';

export interface ComponentPinDef {
  name: string;
  type: PinDirection;
  x: number;
  y: number;
  functions?: string[];
}

export type BehavioralModelType =
  | 'led'
  | 'led_rgb'
  | 'resistor'
  | 'capacitor'
  | 'diode'
  | 'transistor'
  | 'mosfet'
  | 'potentiometer'
  | 'ldr'
  | 'pushbutton'
  | 'toggleswitch'
  | 'buzzer'
  | 'servo'
  | 'dc_motor'
  | 'stepper'
  | 'relay'
  | 'ultrasonic'
  | 'dht11'
  | 'pir'
  | 'lcd_i2c'
  | 'lcd_parallel'
  | 'oled_ssd1306'
  | 'tft_ili9341'
  | 'seven_seg'
  | 'keypad_4x4'
  | 'rfid_rc522'
  | 'ir_receiver'
  | 'battery'
  | 'power_supply'
  | 'bluetooth_hc05'
  | 'wifi_esp01'
  | 'custom_led';

export interface ComponentDefinition {
  id: string;
  name: string;
  nameMs: string;
  category: 'output' | 'input' | 'sensor' | 'display' | 'actuator' | 'passive' | 'power' | 'comms' | 'plugin';
  width: number;
  height: number;
  dimensionsMm?: { length: number; width: number; height: number };
  accuracy?: 'verified' | 'approximate';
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
  angleDeg?: number; // Servo 0..180 or stepper rotor angle
  rpm?: number; // DC Motor -300..300
  stepperSteps?: number;
  relayClosed?: boolean;
  buzzerFreq?: number;
  buzzerOn?: boolean;
  conducting?: boolean; // Transistor / MOSFET / Diode state
  rfActive?: boolean; // WiFi / Bluetooth module activity LED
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
  oledBuffer?: number[];
  tftLines?: string[];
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
