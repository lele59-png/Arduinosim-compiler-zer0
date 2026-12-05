export interface BoardUart {
  tx: number | string;
  rx: number | string;
}

export type BoardFamily = 'arduino' | 'esp32' | 'other';

export type BoardFormFactor =
  | 'uno'
  | 'mega'
  | 'nano'
  | 'mini'
  | 'esp32_devkit'
  | 'esp32_module'
  | 'esp32_cam'
  | 'pico'
  | 'dip_narrow';

export type BoardUsbType = 'usb-b' | 'mini-usb' | 'micro-usb' | 'usb-c' | 'dual-usb-c' | 'dual-micro-usb' | 'none';

export type PinFunctionTag =
  | 'GPIO'
  | 'PWM'
  | 'ADC'
  | 'DAC'
  | 'I2C'
  | 'SPI'
  | 'UART'
  | 'POWER'
  | 'GND'
  | 'RESET';

export interface BoardDimensionsMm {
  length: number;
  width: number;
  height: number;
  pcbThickness: number;
}

export interface BoardDefinition {
  id: string;
  name: string;
  family: BoardFamily;
  formFactor: BoardFormFactor;
  pcbColor: string;
  usbType: BoardUsbType;
  hasBarrelJack?: boolean;
  antennaType?: 'pcb-meander' | 'ceramic-chip' | 'ufl' | 'triangle-pcb' | 'none';
  hasRfShield?: boolean;
  rfShieldLabel?: string;
  hasLedMatrix?: boolean;
  hasCameraModule?: boolean;
  hasMicroSd?: boolean;
  accuracy: 'verified' | 'approximate';
  accuracyNote?: string;
  dimensionsMm: BoardDimensionsMm;
  fqbn: string;
  mcu: string;
  clockHz: number;
  flashKB: number;
  sramKB: number;
  voltage: number;
  adcBits?: number;
  ledBuiltin: number | string;
  digitalPins: (number | string)[];
  analogPins: string[];
  pwmPins: (number | string)[];
  dacPins?: (number | string)[];
  i2c: { sda: number | string; scl: number | string };
  spi: { mosi: number | string; miso: number | string; sck: number | string; ss: number | string };
  uart: BoardUart[];
  connectivity?: string[];
}
