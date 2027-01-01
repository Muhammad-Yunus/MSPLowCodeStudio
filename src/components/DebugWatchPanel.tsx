import React, { useState } from 'react';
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
} from 'lucide-react';
import { formatHex32 } from '../../shared/debugMap.ts';
import type {
  DebugControlRequest,
  DebugSnapshot,
  NodeDebugDescriptor,
  ProbeType,
} from '../../shared/types.ts';

interface DebugWatchPanelProps {
  probe: ProbeType;
  connected: boolean;
  connecting: boolean;
  polling: boolean;
  pollIntervalMs: number;
  targetMap: NodeDebugDescriptor[];
  snapshot: DebugSnapshot | null;
  symbolCount: number;
  elfExists: boolean;
  mapExists: boolean;
  breakpoints: Set<string>;
  error?: string;
  onChangePollInterval: (ms: number) => void;
  onTogglePolling: () => void;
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
  snapshot,
  symbolCount,
  elfExists,
  mapExists,
  breakpoints,
  error,
  onChangePollInterval,
  onTogglePolling,
  onConnect,
  onDisconnect,
  onPollOnce,
  onControl,
  onToggleBreakpoint,
  onSelectNode,
}) => {
  const [filterText, setFilterText] = useState('');
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [editVal, setEditVal] = useState('');

  const q = filterText.trim().toLowerCase();
  const rows = targetMap.filter(
    (d) =>
      !q ||
      d.label.toLowerCase().includes(q) ||
      d.type.toLowerCase().includes(q) ||
      d.probes.some((p) => (p.symbol || p.registerName || p.label).toLowerCase().includes(q))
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
    <div className="flex flex-col h-[176px] bg-white">
      {/* Debug Control Toolbar */}
      <div className="flex items-center justify-between gap-2 px-2.5 py-1 border-b border-[#e8ecf0] bg-[#fbfcfd] shrink-0 flex-wrap">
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

          <span className="text-[10.5px] font-mono text-[#57606a] ml-1">
            {probe.toUpperCase()} · {connected ? snapshot?.cpuState || 'CONNECTED' : 'DETACHED'}
            {connected && snapshot?.pc !== null && snapshot?.pc !== undefined ? ` · PC=${formatHex32(snapshot.pc)}` : ''}
            {` · ${symbolCount} sym${elfExists || mapExists ? '' : ' (build for SRAM sym)'}`}
          </span>
        </div>

        <input
          type="text"
          value={filterText}
          onChange={(e) => setFilterText(e.target.value)}
          placeholder="Filter blocks/regs..."
          className="h-6 w-40 px-2 text-[11px] border border-[#d0d7de] bg-white text-[#000000] focus:outline-none focus:border-[#CC0000]"
        />
      </div>

      {/* Diagnostic Banner when probe missing / offline */}
      {error && (
        <div className="px-3 py-1 bg-[#fff8c5] border-b border-[#d4a72c] text-[11px] text-[#7a5200] font-mono shrink-0">
          {error}
        </div>
      )}

      {/* Generic Block-by-Block Debug Target Map & Live Watch Table */}
      <div className="flex-1 overflow-y-auto">
        <table className="w-full border-collapse text-left font-mono text-[11px]">
          <thead className="sticky top-0 bg-[#f6f8fa] border-b border-[#d0d7de] text-[#57606a] text-[10px] uppercase">
            <tr>
              <th className="w-7 px-2 py-1 text-center">BP</th>
              <th className="px-2 py-1">Block</th>
              <th className="px-2 py-1">Type</th>
              <th className="px-2 py-1">Target Probes (MMIO / SRAM Symbol)</th>
              <th className="px-2 py-1">Live Value</th>
              <th className="px-2 py-1 w-24">Write</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-3 py-4 text-center text-[#57606a] font-sans text-[12px]">
                  No schematic blocks match the current filter.
                </td>
              </tr>
            ) : (
              rows.map((desc) => {
                const nv = snapshot?.nodeValues[desc.nodeId];
                const hasBp = breakpoints.has(desc.nodeId);
                const writableProbe = desc.probes.find((p) => p.writable);
                const isEditing = editingKey === desc.nodeId;
                return (
                  <tr
                    key={desc.nodeId}
                    className="border-b border-[#eaeef2] hover:bg-[#f6f8fa]"
                  >
                    <td className="px-2 py-1 text-center">
                      <button
                        type="button"
                        onClick={() => onToggleBreakpoint(desc.nodeId)}
                        title={
                          desc.breakpointSymbol
                            ? `Toggle breakpoint on ${desc.breakpointSymbol}${desc.breakpointAddress ? ` (${formatHex32(desc.breakpointAddress)})` : ''}`
                            : 'Toggle breakpoint'
                        }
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
                    <td className="px-2 py-1 text-[#57606a]">{desc.type}</td>
                    <td className="px-2 py-1 text-[#424a53]">
                      {desc.probes
                        .map((p) =>
                          p.address !== undefined
                            ? `${p.label}@${formatHex32(p.address)}`
                            : p.symbol
                              ? `${p.label} (build ELF)`
                              : p.label
                        )
                        .join(' · ')}
                    </td>
                    <td className="px-2 py-1">
                      {nv && nv.source !== 'unavailable' ? (
                        <span
                          className={`inline-block px-1.5 py-0.5 text-[10px] font-bold ${
                            nv.active ? 'bg-[#dafbe1] text-[#116329]' : 'bg-[#eaeef2] text-[#24292f]'
                          }`}
                        >
                          {nv.primaryText}
                          {nv.secondaryText ? ` · ${nv.secondaryText}` : ''}
                        </span>
                      ) : (
                        <span className="text-[#8c959f]">{connected ? '—' : 'offline'}</span>
                      )}
                    </td>
                    <td className="px-2 py-1">
                      {writableProbe ? (
                        isEditing ? (
                          <input
                            type="text"
                            autoFocus
                            value={editVal}
                            onChange={(e) => setEditVal(e.target.value)}
                            onBlur={() => setEditingKey(null)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') submitWrite(writableProbe.address, writableProbe.symbol);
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
                              setEditingKey(desc.nodeId);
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
    </div>
  );
};
