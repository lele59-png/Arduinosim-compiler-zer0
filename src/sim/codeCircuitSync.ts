import {
  defaultRuntimeState,
  type BoardDefinition,
  type CircuitState,
  type ComponentDefinition,
  type ComponentParams,
  type PlacedComponent,
  type SketchFileTab,
  type WireConnection,
} from '../types/models';
import {
  findFreeBreadboardPlacement,
  findNearestBreadboardHole,
  findOpenHoleOnStrip,
  getBoardPins,
  getRotatedComponentPinPos,
} from './breadboardLayout';

interface PlannedPart {
  key: string;
  defId: string;
  pinBindings: Array<[string, string]>;
  extraParams?: ComponentParams;
}

function stripComments(src: string): string {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\/\/[^\n]*/g, ' ')
    .replace(/#[^\n]*/g, (line) =>
      line.startsWith('#define') || line.startsWith('#include') ? line : ' '
    );
}

function isPinToken(tok: string): boolean {
  return tok === 'LED_BUILTIN' || /^\d{1,2}$/.test(tok) || /^[AD]\d{1,2}$/.test(tok);
}

function normalizePin(raw: string, board: BoardDefinition): string {
  if (raw === 'LED_BUILTIN') return board.ledBuiltin;
  if (raw.startsWith('D') && /^\d+$/.test(raw.slice(1))) return raw.slice(1);
  return raw;
}

function parseAliases(src: string, board: BoardDefinition): Map<string, [string, string]> {
  const map = new Map<string, [string, string]>();
  map.set('LED_BUILTIN', [board.ledBuiltin, 'LED_BUILTIN']);

  for (const m of src.matchAll(/#define\s+([A-Za-z_]\w*)\s+([A-Za-z0-9_]+)/g)) {
    const [, name, valStr] = m;
    if (isPinToken(valStr)) map.set(name, [normalizePin(valStr, board), name]);
  }

  for (const m of src.matchAll(
    /(?:const\s+)?(?:int|byte|uint8_t|short|unsigned\s+int)\s+([A-Za-z_]\w*)\s*=\s*([A-Za-z0-9_]+)\s*;/g
  )) {
    const [, name, valStr] = m;
    if (isPinToken(valStr)) map.set(name, [normalizePin(valStr, board), name]);
  }

  // MicroPython Pin(...) assignments
  for (const m of src.matchAll(/([A-Za-z_]\w*)\s*=\s*(?:machine\.)?Pin\(\s*([A-Za-z0-9_"']+)/g)) {
    const name = m[1];
    const rawPin = m[2].replace(/["']/g, '');
    if (isPinToken(rawPin)) map.set(name, [normalizePin(rawPin, board), name]);
  }

  return map;
}

function resolveToken(
  tok: string,
  aliases: Map<string, [string, string]>,
  board: BoardDefinition
): [string, string] | null {
  const clean = tok.trim().replace(/["']/g, '');
  const found = aliases.get(clean);
  if (found) return found;
  if (isPinToken(clean)) return [normalizePin(clean, board), clean];
  return null;
}

function buildPlan(
  src: string,
  aliases: Map<string, [string, string]>,
  board: BoardDefinition
): PlannedPart[] {
  const parts: PlannedPart[] = [];
  const assignedPins = new Set<string>();

  if (src.includes('LiquidCrystal_I2C')) {
    parts.push({
      key: 'lcd_i2c',
      defId: 'lcd_i2c',
      pinBindings: [
        ['GND', 'GND'],
        ['VCC', '5V'],
        ['SDA', board.i2c.sda],
        ['SCL', board.i2c.scl],
      ],
    });
    assignedPins.add(board.i2c.sda);
    assignedPins.add(board.i2c.scl);
  }

  const lcdParMatch = src.match(/LiquidCrystal\s+\w+\s*\(\s*([^)]+)\)/);
  if (lcdParMatch) {
    const args = lcdParMatch[1]
      .split(',')
      .map((s) => resolveToken(s, aliases, board)?.[0])
      .filter((x): x is string => Boolean(x));
    if (args.length >= 6) {
      const [rs, en, d4, d5, d6, d7] = args;
      parts.push({
        key: 'lcd_parallel',
        defId: 'lcd_parallel',
        pinBindings: [
          ['VSS', 'GND'],
          ['VDD', '5V'],
          ['RS', rs],
          ['E', en],
          ['D4', d4],
          ['D5', d5],
          ['D6', d6],
          ['D7', d7],
        ],
      });
      [rs, en, d4, d5, d6, d7].forEach((p) => assignedPins.add(p));
    }
  }

  if (src.includes('Adafruit_SSD1306')) {
    parts.push({
      key: 'oled_ssd1306',
      defId: 'oled_ssd1306',
      pinBindings: [
        ['GND', 'GND'],
        ['VCC', '5V'],
        ['SCL', board.i2c.scl],
        ['SDA', board.i2c.sda],
      ],
    });
    assignedPins.add(board.i2c.sda);
    assignedPins.add(board.i2c.scl);
  }

  const dhtMatch = src.match(/DHT\w*\s+\w+\s*\(\s*([^,\s)]+)/);
  if (dhtMatch) {
    const p = resolveToken(dhtMatch[1], aliases, board)?.[0];
    if (p) {
      parts.push({
        key: `dht11_${p}`,
        defId: 'dht11',
        pinBindings: [
          ['VCC', '5V'],
          ['DATA', p],
          ['GND', 'GND'],
        ],
      });
      assignedPins.add(p);
    }
  }

  const servoVars = new Set<string>();
  for (const m of src.matchAll(/Servo\s+([A-Za-z_]\w*)/g)) {
    servoVars.add(m[1]);
  }
  for (const v of servoVars) {
    const attachRe = new RegExp(`${v}\\s*\\.\\s*attach\\s*\\(\\s*([^,\\s)]+)`);
    const m = src.match(attachRe);
    if (m) {
      const p = resolveToken(m[1], aliases, board)?.[0];
      if (p) {
        parts.push({
          key: `servo_${p}`,
          defId: 'servo_sg90',
          pinBindings: [
            ['SIG', p],
            ['VCC', '5V'],
            ['GND', 'GND'],
          ],
        });
        assignedPins.add(p);
      }
    }
  }

  const pulseMatch = src.match(/pulseIn\s*\(\s*([^,\s)]+)/);
  if (pulseMatch) {
    const echo = resolveToken(pulseMatch[1], aliases, board)?.[0];
    let trig: string | undefined;
    for (const [k, [p]] of aliases.entries()) {
      if (k.toLowerCase().includes('trig')) {
        trig = p;
        break;
      }
    }
    if (!trig) {
      for (const m of src.matchAll(/digitalWrite\s*\(\s*([^,\s)]+)\s*,\s*HIGH/g)) {
        const candidate = resolveToken(m[1], aliases, board)?.[0];
        if (candidate && candidate !== echo) {
          trig = candidate;
          break;
        }
      }
    }
    if (echo && trig) {
      parts.push({
        key: `hcsr04_${trig}_${echo}`,
        defId: 'hcsr04',
        pinBindings: [
          ['VCC', '5V'],
          ['TRIG', trig],
          ['ECHO', echo],
          ['GND', 'GND'],
        ],
      });
      assignedPins.add(trig);
      assignedPins.add(echo);
    }
  }

  for (const m of src.matchAll(/\btone\s*\(\s*([^,\s)]+)/g)) {
    const p = resolveToken(m[1], aliases, board)?.[0];
    if (p && !assignedPins.has(`buz_${p}`)) {
      assignedPins.add(`buz_${p}`);
      assignedPins.add(p);
      parts.push({
        key: `buzzer_${p}`,
        defId: 'buzzer_passive',
        pinBindings: [
          ['SIG', p],
          ['GND', 'GND'],
        ],
      });
    }
  }

  for (const m of src.matchAll(/\banalogRead\s*\(\s*([^)]+)\)/g)) {
    const resolved = resolveToken(m[1], aliases, board);
    if (!resolved) continue;
    const [pin, hint] = resolved;
    if (assignedPins.has(pin)) continue;
    assignedPins.add(pin);
    const low = hint.toLowerCase();
    if (low.includes('ldr') || low.includes('light') || low.includes('cahaya')) {
      parts.push({
        key: `ldr_${pin}`,
        defId: 'ldr',
        pinBindings: [
          ['VCC', '5V'],
          ['SIG', pin],
        ],
      });
    } else {
      parts.push({
        key: `pot_${pin}`,
        defId: 'potentiometer',
        pinBindings: [
          ['VCC', '5V'],
          ['SIG', pin],
          ['GND', 'GND'],
        ],
      });
    }
  }

  const inputPins: Array<[string, string]> = [];
  for (const m of src.matchAll(/pinMode\s*\(\s*([^,\s)]+)\s*,\s*(INPUT|INPUT_PULLUP)\s*\)/g)) {
    const r = resolveToken(m[1], aliases, board);
    if (r) inputPins.push(r);
  }
  for (const m of src.matchAll(/digitalRead\s*\(\s*([^)]+)\)/g)) {
    const r = resolveToken(m[1], aliases, board);
    if (r) inputPins.push(r);
  }

  const seenIn = new Set<string>();
  for (const [pin, hint] of inputPins) {
    if (seenIn.has(pin) || assignedPins.has(pin)) continue;
    seenIn.add(pin);
    assignedPins.add(pin);
    const low = hint.toLowerCase();
    if (low.includes('pir') || low.includes('motion') || low.includes('gerak')) {
      parts.push({
        key: `pir_${pin}`,
        defId: 'pir',
        pinBindings: [
          ['VCC', '5V'],
          ['OUT', pin],
          ['GND', 'GND'],
        ],
      });
    } else {
      parts.push({
        key: `btn_${pin}`,
        defId: 'pushbutton',
        pinBindings: [
          ['1A', pin],
          ['2A', 'GND'],
        ],
      });
    }
  }

  const outputPins: Array<[string, string]> = [];
  for (const m of src.matchAll(/pinMode\s*\(\s*([^,\s)]+)\s*,\s*OUTPUT\s*\)/g)) {
    const r = resolveToken(m[1], aliases, board);
    if (r) outputPins.push(r);
  }
  for (const m of src.matchAll(/(?:digitalWrite|analogWrite)\s*\(\s*([^,\s)]+)\s*,/g)) {
    const r = resolveToken(m[1], aliases, board);
    if (r) outputPins.push(r);
  }
  // MicroPython Pin(X, Pin.OUT)
  for (const m of src.matchAll(/Pin\(\s*([A-Za-z0-9_"']+)\s*,\s*Pin\.OUT/g)) {
    const r = resolveToken(m[1], aliases, board);
    if (r) outputPins.push(r);
  }

  const uniqueOutputs: Array<[string, string]> = [];
  const seenOut = new Set<string>();
  for (const item of outputPins) {
    if (!seenOut.has(item[0]) && !assignedPins.has(item[0])) {
      seenOut.add(item[0]);
      uniqueOutputs.push(item);
    }
  }

  const filteredOut = uniqueOutputs.filter(
    ([pin]) => pin !== board.ledBuiltin || uniqueOutputs.length === 1
  );

  for (const [pin, hint] of filteredOut.slice(0, 6)) {
    if (assignedPins.has(pin)) continue;
    assignedPins.add(pin);
    const low = hint.toLowerCase();
    if (low.includes('relay') || low.includes('geganti')) {
      parts.push({
        key: `relay_${pin}`,
        defId: 'relay',
        pinBindings: [
          ['VCC', '5V'],
          ['GND', 'GND'],
          ['IN', pin],
        ],
      });
    } else if (low.includes('motor') || low.includes('fan') || low.includes('kipas')) {
      parts.push({
        key: `motor_${pin}`,
        defId: 'dc_motor_l298n',
        pinBindings: [
          ['VCC', '5V'],
          ['GND', 'GND'],
          ['IN1', pin],
          ['ENA', '5V'],
        ],
      });
    } else {
      const ledDef =
        low.includes('green') || low.includes('hijau')
          ? 'led_green'
          : low.includes('blue') || low.includes('biru')
          ? 'led_blue'
          : 'led_red';
      parts.push({
        key: `led_${ledDef}_${pin}`,
        defId: ledDef,
        pinBindings: [
          ['A', pin],
          ['K', 'GND'],
        ],
      });
    }
  }

  return parts;
}

export function computeCircuitFingerprint(
  files: SketchFileTab[],
  board: BoardDefinition
): string {
  const stripped = stripComments(files.map((f) => f.content).join('\n'));
  const aliases = parseAliases(stripped, board);
  const plan = buildPlan(stripped, aliases, board);
  return plan
    .map((p) => {
      const binds = [...p.pinBindings]
        .sort((a, b) => a[0].localeCompare(b[0]))
        .map(([k, v]) => `${k}=${v}`)
        .join(',');
      return `${p.defId}:${binds}`;
    })
    .join('|');
}

export function synthesizeCircuit(
  files: SketchFileTab[],
  board: BoardDefinition,
  definitions: ComponentDefinition[]
): CircuitState | null {
  const raw = files.map((f) => f.content).join('\n');
  if (!raw.trim()) return null;

  const stripped = stripComments(raw);
  const aliases = parseAliases(stripped, board);
  const plan = buildPlan(stripped, aliases, board);
  if (plan.length === 0) return null;

  const placed: PlacedComponent[] = [];
  const wires: WireConnection[] = [];
  const occupiedHoleRefs = new Set<string>();
  const boardPins = getBoardPins(board);
  const hasBoardPin = (name: string) =>
    boardPins.some(
      (p) => p.pinName.toUpperCase() === name.toUpperCase() || p.ref === `board:${name}`
    );
  const powerPin =
    board.voltage <= 3.3 && hasBoardPin('3.3V')
      ? '3.3V'
      : hasBoardPin('5V')
      ? '5V'
      : '3.3V';

  let wireIdx = 1;
  const addWireSafe = (fromRef: string, toRef: string, color: string) => {
    if (fromRef === toRef) return;
    wires.push({
      id: `autosync_w_${wireIdx++}`,
      fromRef,
      toRef,
      color,
    });
  };

  let topGndFed = false;
  let topVccFed = false;
  let botGndBridged = false;
  let botVccBridged = false;
  const botRows = new Set(['F', 'G', 'H', 'I', 'J']);

  const ensureTopGndRail = () => {
    if (topGndFed) return;
    topGndFed = true;
    occupiedHoleRefs.add('bb:TN_1');
    addWireSafe('board:GND', 'bb:TN_1', '#1e293b');
  };

  const ensureTopVccRail = () => {
    if (topVccFed) return;
    topVccFed = true;
    occupiedHoleRefs.add('bb:TP_1');
    addWireSafe(`board:${powerPin}`, 'bb:TP_1', '#ef4444');
  };

  const ensureBotGndRail = () => {
    ensureTopGndRail();
    if (botGndBridged) return;
    botGndBridged = true;
    occupiedHoleRefs.add('bb:TN_29');
    occupiedHoleRefs.add('bb:BN_29');
    addWireSafe('bb:TN_29', 'bb:BN_29', '#1e293b');
  };

  const ensureBotVccRail = () => {
    ensureTopVccRail();
    if (botVccBridged) return;
    botVccBridged = true;
    occupiedHoleRefs.add('bb:TP_30');
    occupiedHoleRefs.add('bb:BP_30');
    addWireSafe('bb:TP_30', 'bb:BP_30', '#ef4444');
  };

  const resolveBoardPinName = (boardPinName: string): string | undefined => {
    if (boardPinName === 'GND') return 'GND';
    if (boardPinName === '5V' || boardPinName === 'VCC') return powerPin;
    return boardPins.find(
      (p) => p.pinName.toUpperCase() === boardPinName.toUpperCase()
    )?.pinName;
  };

  plan.forEach((part, idx) => {
    const def = definitions.find((d) => d.id === part.defId);
    if (!def) return;
    const [x, y] = findFreeBreadboardPlacement(def, placed, definitions);
    const instanceId = `autosync_${part.defId}_${idx + 1}`;
    const params = part.extraParams ?? def.params;
    const comp: PlacedComponent = {
      instanceId,
      defId: def.id,
      x,
      y,
      rotation: 0,
      params,
      runtimeState: defaultRuntimeState(params),
    };
    placed.push(comp);

    // Reserve holes directly occupied by component pins
    for (const p of def.pins) {
      const [px, py] = getRotatedComponentPinPos(comp, def, p.name);
      const hole = findNearestBreadboardHole(px, py, 2.0);
      if (hole) occupiedHoleRefs.add(hole.ref);
    }

    for (const [compPin, bPin] of part.pinBindings) {
      const targetPin = resolveBoardPinName(bPin);
      if (!targetPin) continue;

      const color =
        bPin === 'GND'
          ? '#1e293b'
          : bPin === '5V' || bPin === '3.3V' || bPin === 'VCC'
          ? '#ef4444'
          : compPin === 'SDA' || compPin === 'MOSI'
          ? '#3b82f6'
          : compPin === 'SCL' || compPin === 'SCK'
          ? '#eab308'
          : '#22c55e';

      const [px, py] = getRotatedComponentPinPos(comp, def, compPin);
      const pinHole = findNearestBreadboardHole(px, py, 2.0);

      if (pinHole) {
        const openHole = findOpenHoleOnStrip(pinHole.ref, occupiedHoleRefs, true) ?? pinHole;
        occupiedHoleRefs.add(openHole.ref);

        if (bPin === 'GND') {
          if (botRows.has(pinHole.rowLabel)) {
            ensureBotGndRail();
            const railRef = `bb:BN_${pinHole.col}`;
            occupiedHoleRefs.add(railRef);
            addWireSafe(openHole.ref, railRef, color);
          } else {
            ensureTopGndRail();
            const railRef = `bb:TN_${pinHole.col}`;
            occupiedHoleRefs.add(railRef);
            addWireSafe(openHole.ref, railRef, color);
          }
        } else if (bPin === '5V' || bPin === '3.3V' || bPin === 'VCC') {
          if (botRows.has(pinHole.rowLabel)) {
            ensureBotVccRail();
            const railRef = `bb:BP_${pinHole.col}`;
            occupiedHoleRefs.add(railRef);
            addWireSafe(openHole.ref, railRef, color);
          } else {
            ensureTopVccRail();
            const railRef = `bb:TP_${pinHole.col}`;
            occupiedHoleRefs.add(railRef);
            addWireSafe(openHole.ref, railRef, color);
          }
        } else {
          addWireSafe(openHole.ref, `board:${targetPin}`, color);
        }
      } else {
        addWireSafe(`${instanceId}:${compPin}`, `board:${targetPin}`, color);
      }
    }
  });

  return { components: placed, wires };
}
