import React, { useRef, useState } from 'react';
import { RefreshCw, AlertTriangle, CheckCircle2, Plus, Minus, RotateCcw } from 'lucide-react';
import { WEACT_BOARD_PINS } from '../../shared/catalog.ts';
import type { PinAssignmentRecord, ProblemEntry } from '../../shared/types.ts';

interface BoardViewProps {
  assignments: PinAssignmentRecord[];
  conflicts: { pin: string; labels: string[] }[];
  cliProblems: ProblemEntry[];
  selectedPin?: string | null;
  validating: boolean;
  onSelectPin: (pinName: string) => void;
  onValidatePins: () => void;
}

const BOARD_ASSET_PATH = '/assets/aistudio/Gemini_Generated_Image_d16fe35692dddf5e_bbe7538e.jpeg';
const IMG_W = 1728;
const IMG_H = 2304;

export const BoardView: React.FC<BoardViewProps> = ({
  assignments,
  conflicts,
  cliProblems,
  selectedPin,
  validating,
  onSelectPin,
  onValidatePins,
}) => {
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const dragOrigin = useRef<{ cx: number; cy: number; px: number; py: number } | null>(null);
  const [imgError, setImgError] = useState(false);

  const assignmentByPin = new Map<string, PinAssignmentRecord[]>();
  for (const a of assignments) {
    const arr = assignmentByPin.get(a.pinName) ?? [];
    arr.push(a);
    assignmentByPin.set(a.pinName, arr);
  }
  const conflictPins = new Set(conflicts.map((c) => c.pin));

  const clampZoom = (v: number) => Math.min(3.5, Math.max(0.6, Number(v.toFixed(2))));

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    setZoom((z) => clampZoom(z * factor));
  };

  const handlePointerDown = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    setDragging(true);
    dragOrigin.current = { cx: e.clientX, cy: e.clientY, px: pan.x, py: pan.y };
  };

  const handlePointerMove = (e: React.MouseEvent) => {
    if (!dragging || !dragOrigin.current) return;
    setPan({
      x: dragOrigin.current.px + (e.clientX - dragOrigin.current.cx),
      y: dragOrigin.current.py + (e.clientY - dragOrigin.current.cy),
    });
  };

  const handlePointerUp = () => {
    setDragging(false);
    dragOrigin.current = null;
  };

  const resetView = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  return (
    <div className="flex h-full flex-col overflow-hidden bg-white">
      {/* Real WeAct Studio MSPM0G3507 2D Visual Viewport with Zoom & Pan */}
      <div
        className={`relative flex-1 overflow-hidden bg-white ${dragging ? 'cursor-grabbing' : 'cursor-grab'}`}
        onWheel={handleWheel}
        onMouseDown={handlePointerDown}
        onMouseMove={handlePointerMove}
        onMouseUp={handlePointerUp}
        onMouseLeave={handlePointerUp}
      >
        {/* Crisp Zoom Controls */}
        <div
          className="absolute top-2 right-2 z-20 flex items-center border border-[#d0d7de] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.06)]"
          onMouseDown={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={() => setZoom((z) => clampZoom(z - 0.2))}
            title="Zoom out board"
            aria-label="Zoom out board"
            className="h-6 w-6 flex items-center justify-center border-r border-[#d0d7de] hover:bg-[#f3f5f7] text-[#000000] cursor-pointer"
          >
            <Minus className="w-3 h-3" />
          </button>
          <span className="px-1.5 text-[10.5px] font-mono tabular-nums text-[#000000]">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => clampZoom(z + 0.2))}
            title="Zoom in board"
            aria-label="Zoom in board"
            className="h-6 w-6 flex items-center justify-center border-l border-[#d0d7de] hover:bg-[#f3f5f7] text-[#000000] cursor-pointer"
          >
            <Plus className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={resetView}
            title="Reset zoom"
            aria-label="Reset board zoom"
            className="h-6 w-6 flex items-center justify-center border-l border-[#d0d7de] hover:bg-[#f3f5f7] text-[#57606a] hover:text-[#000000] cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
          </button>
        </div>

        {/* Zoomable & Pannable Real Board Image + Interactive SVG Pin Overlay */}
        <div className="w-full h-full flex items-center justify-center p-2">
          <div
            style={{
              transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
              transformOrigin: 'center center',
            }}
            className="relative h-full max-h-full aspect-[3/4] select-none"
          >
            {!imgError ? (
              <img
                src={BOARD_ASSET_PATH}
                alt="WeAct Studio MSPM0G3507SRHB development board"
                draggable={false}
                referrerPolicy="no-referrer"
                onError={() => setImgError(true)}
                className="w-full h-full object-contain block pointer-events-none"
              />
            ) : (
              <div className="w-full h-full border border-[#d0d7de] bg-[#f6f8fa] flex items-center justify-center p-4 text-center text-[11px] text-[#57606a]">
                WeAct Studio MSPM0G3507SRHB asset unavailable ({BOARD_ASSET_PATH})
              </div>
            )}

            {/* Pixel-aligned Interactive Pad Overlay matching the real 1728x2304 JPEG */}
            <svg
              viewBox={`0 0 ${IMG_W} ${IMG_H}`}
              className="absolute inset-0 w-full h-full overflow-visible"
            >
              {WEACT_BOARD_PINS.map((pin) => {
                const cx = (pin.imgX / 100) * IMG_W;
                const cy = (pin.imgY / 100) * IMG_H;
                const assigned = assignmentByPin.get(pin.pinName);
                const isActive = Boolean(assigned && assigned.length > 0);
                const isConflict = conflictPins.has(pin.pinName);
                const isSel = selectedPin === pin.pinName;
                const stroke = isConflict ? '#CC0000' : isActive ? '#000000' : isSel ? '#1a7f37' : 'transparent';

                return (
                  <g
                    key={pin.pinName}
                    className={pin.isGpio ? 'cursor-pointer' : 'cursor-default'}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (pin.isGpio) onSelectPin(pin.pinName);
                    }}
                  >
                    <title>
                      {pin.pinName} ({pin.functions.slice(0, 4).join(', ')})
                      {isActive && assigned ? ` — ${assigned[0].signal} (${assigned[0].label})` : ''}
                    </title>

                    {/* Hit area */}
                    <circle cx={cx} cy={cy} r={42} fill="transparent" />

                    {/* Highlight ring on active / conflicted / selected pad */}
                    {(isActive || isConflict || isSel) && (
                      <>
                        <circle
                          cx={cx}
                          cy={cy}
                          r={42}
                          fill={isConflict ? 'rgba(204,0,0,0.22)' : 'rgba(0,0,0,0.16)'}
                          stroke={stroke}
                          strokeWidth={14}
                        />
                        <circle
                          cx={cx}
                          cy={cy}
                          r={16}
                          fill={isConflict ? '#CC0000' : '#000000'}
                        />
                      </>
                    )}

                    {/* Dynamic Callout Labels anchored straight to the real solder pads */}
                    {isActive && assigned && pin.side === 'left' && (
                      <g pointerEvents="none">
                        <line x1={cx - 42} y1={cy} x2={345} y2={cy} stroke={stroke} strokeWidth={10} />
                        <text
                          x={325}
                          y={cy - 10}
                          textAnchor="end"
                          fontSize={72}
                          fontWeight={700}
                          fill={isConflict ? '#cf222e' : '#000000'}
                          fontFamily="var(--font-mono)"
                        >
                          {pin.pinName}
                        </text>
                        <text
                          x={325}
                          y={cy + 62}
                          textAnchor="end"
                          fontSize={58}
                          fontWeight={600}
                          fill={isConflict ? '#CC0000' : '#CC0000'}
                        >
                          {assigned[0].label.slice(0, 12)}
                        </text>
                      </g>
                    )}

                    {isActive && assigned && pin.side === 'right' && (
                      <g pointerEvents="none">
                        <line x1={cx + 42} y1={cy} x2={IMG_W - 345} y2={cy} stroke={stroke} strokeWidth={10} />
                        <text
                          x={IMG_W - 325}
                          y={cy - 10}
                          textAnchor="start"
                          fontSize={72}
                          fontWeight={700}
                          fill={isConflict ? '#cf222e' : '#000000'}
                          fontFamily="var(--font-mono)"
                        >
                          {pin.pinName}
                        </text>
                        <text
                          x={IMG_W - 325}
                          y={cy + 62}
                          textAnchor="start"
                          fontSize={58}
                          fontWeight={600}
                          fill={isConflict ? '#cf222e' : '#1a7f37'}
                        >
                          {assigned[0].label.slice(0, 12)}
                        </text>
                      </g>
                    )}
                  </g>
                );
              })}
            </svg>
          </div>
        </div>
      </div>

      {/* Pin Assignment Table */}
      <div className="border-t border-[#d0d7de] bg-[#f6f8fa] px-3 py-2 shrink-0">
        <div className="flex items-center justify-between mb-1.5">
          <span className="text-[12px] font-semibold text-[#000000]">Pin Assignment</span>
          <button
            type="button"
            onClick={onValidatePins}
            disabled={validating}
            className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium border border-[#d0d7de] bg-white text-[#000000] hover:bg-[#eaeef2] disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className={`w-3 h-3 ${validating ? 'animate-spin' : ''}`} />
            Verify Pins
          </button>
        </div>

        <div className="max-h-[120px] overflow-y-auto border border-[#d0d7de] bg-white">
          {assignments.length === 0 ? (
            <div className="px-2.5 py-2 text-[11px] text-[#57606a]">
              No pins assigned. Add pin blocks from the Component Catalog.
            </div>
          ) : (
            <div className="divide-y divide-[#e8ecf0]">
              {assignments.map((a, idx) => {
                const isConflict = conflictPins.has(a.pinName);
                return (
                  <button
                    key={`${a.pinName}-${idx}`}
                    type="button"
                    onClick={() => onSelectPin(a.pinName)}
                    className={`w-full text-left px-2 py-1 text-[11px] font-mono tabular-nums flex items-center justify-between hover:bg-[#fdecec] cursor-pointer ${
                      isConflict ? 'bg-[#fdecec] text-[#CC0000]' : selectedPin === a.pinName ? 'bg-[#fdecec] text-[#CC0000]' : 'text-[#000000]'
                    }`}
                  >
                    <span className="truncate">
                      <span className="font-semibold">{a.pinName}</span> → {a.signal}{' '}
                      <span className="font-sans text-[#57606a]">({a.label})</span>
                    </span>
                    {isConflict && <AlertTriangle className="w-3 h-3 shrink-0 ml-1" />}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="mt-1.5 flex items-center justify-between text-[11px] text-[#57606a] tabular-nums">
          <span>
            Total: {assignments.length} Active {assignments.length === 1 ? 'Pin' : 'Pins'} | {conflicts.length}{' '}
            {conflicts.length === 1 ? 'Conflict' : 'Conflicts'}
          </span>
          {cliProblems.length === 0 && conflicts.length === 0 ? (
            <span className="inline-flex items-center gap-1 text-[#1a7f37]">
              <CheckCircle2 className="w-3 h-3" /> Synced
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-[#cf222e]">
              <AlertTriangle className="w-3 h-3" /> Check
            </span>
          )}
        </div>
      </div>
    </div>
  );
};
