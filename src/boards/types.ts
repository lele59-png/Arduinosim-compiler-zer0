export interface BoardUart {
  tx: number | string;
  rx: number | string;
}

export interface BoardDefinition {
  id: string;
  name: string;
  fqbn: string;
  mcu: string;
  clockHz: number;
  flashKB: number;
  sramKB: number;
  voltage: number;
  ledBuiltin: number | string;
  digitalPins: (number | string)[];
  analogPins: string[];
  pwmPins: (number | string)[];
  i2c: { sda: number | string; scl: number | string };
  spi: { mosi: number | string; miso: number | string; sck: number | string; ss: number | string };
  uart: BoardUart[];
  connectivity?: string[];
}
