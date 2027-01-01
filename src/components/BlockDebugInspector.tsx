import React, { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CircleDot,
  Copy,
  Check,
  Edit3,
  FileCode2,
} from 'lucide-react';
import { formatHex32 } from '../../shared/debugMap.ts';
import type {
  BlockDebugInfo,
  DebugControlRequest,
  DebugSnapshot,
  NodeDebugDescriptor,
} from '../../shared/types.ts';

interface BlockDebugInspectorProps {
  selectedNodeId: string | null;
  blockInfo?: BlockDebugInfo;
  descriptor?: NodeDebugDescriptor;
  snapshot: DebugSnapshot | null;
  connected: boolean;
  hasBreakpoint: boolean;
  onToggleBreakpoint: (nodeId: string) => void;
  onControl: (req: DebugControlRequest) => void;
  onSelectNode: (nodeId: string) => void;
  onOpenCode?: () => void;
}

export const BlockDebugInspector: React.FC<BlockDebugInspectorProps> = ({
  selectedNodeId,
  blockInfo,
  descriptor,
  snapshot,
  connected,
  hasBreakpoint,
  onToggleBreakpoint,
  onControl,
  onSelectNode,
  onOpenCode,
}) => {
  const [editingProbeKey, setEditingProbeKey] = useState<string | null>(null);
  const [editVal, setEditVal] = useState('');
  const [codeTab, setCodeTab] = useState<'runtime' | 'init'>('runtime');
  const [copied, setCopied] = useState(false);

  if (!selectedNodeId || !blockInfo) {
    return (
      <div className="p-4 text-[12px] text-[#57606a] leading-relaxed h-full overflow-y-auto">
        <p className="font-semibold text-[#000000] mb-1">Block Debug Inspector</p>
        <p>
          Select any block on the schematic canvas (or from the Debug panel below) to inspect all
          of its registers, variables, input/output signal flow, execution step order, and generated
          C code.
        </p>
      </div>
    );
  }

  const nv = snapshot?.nodeValues[selectedNodeId];
  const probes = descriptor?.probes ?? [];
  const isCurrentPc = Boolean(
    connected &&
      snapshot?.pc !== null &&
      snapshot?.pc !== undefined &&
      descriptor?.breakpointAddress !== undefined &&
      snapshot.pc >= descriptor.breakpointAddress &&
      snapshot.pc < descriptor.breakpointAddress + 0x100
  );

  const hasRuntime = Boolean(blockInfo.runtimeCode.trim());
  const hasInit = Boolean(blockInfo.initCode.trim());
  const activeCodeTab = codeTab === 'runtime' && hasRuntime ? 'runtime' : hasInit ? 'init' : 'runtime';
  const activeCode = activeCodeTab === 'runtime' ? blockInfo.runtimeCode : blockInfo.initCode;

  const submitWrite = (address?: number, symbol?: string) => {
    const raw = editVal.trim();
    if (!raw) {
      setEditingProbeKey(null);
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
    setEditingProbeKey(null);
    setEditVal('');
  };

  const handleCopyCode = async () => {
    if (!activeCode) return;
    try {
      await navigator.clipboard.writeText(activeCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1200);
    } catch {
      // Clipboard may be blocked in embedded iframes
    }
  };

  const inConns = blockInfo.connections.filter((c) => c.direction === 'in');
  const outConns = blockInfo.connections.filter((c) => c.direction === 'out');

  // Interface/local variables (exclude duplicate register/global entries already shown in Probes section)
  const extraVars = blockInfo.variables.filter(
    (v) => v.kind === 'input' || v.kind === 'output' || v.kind === 'local'
  );

  return (
    <div className="h-full overflow-y-auto bg-white text-[12px]">
      {/* Block Header */}
      <div className="px-3.5 py-3 border-b border-[#e5e9ef]">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-[13.5px] font-semibold text-[#000000] truncate">{blockInfo.label}</h3>
            <p className="text-[11px] text-[#57606a] mt-0.5 tabular-nums">
              {blockInfo.type}
              {blockInfo.stepNumber !== undefined ? ` · Step #${blockInfo.stepNumber}` : ''}
              {` · ${blockInfo.phaseLabel}`}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onToggleBreakpoint(selectedNodeId)}
            title={
              descriptor?.breakpointSymbol
                ? `Breakpoint on ${descriptor.breakpointSymbol}`
                : 'Toggle breakpoint on block'
            }
            className={`shrink-0 inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium border cursor-pointer whitespace-nowrap ${
              hasBreakpoint
                ? 'border-[#cf222e] bg-[#ffebe9] text-[#a40e26]'
                : 'border-[#d0d7de] bg-white text-[#24292f] hover:bg-[#f6f8fa]'
            }`}
          >
            <CircleDot className="w-3 h-3" />
            {hasBreakpoint ? 'BP On' : 'Set BP'}
          </button>
        </div>

        {isCurrentPc && snapshot?.pc !== null && snapshot?.pc !== undefined && (
          <div className="mt-2 px-2 py-1 border border-[#d97706] bg-[#fef3c7] text-[#92400e] text-[11px] font-mono tabular-nums">
            CPU halted here · PC = {formatHex32(snapshot.pc)}
          </div>
        )}
      </div>

      {/* Section 1: Every Register / Symbol / Derived Signal */}
      <section className="px-3.5 py-3 border-b border-[#e5e9ef]">
        <div className="flex items-center justify-between mb-2">
          <h4 className="text-[11.5px] font-semibold text-[#000000]">
            Registers & Live Signals ({probes.length})
          </h4>
          <span className="text-[10.5px] text-[#57606a]">
            {connected ? 'Live SWD' : 'Offline map'}
          </span>
        </div>

        {probes.length === 0 ? (
          <p className="text-[11px] text-[#57606a]">No MMIO or SRAM probes mapped for this block.</p>
        ) : (
          <div className="divide-y divide-[#eef1f4] border-t border-b border-[#eef1f4]">
            {probes.map((p) => {
              const det = nv?.details.find((d) => d.key === p.key);
              const isEditing = editingProbeKey === p.key;
              const liveText =
                connected && det && det.rawValue !== null
                  ? det.text
                  : connected && nv?.source === 'derived'
                    ? nv.primaryText
                    : '—';
              const addrOrSym =
                p.address !== undefined
                  ? formatHex32(p.address)
                  : p.symbol
                    ? `${p.symbol} (build ELF)`
                    : 'Derived from wires';

              return (
                <div key={p.key} className="py-1.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-mono text-[11px] font-medium text-[#000000] truncate">
                      {p.label}
                    </div>
                    <div className="font-mono text-[10px] text-[#57606a] tabular-nums truncate">
                      {p.peripheral && p.registerName ? `${p.peripheral}.${p.registerName} · ` : ''}
                      {addrOrSym}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span
                      className={`font-mono text-[11px] font-semibold tabular-nums ${
                        connected && det && det.rawValue !== null
                          ? 'text-[#116329]'
                          : 'text-[#8c959f]'
                      }`}
                    >
                      {liveText}
                    </span>
                    {p.writable && (
                      isEditing ? (
                        <input
                          type="text"
                          autoFocus
                          value={editVal}
                          onChange={(e) => setEditVal(e.target.value)}
                          onBlur={() => setEditingProbeKey(null)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') submitWrite(p.address, p.symbol);
                            if (e.key === 'Escape') setEditingProbeKey(null);
                          }}
                          placeholder="0 / 0x1"
                          className="w-16 h-5 px-1 font-mono text-[10.5px] border border-[#CC0000] bg-white"
                        />
                      ) : (
                        <button
                          type="button"
                          disabled={!connected}
                          title={`Write ${p.label}`}
                          onClick={() => {
                            setEditingProbeKey(p.key);
                            setEditVal('');
                          }}
                          className="inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[10px] border border-[#d0d7de] bg-white text-[#24292f] hover:border-[#CC0000] hover:text-[#CC0000] disabled:opacity-40 cursor-pointer"
                        >
                          <Edit3 className="w-2.5 h-2.5" />
                          Set
                        </button>
                      )
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Section 2: Custom C Interface & Local Variables */}
      {extraVars.length > 0 && (
        <section className="px-3.5 py-3 border-b border-[#e5e9ef]">
          <h4 className="text-[11.5px] font-semibold text-[#000000] mb-2">
            Block Variables & Parameters ({extraVars.length})
          </h4>
          <div className="divide-y divide-[#eef1f4] border-t border-b border-[#eef1f4]">
            {extraVars.map((v) => (
              <div key={v.key} className="py-1.5 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <span className="font-mono text-[11px] font-medium text-[#000000]">{v.name}</span>
                  <span className="text-[10.5px] text-[#57606a]"> · {v.kind}</span>
                </div>
                <span className="font-mono text-[10.5px] text-[#424a53] shrink-0">{v.dataType}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Section 3: Signal Flow (Clickable Upstream & Downstream Wires) */}
      <section className="px-3.5 py-3 border-b border-[#e5e9ef]">
        <h4 className="text-[11.5px] font-semibold text-[#000000] mb-2">
          Signal Flow ({inConns.length} in · {outConns.length} out)
        </h4>
        {blockInfo.connections.length === 0 ? (
          <p className="text-[11px] text-[#57606a]">No wires connected to this block.</p>
        ) : (
          <div className="space-y-1">
            {inConns.map((c) => {
              const edgeState = connected ? snapshot?.edgeStates[c.edgeId] : undefined;
              return (
                <button
                  key={c.edgeId}
                  type="button"
                  onClick={() => onSelectNode(c.peerNodeId)}
                  className="w-full flex items-center justify-between gap-2 px-2 py-1 text-left border border-[#eaeef2] hover:border-[#0969da] hover:bg-[#f6f8fa] cursor-pointer"
                >
                  <span className="inline-flex items-center gap-1.5 min-w-0 font-mono text-[10.5px]">
                    <ArrowLeft className="w-3 h-3 text-[#0969da] shrink-0" />
                    <span className="font-semibold text-[#000000] truncate">{c.peerLabel}</span>
                    <span className="text-[#57606a] truncate">.{c.peerPort} → {c.localPort}</span>
                  </span>
                  <span className="font-mono text-[10px] text-[#57606a] shrink-0 tabular-nums">
                    {edgeState?.label || c.domain}
                  </span>
                </button>
              );
            })}
            {outConns.map((c) => {
              const edgeState = connected ? snapshot?.edgeStates[c.edgeId] : undefined;
              return (
                <button
                  key={c.edgeId}
                  type="button"
                  onClick={() => onSelectNode(c.peerNodeId)}
                  className="w-full flex items-center justify-between gap-2 px-2 py-1 text-left border border-[#eaeef2] hover:border-[#1a7f37] hover:bg-[#f6f8fa] cursor-pointer"
                >
                  <span className="inline-flex items-center gap-1.5 min-w-0 font-mono text-[10.5px]">
                    <ArrowRight className="w-3 h-3 text-[#1a7f37] shrink-0" />
                    <span className="text-[#57606a] truncate">{c.localPort} →</span>
                    <span className="font-semibold text-[#000000] truncate">{c.peerLabel}</span>
                    <span className="text-[#57606a] truncate">.{c.peerPort}</span>
                  </span>
                  <span className="font-mono text-[10px] text-[#57606a] shrink-0 tabular-nums">
                    {edgeState?.label || c.domain}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Section 4: Generated C Code for This Block */}
      <section className="px-3.5 py-3">
        <div className="flex items-center justify-between gap-2 mb-2">
          <h4 className="text-[11.5px] font-semibold text-[#000000]">Generated C Code</h4>
          <div className="flex items-center gap-1">
            {hasRuntime && hasInit && (
              <div className="flex items-center border border-[#d0d7de] bg-[#f6f8fa]">
                <button
                  type="button"
                  onClick={() => setCodeTab('runtime')}
                  className={`px-1.5 py-0.5 text-[10px] font-medium cursor-pointer ${
                    activeCodeTab === 'runtime' ? 'bg-white text-[#000000]' : 'text-[#57606a]'
                  }`}
                >
                  Runtime
                </button>
                <button
                  type="button"
                  onClick={() => setCodeTab('init')}
                  className={`px-1.5 py-0.5 text-[10px] font-medium border-l border-[#d0d7de] cursor-pointer ${
                    activeCodeTab === 'init' ? 'bg-white text-[#000000]' : 'text-[#57606a]'
                  }`}
                >
                  Init
                </button>
              </div>
            )}
            {activeCode && (
              <button
                type="button"
                onClick={handleCopyCode}
                title="Copy snippet"
                className="inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[10px] border border-[#d0d7de] bg-white text-[#24292f] hover:bg-[#f6f8fa] cursor-pointer"
              >
                {copied ? <Check className="w-2.5 h-2.5 text-[#1a7f37]" /> : <Copy className="w-2.5 h-2.5" />}
                {copied ? 'Copied' : 'Copy'}
              </button>
            )}
            {onOpenCode && (
              <button
                type="button"
                onClick={onOpenCode}
                title="Switch to Split/Code View"
                className="inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[10px] border border-[#d0d7de] bg-white text-[#24292f] hover:bg-[#f6f8fa] cursor-pointer"
              >
                <FileCode2 className="w-2.5 h-2.5" />
                Source
              </button>
            )}
          </div>
        </div>

        {activeCode ? (
          <pre className="p-2.5 bg-[#0f172a] text-[#e2e8f0] font-mono text-[10.5px] leading-[1.45] overflow-x-auto whitespace-pre">
            {activeCode}
          </pre>
        ) : (
          <p className="text-[11px] text-[#57606a]">
            This block has no emitted C lines in the current schematic (passive reference or
            unconnected node).
          </p>
        )}
      </section>
    </div>
  );
};
