import React from 'react';
import type { PlacedComponent, WireConnection } from '../types/models';

interface CircuitThumbnailSvgProps {
  boardId: string;
  components: PlacedComponent[];
  wires: WireConnection[];
  sketchName?: string;
}

export const CircuitThumbnailSvg: React.FC<CircuitThumbnailSvgProps> = ({
  boardId,
  components,
  wires,
}) => {
  const isEsp = boardId.startsWith('esp');
  const isPico = boardId.startsWith('pico');
  const boardColor = isEsp ? '#1e293b' : isPico ? '#15803d' : '#0f766e';

  // Normalize component positions into the 84x84 viewBox
  const xs = components.map((c) => c.x);
  const ys = components.map((c) => c.y);
  const minX = xs.length ? Math.min(...xs) - 25 : 280;
  const maxX = xs.length ? Math.max(...xs) + 25 : 580;
  const minY = ys.length ? Math.min(...ys) - 25 : 320;
  const maxY = ys.length ? Math.max(...ys) + 25 : 470;
  const spanX = Math.max(120, maxX - minX);
  const spanY = Math.max(90, maxY - minY);

  const mapX = (x: number) => 30 + ((x - minX) / spanX) * 48;
  const mapY = (y: number) => 14 + ((y - minY) / spanY) * 56;

  return (
    <svg
      viewBox="0 0 84 84"
      className="w-full h-full block select-none"
      aria-hidden="true"
    >
      <defs>
        <pattern
          id={`grid_${boardId}`}
          width="10"
          height="10"
          patternUnits="userSpaceOnUse"
        >
          <path
            d="M 10 0 L 0 0 0 10"
            fill="none"
            stroke="rgba(148,163,184,0.18)"
            strokeWidth="0.7"
          />
        </pattern>
      </defs>

      <rect width="84" height="84" fill="#18222d" />
      <rect width="84" height="84" fill={`url(#grid_${boardId})`} />

      {/* Schematic MCU board silhouette on left */}
      <rect
        x="7"
        y="22"
        width="17"
        height="40"
        rx="2.5"
        fill={boardColor}
        stroke="#64748b"
        strokeWidth="1"
      />
      <rect x="11" y="19" width="9" height="5" rx="1" fill="#cbd5e1" />
      {[27, 33, 39, 45, 51, 57].map((py) => (
        <g key={py}>
          <rect x="4.5" y={py - 1} width="3" height="2" fill="#f59e0b" />
          <rect x="23.5" y={py - 1} width="3" height="2" fill="#f59e0b" />
        </g>
      ))}

      {/* Breadboard rail outline */}
      <rect
        x="30"
        y="12"
        width="48"
        height="60"
        rx="3"
        fill="rgba(255,255,255,0.04)"
        stroke="rgba(148,163,184,0.28)"
        strokeWidth="0.8"
      />
      <line x1="33" y1="16.5" x2="75" y2="16.5" stroke="#ef4444" strokeWidth="0.7" strokeOpacity="0.65" />
      <line x1="33" y1="67.5" x2="75" y2="67.5" stroke="#3b82f6" strokeWidth="0.7" strokeOpacity="0.65" />

      {/* Colored wire traces */}
      {wires.slice(0, 12).map((w, idx) => {
        const yStart = 26 + (idx % 6) * 6;
        const target = components[idx % Math.max(1, components.length)];
        const tx = target ? mapX(target.x) : 48 + (idx % 3) * 10;
        const ty = target ? mapY(target.y) : 26 + (idx % 4) * 11;
        const midX = 28 + (idx % 3) * 4;
        return (
          <path
            key={w.id || idx}
            d={`M 24 ${yStart} L ${midX} ${yStart} L ${midX} ${ty.toFixed(1)} L ${tx.toFixed(1)} ${ty.toFixed(1)}`}
            fill="none"
            stroke={w.color || '#22c55e'}
            strokeWidth="1.25"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeOpacity="0.85"
          />
        );
      })}

      {/* Component footprints */}
      {components.length === 0 ? (
        <g opacity="0.65">
          <rect x="42" y="34" width="22" height="16" rx="2" fill="#334155" stroke="#94a3b8" strokeWidth="1" />
          <line x1="35" y1="42" x2="42" y2="42" stroke="#22c55e" strokeWidth="1.4" />
          <line x1="64" y1="42" x2="71" y2="42" stroke="#eab308" strokeWidth="1.4" />
        </g>
      ) : (
        components.slice(0, 8).map((c, idx) => {
          const cx = mapX(c.x);
          const cy = mapY(c.y);
          const isLed = c.defId.startsWith('led');
          const isRes = c.defId === 'resistor';
          const isScreen = c.defId.includes('oled') || c.defId.includes('lcd') || c.defId.includes('tft');
          if (isLed) {
            const ledCol = (c.params?.color as string) || '#ef4444';
            return (
              <g key={c.instanceId || idx}>
                <circle cx={cx} cy={cy} r="4" fill={ledCol} stroke="#f8fafc" strokeWidth="0.9" />
                <circle cx={cx - 1} cy={cy - 1} r="1.2" fill="#ffffff" fillOpacity="0.55" />
              </g>
            );
          }
          if (isRes) {
            return (
              <g key={c.instanceId || idx}>
                <rect x={cx - 5.5} y={cy - 2} width="11" height="4" rx="1.2" fill="#d97706" stroke="#fde68a" strokeWidth="0.7" />
              </g>
            );
          }
          if (isScreen) {
            return (
              <g key={c.instanceId || idx}>
                <rect x={cx - 7.5} y={cy - 5} width="15" height="10" rx="1.5" fill="#0f172a" stroke="#38bdf8" strokeWidth="0.9" />
                <rect x={cx - 5.5} y={cy - 3} width="11" height="6" fill="#0284c7" fillOpacity="0.65" />
              </g>
            );
          }
          return (
            <rect
              key={c.instanceId || idx}
              x={cx - 4.5}
              y={cy - 4.5}
              width="9"
              height="9"
              rx="1.8"
              fill="#475569"
              stroke="#cbd5e1"
              strokeWidth="0.9"
            />
          );
        })
      )}
    </svg>
  );
};
