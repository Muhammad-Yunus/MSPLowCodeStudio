import React from 'react';
import { DOMAIN_COLORS, getComponentDef, getNodeGeometry, snapToGrid } from '../../shared/catalog.ts';
import { parseCustomCPorts } from '../../shared/cSyntaxCheck.ts';
import type { BlockTheme, DebugNodeValue, PortDef, SchematicNode } from '../../shared/types.ts';

interface ThemePalette {
  headerBg: string;
  bodyBg: string;
  border: string;
  headerBorder: string;
  text: string;
}

const THEME_MAP: Record<BlockTheme, ThemePalette> = {
  yellow: {
    headerBg: '#f4d97d',
    bodyBg: '#f4f8fc',
    border: '#5a7ea4',
    headerBorder: '#c9a63c',
    text: '#000000',
  },
  blue: {
    headerBg: '#b8d7f5',
    bodyBg: '#f2f7fd',
    border: '#4f7ea8',
    headerBorder: '#7ca7cf',
    text: '#000000',
  },
  green: {
    headerBg: '#b9e4c9',
    bodyBg: '#f3f9f5',
    border: '#43895f',
    headerBorder: '#74b88e',
    text: '#000000',
  },
  purple: {
    headerBg: '#ded7f5',
    bodyBg: '#f7f5fc',
    border: '#6d5ca6',
    headerBorder: '#a99ad8',
    text: '#000000',
  },
  minimal_pin: {
    headerBg: 'transparent',
    bodyBg: 'transparent',
    border: '#000000',
    headerBorder: 'transparent',
    text: '#000000',
  },
  minimal_vref: {
    headerBg: '#f4d97d',
    bodyBg: '#fdf6dc',
    border: '#8c6b17',
    headerBorder: '#8c6b17',
    text: '#000000',
  },
  minimal_gnd: {
    headerBg: 'transparent',
    bodyBg: 'transparent',
    border: '#5a4320',
    headerBorder: 'transparent',
    text: '#3b3022',
  },
  minimal_isr: {
    headerBg: '#cf222e',
    bodyBg: 'transparent',
    border: '#cf222e',
    headerBorder: '#cf222e',
    text: '#000000',
  },
};

export function getPortAnchor(node: SchematicNode, port: PortDef): { x: number; y: number } {
  const { width: w, height: h } = getNodeGeometry(node);
  const nx = snapToGrid(node.x);
  const ny = snapToGrid(node.y);
  if (port.side === 'top') {
    return { x: snapToGrid(nx + (port.xOffset ?? w / 2)), y: snapToGrid(ny + port.yOffset) };
  }
  if (port.side === 'bottom') {
    return { x: snapToGrid(nx + (port.xOffset ?? w / 2)), y: snapToGrid(ny + h) };
  }
  if (port.side === 'left') {
    return { x: nx, y: snapToGrid(ny + port.yOffset) };
  }
  return { x: snapToGrid(nx + w), y: snapToGrid(ny + port.yOffset) };
}

function renderSymbol(symbol: string, cx: number, cy: number) {
  switch (symbol) {
    case 'adc':
      return (
        <g>
          <polygon
            points={`${cx - 22},${cy - 22} ${cx - 22},${cy + 22} ${cx + 22},${cy}`}
            fill="#a7d2f2"
            stroke="#2f5f8a"
            strokeWidth={1.3}
          />
          <text x={cx - 18} y={cy + 3.5} fontSize={9.5} fontWeight={700} fill="#1b3a57" fontFamily="var(--font-mono)">
            SAR
          </text>
        </g>
      );
    case 'opa':
      return (
        <g>
          <polygon
            points={`${cx - 22},${cy - 26} ${cx - 22},${cy + 26} ${cx + 24},${cy}`}
            fill="#a9d3f4"
            stroke="#2f5f8a"
            strokeWidth={1.3}
          />
          <text x={cx - 16} y={cy - 9} fontSize={11} fontWeight={700} fill="#1b3a57">+</text>
          <text x={cx - 16} y={cy + 16} fontSize={12} fontWeight={700} fill="#1b3a57">−</text>
        </g>
      );
    case 'dac':
    case 'comp':
      return (
        <g>
          <polygon
            points={`${cx - 20},${cy - 18} ${cx - 20},${cy + 18} ${cx + 20},${cy}`}
            fill="#f5e6aa"
            stroke="#8c6b17"
            strokeWidth={1.3}
          />
          <text x={cx - 14} y={cy + 3} fontSize={8.5} fontWeight={600} fill="#5c460c" fontFamily="var(--font-mono)">
            {symbol === 'dac' ? 'D/A' : '+/−'}
          </text>
        </g>
      );
    case 'clock':
      return (
        <g>
          <polyline
            points={`${cx - 34},${cy + 10} ${cx - 34},${cy - 6} ${cx - 22},${cy - 6} ${cx - 22},${cy + 10} ${cx - 10},${cy + 10} ${cx - 10},${cy - 6} ${cx + 2},${cy - 6} ${cx + 2},${cy + 10} ${cx + 14},${cy + 10} ${cx + 14},${cy - 6} ${cx + 26},${cy - 6}`}
            fill="none"
            stroke="#1f6feb"
            strokeWidth={1.4}
            strokeLinejoin="miter"
          />
        </g>
      );
    case 'filter':
      return (
        <g>
          <rect x={cx - 24} y={cy - 14} width={48} height={26} fill="#ffffff" stroke="#8aa8c2" strokeWidth={0.9} />
          <path
            d={`M ${cx - 20} ${cy - 6} L ${cx - 2} ${cy - 6} L ${cx + 10} ${cy + 8} L ${cx + 20} ${cy + 8}`}
            fill="none"
            stroke="#1f6feb"
            strokeWidth={1.6}
            strokeLinejoin="miter"
          />
        </g>
      );
    case 'pwm':
      return (
        <g>
          <polyline
            points={`${cx - 28},${cy + 8} ${cx - 28},${cy - 6} ${cx - 10},${cy - 6} ${cx - 10},${cy + 8} ${cx + 4},${cy + 8} ${cx + 4},${cy - 6} ${cx + 22},${cy - 6} ${cx + 22},${cy + 8}`}
            fill="none"
            stroke="#1a7f37"
            strokeWidth={1.3}
            strokeLinejoin="miter"
          />
        </g>
      );
    case 'and':
      return (
        <path
          d={`M ${cx - 16} ${cy - 14} L ${cx} ${cy - 14} A 14 14 0 0 1 ${cx} ${cy + 14} L ${cx - 16} ${cy + 14} Z`}
          fill="#d9f2e1"
          stroke="#2f6f46"
          strokeWidth={1.3}
        />
      );
    case 'or':
      return (
        <path
          d={`M ${cx - 18} ${cy - 14} Q ${cx + 6} ${cy - 14} ${cx + 18} ${cy} Q ${cx + 6} ${cy + 14} ${cx - 18} ${cy + 14} Q ${cx - 8} ${cy} ${cx - 18} ${cy - 14} Z`}
          fill="#d9f2e1"
          stroke="#2f6f46"
          strokeWidth={1.3}
        />
      );
    case 'not':
      return (
        <g>
          <polygon
            points={`${cx - 14},${cy - 12} ${cx - 14},${cy + 12} ${cx + 8},${cy}`}
            fill="#d9f2e1"
            stroke="#2f6f46"
            strokeWidth={1.3}
          />
          <circle cx={cx + 12} cy={cy} r={3.5} fill="#fff" stroke="#2f6f46" strokeWidth={1.3} />
        </g>
      );
    default:
      return null;
  }
}

interface SchematicBlockProps {
  node: SchematicNode;
  selected: boolean;
  hasConflict?: boolean;
  hasWarning?: boolean;
  wiringActive: boolean;
  subtitleOverride?: string;
  debugValue?: DebugNodeValue;
  debugStepNumber?: number;
  debugShowStep?: boolean;
  debugDetailed?: boolean;
  debugIsCurrentPc?: boolean;
  hasBreakpoint?: boolean;
  portCompatibility?: Record<string, 'compatible' | 'incompatible' | 'source'>;
  onMouseDown: (e: React.MouseEvent, node: SchematicNode) => void;
  onPortMouseDown: (e: React.MouseEvent, node: SchematicNode, port: PortDef) => void;
  onPortMouseUp: (e: React.MouseEvent, node: SchematicNode, port: PortDef) => void;
}

export const SchematicBlockSvg: React.FC<SchematicBlockProps> = ({
  node,
  selected,
  hasConflict,
  hasWarning,
  wiringActive,
  subtitleOverride,
  debugValue,
  debugStepNumber,
  debugShowStep,
  debugDetailed,
  debugIsCurrentPc,
  hasBreakpoint,
  portCompatibility,
  onMouseDown,
  onPortMouseDown,
  onPortMouseUp,
}) => {
  const def = getComponentDef(node.type);
  if (!def) return null;

  const palette = THEME_MAP[def.theme];
  const geom = getNodeGeometry(node);
  const w = geom.width;
  const h = geom.height;
  const ports = geom.ports;

  const isMinimalPin = def.theme === 'minimal_pin';
  const isVref = def.theme === 'minimal_vref';
  const isGnd = def.theme === 'minimal_gnd';
  const isIsr = def.theme === 'minimal_isr';

  const getSubLine1 = (): string => {
    switch (node.type) {
      case 'adc12':
        return String(node.params.instance || 'ADC0');
      case 'opa':
        return String(node.params.instance || 'OPA0');
      case 'clock':
      case 'sysclock':
        return 'Clock';
      case 'filter_lp':
        return String(node.params.topology || 'BIQUAD_IIR').replace('BIQUAD_IIR', 'FIR / Biquad');
      case 'compare':
        return 'Limit';
      case 'pwm_timer':
        return String(node.params.instance || 'TIMA0');
      case 'uart':
        return String(node.params.instance || 'UART0');
      case 'i2c':
        return String(node.params.instance || 'I2C0');
      case 'spi':
        return String(node.params.instance || 'SPI0');
      case 'timer_g':
        return String(node.params.instance || 'TIMG0');
      case 'custom_c': {
        const { inputs, outputs } = parseCustomCPorts(node.params);
        return `fn(${inputs.length} in → ${outputs.length} out)`;
      }
      case 'call_region':
        return subtitleOverride || '(select target)';
      default:
        return def.shortName;
    }
  };

  const getFooterLine = (): string => {
    switch (node.type) {
      case 'adc12':
        return `${node.params.resolution || '12-bit'}`;
      case 'opa':
        return `Gain ${node.params.gain || '4'}x`;
      case 'sysclock': {
        const mhz = Number(node.params.mclkMhz || 80);
        return `${mhz} MHz`;
      }
      case 'filter_lp':
        return `${node.params.cutoffHz || 500} Hz fc`;
      case 'compare':
        return `${node.params.operator || '>'} ${node.params.threshold ?? 2048}`;
      case 'pwm_timer': {
        const f = Number(node.params.freqHz || 10000);
        const fTxt = f >= 1000 ? `${Math.round(f / 100) / 10}kHz` : `${f}Hz`;
        return `${fTxt} · ${node.params.dutyPct ?? 50}%`;
      }
      case 'uart':
        return `${node.params.baudRate || 115200} bps`;
      case 'i2c':
        return `${node.params.busSpeedKhz || 400} kHz`;
      case 'spi':
        return `${node.params.bitRateMhz || 4} MHz`;
      case 'timer_g':
        return `${node.params.periodMs || 100} ms`;
      case 'pid':
        return `Kp ${node.params.kp ?? 1.2}`;
      case 'delay':
        return `${node.params.delayMs ?? 50} ms`;
      case 'custom_c':
        return 'C/C++ Function';
      case 'call_region':
        return 'Call Sub-Loop';
      default:
        return '';
    }
  };

  return (
    <g
      transform={`translate(${snapToGrid(node.x)}, ${snapToGrid(node.y)})`}
      onMouseDown={(e) => onMouseDown(e, node)}
      className="cursor-move select-none"
      data-node-id={node.id}
    >
      {/* Selection outline */}
      {selected && (
        <rect
          x={-4}
          y={-4}
          width={w + 8}
          height={h + 8}
          fill="none"
          stroke={hasConflict ? '#CC0000' : '#000000'}
          strokeWidth={1.5}
          strokeDasharray="4 2"
        />
      )}

      {/* Special Minimal Pin Rendering (aligned to y=16 grid line) */}
      {isMinimalPin && (
        <g>
          {node.type === 'pin_analog_in' || node.type === 'pin_digital_in' || node.type === 'pin_uart_rx' || node.type === 'pin_mcan_rx' ? (
            <>
              <text x={w - 16} y={13} textAnchor="end" fontSize={11} fontWeight={600} fill="#000000">
                {node.label}
              </text>
              <text x={w - 16} y={26} textAnchor="end" fontSize={9.5} fill="#57606a" fontFamily="var(--font-mono)">
                {node.subtitle || `[${node.pin || node.params.pin || 'PA0'}${node.signal ? ` / ${node.signal}` : ''}]`}
              </text>
              <rect
                x={w - 12}
                y={10}
                width={12}
                height={12}
                fill={hasConflict ? '#ffebe9' : node.type === 'pin_analog_in' ? '#f6d59f' : node.type === 'pin_uart_rx' || node.type === 'pin_mcan_rx' ? '#cfe8ee' : '#d1f2dc'}
                stroke={hasConflict ? '#cf222e' : node.type === 'pin_analog_in' ? '#8c5319' : node.type === 'pin_uart_rx' || node.type === 'pin_mcan_rx' ? '#0b7285' : '#1a7f37'}
                strokeWidth={1.2}
              />
              <line x1={w - 12} y1={10} x2={w} y2={22} stroke={node.type === 'pin_analog_in' ? '#8c5319' : node.type === 'pin_uart_rx' || node.type === 'pin_mcan_rx' ? '#0b7285' : '#1a7f37'} strokeWidth={1} />
              <line x1={w} y1={10} x2={w - 12} y2={22} stroke={node.type === 'pin_analog_in' ? '#8c5319' : node.type === 'pin_uart_rx' || node.type === 'pin_mcan_rx' ? '#0b7285' : '#1a7f37'} strokeWidth={1} />
            </>
          ) : (
            <>
              <rect
                x={0}
                y={10}
                width={12}
                height={12}
                fill={hasConflict ? '#ffebe9' : '#d1f2dc'}
                stroke={hasConflict ? '#cf222e' : '#1a7f37'}
                strokeWidth={1.2}
              />
              <line x1={0} y1={10} x2={12} y2={22} stroke="#1a7f37" strokeWidth={1} />
              <line x1={12} y1={10} x2={0} y2={22} stroke="#1a7f37" strokeWidth={1} />
              <text x={18} y={13} fontSize={11} fontWeight={600} fill="#000000">
                {node.label}
              </text>
              <text x={18} y={26} fontSize={9.5} fill="#57606a" fontFamily="var(--font-mono)">
                {node.subtitle || `[${node.pin || node.params.pin || 'PA0'}]`}
              </text>
            </>
          )}
        </g>
      )}

      {/* Vref Minimal Block (height=32, port centered at y=16) */}
      {isVref && (
        <g>
          <rect x={0} y={2} width={w} height={h - 4} fill={palette.headerBg} stroke={palette.border} strokeWidth={1.3} />
          <text x={w / 2} y={20} textAnchor="middle" fontSize={11} fontWeight={600} fill="#000000">
            Vref {String(node.params.voltage || '1.4V')}
          </text>
        </g>
      )}

      {/* Ground Minimal Symbol (port at top x=32, y=0) */}
      {isGnd && (
        <g>
          <line x1={32} y1={0} x2={32} y2={10} stroke="#8c5319" strokeWidth={1.4} />
          <line x1={18} y1={10} x2={46} y2={10} stroke="#8c5319" strokeWidth={1.6} />
          <line x1={23} y1={15} x2={41} y2={15} stroke="#8c5319" strokeWidth={1.3} />
          <line x1={27} y1={20} x2={37} y2={20} stroke="#8c5319" strokeWidth={1.1} />
          <text x={32} y={32} textAnchor="middle" fontSize={10} fill="#3b3022" fontFamily="var(--font-mono)">
            {node.label}
          </text>
        </g>
      )}

      {/* ISR Event Flag (height=32, port centered at y=16) */}
      {isIsr && (
        <g>
          <rect x={0} y={8} width={16} height={16} fill="#cf222e" stroke="#82071e" strokeWidth={1.1} />
          <text x={22} y={20} fontSize={11} fontWeight={700} fill="#000000">
            {node.label}
          </text>
        </g>
      )}

      {/* Standard PSoC Creator Rectangular Technical Block */}
      {!isMinimalPin && !isVref && !isGnd && !isIsr && (
        <g>
          <rect
            x={0}
            y={0}
            width={w}
            height={h}
            fill={palette.bodyBg}
            stroke={hasConflict ? '#cf222e' : hasWarning ? '#9a6700' : palette.border}
            strokeWidth={hasConflict ? 1.8 : 1.25}
          />
          <rect
            x={0.5}
            y={0.5}
            width={w - 1}
            height={24}
            fill={palette.headerBg}
            stroke={palette.headerBorder}
            strokeWidth={0.8}
          />
          <text
            x={w / 2}
            y={16.5}
            textAnchor="middle"
            fontSize={11.5}
            fontWeight={600}
            fill={palette.text}
          >
            {node.label}
          </text>

          {/* Peripheral / Subtitle */}
          <text
            x={w / 2}
            y={38}
            textAnchor="middle"
            fontSize={10}
            fontWeight={500}
            fill="#000000"
            fontFamily="var(--font-mono)"
          >
            {getSubLine1()}
          </text>

          {/* Crisp Internal SVG Electronic Symbol */}
          {renderSymbol(
            def.symbol,
            w / 2 + (node.type === 'adc12' ? -4 : node.type === 'opa' ? -4 : 0),
            node.type === 'compare' || node.type === 'logic_not' || node.type === 'logic_and' || node.type === 'logic_or'
              ? 58
              : node.type === 'filter_lp'
                ? 68
                : node.type === 'sysclock'
                  ? 60
                  : node.type === 'pwm_timer'
                    ? 62
                    : 70
          )}

          {/* Bottom Parameter Label */}
          {getFooterLine() && (
            <text
              x={w / 2}
              y={h - 6}
              textAnchor="middle"
              fontSize={9.5}
              fill="#424a53"
              fontFamily="var(--font-mono)"
            >
              {getFooterLine()}
            </text>
          )}
        </g>
      )}

      {/* Explicit Named Hollow Square Ports (dead-center on exact 16px grid dots) */}
      {ports.map((port) => {
        const px =
          port.side === 'top' || port.side === 'bottom'
            ? snapToGrid(port.xOffset ?? w / 2)
            : port.side === 'left'
              ? 0
              : snapToGrid(w);
        const py = port.side === 'bottom' ? snapToGrid(h) : snapToGrid(port.yOffset);
        const color = DOMAIN_COLORS[port.domain];
        const showLabel = !isMinimalPin && !isVref && !isGnd && !isIsr;
        const compat = portCompatibility?.[port.id];
        const portFill =
          compat === 'compatible'
            ? '#dafbe1'
            : compat === 'incompatible'
              ? '#ffebe9'
              : compat === 'source'
                ? '#dbeafe'
                : wiringActive
                  ? '#fff8c5'
                  : '#ffffff';
        const portStroke =
          compat === 'compatible'
            ? '#1a7f37'
            : compat === 'incompatible'
              ? '#cf222e'
              : color;
        return (
          <g
            key={port.id}
            onMouseDown={(e) => {
              e.stopPropagation();
              onPortMouseDown(e, node, port);
            }}
            onMouseUp={(e) => {
              e.stopPropagation();
              onPortMouseUp(e, node, port);
            }}
            className={compat === 'incompatible' ? 'cursor-not-allowed' : 'cursor-crosshair'}
          >
            {/* Larger invisible hit target for effortless wiring */}
            <rect x={px - 9} y={py - 9} width={18} height={18} fill="transparent" />
            <rect
              x={px - 3.5}
              y={py - 3.5}
              width={7}
              height={7}
              fill={portFill}
              stroke={portStroke}
              strokeWidth={compat ? 1.8 : 1.3}
            />
            {showLabel && (
              <text
                x={port.side === 'left' ? px + 7 : px - 7}
                y={py + 3.5}
                textAnchor={port.side === 'left' ? 'start' : 'end'}
                fontSize={9.5}
                fill="#000000"
                fontFamily="var(--font-mono)"
              >
                {node.type === 'custom_c' ? port.label.replace(/\s*\([^)]*\)$/, '') : port.label}
              </text>
            )}
          </g>
        );
      })}

      {/* Current Program Counter (PC) execution highlight */}
      {debugIsCurrentPc && (
        <rect
          x={-6}
          y={-6}
          width={w + 12}
          height={h + 12}
          fill="none"
          stroke="#d97706"
          strokeWidth={2.2}
          pointerEvents="none"
        />
      )}

      {/* Breakpoint indicator dot (red circle at top-left corner) */}
      {hasBreakpoint && (
        <g pointerEvents="none">
          <circle cx={0} cy={0} r={5.5} fill="#cf222e" stroke="#ffffff" strokeWidth={1.5} />
        </g>
      )}

      {/* Step-by-step execution order marker shown when Debug view is active */}
      {debugShowStep && debugStepNumber !== undefined && (() => {
        const txt = `#${debugStepNumber}`;
        const tw = Math.max(20, txt.length * 6.5 + 8);
        const tx = hasBreakpoint ? 9 : 0;
        const ty = isMinimalPin || isVref || isIsr ? -18 : -17;
        return (
          <g pointerEvents="none">
            <rect
              x={tx}
              y={ty}
              width={tw}
              height={14}
              fill={debugIsCurrentPc ? '#d97706' : '#0f172a'}
              stroke={debugIsCurrentPc ? '#92400e' : '#0f172a'}
              strokeWidth={0.8}
            />
            <text
              x={tx + tw / 2}
              y={ty + 10}
              textAnchor="middle"
              fontSize={9}
              fontWeight={700}
              fill="#ffffff"
              fontFamily="var(--font-mono)"
            >
              {txt}
            </text>
          </g>
        );
      })()}

      {/* Live JTAG/SWD Runtime Value Overlay (compact single-line or detailed multi-register strip) */}
      {debugValue && debugValue.source !== 'unavailable' && (() => {
        if (debugDetailed && debugValue.details.length > 0 && !isMinimalPin && !isVref && !isGnd && !isIsr) {
          const rows = debugValue.details.slice(0, 3);
          const lineTexts = rows.map((d) => `${d.label}: ${d.text}`);
          const maxChars = Math.max(...lineTexts.map((t) => t.length), 10);
          const bw = Math.max(w, Math.min(220, maxChars * 5.8 + 14));
          const bh = rows.length * 13 + 6;
          const bx = (w - bw) / 2;
          const by = h + 4;
          return (
            <g pointerEvents="none">
              <rect
                x={bx}
                y={by}
                width={bw}
                height={bh}
                fill="#0f172a"
                stroke={debugValue.active ? '#1a7f37' : '#334155'}
                strokeWidth={1}
              />
              {rows.map((d, idx) => (
                <text
                  key={d.key}
                  x={bx + 6}
                  y={by + 12 + idx * 13}
                  fontSize={8.8}
                  fill={d.rawValue !== null ? '#f8fafc' : '#94a3b8'}
                  fontFamily="var(--font-mono)"
                >
                  {`${d.label}: ${d.text}`.slice(0, 34)}
                </text>
              ))}
            </g>
          );
        }
        const badgeTxt = debugValue.secondaryText
          ? `${debugValue.primaryText} · ${debugValue.secondaryText}`
          : debugValue.primaryText;
        const bw = Math.max(42, badgeTxt.length * 6.2 + 12);
        const bx = debugShowStep && debugStepNumber !== undefined ? Math.max((w - bw) / 2, 34) : (w - bw) / 2;
        const by = -18;
        const bg = debugIsCurrentPc ? '#d97706' : debugValue.active ? '#1a7f37' : '#24292f';
        const stroke = debugIsCurrentPc ? '#92400e' : debugValue.active ? '#116329' : '#000000';
        return (
          <g pointerEvents="none">
            <rect x={bx} y={by} width={bw} height={15} fill={bg} stroke={stroke} strokeWidth={1} />
            <text
              x={bx + bw / 2}
              y={by + 10.6}
              textAnchor="middle"
              fontSize={9}
              fontWeight={700}
              fill="#ffffff"
              fontFamily="var(--font-mono)"
            >
              {badgeTxt}
            </text>
          </g>
        );
      })()}
    </g>
  );
};
