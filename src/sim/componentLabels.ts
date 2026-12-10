import type { ComponentDefinition, PlacedComponent } from '../types/models';

const MODEL_PREFIX_MAP: Record<string, string> = {
  resistor: 'R',
  led: 'LED',
  led_rgb: 'RGB',
  neopixel: 'NPX',
  capacitor: 'C',
  diode: 'D',
  transistor: 'Q',
  mosfet: 'Q',
  potentiometer: 'POT',
  ldr: 'LDR',
  pushbutton: 'BTN',
  toggleswitch: 'SW',
  buzzer: 'BZ',
  servo: 'SRV',
  dc_motor: 'M',
  stepper: 'M',
  relay: 'RLY',
  ultrasonic: 'US',
  dht11: 'DHT',
  dht22: 'DHT',
  bme280: 'BME',
  pir: 'PIR',
  soil_moisture: 'SOIL',
  mpu6050: 'IMU',
  lcd_i2c: 'LCD',
  lcd_parallel: 'LCD',
  oled_ssd1306: 'OLED',
  tft_ili9341: 'TFT',
  seven_seg: 'SEG',
  keypad_4x4: 'KP',
  rfid_rc522: 'RFID',
  ir_receiver: 'IR',
  battery: 'BAT',
  power_supply: 'PSU',
  bluetooth_hc05: 'BT',
  wifi_esp01: 'WIFI',
  touch_ttp223: 'TCH',
  mic_sound: 'MIC',
  neopixel_strip: 'NPX',
  led_matrix_8x8: 'MTX',
  tm1637_4digit: 'TM',
  laser_ky008: 'LSR',
  joystick_ky023: 'JOY',
  rotary_encoder: 'ENC',
  dip_switch_4: 'DIP',
  tilt_switch: 'TILT',
  ir_obstacle: 'OBS',
  flame_sensor: 'FLM',
  gas_mq2: 'MQ2',
  water_level: 'WTR',
  ds18b20: 'DS',
  hall_sensor: 'HALL',
  bh1750: 'LUX',
  rtc_ds3231: 'RTC',
  gps_neo6m: 'GPS',
  inductor: 'L',
  diode_zener: 'DZ',
  transistor_pnp: 'Q',
  voltage_reg_7805: 'REG',
  ic_74hc595: 'IC',
  sd_card_module: 'SD',
  gsm_sim800l: 'GSM',
  lora_sx1278: 'LORA',
  battery_lipo: 'LIPO',
};

export function getComponentLabelPrefix(def?: ComponentDefinition | null): string {
  if (!def) return 'U';
  const modelKey = def.model?.toLowerCase() ?? '';
  if (MODEL_PREFIX_MAP[modelKey]) {
    return MODEL_PREFIX_MAP[modelKey];
  }
  const idKey = def.id?.toLowerCase() ?? '';
  if (idKey.includes('resistor')) return 'R';
  if (idKey.includes('led')) return 'LED';
  if (idKey.includes('cap')) return 'C';
  if (idKey.includes('diode')) return 'D';
  if (idKey.includes('btn') || idKey.includes('button')) return 'BTN';
  if (idKey.includes('switch')) return 'SW';
  if (idKey.includes('servo')) return 'SRV';
  if (idKey.includes('motor')) return 'M';
  if (idKey.includes('mic') || idKey.includes('sound')) return 'MIC';
  return 'U';
}

export function resolveComponentLabels(
  components: PlacedComponent[],
  definitions: ComponentDefinition[]
): Map<string, string> {
  const result = new Map<string, string>();
  const used = new Set<string>();

  for (const comp of components) {
    const clean = comp.label?.trim();
    if (clean) {
      result.set(comp.instanceId, clean);
      used.add(clean.toUpperCase());
    }
  }

  const nextCounter = new Map<string, number>();
  for (const comp of components) {
    if (result.has(comp.instanceId)) continue;
    const def = definitions.find((d) => d.id === comp.defId);
    const prefix = getComponentLabelPrefix(def);
    let idx = nextCounter.get(prefix) ?? 1;
    while (used.has(`${prefix}${idx}`.toUpperCase())) {
      idx += 1;
    }
    const assigned = `${prefix}${idx}`;
    nextCounter.set(prefix, idx + 1);
    used.add(assigned.toUpperCase());
    result.set(comp.instanceId, assigned);
  }

  return result;
}

export function getNextAutoLabel(
  def: ComponentDefinition | undefined,
  existingComponents: PlacedComponent[],
  definitions: ComponentDefinition[]
): string {
  const prefix = getComponentLabelPrefix(def);
  const existingMap = resolveComponentLabels(existingComponents, definitions);
  const used = new Set<string>();
  for (const lbl of existingMap.values()) {
    used.add(lbl.toUpperCase());
  }
  let idx = 1;
  while (used.has(`${prefix}${idx}`.toUpperCase())) {
    idx += 1;
  }
  return `${prefix}${idx}`;
}
