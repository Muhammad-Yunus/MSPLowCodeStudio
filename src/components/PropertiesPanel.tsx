import React from 'react';
import { Trash2, AlertTriangle, AlertCircle } from 'lucide-react';
import { getComponentDef } from '../../shared/catalog.ts';
import { getAllPinsForNodeType, getValidSignalsForPinType } from '../../shared/pinmux.ts';
import type { ProblemEntry, SchematicEdge, SchematicNode } from '../../shared/types.ts';

interface PropertiesPanelProps {
  selectedNode: SchematicNode | null;
  selectedEdge: SchematicEdge | null;
  conflictPins: Set<string>;
  problems: ProblemEntry[];
  onUpdateNode: (nodeId: string, patch: Partial<SchematicNode>) => void;
  onUpdateNodeParam: (nodeId: string, key: string, value: string | number | boolean) => void;
  onDeleteNode: (nodeId: string) => void;
  onDeleteEdge: (edgeId: string) => void;
}

export const PropertiesPanel: React.FC<PropertiesPanelProps> = ({
  selectedNode,
  selectedEdge,
  conflictPins,
  problems,
  onUpdateNode,
  onUpdateNodeParam,
  onDeleteNode,
  onDeleteEdge,
}) => {
  if (!selectedNode && !selectedEdge) {
    return (
      <div className="p-4 text-[12px] text-[#57606a]">
        <p className="font-semibold text-[#1f2328] mb-1">No Selection</p>
        <p>Select any block or wire on the schematic canvas to inspect and edit its real MSPM0G3507SRHB configuration.</p>
      </div>
    );
  }

  if (selectedEdge) {
    const edgeProblems = problems.filter((p) => p.edgeId === selectedEdge.id);
    return (
      <div className="p-3 space-y-3 text-[12px] overflow-y-auto h-full">
        <div className="border-b border-[#d0d7de] pb-2 flex items-center justify-between">
          <div>
            <div className="font-semibold text-[#1f2328]">Signal Wire</div>
            <div className="font-mono text-[11px] text-[#57606a]">{selectedEdge.id}</div>
          </div>
          <button
            type="button"
            onClick={() => onDeleteEdge(selectedEdge.id)}
            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] border border-[#d0d7de] text-[#cf222e] hover:bg-[#ffebe9] cursor-pointer"
          >
            <Trash2 className="w-3 h-3" /> Delete
          </button>
        </div>

        {edgeProblems.map((p) => (
          <div
            key={p.id}
            className={`flex items-start gap-2 border px-2.5 py-2 text-[11px] ${
              p.severity === 'error'
                ? 'border-[#cf222e] bg-[#ffebe9] text-[#cf222e]'
                : 'border-[#9a6700] bg-[#fff8c5] text-[#9a6700]'
            }`}
          >
            {p.severity === 'error' ? (
              <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            )}
            <span>{p.message}</span>
          </div>
        ))}

        <div className="space-y-1.5">
          <div className="flex justify-between">
            <span className="text-[#57606a]">Domain</span>
            <span className="font-mono font-medium uppercase text-[#1f2328]">{selectedEdge.domain}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#57606a]">From</span>
            <span className="font-mono text-[#1f2328]">
              {selectedEdge.sourceNodeId}.{selectedEdge.sourcePortId}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#57606a]">To</span>
            <span className="font-mono text-[#1f2328]">
              {selectedEdge.targetNodeId}.{selectedEdge.targetPortId}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#57606a]">Routing</span>
            <span className="text-[#1f2328]">90° Orthogonal (16px Grid)</span>
          </div>
        </div>
      </div>
    );
  }

  const node = selectedNode!;
  const def = getComponentDef(node.type);
  const isPinBlock = node.type.startsWith('pin_');
  const currentPin = String(node.pin || node.params.pin || '').toUpperCase();
  const hasConflict = Boolean(currentPin && conflictPins.has(currentPin));
  const nodeProblems = problems.filter(
    (p) => p.nodeId === node.id || (currentPin && p.pin === currentPin)
  );
  const pinOptions = isPinBlock ? getAllPinsForNodeType(node.type) : [];
  const validSignals = isPinBlock && currentPin ? getValidSignalsForPinType(currentPin, node.type) : [];

  return (
    <div className="p-3 space-y-3 text-[12px] overflow-y-auto h-full">
      <div className="border-b border-[#d0d7de] pb-2 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="font-semibold text-[#1f2328] truncate">{def?.name || node.type}</div>
          <div className="text-[11px] text-[#57606a] mt-0.5">{def?.description}</div>
        </div>
        <button
          type="button"
          onClick={() => onDeleteNode(node.id)}
          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] border border-[#d0d7de] text-[#cf222e] hover:bg-[#ffebe9] shrink-0 cursor-pointer"
        >
          <Trash2 className="w-3 h-3" /> Delete
        </button>
      </div>

      {/* Inline DRC & Pin Conflict Messages */}
      {nodeProblems.length > 0
        ? nodeProblems.slice(0, 4).map((p) => (
            <div
              key={p.id}
              className={`flex items-start gap-2 border px-2.5 py-2 text-[11px] ${
                p.severity === 'error'
                  ? 'border-[#cf222e] bg-[#ffebe9] text-[#cf222e]'
                  : 'border-[#9a6700] bg-[#fff8c5] text-[#9a6700]'
              }`}
            >
              {p.severity === 'error' ? (
                <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              )}
              <span>{p.message}</span>
            </div>
          ))
        : hasConflict && (
            <div className="flex items-start gap-2 border border-[#cf222e] bg-[#ffebe9] px-2.5 py-2 text-[11px] text-[#cf222e]">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <span>Pin conflict detected on {currentPin}. Assign a unique GPIO pad.</span>
            </div>
          )}

      {/* Instance Name */}
      <label className="block space-y-1">
        <span className="text-[11px] font-medium text-[#57606a]">Instance Name</span>
        <input
          type="text"
          value={node.label}
          onChange={(e) => onUpdateNode(node.id, { label: e.target.value })}
          className="w-full px-2 py-1 text-[12px] font-mono border border-[#d0d7de] bg-white focus:outline-none focus:border-[#0969da]"
        />
      </label>

      {/* Parameter Schema */}
      {def?.paramSchema.map((field) => {
        const rawVal = field.key === 'pin' ? (node.pin ?? node.params.pin ?? 'PA0') : node.params[field.key];
        const isSmartSignalSelect = isPinBlock && field.key === 'signal' && validSignals.length > 0;
        return (
          <label key={field.key} className="block space-y-1">
            <span className="text-[11px] font-medium text-[#57606a]">
              {field.label}
              {field.unit ? ` (${field.unit})` : ''}
            </span>
            {field.type === 'pin' && (
              <select
                value={String(rawVal || 'PA0')}
                onChange={(e) => {
                  const nextPin = e.target.value;
                  const nextSigs = getValidSignalsForPinType(nextPin, node.type);
                  const curSig = String(node.signal || node.params.signal || '');
                  const keepSig = nextSigs.some((s) => s.value === curSig);
                  const nextSig = keepSig ? curSig : (nextSigs[0]?.value || curSig);
                  onUpdateNode(node.id, {
                    pin: nextPin,
                    signal: nextSig,
                    subtitle: `[${nextPin}${nextSig ? ` / ${nextSig}` : ''}]`,
                    params: { ...node.params, pin: nextPin, signal: nextSig },
                  });
                }}
                className="w-full px-2 py-1 text-[12px] font-mono border border-[#d0d7de] bg-white focus:outline-none focus:border-[#0969da]"
              >
                {pinOptions.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            )}
            {isSmartSignalSelect && (
              <select
                value={String(rawVal ?? '')}
                onChange={(e) => {
                  const nextSig = e.target.value;
                  onUpdateNode(node.id, {
                    signal: nextSig,
                    subtitle: `[${currentPin} / ${nextSig}]`,
                    params: { ...node.params, signal: nextSig },
                  });
                }}
                className="w-full px-2 py-1 text-[12px] font-mono border border-[#d0d7de] bg-white focus:outline-none focus:border-[#0969da]"
              >
                {validSignals.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            )}
            {field.type === 'select' && (
              <select
                value={String(rawVal ?? '')}
                onChange={(e) => onUpdateNodeParam(node.id, field.key, e.target.value)}
                className="w-full px-2 py-1 text-[12px] border border-[#d0d7de] bg-white focus:outline-none focus:border-[#0969da]"
              >
                {field.options?.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            )}
            {field.type === 'text' && !isSmartSignalSelect && (
              <input
                type="text"
                value={String(rawVal ?? '')}
                onChange={(e) => {
                  if (field.key === 'signal') {
                    onUpdateNode(node.id, {
                      signal: e.target.value,
                      subtitle: `[${currentPin} / ${e.target.value}]`,
                      params: { ...node.params, signal: e.target.value },
                    });
                  } else {
                    onUpdateNodeParam(node.id, field.key, e.target.value);
                  }
                }}
                className="w-full px-2 py-1 text-[12px] font-mono border border-[#d0d7de] bg-white focus:outline-none focus:border-[#0969da]"
              />
            )}
            {field.type === 'number' && (
              <input
                type="number"
                value={Number(rawVal ?? 0)}
                min={field.min}
                max={field.max}
                onChange={(e) => onUpdateNodeParam(node.id, field.key, Number(e.target.value))}
                className="w-full px-2 py-1 text-[12px] font-mono tabular-nums border border-[#d0d7de] bg-white focus:outline-none focus:border-[#0969da]"
              />
            )}
            {field.type === 'boolean' && (
              <div className="flex items-center gap-2 pt-0.5">
                <input
                  type="checkbox"
                  checked={Boolean(rawVal)}
                  onChange={(e) => onUpdateNodeParam(node.id, field.key, e.target.checked)}
                  className="h-3.5 w-3.5 border border-[#d0d7de]"
                />
                <span className="text-[11px] text-[#1f2328]">{Boolean(rawVal) ? 'Enabled' : 'Disabled'}</span>
              </div>
            )}
            {field.type === 'code' && (
              <textarea
                rows={4}
                value={String(rawVal ?? '')}
                onChange={(e) => onUpdateNodeParam(node.id, field.key, e.target.value)}
                className="w-full px-2 py-1.5 text-[11px] font-mono border border-[#d0d7de] bg-[#f8fafc] focus:outline-none focus:border-[#0969da]"
              />
            )}
          </label>
        );
      })}
    </div>
  );
};
