import React, { useMemo, useState } from 'react';
import {
  Bug,
  Play,
  Pause,
  StepForward,
  RotateCcw,
  Plug,
  Unplug,
  RefreshCw,
  CircleDot,
  Edit3,
  LayoutGrid,
  ListOrdered,
  Table2,
  Maximize2,
  Minimize2,
  Code2,
} from 'lucide-react';
import { formatHex32 } from '../../shared/debugMap.ts';
import type {
  BlockDebugInfo,
  BlockExecutionPhase,
  BlockExecutionStep,
  DebugControlRequest,
  DebugReadinessReport,
  DebugSnapshot,
  NodeDebugDescriptor,
  ProbeType,
} from '../../shared/types.ts';

type DebugViewMode = 'blocks' | 'flow' | 'signals';

const PHASE_GROUPS: { id: BlockExecutionPhase; title: string }[] = [
  { id: 'boot_init', title: '1. Boot & Peripheral Init — SYSCFG_DL_init()' },
  { id: 'init', title: '2. Init Region — Runs Once Before Loop' },
  { id: 'main_loop', title: '3. Main Loop — while (1)' },
  { id: 'periodic', title: '4. Periodic Regions & Tasks' },
  { id: 'sub_loop', title: '5. Callable Sub-Loops' },
  { id: 'isr', title: '6. Interrupt Service Routines (ISR)' },
];

interface DebugWatchPanelProps {
  probe: ProbeType;
  connected: boolean;
  connecting: boolean;
  polling: boolean;
  pollIntervalMs: number;
  targetMap: NodeDebugDescriptor[];
  blockInfoById: Record<string, BlockDebugInfo>;
  executionSteps: BlockExecutionStep[];
  selectedNodeId: string | null;
  snapshot: DebugSnapshot | null;
  readiness?: DebugReadinessReport | null;
  symbolCount: number;
  elfExists: boolean;
  mapExists: boolean;
  breakpoints: Set<string>;
  detailedOverlays: boolean;
  error?: string;
  onChangePollInterval: (ms: number) => void;
  onTogglePolling: () => void;
  onToggleDetailedOverlays: () => void;
  onConnect: () => void;
  onDisconnect: () => void;
  onPollOnce: () => void;
  onControl: (req: DebugControlRequest) => void;
  onToggleBreakpoint: (nodeId: string) => void;
  onSelectNode: (nodeId: string) => void;
}

export const DebugWatchPanel: React.FC<DebugWatchPanelProps> = ({
  probe,
  connected,
  connecting,
  polling,
  pollIntervalMs,
  targetMap,
  blockInfoById,
  executionSteps,
  selectedNodeId,
  snapshot,
  readiness,
  symbolCount,
  elfExists,
  mapExists,
  breakpoints,
  detailedOverlays,
  error,
  onChangePollInterval,
  onTogglePolling,
  onToggleDetailedOverlays,
  onConnect,
  onDisconnect,
  onPollOnce,
  onControl,
  onToggleBreakpoint,
  onSelectNode,
}) => {
  const [viewMode, setViewMode] = useState<DebugViewMode>('blocks');
  const [expanded, setExpanded] = useState(false);
  const [showReadiness, setShowReadiness] = useState(false);
  const [filterText, setFilterText] = useState('');
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [editVal, setEditVal] = useState('');

  const q = filterText.trim().toLowerCase();

  const filteredBlocks = useMemo(
    () =>
      targetMap.filter(
        (d) =>
          !q ||
          d.label.toLowerCase().includes(q) ||
          d.type.toLowerCase().includes(q) ||
          d.probes.some((p) =>
            `${p.label} ${p.symbol || ''} ${p.registerName || ''} ${p.address !== undefined ? formatHex32(p.address) : ''}`
              .toLowerCase()
              .includes(q)
          )
      ),
    [targetMap, q]
  );

  const flatSignals = useMemo(() => {
    const out: {
      rowKey: string;
      desc: NodeDebugDescriptor;
      probeDef: NodeDebugDescriptor['probes'][number];
    }[] = [];
    for (const desc of targetMap) {
      for (const probeDef of desc.probes) {
        const hay = `${desc.label} ${desc.type} ${probeDef.label} ${probeDef.peripheral || ''} ${probeDef.registerName || ''} ${probeDef.symbol || ''} ${probeDef.address !== undefined ? formatHex32(probeDef.address) : ''}`.toLowerCase();
        if (!q || hay.includes(q)) {
          out.push({
            rowKey: `${desc.nodeId}::${probeDef.key}`,
            desc,
            probeDef,
          });
        }
      }
    }
    return out;
  }, [targetMap, q]);

  const filteredSteps = useMemo(
    () =>
      executionSteps.filter(
        (s) =>
          !q ||
          s.label.toLowerCase().includes(q) ||
          s.type.toLowerCase().includes(q) ||
          s.summary.toLowerCase().includes(q) ||
          s.codePreview.toLowerCase().includes(q)
      ),
    [executionSteps, q]
  );

  const submitWrite = (address?: number, symbol?: string) => {
    const raw = editVal.trim();
    if (!raw) {
      setEditingKey(null);
      return;
    }
    const parsed = raw.startsWith('0x') || raw.startsWith('0X') ? parseInt(raw, 16) : Number(raw);
    if (!Number.isFinite(parsed)) return;
    onControl({
      action: symbol ? 'write_sym' : 'write_reg',
      address,
      symbol,
      value: Math.round(parsed),
    });
    setEditingKey(null);
    setEditVal('');
  };

  return (
    <div className={`flex flex-col bg-white ${expanded ? 'h-[400px]' : 'h-[268px]'}`}>
      {/* Debug Control Toolbar */}
      <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 border-b border-[#e5e9ef] bg-[#fbfcfd] shrink-0 flex-wrap">
        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={connected ? onDisconnect : onConnect}
            disabled={connecting}
            className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium border cursor-pointer whitespace-nowrap disabled:opacity-60 ${
              connected
                ? 'border-[#000000] bg-[#000000] text-white hover:bg-[#222222]'
                : 'border-[#CC0000] bg-[#CC0000] text-white hover:bg-[#990000]'
            }`}
          >
            {connected ? <Unplug className="w-3 h-3" /> : <Plug className="w-3 h-3" />}
            {connecting ? 'Connecting...' : connected ? 'Disconnect' : 'Attach SWD'}
          </button>

          <div className="flex items-center border border-[#d0d7de] bg-white">
            <button
              type="button"
              onClick={() => onControl({ action: 'halt' })}
              disabled={!connected}
              title="Halt CPU"
              className="h-6 w-6 flex items-center justify-center border-r border-[#d0d7de] text-[#000000] hover:bg-[#f6f8fa] disabled:opacity-40 cursor-pointer"
            >
              <Pause className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => onControl({ action: 'resume' })}
              disabled={!connected}
              title="Resume CPU"
              className="h-6 w-6 flex items-center justify-center border-r border-[#d0d7de] text-[#1a7f37] hover:bg-[#f6f8fa] disabled:opacity-40 cursor-pointer"
            >
              <Play className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => onControl({ action: 'step' })}
              disabled={!connected}
              title="Single Step"
              className="h-6 w-6 flex items-center justify-center border-r border-[#d0d7de] text-[#0969da] hover:bg-[#f6f8fa] disabled:opacity-40 cursor-pointer"
            >
              <StepForward className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => onControl({ action: 'reset' })}
              disabled={!connected}
              title="Reset & Run"
              className="h-6 w-6 flex items-center justify-center text-[#9a6700] hover:bg-[#f6f8fa] disabled:opacity-40 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
            </button>
          </div>

          <button
            type="button"
            onClick={onPollOnce}
            disabled={connecting}
            title="Read target memory & update canvas once"
            className="h-6 inline-flex items-center gap-1 px-2 text-[11px] border border-[#d0d7de] bg-white text-[#000000] hover:bg-[#f6f8fa] cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className="w-3 h-3" />
            Sample
          </button>

          <button
            type="button"
            onClick={onTogglePolling}
            disabled={!connected}
            className={`h-6 inline-flex items-center gap-1 px-2 text-[11px] border cursor-pointer whitespace-nowrap disabled:opacity-40 ${
              polling && connected
                ? 'border-[#1a7f37] bg-[#dafbe1] text-[#116329] font-medium'
                : 'border-[#d0d7de] bg-white text-[#57606a] hover:text-[#000000]'
            }`}
          >
            <Bug className="w-3 h-3" />
            {polling && connected ? 'Live' : 'Auto-Poll'}
          </button>

          <select
            value={pollIntervalMs}
            onChange={(e) => onChangePollInterval(Number(e.target.value))}
            aria-label="Debug poll interval"
            className="h-6 px-1.5 text-[11px] font-mono border border-[#d0d7de] bg-white text-[#000000]"
          >
            <option value={250}>250 ms</option>
            <option value={500}>500 ms</option>
            <option value={1000}>1000 ms</option>
            <option value={2000}>2000 ms</option>
          </select>

          <span className="text-[10.5px] font-mono text-[#57606a] ml-1 tabular-nums">
            {probe.toUpperCase()} · {connected ? (snapshot?.stale ? 'STALE' : snapshot?.cpuState || 'CONNECTED') : 'DETACHED'}
            {connected && snapshot?.pc !== null && snapshot?.pc !== undefined ? ` · PC ${formatHex32(snapshot.pc)}` : ''}
            {connected && snapshot?.latencyMs !== undefined ? ` · ${snapshot.latencyMs}ms` : ''}
            {` · ${symbolCount} sym${elfExists || mapExists ? '' : ' (build for SRAM)'}`}
          </span>

          {readiness && (
            <button
              type="button"
              onClick={() => setShowReadiness((v) => !v)}
              title="Inspect host toolchain & SWD/JTAG readiness"
              className={`h-6 px-2 text-[10.5px] font-medium border cursor-pointer whitespace-nowrap ${
                readiness.ready
                  ? 'border-[#1a7f37] bg-[#dafbe1] text-[#116329]'
                  : 'border-[#d4a72c] bg-[#fff8c5] text-[#7a5200]'
              }`}
            >
              {readiness.ready ? 'Probe Ready' : `Setup (${readiness.issues.length})`}
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {/* Segmented View Switcher: Blocks | Flow | Signals */}
          <div className="flex items-center border border-[#d0d7de] bg-[#f6f8fa]">
            <button
              type="button"
              onClick={() => setViewMode('blocks')}
              title="Visual Block Cards — all variables inside each block"
              className={`h-6 inline-flex items-center gap-1 px-2 text-[11px] font-medium cursor-pointer whitespace-nowrap ${
                viewMode === 'blocks' ? 'bg-white text-[#000000]' : 'text-[#57606a] hover:text-[#000000]'
              }`}
            >
              <LayoutGrid className="w-3 h-3" />
              Blocks
            </button>
            <button
              type="button"
              onClick={() => setViewMode('flow')}
              title="Step-by-step execution flow"
              className={`h-6 inline-flex items-center gap-1 px-2 text-[11px] font-medium border-l border-[#d0d7de] cursor-pointer whitespace-nowrap ${
                viewMode === 'flow' ? 'bg-white text-[#000000]' : 'text-[#57606a] hover:text-[#000000]'
              }`}
            >
              <ListOrdered className="w-3 h-3" />
              Flow
            </button>
            <button
              type="button"
              onClick={() => setViewMode('signals')}
              title="Flat watch list — 1 row per register or symbol"
              className={`h-6 inline-flex items-center gap-1 px-2 text-[11px] font-medium border-l border-[#d0d7de] cursor-pointer whitespace-nowrap ${
                viewMode === 'signals' ? 'bg-white text-[#000000]' : 'text-[#57606a] hover:text-[#000000]'
              }`}
            >
              <Table2 className="w-3 h-3" />
              Signals
            </button>
          </div>

          <button
            type="button"
            onClick={onToggleDetailedOverlays}
            title="Toggle multi-register readout strips under schematic blocks"
            className={`h-6 px-2 text-[11px] border cursor-pointer whitespace-nowrap ${
              detailedOverlays
                ? 'border-[#0f172a] bg-[#0f172a] text-white'
                : 'border-[#d0d7de] bg-white text-[#57606a] hover:text-[#000000]'
            }`}
          >
            {detailedOverlays ? 'Canvas: Detail' : 'Canvas: Compact'}
          </button>

          <input
            type="text"
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            placeholder="Filter blocks/regs..."
            className="h-6 w-36 px-2 text-[11px] border border-[#d0d7de] bg-white text-[#000000] focus:outline-none focus:border-[#CC0000]"
          />

          <button
            type="button"
            onClick={() => setExpanded((e) => !e)}
            title={expanded ? 'Reduce debug panel height' : 'Expand debug panel height'}
            className="h-6 w-6 flex items-center justify-center border border-[#d0d7de] bg-white text-[#57606a] hover:text-[#000000] cursor-pointer"
          >
            {expanded ? <Minimize2 className="w-3 h-3" /> : <Maximize2 className="w-3 h-3" />}
          </button>
        </div>
      </div>

      {/* Diagnostic Banner when probe missing / offline */}
      {error && (
        <div className="px-3 py-1 bg-[#fff8c5] border-b border-[#d4a72c] text-[11px] text-[#7a5200] font-mono shrink-0">
          {error}
        </div>
      )}

      {/* Actionable Toolchain / Probe Readiness Drawer */}
      {showReadiness && readiness && (
        <div className="px-3 py-2 bg-[#fbfcfd] border-b border-[#d0d7de] text-[11px] shrink-0 space-y-1">
          <div className="flex flex-wrap gap-x-4 gap-y-0.5 font-mono text-[10.5px] tabular-nums">
            <span className={readiness.probeBinaryFound ? 'text-[#116329]' : 'text-[#cf222e]'}>
              Probe ({readiness.probe}): {readiness.probeBinaryFound ? 'OK' : 'MISSING'}
            </span>
            {(readiness.probe === 'openocd' || readiness.probe === 'cmsis_dap' || readiness.probe === 'stlink') && (
              <span className={readiness.targetCfgFound ? 'text-[#116329]' : 'text-[#cf222e]'}>
                Target cfg ({readiness.targetCfg}): {readiness.targetCfgFound ? 'OK' : 'MISSING'}
              </span>
            )}
            <span className={readiness.nmFound ? 'text-[#116329]' : 'text-[#7a5200]'}>
              Symbol reader (nm): {readiness.nmFound ? 'OK' : 'fallback .map'}
            </span>
            <span className={readiness.elfExists || readiness.mapExists ? 'text-[#116329]' : 'text-[#7a5200]'}>
              Build ELF/MAP: {readiness.elfExists || readiness.mapExists ? 'OK' : 'not built'}
            </span>
            <span className="text-[#57606a]">SWD: {readiness.swdClockKhz} kHz</span>
          </div>
          {readiness.issues.length > 0 && (
            <ul className="text-[10.5px] text-[#7a5200] list-disc pl-4 space-y-0.5">
              {readiness.issues.map((iss, i) => (
                <li key={i}>{iss}</li>
              ))}
            </ul>
          )}
          {readiness.setupHints.length > 0 && (
            <div className="text-[10.5px] text-[#424a53]">
              {readiness.setupHints.join(' · ')} Run <code className="font-mono bg-[#eaeef2] px-1">npm run check:debug</code> locally to verify.
            </div>
          )}
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 overflow-y-auto bg-[#f8fafc]">
        {/* MODE 1: VISUAL BLOCK CARDS (no nested tree!) */}
        {viewMode === 'blocks' && (
          filteredBlocks.length === 0 ? (
            <div className="p-6 text-center text-[12px] text-[#57606a]">
              No schematic blocks match the current filter.
            </div>
          ) : (
            <div className="p-2.5 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2.5">
              {filteredBlocks.map((desc) => {
                const nv = snapshot?.nodeValues[desc.nodeId];
                const info = blockInfoById[desc.nodeId];
                const isSel = selectedNodeId === desc.nodeId;
                const hasBp = breakpoints.has(desc.nodeId);
                const isPc = Boolean(
                  connected &&
                    snapshot?.pc !== null &&
                    snapshot?.pc !== undefined &&
                    desc.breakpointAddress !== undefined &&
                    snapshot.pc >= desc.breakpointAddress &&
                    snapshot.pc < desc.breakpointAddress + 0x100
                );
                const localVarCount =
                  info?.variables.filter((v) => v.kind === 'input' || v.kind === 'output' || v.kind === 'local').length ?? 0;

                return (
                  <div
                    key={desc.nodeId}
                    onClick={() => onSelectNode(desc.nodeId)}
                    className={`bg-white border cursor-pointer transition-colors ${
                      isPc
                        ? 'border-[#d97706]'
                        : isSel
                          ? 'border-[#CC0000]'
                          : 'border-[#d0d7de] hover:border-[#8c959f]'
                    }`}
                  >
                    {/* Card Header */}
                    <div className="px-2.5 py-1.5 border-b border-[#eef1f4] flex items-center justify-between gap-2 bg-[#fbfcfd]">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 min-w-0">
                          {info?.stepNumber !== undefined && (
                            <span className="font-mono text-[10px] font-bold text-[#0f172a] tabular-nums">
                              #{info.stepNumber}
                            </span>
                          )}
                          <span className="text-[12px] font-semibold text-[#000000] truncate">
                            {desc.label}
                          </span>
                        </div>
                        <div className="text-[10px] text-[#57606a] truncate">
                          {desc.type}
                          {info?.phaseLabel ? ` · ${info.phaseLabel.split(' · ')[0]}` : ''}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleBreakpoint(desc.nodeId);
                        }}
                        title="Toggle breakpoint"
                        className="shrink-0 p-0.5 cursor-pointer"
                      >
                        <CircleDot
                          className={`w-3.5 h-3.5 ${hasBp ? 'text-[#cf222e]' : 'text-[#c8d1da] hover:text-[#cf222e]'}`}
                        />
                      </button>
                    </div>

                    {/* ALL Probes / Registers / Variables Inside This Block */}
                    <div className="divide-y divide-[#f1f4f8] px-2.5">
                      {desc.probes.map((p) => {
                        const rowKey = `${desc.nodeId}::${p.key}`;
                        const det = nv?.details.find((d) => d.key === p.key);
                        const isEditing = editingKey === rowKey;
                        const liveVal =
                          connected && det && det.rawValue !== null
                            ? det.text
                            : connected && nv?.source === 'derived'
                              ? nv.primaryText
                              : '—';
                        return (
                          <div
                            key={p.key}
                            className="py-1 flex items-center justify-between gap-2 text-[10.5px] font-mono"
                          >
                            <div className="min-w-0 truncate text-[#424a53]" title={p.address !== undefined ? formatHex32(p.address) : p.symbol || p.label}>
                              {p.label}
                              {p.address !== undefined && (
                                <span className="text-[#8c959f] text-[9.5px] ml-1 tabular-nums">
                                  {formatHex32(p.address).slice(-4)}
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <span
                                className={`font-semibold tabular-nums ${
                                  connected && det && det.rawValue !== null
                                    ? 'text-[#116329]'
                                    : connected && nv?.source === 'derived'
                                      ? 'text-[#0550ae]'
                                      : 'text-[#8c959f]'
                                }`}
                              >
                                {liveVal}
                              </span>
                              {p.writable && (
                                isEditing ? (
                                  <input
                                    type="text"
                                    autoFocus
                                    onClick={(e) => e.stopPropagation()}
                                    value={editVal}
                                    onChange={(e) => setEditVal(e.target.value)}
                                    onBlur={() => setEditingKey(null)}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') {
                                        e.stopPropagation();
                                        submitWrite(p.address, p.symbol);
                                      }
                                      if (e.key === 'Escape') setEditingKey(null);
                                    }}
                                    placeholder="0"
                                    className="w-12 h-4 px-1 text-[10px] border border-[#CC0000] bg-white"
                                  />
                                ) : (
                                  <button
                                    type="button"
                                    disabled={!connected}
                                    title={`Write ${p.label}`}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setEditingKey(rowKey);
                                      setEditVal('');
                                    }}
                                    className="p-0.5 text-[#57606a] hover:text-[#CC0000] disabled:opacity-30 cursor-pointer"
                                  >
                                    <Edit3 className="w-2.5 h-2.5" />
                                  </button>
                                )
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Subtle Footer */}
                    <div className="px-2.5 py-1 border-t border-[#eef1f4] flex items-center justify-between text-[10px] text-[#57606a]">
                      <span className="tabular-nums">
                        {desc.probes.length} signal{desc.probes.length === 1 ? '' : 's'}
                        {localVarCount > 0 ? ` · ${localVarCount} C var${localVarCount === 1 ? '' : 's'}` : ''}
                        {info ? ` · ${info.connections.length} wire${info.connections.length === 1 ? '' : 's'}` : ''}
                      </span>
                      <span className="inline-flex items-center gap-0.5 text-[#24292f] font-medium">
                        <Code2 className="w-2.5 h-2.5" />
                        Inspect
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )
        )}

        {/* MODE 2: STEP-BY-STEP EXECUTION FLOW */}
        {viewMode === 'flow' && (
          <div className="p-3 space-y-3 bg-white min-h-full">
            {filteredSteps.length === 0 ? (
              <p className="text-[12px] text-[#57606a] text-center py-4">
                No execution steps match the current filter.
              </p>
            ) : (
              PHASE_GROUPS.map((group) => {
                const steps = filteredSteps.filter((s) => s.phase === group.id);
                if (steps.length === 0) return null;
                return (
                  <div key={group.id}>
                    <h4 className="text-[11px] font-semibold text-[#24292f] mb-1.5 border-b border-[#e5e9ef] pb-1">
                      {group.title}
                    </h4>
                    <div className="divide-y divide-[#f1f4f8]">
                      {steps.map((s) => {
                        const nv = snapshot?.nodeValues[s.nodeId];
                        const isSel = selectedNodeId === s.nodeId;
                        const hasBp = breakpoints.has(s.nodeId);
                        return (
                          <div
                            key={`${s.phase}-${s.nodeId}`}
                            onClick={() => onSelectNode(s.nodeId)}
                            className={`flex items-center gap-3 px-2 py-1.5 cursor-pointer ${
                              isSel ? 'bg-[#fdecec]' : 'hover:bg-[#f6f8fa]'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onToggleBreakpoint(s.nodeId);
                              }}
                              title="Toggle breakpoint"
                              className="shrink-0 cursor-pointer"
                            >
                              <CircleDot
                                className={`w-3.5 h-3.5 ${hasBp ? 'text-[#cf222e]' : 'text-[#c8d1da] hover:text-[#cf222e]'}`}
                              />
                            </button>
                            <span className="w-8 font-mono text-[11px] font-bold text-[#0f172a] tabular-nums shrink-0">
                              #{s.stepNumber}
                            </span>
                            <div className="w-36 shrink-0 truncate">
                              <span className="text-[11.5px] font-semibold text-[#000000]">{s.label}</span>
                              <span className="text-[10px] text-[#57606a] ml-1.5">{s.type}</span>
                            </div>
                            <div className="flex-1 min-w-0 truncate text-[11px] text-[#424a53]">
                              {s.summary}
                              {s.codePreview && (
                                <span className="font-mono text-[10px] text-[#6e7781] ml-2">
                                  {s.codePreview}
                                </span>
                              )}
                            </div>
                            <span
                              className={`shrink-0 font-mono text-[10.5px] font-semibold tabular-nums ${
                                connected && nv && nv.source !== 'unavailable'
                                  ? 'text-[#116329]'
                                  : 'text-[#8c959f]'
                              }`}
                            >
                              {connected && nv && nv.source !== 'unavailable' ? nv.primaryText : '—'}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}

        {/* MODE 3: COMPLETELY FLAT SIGNALS TABLE (1 row = 1 register / symbol) */}
        {viewMode === 'signals' && (
          <div className="bg-white min-h-full">
            <table className="w-full border-collapse text-left font-mono text-[11px]">
              <thead className="sticky top-0 bg-[#f6f8fa] border-b border-[#d0d7de] text-[#57606a] text-[10px]">
                <tr>
                  <th className="w-8 px-2 py-1 text-center font-semibold">BP</th>
                  <th className="px-2 py-1 font-semibold">Block</th>
                  <th className="px-2 py-1 font-semibold">Signal / Register</th>
                  <th className="px-2 py-1 font-semibold">Address / Symbol</th>
                  <th className="px-2 py-1 font-semibold">Value</th>
                  <th className="px-2 py-1 w-24 font-semibold">Write</th>
                </tr>
              </thead>
              <tbody>
                {flatSignals.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-3 py-4 text-center text-[#57606a] font-sans text-[12px]">
                      No signals match the current filter.
                    </td>
                  </tr>
                ) : (
                  flatSignals.map(({ rowKey, desc, probeDef }) => {
                    const nv = snapshot?.nodeValues[desc.nodeId];
                    const det = nv?.details.find((d) => d.key === probeDef.key);
                    const hasBp = breakpoints.has(desc.nodeId);
                    const isEditing = editingKey === rowKey;
                    const liveVal =
                      connected && det && det.rawValue !== null
                        ? det.text
                        : connected && nv?.source === 'derived'
                          ? nv.primaryText
                          : '—';

                    return (
                      <tr
                        key={rowKey}
                        className={`border-b border-[#eef1f4] hover:bg-[#f6f8fa] ${
                          selectedNodeId === desc.nodeId ? 'bg-[#fff5f5]' : ''
                        }`}
                      >
                        <td className="px-2 py-1 text-center">
                          <button
                            type="button"
                            onClick={() => onToggleBreakpoint(desc.nodeId)}
                            title="Toggle breakpoint"
                            className="inline-flex items-center justify-center cursor-pointer"
                          >
                            <CircleDot
                              className={`w-3.5 h-3.5 ${hasBp ? 'text-[#cf222e]' : 'text-[#c8d1da] hover:text-[#cf222e]'}`}
                            />
                          </button>
                        </td>
                        <td className="px-2 py-1">
                          <button
                            type="button"
                            onClick={() => onSelectNode(desc.nodeId)}
                            className="font-semibold text-[#000000] hover:text-[#CC0000] cursor-pointer text-left"
                          >
                            {desc.label}
                          </button>
                        </td>
                        <td className="px-2 py-1 text-[#24292f]">
                          {probeDef.label}
                          {probeDef.peripheral && probeDef.registerName && (
                            <span className="text-[#8c959f] ml-1">({probeDef.peripheral}.{probeDef.registerName})</span>
                          )}
                        </td>
                        <td className="px-2 py-1 text-[#57606a] tabular-nums">
                          {probeDef.address !== undefined
                            ? formatHex32(probeDef.address)
                            : probeDef.symbol
                              ? `${probeDef.symbol} (build ELF)`
                              : 'derived'}
                        </td>
                        <td className="px-2 py-1 tabular-nums">
                          <span
                            className={`font-semibold ${
                              connected && det && det.rawValue !== null
                                ? 'text-[#116329]'
                                : connected && nv?.source === 'derived'
                                  ? 'text-[#0550ae]'
                                  : 'text-[#8c959f]'
                            }`}
                          >
                            {liveVal}
                          </span>
                        </td>
                        <td className="px-2 py-1">
                          {probeDef.writable ? (
                            isEditing ? (
                              <input
                                type="text"
                                autoFocus
                                value={editVal}
                                onChange={(e) => setEditVal(e.target.value)}
                                onBlur={() => setEditingKey(null)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') submitWrite(probeDef.address, probeDef.symbol);
                                  if (e.key === 'Escape') setEditingKey(null);
                                }}
                                placeholder="0 or 0x1"
                                className="w-20 h-5 px-1 text-[10.5px] border border-[#CC0000] bg-white"
                              />
                            ) : (
                              <button
                                type="button"
                                disabled={!connected}
                                onClick={() => {
                                  setEditingKey(rowKey);
                                  setEditVal('');
                                }}
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] border border-[#d0d7de] bg-white text-[#000000] hover:bg-[#fdecec] hover:border-[#CC0000] disabled:opacity-40 cursor-pointer"
                              >
                                <Edit3 className="w-2.5 h-2.5" />
                                Set
                              </button>
                            )
                          ) : (
                            <span className="text-[#b6bec7]">ro</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
