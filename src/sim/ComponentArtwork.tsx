import React from 'react';
import type { BoardDefinition } from '../boards/types';
import { getBoardPinReference } from '../boards/pinReference';
import type { ComponentDefinition, PlacedComponent } from '../comp/types';
import { BOARD_H, BOARD_W, BOARD_X, BOARD_Y, getBoardPins } from '../sim/breadboardLayout';
import type { BoardPinElectricalState } from '../sim/netlist';

export const BoardSvg: React.FC<{
  board: BoardDefinition;
  pinStates: Record<string, BoardPinElectricalState>;
  selectedWireStart: string | null;
  onPinClick: (ref: string, x: number, y: number, label: string) => void;
  onPinHover?: (pin: { ref: string; pinName: string } | null) => void;
}> = ({ board, pinStates, selectedWireStart, onPinClick, onPinHover }) => {
  const pins = getBoardPins(board);
  const builtinPin = String(board.ledBuiltin);
  const builtinState = pinStates[builtinPin];
  const builtinLit =
    builtinState?.mode === 'OUTPUT' &&
    (builtinState.digitalOut === 1 || builtinState.pwmDuty > 0.1);

  const pcbColor = board.pcbColor || '#0f766e';
  const hasDac = (board.dacPins?.length || 0) > 0;

  return (
    <g>
      {/* Main PCB Body */}
      <rect
        x={BOARD_X}
        y={BOARD_Y}
        width={BOARD_W}
        height={BOARD_H}
        rx={8}
        fill={pcbColor}
        stroke="#0f172a"
        strokeWidth={2}
      />

      {/* Top Pin Section Reference Strip: GND | DIGITAL / OUTPUT (~PWM) */}
      <line
        x1={BOARD_X + 29}
        y1={BOARD_Y + 34}
        x2={BOARD_X + BOARD_W - 10}
        y2={BOARD_Y + 34}
        stroke="#38bdf8"
        strokeOpacity={0.45}
        strokeWidth={0.9}
      />
      <text
        x={BOARD_X + 120}
        y={BOARD_Y + 41}
        textAnchor="middle"
        fill="#bae6fd"
        fontSize={6.2}
        fontFamily="JetBrains Mono, monospace"
        fontWeight={700}
        letterSpacing={0.3}
      >
        DIGITAL / OUTPUT (~PWM)
      </text>

      {/* Bottom Pin Section Reference Strips: POWER | ANALOG IN (ADC) */}
      <line
        x1={BOARD_X + 12}
        y1={BOARD_Y + BOARD_H - 34}
        x2={BOARD_X + 78}
        y2={BOARD_Y + BOARD_H - 34}
        stroke="#f87171"
        strokeOpacity={0.5}
        strokeWidth={0.9}
      />
      <text
        x={BOARD_X + 45}
        y={BOARD_Y + BOARD_H - 37}
        textAnchor="middle"
        fill="#fecaca"
        fontSize={6}
        fontFamily="JetBrains Mono, monospace"
        fontWeight={700}
      >
        POWER
      </text>
      <line
        x1={BOARD_X + 84}
        y1={BOARD_Y + BOARD_H - 34}
        x2={BOARD_X + BOARD_W - 10}
        y2={BOARD_Y + BOARD_H - 34}
        stroke="#fbbf24"
        strokeOpacity={0.55}
        strokeWidth={0.9}
      />
      <text
        x={BOARD_X + 146}
        y={BOARD_Y + BOARD_H - 37}
        textAnchor="middle"
        fill="#fde68a"
        fontSize={6}
        fontFamily="JetBrains Mono, monospace"
        fontWeight={700}
      >
        {hasDac ? 'ANALOG IN / DAC' : 'ANALOG IN (ADC)'}
      </text>

      {/* USB Connector */}
      <rect
        x={BOARD_X - 10}
        y={BOARD_Y + 48}
        width={22}
        height={40}
        rx={3}
        fill="#cbd5e1"
        stroke="#475569"
        strokeWidth={1.5}
      />
      {/* MCU Chip */}
      <rect
        x={BOARD_X + 60}
        y={BOARD_Y + 48}
        width={82}
        height={48}
        rx={4}
        fill="#0f172a"
        stroke="#334155"
        strokeWidth={1.2}
      />
      <text
        x={BOARD_X + 101}
        y={BOARD_Y + 69}
        textAnchor="middle"
        fill="#e2e8f0"
        fontSize={8.5}
        fontFamily="JetBrains Mono, monospace"
        fontWeight={600}
      >
        {board.name}
      </text>
      <text
        x={BOARD_X + 101}
        y={BOARD_Y + 83}
        textAnchor="middle"
        fill="#94a3b8"
        fontSize={7}
        fontFamily="JetBrains Mono, monospace"
      >
        {board.mcu} · {board.voltage}V
      </text>

      {/* Power LED & Built-in Pin 13/2 LED */}
      <circle cx={BOARD_X + 165} cy={BOARD_Y + 58} r={4} fill="#22c55e" />
      <text x={BOARD_X + 174} y={BOARD_Y + 61} fill="#cbd5e1" fontSize={7} fontFamily="JetBrains Mono, monospace">
        ON
      </text>
      <circle
        cx={BOARD_X + 165}
        cy={BOARD_Y + 78}
        r={4.5}
        fill={builtinLit ? '#facc15' : '#475569'}
        stroke="#0f172a"
        strokeWidth={1}
      />
      {builtinLit && (
        <circle
          cx={BOARD_X + 165}
          cy={BOARD_Y + 78}
          r={10}
          fill="#facc15"
          opacity={0.35}
        />
      )}
      <text x={BOARD_X + 174} y={BOARD_Y + 81} fill="#cbd5e1" fontSize={7} fontFamily="JetBrains Mono, monospace">
        L({builtinPin})
      </text>

      {/* Interactive Pin Headers with Reference Tags (~PWM, ADC, DAC) */}
      {pins.map((p) => {
        const isSelected = selectedWireStart === p.ref;
        const st = pinStates[p.pinName];
        const activeHigh = st?.mode === 'OUTPUT' && st.digitalOut === 1;
        const pinRefInfo = getBoardPinReference(board, p.pinName);
        const isPwm = p.functions.includes('PWM');
        const isDac = p.functions.includes('DAC');
        const isAnalog = p.functions.includes('ADC');
        const padStroke = isSelected
          ? '#ffffff'
          : isDac
            ? '#c084fc'
            : isPwm
              ? '#38bdf8'
              : isAnalog
                ? '#fbbf24'
                : '#eab308';

        return (
          <g
            key={`${p.ref}_${p.x}`}
            className="cursor-pointer"
            onMouseEnter={() => onPinHover?.({ ref: p.ref, pinName: p.pinName })}
            onMouseLeave={() => onPinHover?.(null)}
            onClick={(e) => {
              e.stopPropagation();
              onPinClick(p.ref, p.x, p.y, `${board.name} · ${pinRefInfo.refCode}`);
            }}
          >
            {isPwm && p.side === 'top' && (
              <text
                x={p.x}
                y={p.y - 6}
                textAnchor="middle"
                fill="#7dd3fc"
                fontSize={7.5}
                fontFamily="JetBrains Mono, monospace"
                fontWeight={700}
              >
                ~
              </text>
            )}
            {isDac && p.side === 'bottom' && (
              <text
                x={p.x}
                y={p.y + 11.5}
                textAnchor="middle"
                fill="#d8b4fe"
                fontSize={5.5}
                fontFamily="JetBrains Mono, monospace"
                fontWeight={700}
              >
                DAC
              </text>
            )}
            <rect
              x={p.x - 4.5}
              y={p.y - 4.5}
              width={9}
              height={9}
              rx={1.5}
              fill={isSelected ? '#facc15' : activeHigh ? '#2dd4bf' : '#0f172a'}
              stroke={padStroke}
              strokeWidth={1.3}
            />
            <text
              x={p.x}
              y={p.side === 'top' ? p.y + 13.5 : p.y - 8}
              textAnchor="middle"
              fill="#f8fafc"
              fontSize={6.4}
              fontFamily="JetBrains Mono, monospace"
            >
              {p.pinName}
            </text>
            <title>{`${pinRefInfo.refCode} · ${pinRefInfo.sectionLabelMs} — ${pinRefInfo.noteMs}`}</title>
          </g>
        );
      })}
    </g>
  );
};

export const ComponentBodySvg: React.FC<{
  comp: PlacedComponent;
  def: ComponentDefinition;
  onUpdateRuntime: (instanceId: string, patch: Partial<PlacedComponent['runtimeState']>) => void;
}> = ({ comp, def, onUpdateRuntime }) => {
  const st = comp.runtimeState || {};

  switch (def.model) {
    case 'led': {
      const color = String(comp.params.color || def.params.color || '#ef4444');
      const b = st.brightness ?? 0;
      return (
        <g>
          {b > 0.05 && (
            <circle cx={22} cy={20} r={22} fill={color} opacity={b * 0.45} />
          )}
          <path d="M12,32 L12,18 A10,10 0 0,1 32,18 L32,32 Z" fill={color} fillOpacity={0.28 + b * 0.72} stroke="#1e293b" strokeWidth={1.5} />
          <rect x={10} y={32} width={24} height={5} rx={1} fill={color} stroke="#1e293b" strokeWidth={1.2} />
          <line x1={14} y1={37} x2={14} y2={50} stroke="#94a3b8" strokeWidth={2} />
          <line x1={30} y1={37} x2={30} y2={50} stroke="#94a3b8" strokeWidth={2} />
        </g>
      );
    }

    case 'led_rgb': {
      const [r, g, b] = st.rgb ?? [0, 0, 0];
      const hasColor = r + g + b > 0;
      const fill = hasColor ? `rgb(${r},${g},${b})` : '#cbd5e1';
      return (
        <g>
          {hasColor && <circle cx={32} cy={22} r={22} fill={fill} opacity={0.45} />}
          <path d="M18,34 L18,20 A14,14 0 0,1 46,20 L46,34 Z" fill={fill} stroke="#1e293b" strokeWidth={1.5} />
          <rect x={15} y={34} width={34} height={5} rx={1} fill="#64748b" />
          {[8, 24, 40, 56].map((px) => (
            <line key={px} x1={px} y1={39} x2={px} y2={52} stroke="#94a3b8" strokeWidth={2} />
          ))}
        </g>
      );
    }

    case 'resistor': {
      const ohm = Number(comp.params.resistanceOhm ?? 220);
      return (
        <g>
          <line x1={8} y1={14} x2={56} y2={14} stroke="#94a3b8" strokeWidth={2.5} />
          <rect x={15} y={6} width={34} height={16} rx={5} fill="#fde68a" stroke="#92400e" strokeWidth={1.3} />
          <rect x={21} y={6} width={4} height={16} fill="#dc2626" />
          <rect x={28} y={6} width={4} height={16} fill="#dc2626" />
          <rect x={35} y={6} width={4} height={16} fill="#78350f" />
          <text x={32} y={26} textAnchor="middle" fontSize={7} fill="#64748b" fontFamily="JetBrains Mono, monospace">
            {ohm >= 1000 ? `${(ohm / 1000).toFixed(1)}kΩ` : `${ohm}Ω`}
          </text>
        </g>
      );
    }

    case 'potentiometer': {
      const pct = Number(st.knobPct ?? comp.params.knobPct ?? 50);
      const angle = -135 + (pct / 100) * 270;
      return (
        <g>
          <rect x={6} y={6} width={48} height={46} rx={6} fill="#1d4ed8" stroke="#1e3a8a" strokeWidth={1.5} />
          <circle cx={30} cy={28} r={16} fill="#e2e8f0" stroke="#334155" strokeWidth={1.5} />
          <g transform={`rotate(${angle}, 30, 28)`}>
            <line x1={30} y1={28} x2={30} y2={14} stroke="#0f172a" strokeWidth={3} strokeLinecap="round" />
          </g>
          {[14, 30, 46].map((px) => (
            <line key={px} x1={px} y1={52} x2={px} y2={62} stroke="#94a3b8" strokeWidth={2} />
          ))}
        </g>
      );
    }

    case 'ldr': {
      const pct = Number(st.lightPct ?? comp.params.lightPct ?? 60);
      return (
        <g>
          <circle cx={28} cy={22} r={16} fill="#fef3c7" stroke="#b45309" strokeWidth={1.5} />
          <path d="M18,22 Q23,14 28,22 T38,22" fill="none" stroke="#dc2626" strokeWidth={2} />
          <text x={28} y={40} textAnchor="middle" fontSize={7} fill="#92400e" fontFamily="JetBrains Mono, monospace">
            {pct}%
          </text>
          <line x1={12} y1={36} x2={12} y2={48} stroke="#94a3b8" strokeWidth={2} />
          <line x1={44} y1={36} x2={44} y2={48} stroke="#94a3b8" strokeWidth={2} />
        </g>
      );
    }

    case 'pushbutton': {
      const pressed = Boolean(st.pressed);
      return (
        <g
          className="cursor-pointer"
          onMouseDown={(e) => {
            e.stopPropagation();
            onUpdateRuntime(comp.instanceId, { pressed: true });
          }}
          onMouseUp={() => onUpdateRuntime(comp.instanceId, { pressed: false })}
          onMouseLeave={() => {
            if (pressed) onUpdateRuntime(comp.instanceId, { pressed: false });
          }}
          onTouchStart={(e) => {
            e.stopPropagation();
            onUpdateRuntime(comp.instanceId, { pressed: true });
          }}
          onTouchEnd={() => onUpdateRuntime(comp.instanceId, { pressed: false })}
        >
          <rect x={8} y={8} width={36} height={36} rx={4} fill="#cbd5e1" stroke="#334155" strokeWidth={1.5} />
          <circle
            cx={26}
            cy={26}
            r={11}
            fill={pressed ? '#0d9488' : '#0f172a'}
            stroke="#475569"
            strokeWidth={1.5}
          />
          <text x={26} y={29} textAnchor="middle" fontSize={6.5} fill="#f8fafc" fontFamily="JetBrains Mono, monospace">
            {pressed ? 'ON' : 'BTN'}
          </text>
        </g>
      );
    }

    case 'toggleswitch': {
      const toggled = Boolean(st.toggled);
      return (
        <g
          className="cursor-pointer"
          onClick={(e) => {
            e.stopPropagation();
            onUpdateRuntime(comp.instanceId, { toggled: !toggled });
          }}
        >
          <rect x={6} y={8} width={42} height={34} rx={5} fill="#334155" stroke="#0f172a" strokeWidth={1.5} />
          <rect x={12} y={18} width={30} height={14} rx={7} fill="#0f172a" />
          <circle cx={toggled ? 34 : 20} cy={25} r={5.5} fill={toggled ? '#2dd4bf' : '#94a3b8'} />
          {[11, 27, 43].map((px) => (
            <line key={px} x1={px} y1={42} x2={px} y2={48} stroke="#94a3b8" strokeWidth={2} />
          ))}
        </g>
      );
    }

    case 'buzzer': {
      const on = Boolean(st.buzzerOn);
      return (
        <g>
          <circle cx={26} cy={24} r={20} fill="#0f172a" stroke={on ? '#facc15' : '#475569'} strokeWidth={2} />
          <circle cx={26} cy={24} r={7} fill="#334155" />
          {on && (
            <circle cx={26} cy={24} r={24} fill="none" stroke="#facc15" strokeWidth={1.5} strokeDasharray="3 3" />
          )}
          <line x1={10} y1={42} x2={10} y2={50} stroke="#94a3b8" strokeWidth={2} />
          <line x1={42} y1={42} x2={42} y2={50} stroke="#94a3b8" strokeWidth={2} />
        </g>
      );
    }

    case 'servo': {
      const angle = Number(st.angleDeg ?? 90);
      return (
        <g>
          <rect x={6} y={14} width={72} height={42} rx={4} fill="#2563eb" stroke="#1e3a8a" strokeWidth={1.5} />
          <circle cx={26} cy={32} r={12} fill="#1d4ed8" stroke="#93c5fd" strokeWidth={1} />
          <g transform={`rotate(${angle - 90}, 26, 32)`}>
            <rect x={22} y={8} width={8} height={28} rx={4} fill="#f8fafc" stroke="#475569" strokeWidth={1} />
          </g>
          <circle cx={26} cy={32} r={3.5} fill="#0f172a" />
          <text x={58} y={36} textAnchor="middle" fill="#ffffff" fontSize={10} fontFamily="JetBrains Mono, monospace" fontWeight={600}>
            {Math.round(angle)}°
          </text>
          {[26, 42, 58].map((px) => (
            <line key={px} x1={px} y1={56} x2={px} y2={62} stroke="#94a3b8" strokeWidth={2} />
          ))}
        </g>
      );
    }

    case 'dc_motor': {
      const rpm = Number(st.rpm ?? 0);
      return (
        <g>
          <rect x={6} y={10} width={84} height={52} rx={5} fill="#b91c1c" stroke="#7f1d1d" strokeWidth={1.5} />
          <circle cx={48} cy={33} r={16} fill="#cbd5e1" stroke="#334155" strokeWidth={1.5} />
          <line
            x1={35}
            y1={33}
            x2={61}
            y2={33}
            stroke={rpm !== 0 ? '#0d9488' : '#475569'}
            strokeWidth={3}
          />
          <text x={48} y={56} textAnchor="middle" fill="#fef2f2" fontSize={8} fontFamily="JetBrains Mono, monospace">
            {rpm} RPM
          </text>
        </g>
      );
    }

    case 'relay': {
      const closed = Boolean(st.relayClosed);
      return (
        <g>
          <rect x={6} y={8} width={66} height={44} rx={4} fill="#0284c7" stroke="#0369a1" strokeWidth={1.5} />
          <rect x={14} y={16} width={50} height={24} rx={2} fill="#0f172a" />
          <text x={39} y={31} textAnchor="middle" fill={closed ? '#4ade80' : '#94a3b8'} fontSize={8.5} fontFamily="JetBrains Mono, monospace">
            {closed ? 'CLOSED' : 'OPEN'}
          </text>
        </g>
      );
    }

    case 'ultrasonic': {
      const dist = Number(st.distanceCm ?? 42);
      return (
        <g>
          <rect x={4} y={8} width={94} height={46} rx={5} fill="#1d4ed8" stroke="#1e3a8a" strokeWidth={1.5} />
          <circle cx={28} cy={30} r={14} fill="#e2e8f0" stroke="#475569" strokeWidth={2} />
          <circle cx={28} cy={30} r={8} fill="#334155" />
          <circle cx={74} cy={30} r={14} fill="#e2e8f0" stroke="#475569" strokeWidth={2} />
          <circle cx={74} cy={30} r={8} fill="#334155" />
          <text x={51} y={19} textAnchor="middle" fill="#dbeafe" fontSize={7.5} fontFamily="JetBrains Mono, monospace">
            {dist}cm
          </text>
          {[27, 43, 59, 75].map((px) => (
            <line key={px} x1={px} y1={54} x2={px} y2={60} stroke="#94a3b8" strokeWidth={2} />
          ))}
        </g>
      );
    }

    case 'dht11': {
      const temp = Number(st.temperatureC ?? 28);
      const hum = Number(st.humidityPct ?? 65);
      return (
        <g>
          <rect x={8} y={6} width={52} height={48} rx={4} fill="#0ea5e9" stroke="#0369a1" strokeWidth={1.5} />
          <rect x={14} y={12} width={40} height={24} rx={2} fill="#0284c7" stroke="#bae6fd" strokeWidth={0.8} />
          <text x={34} y={23} textAnchor="middle" fill="#ffffff" fontSize={8} fontFamily="JetBrains Mono, monospace">
            {temp}°C
          </text>
          <text x={34} y={33} textAnchor="middle" fill="#e0f2fe" fontSize={7.5} fontFamily="JetBrains Mono, monospace">
            {hum}%
          </text>
          {[18, 34, 50].map((px) => (
            <line key={px} x1={px} y1={54} x2={px} y2={62} stroke="#94a3b8" strokeWidth={2} />
          ))}
        </g>
      );
    }

    case 'pir': {
      const motion = Boolean(st.motionDetected);
      return (
        <g>
          <rect x={8} y={8} width={56} height={48} rx={5} fill="#047857" stroke="#065f46" strokeWidth={1.5} />
          <circle cx={36} cy={30} r={16} fill={motion ? '#fde047' : '#f1f5f9'} stroke="#94a3b8" strokeWidth={1.5} />
          <text x={36} y={33} textAnchor="middle" fill="#0f172a" fontSize={7.5} fontFamily="JetBrains Mono, monospace">
            {motion ? 'MOVE' : 'PIR'}
          </text>
        </g>
      );
    }

    case 'lcd_i2c':
    case 'lcd_parallel': {
      const lines = st.lcdLines || ['', ''];
      const lit = st.lcdBacklight !== false;
      return (
        <g>
          <rect x={4} y={4} width={def.width - 8} height={def.height - 14} rx={5} fill="#0f172a" stroke="#334155" strokeWidth={1.5} />
          <rect
            x={12}
            y={12}
            width={def.width - 24}
            height={def.height - 30}
            rx={3}
            fill={lit ? '#65a30d' : '#1e293b'}
            stroke="#365314"
            strokeWidth={1}
          />
          <text x={18} y={28} fill={lit ? '#0f172a' : '#64748b'} fontSize={10.5} fontFamily="JetBrains Mono, monospace" fontWeight={600}>
            {(lines[0] || '                ').slice(0, 16)}
          </text>
          <text x={18} y={44} fill={lit ? '#0f172a' : '#64748b'} fontSize={10.5} fontFamily="JetBrains Mono, monospace" fontWeight={600}>
            {(lines[1] || '                ').slice(0, 16)}
          </text>
        </g>
      );
    }

    case 'oled_ssd1306': {
      const lines = st.oledLines || [];
      return (
        <g>
          <rect x={4} y={4} width={110} height={70} rx={4} fill="#1e40af" stroke="#1e3a8a" strokeWidth={1.5} />
          <rect x={10} y={12} width={98} height={54} rx={2} fill="#020617" />
          {lines.slice(0, 5).map((ln, idx) => (
            <text
              key={idx}
              x={14}
              y={23 + idx * 9}
              fill="#38bdf8"
              fontSize={8}
              fontFamily="JetBrains Mono, monospace"
            >
              {ln.slice(0, 18)}
            </text>
          ))}
        </g>
      );
    }

    case 'seven_seg': {
      const bits = st.sevenSegBits ?? 0;
      const segOn = (idx: number) => (bits & (1 << idx)) !== 0;
      const onCol = '#ef4444';
      const offCol = '#334155';
      return (
        <g>
          <rect x={10} y={10} width={68} height={68} rx={4} fill="#0f172a" stroke="#475569" strokeWidth={1.5} />
          {/* A */}
          <rect x={30} y={16} width={28} height={4} rx={2} fill={segOn(0) ? onCol : offCol} />
          {/* B */}
          <rect x={56} y={20} width={4} height={20} rx={2} fill={segOn(1) ? onCol : offCol} />
          {/* C */}
          <rect x={56} y={45} width={4} height={20} rx={2} fill={segOn(2) ? onCol : offCol} />
          {/* D */}
          <rect x={30} y={66} width={28} height={4} rx={2} fill={segOn(3) ? onCol : offCol} />
          {/* E */}
          <rect x={28} y={45} width={4} height={20} rx={2} fill={segOn(4) ? onCol : offCol} />
          {/* F */}
          <rect x={28} y={20} width={4} height={20} rx={2} fill={segOn(5) ? onCol : offCol} />
          {/* G */}
          <rect x={30} y={41} width={28} height={4} rx={2} fill={segOn(6) ? onCol : offCol} />
          {/* DP */}
          <circle cx={66} cy={67} r={2.5} fill={segOn(7) ? onCol : offCol} />
        </g>
      );
    }

    case 'keypad_4x4': {
      const keys = ['1', '2', '3', 'A', '4', '5', '6', 'B', '7', '8', '9', 'C', '*', '0', '#', 'D'];
      return (
        <g>
          <rect x={4} y={4} width={128} height={104} rx={5} fill="#1e293b" stroke="#0f172a" strokeWidth={1.5} />
          {keys.map((k, idx) => {
            const r = Math.floor(idx / 4);
            const c = idx % 4;
            const x = 22 + c * 24;
            const y = 12 + r * 23;
            const active = st.activeKey === k;
            return (
              <g
                key={k}
                className="cursor-pointer"
                onMouseDown={(e) => {
                  e.stopPropagation();
                  onUpdateRuntime(comp.instanceId, { activeKey: k });
                }}
                onMouseUp={() => onUpdateRuntime(comp.instanceId, { activeKey: null })}
              >
                <rect x={x} y={y} width={20} height={19} rx={3} fill={active ? '#0d9488' : '#475569'} />
                <text x={x + 10} y={y + 13} textAnchor="middle" fill="#f8fafc" fontSize={9} fontFamily="JetBrains Mono, monospace">
                  {k}
                </text>
              </g>
            );
          })}
        </g>
      );
    }

    case 'rfid_rc522': {
      const present = Boolean(st.rfidPresent);
      return (
        <g
          className="cursor-pointer"
          onClick={(e) => {
            e.stopPropagation();
            onUpdateRuntime(comp.instanceId, { rfidPresent: !present });
          }}
        >
          <rect x={4} y={6} width={104} height={66} rx={5} fill="#1d4ed8" stroke="#1e3a8a" strokeWidth={1.5} />
          <rect x={22} y={14} width={68} height={38} rx={3} fill="none" stroke="#93c5fd" strokeWidth={1.2} strokeDasharray="3 2" />
          <text x={56} y={32} textAnchor="middle" fill="#ffffff" fontSize={9} fontFamily="JetBrains Mono, monospace" fontWeight={600}>
            RC522
          </text>
          <text x={56} y={45} textAnchor="middle" fill={present ? '#fde047' : '#bfdbfe'} fontSize={7.5} fontFamily="JetBrains Mono, monospace">
            {present ? 'CARD ON' : 'TAP CARD'}
          </text>
        </g>
      );
    }

    case 'ir_receiver': {
      return (
        <g>
          <rect x={14} y={10} width={34} height={36} rx={5} fill="#0f172a" stroke="#475569" strokeWidth={1.5} />
          <circle cx={31} cy={26} r={10} fill="#334155" />
          <text x={31} y={43} textAnchor="middle" fill="#94a3b8" fontSize={6.5} fontFamily="JetBrains Mono, monospace">
            VS1838
          </text>
        </g>
      );
    }

    case 'capacitor': {
      const pol = Boolean(comp.params.polarized ?? def.params.polarized);
      return (
        <g>
          <circle cx={22} cy={22} r={14} fill={pol ? '#1e293b' : '#d97706'} stroke="#0f172a" strokeWidth={1.5} />
          <text x={22} y={25} textAnchor="middle" fill="#f8fafc" fontSize={7} fontFamily="JetBrains Mono, monospace">
            {pol ? '100µF' : '104'}
          </text>
          <line x1={14} y1={35} x2={14} y2={48} stroke="#94a3b8" strokeWidth={2} />
          <line x1={30} y1={35} x2={30} y2={48} stroke="#94a3b8" strokeWidth={2} />
        </g>
      );
    }

    case 'diode': {
      return (
        <g>
          <line x1={8} y1={14} x2={56} y2={14} stroke="#94a3b8" strokeWidth={2.5} />
          <rect x={17} y={7} width={30} height={14} rx={3} fill="#0f172a" stroke="#334155" strokeWidth={1.2} />
          <rect x={40} y={7} width={5} height={14} fill="#cbd5e1" />
        </g>
      );
    }

    case 'transistor':
    case 'mosfet': {
      const isMos = def.model === 'mosfet';
      return (
        <g>
          <rect x={10} y={8} width={34} height={28} rx={isMos ? 2 : 12} fill="#0f172a" stroke="#475569" strokeWidth={1.5} />
          {isMos && <rect x={12} y={4} width={30} height={8} rx={1} fill="#cbd5e1" />}
          <text x={27} y={26} textAnchor="middle" fill="#e2e8f0" fontSize={7} fontFamily="JetBrains Mono, monospace">
            {isMos ? 'MOS' : 'NPN'}
          </text>
          {def.pins.map((p) => (
            <line key={p.name} x1={p.x} y1={36} x2={p.x} y2={p.y} stroke="#94a3b8" strokeWidth={2} />
          ))}
        </g>
      );
    }

    case 'stepper': {
      return (
        <g>
          <rect x={6} y={8} width={94} height={54} rx={5} fill="#0284c7" stroke="#0369a1" strokeWidth={1.5} />
          <circle cx={34} cy={35} r={17} fill="#cbd5e1" stroke="#475569" strokeWidth={1.5} />
          <rect x={62} y={18} width={28} height={32} rx={3} fill="#0f172a" />
        </g>
      );
    }

    case 'tft_ili9341': {
      return (
        <g>
          <rect x={4} y={4} width={136} height={88} rx={4} fill="#b91c1c" stroke="#7f1d1d" strokeWidth={1.5} />
          <rect x={12} y={12} width={120} height={72} rx={2} fill="#020617" />
          <text x={72} y={50} textAnchor="middle" fill="#38bdf8" fontSize={9} fontFamily="JetBrains Mono, monospace">
            TFT 2.4" ILI9341
          </text>
        </g>
      );
    }

    case 'battery': {
      return (
        <g>
          <rect x={8} y={6} width={66} height={44} rx={4} fill="#1e293b" stroke="#f59e0b" strokeWidth={2} />
          <rect x={8} y={6} width={20} height={44} rx={2} fill="#d97706" />
          <text x={46} y={32} textAnchor="middle" fill="#fef3c7" fontSize={10} fontFamily="JetBrains Mono, monospace" fontWeight={700}>
            9V
          </text>
        </g>
      );
    }

    case 'power_supply': {
      return (
        <g>
          <rect x={6} y={6} width={78} height={44} rx={4} fill="#0f172a" stroke="#334155" strokeWidth={1.5} />
          <text x={45} y={31} textAnchor="middle" fill="#2dd4bf" fontSize={9} fontFamily="JetBrains Mono, monospace">
            MB102 PSU
          </text>
        </g>
      );
    }

    case 'bluetooth_hc05':
    case 'wifi_esp01': {
      const isBt = def.model === 'bluetooth_hc05';
      return (
        <g>
          <rect x={6} y={6} width={def.width - 12} height={42} rx={4} fill={isBt ? '#1d4ed8' : '#0f172a'} stroke="#334155" strokeWidth={1.5} />
          <text x={def.width / 2} y={31} textAnchor="middle" fill="#f8fafc" fontSize={8.5} fontFamily="JetBrains Mono, monospace">
            {isBt ? 'HC-05 BT' : 'ESP-01 WiFi'}
          </text>
        </g>
      );
    }

    default: {
      // Custom plugin SVG or generic fallback chip
      if (def.isCustomPlugin && def.svg.trim().startsWith('<')) {
        return <g dangerouslySetInnerHTML={{ __html: def.svg }} />;
      }
      return (
        <g>
          <rect x={4} y={4} width={def.width - 8} height={def.height - 12} rx={6} fill="#334155" stroke="#0f172a" strokeWidth={1.5} />
          <text x={def.width / 2} y={def.height / 2} textAnchor="middle" fill="#f8fafc" fontSize={8} fontFamily="JetBrains Mono, monospace">
            {def.name.slice(0, 10)}
          </text>
        </g>
      );
    }
  }
};
