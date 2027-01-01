import React from 'react';
import { Trash2, AlertTriangle, AlertCircle, Plus } from 'lucide-react';
import { getComponentDef } from '../../shared/catalog.ts';
import {
  CUSTOM_C_TYPES,
  extractAvailableInterfaceTypes,
  extractRuntimeScope,
  parseCustomCPorts,
  sanitizeCFuncName,
} from '../../shared/cSyntaxCheck.ts';
import { getAllPinsForNodeType, getValidSignalsForPinType } from '../../shared/pinmux.ts';
import type {
  CustomCPortConfig,
  CustomCType,
  ProblemEntry,
  SchematicEdge,
  SchematicGraph,
  SchematicNode,
} from '../../shared/types.ts';
import { CCodeEditor } from './CCodeEditor.tsx';

interface PropertiesPanelProps {
  graph: SchematicGraph;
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
  graph,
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
        <p className="font-semibold text-[#000000] mb-1">No Selection</p>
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
            <div className="font-semibold text-[#000000]">Signal Wire</div>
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
            <span className="font-mono font-medium uppercase text-[#000000]">{selectedEdge.domain}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#57606a]">From</span>
            <span className="font-mono text-[#000000]">
              {selectedEdge.sourceNodeId}.{selectedEdge.sourcePortId}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#57606a]">To</span>
            <span className="font-mono text-[#000000]">
              {selectedEdge.targetNodeId}.{selectedEdge.targetPortId}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#57606a]">Routing</span>
            <span className="text-[#000000]">90° Orthogonal (16px Grid)</span>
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
  const scopeSymbols =
    node.type === 'custom_c' || node.type === 'rtos_task' || node.type === 'isr_event'
      ? extractRuntimeScope(graph, node)
      : [];

  return (
    <div className="p-3 space-y-3 text-[12px] overflow-y-auto h-full">
      <div className="border-b border-[#d0d7de] pb-2 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="font-semibold text-[#000000] truncate">{def?.name || node.type}</div>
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
          className="w-full px-2 py-1 text-[12px] font-mono border border-[#d0d7de] bg-white focus:outline-none focus:border-[#CC0000]"
        />
      </label>

      {/* Parameter Schema */}
      {def?.paramSchema.map((field) => {
        // Contextual parameter visibility for Execution / While Loop Regions
        if (node.type === 'exec_region') {
          const kind = String(node.params.regionKind || 'main_loop');
          const mode = String(node.params.loopMode || 'count');
          if (field.key === 'periodMs' && kind !== 'periodic') return null;
          if (field.key === 'loopMode' && kind !== 'sub_loop') return null;
          if (field.key === 'loopCount' && !(kind === 'sub_loop' && mode === 'count')) return null;
          if ((field.key === 'loopCond' || field.key === 'maxIterations') && !(kind === 'sub_loop' && mode !== 'count')) {
            return null;
          }
        }
        const rawVal = field.key === 'pin' ? (node.pin ?? node.params.pin ?? 'PA0') : node.params[field.key];
        const isSmartSignalSelect = isPinBlock && field.key === 'signal' && validSignals.length > 0;
        if (node.type === 'call_region' && field.key === 'targetRegion') {
          const subLoops = graph.nodes.filter(
            (n) => n.type === 'exec_region' && String(n.params.regionKind || 'main_loop') === 'sub_loop'
          );
          return (
            <label key={field.key} className="block space-y-1">
              <span className="text-[11px] font-medium text-[#57606a]">{field.label}</span>
              <select
                value={String(rawVal ?? '')}
                onChange={(e) => onUpdateNodeParam(node.id, field.key, e.target.value)}
                className="w-full px-2 py-1 text-[12px] font-mono border border-[#d0d7de] bg-white focus:outline-none focus:border-[#CC0000]"
              >
                <option value="">-- Select Sub-Loop --</option>
                {subLoops.map((reg) => (
                  <option key={reg.id} value={reg.id}>
                    {reg.label} ({String(reg.params.loopMode || 'count') === 'count' ? `for ${reg.params.loopCount ?? 10}x` : String(reg.params.loopMode)})
                  </option>
                ))}
              </select>
              {subLoops.length === 0 && (
                <p className="text-[10.5px] text-[#9a6700]">
                  Add a &ldquo;While Loop / Execution Region&rdquo; frame set to <strong>Sub-Loop</strong> first.
                </p>
              )}
            </label>
          );
        }
        if (field.type === 'code' && node.type === 'custom_c') {
          return null;
        }
        if (field.type === 'code' && node.type === 'rtos_task' && field.key === 'taskCode') {
          const fnId = sanitizeCFuncName(node.label);
          return (
            <div key={field.key} className="pt-1 border-t border-[#e8ecf0]">
              <CCodeEditor
                mode="task"
                label={node.label}
                code={String(rawVal ?? '')}
                inputs={[]}
                outputs={[]}
                signatureOverride={`void ${fnId}_run(void)`}
                scopeSymbols={scopeSymbols}
                scopeNote="ti_msp_dl_config.c scope: public globals, instances & helpers only (private locals & main.c functions excluded)."
                onChange={(nextCode) => onUpdateNodeParam(node.id, field.key, nextCode)}
              />
            </div>
          );
        }
        if (field.type === 'code' && node.type === 'isr_event' && field.key === 'handlerCode') {
          const fnId = sanitizeCFuncName(node.label);
          return (
            <div key={field.key} className="pt-1 border-t border-[#e8ecf0]">
              <CCodeEditor
                mode="isr"
                label={node.label}
                code={String(rawVal ?? '')}
                inputs={[]}
                outputs={[]}
                signatureOverride={`void ${fnId}_IRQ_Hook(void)`}
                signatureComment="/* inlined in IRQHandler */"
                scopeSymbols={scopeSymbols}
                scopeNote="ti_msp_dl_config.c scope: inlined inside peripheral IRQHandler. Public globals & instances only; keep non-blocking."
                onChange={(nextCode) => onUpdateNodeParam(node.id, field.key, nextCode)}
              />
            </div>
          );
        }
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
                className="w-full px-2 py-1 text-[12px] font-mono border border-[#d0d7de] bg-white focus:outline-none focus:border-[#CC0000]"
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
                className="w-full px-2 py-1 text-[12px] font-mono border border-[#d0d7de] bg-white focus:outline-none focus:border-[#CC0000]"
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
                className="w-full px-2 py-1 text-[12px] border border-[#d0d7de] bg-white focus:outline-none focus:border-[#CC0000]"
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
                className="w-full px-2 py-1 text-[12px] font-mono border border-[#d0d7de] bg-white focus:outline-none focus:border-[#CC0000]"
              />
            )}
            {field.type === 'number' && (
              <input
                type="number"
                value={Number(rawVal ?? 0)}
                min={field.min}
                max={field.max}
                onChange={(e) => onUpdateNodeParam(node.id, field.key, Number(e.target.value))}
                className="w-full px-2 py-1 text-[12px] font-mono tabular-nums border border-[#d0d7de] bg-white focus:outline-none focus:border-[#CC0000]"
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
                <span className="text-[11px] text-[#000000]">{Boolean(rawVal) ? 'Enabled' : 'Disabled'}</span>
              </div>
            )}
            {field.type === 'code' && (
              <textarea
                rows={4}
                value={String(rawVal ?? '')}
                onChange={(e) => onUpdateNodeParam(node.id, field.key, e.target.value)}
                className="w-full px-2 py-1.5 text-[11px] font-mono border border-[#d0d7de] bg-[#f8fafc] focus:outline-none focus:border-[#CC0000]"
              />
            )}
          </label>
        );
      })}

      {/* Specialized Function Block Interface + Highlighted C/C++ Editor for custom_c */}
      {node.type === 'custom_c' && (() => {
        const { inputs, outputs } = parseCustomCPorts(node.params);
        const { canvasTypes, canvasOutputs } = extractAvailableInterfaceTypes(graph, node);
        const primitiveTypes = CUSTOM_C_TYPES.filter(
          (t) => t.value !== 'string' && t.value !== 'void_ptr'
        );
        const specialTypes = CUSTOM_C_TYPES.filter(
          (t) => t.value === 'string' || t.value === 'void_ptr'
        );
        const saveInputs = (next: CustomCPortConfig[]) => {
          onUpdateNodeParam(node.id, 'inputsJson', JSON.stringify(next));
        };
        const saveOutputs = (next: CustomCPortConfig[]) => {
          onUpdateNodeParam(node.id, 'outputsJson', JSON.stringify(next));
        };
        const addPort = (kind: 'in' | 'out') => {
          const list = kind === 'in' ? inputs : outputs;
          if (list.length >= 8) return;
          const used = new Set(list.map((p) => p.name));
          let idx = list.length;
          let candidate = `${kind}${idx}`;
          while (used.has(candidate)) {
            idx++;
            candidate = `${kind}${idx}`;
          }
          const nextItem: CustomCPortConfig = {
            id: `${kind}_${Date.now().toString(36)}_${idx}`,
            name: candidate,
            type: 'uint32_t',
          };
          if (kind === 'in') saveInputs([...inputs, nextItem]);
          else saveOutputs([...outputs, nextItem]);
        };
        const datalistId = `custom-c-types-${node.id}`;
        const renderPortList = (kind: 'in' | 'out', list: CustomCPortConfig[]) => (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium text-[#57606a]">
                {kind === 'in' ? `Inputs (${list.length})` : `Outputs (${list.length})`}
              </span>
              <button
                type="button"
                disabled={list.length >= 8}
                onClick={() => addPort(kind)}
                className="inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[10.5px] border border-[#d0d7de] bg-white text-[#000000] hover:border-[#CC0000] hover:text-[#CC0000] disabled:opacity-40 cursor-pointer"
              >
                <Plus className="w-3 h-3" /> Add
              </button>
            </div>
            {list.length === 0 ? (
              <div className="text-[10.5px] text-[#8c959f] italic border border-dashed border-[#d0d7de] px-2 py-1">
                No {kind === 'in' ? 'inputs' : 'outputs'} defined
              </div>
            ) : (
              <div className="space-y-1.5">
                <div className="grid grid-cols-[minmax(0,1fr)_102px_42px_20px] gap-1 text-[9.5px] text-[#8c959f] px-0.5">
                  <span>Name</span>
                  <span>Type / Interface</span>
                  <span className="text-center" title="1 = scalar, 2–256 = array / buffer size">Len</span>
                  <span />
                </div>
                {list.map((port, idx) => {
                  const update = (patch: Partial<CustomCPortConfig>) => {
                    const next = list.map((p, i) => (i === idx ? { ...p, ...patch } : p));
                    if (kind === 'in') saveInputs(next);
                    else saveOutputs(next);
                  };
                  const remove = () => {
                    const next = list.filter((_, i) => i !== idx);
                    if (kind === 'in') saveInputs(next);
                    else saveOutputs(next);
                  };
                  const matchedCanvasObj =
                    port.type === 'custom'
                      ? canvasTypes.find(
                          (o) => (o.customType || '').replace(/\s+/g, '') === (port.customType || '').replace(/\s+/g, '')
                        )
                      : undefined;
                  const selectValue =
                    port.type === 'custom'
                      ? matchedCanvasObj
                        ? matchedCanvasObj.key
                        : '__custom__'
                      : port.type;

                  const handleSelectChange = (val: string) => {
                    if (val === '__custom__') {
                      update({
                        type: 'custom',
                        customType: port.customType || canvasTypes[0]?.customType || 'MyStruct_t',
                        refLabel: undefined,
                      });
                      return;
                    }
                    const objOpt = canvasTypes.find((o) => o.key === val);
                    if (objOpt) {
                      update({
                        type: objOpt.type,
                        customType: objOpt.customType,
                        arrayLen: objOpt.arrayLen,
                        refLabel: objOpt.refLabel,
                      });
                      return;
                    }
                    const outOpt = canvasOutputs.find((o) => o.key === val);
                    if (outOpt) {
                      update({
                        type: outOpt.type,
                        customType: outOpt.customType,
                        arrayLen: outOpt.arrayLen,
                        refLabel: outOpt.refLabel,
                      });
                      return;
                    }
                    update({
                      type: val as CustomCType,
                      customType: undefined,
                      refLabel: undefined,
                    });
                  };

                  return (
                    <div key={port.id} className="space-y-1">
                      <div className="grid grid-cols-[minmax(0,1fr)_102px_42px_20px] gap-1 items-center">
                        <input
                          type="text"
                          value={port.name}
                          placeholder={kind === 'in' ? 'in0' : 'out0'}
                          onChange={(e) => update({ name: e.target.value })}
                          title="C parameter identifier"
                          className="min-w-0 px-1.5 py-0.5 text-[11px] font-mono border border-[#d0d7de] bg-white focus:outline-none focus:border-[#CC0000]"
                        />
                        <select
                          value={selectValue}
                          onChange={(e) => handleSelectChange(e.target.value)}
                          title="C type, string, object, or canvas block interface"
                          className="px-1 py-0.5 text-[10.5px] font-mono border border-[#d0d7de] bg-white focus:outline-none focus:border-[#CC0000]"
                        >
                          <optgroup label="Primitives">
                            {primitiveTypes.map((t) => (
                              <option key={t.value} value={t.value}>
                                {t.label}
                              </option>
                            ))}
                          </optgroup>
                          <optgroup label="String & Generic Object">
                            {specialTypes.map((t) => (
                              <option key={t.value} value={t.value}>
                                {t.label}
                              </option>
                            ))}
                          </optgroup>
                          {canvasTypes.length > 0 && (
                            <optgroup label="Canvas Objects & Handles">
                              {canvasTypes.map((o) => (
                                <option key={o.key} value={o.key}>
                                  {o.label}
                                </option>
                              ))}
                            </optgroup>
                          )}
                          {canvasOutputs.length > 0 && (
                            <optgroup label="Canvas Block Outputs">
                              {canvasOutputs.map((o) => (
                                <option key={o.key} value={o.key}>
                                  {o.label}
                                </option>
                              ))}
                            </optgroup>
                          )}
                          <optgroup label="Global / Struct">
                            <option value="__custom__">Custom C Type / Struct…</option>
                          </optgroup>
                        </select>
                        <input
                          type="number"
                          min={1}
                          max={256}
                          value={port.type === 'string' && kind === 'out' ? (port.arrayLen ?? 32) : (port.arrayLen ?? 1)}
                          onChange={(e) => {
                            const v = Math.max(1, Math.min(256, Number(e.target.value) || 1));
                            update({ arrayLen: v > 1 ? v : undefined });
                          }}
                          title={
                            port.type === 'string' && kind === 'out'
                              ? 'Output string buffer size (2–256 bytes, default 32)'
                              : 'Length (1 = scalar, 2–256 = array)'
                          }
                          className="px-1 py-0.5 text-[10.5px] font-mono text-center tabular-nums border border-[#d0d7de] bg-white focus:outline-none focus:border-[#CC0000]"
                        />
                        <button
                          type="button"
                          onClick={remove}
                          title="Remove port"
                          className="p-0.5 text-[#57606a] hover:text-[#cf222e] cursor-pointer flex items-center justify-center"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                      {port.type === 'custom' && (
                        <input
                          type="text"
                          list={datalistId}
                          value={port.customType || ''}
                          placeholder="e.g. Filter_1_state_t, UART_Regs *, MyPacket_t"
                          onChange={(e) => update({ customType: e.target.value, refLabel: undefined })}
                          title="Global C struct, typedef, or pointer type"
                          className="w-full px-1.5 py-0.5 text-[10.5px] font-mono border border-[#d0d7de] bg-[#f8fafc] focus:outline-none focus:border-[#CC0000]"
                        />
                      )}
                      {port.refLabel && (
                        <div className="text-[9.5px] text-[#0b7285] pl-0.5">
                          Interface: {port.refLabel}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );

        return (
          <div className="space-y-3 pt-1 border-t border-[#e8ecf0]">
            <datalist id={datalistId}>
              {canvasTypes.map((o) => (
                <option key={o.key} value={o.customType || ''} />
              ))}
            </datalist>
            {renderPortList('in', inputs)}
            {renderPortList('out', outputs)}
            <div className="text-[10px] text-[#57606a] leading-snug">
              Supports primitives, <code className="font-mono">string</code>, arrays (<code className="font-mono">Len &gt; 1</code>), <code className="font-mono">void*</code>, canvas structs/handles (<code className="font-mono">Filter_1_state_t</code>, <code className="font-mono">UART_Regs *</code>), block outputs, and custom global C types.
            </div>
            <CCodeEditor
              mode="custom_c"
              label={node.label}
              code={String(node.params.code ?? '')}
              inputs={inputs}
              outputs={outputs}
              scopeSymbols={scopeSymbols}
              scopeNote="main.c scope: local params, ti_msp_dl_config.h globals/instances/macros, and other Custom C functions."
              onChange={(nextCode) => onUpdateNodeParam(node.id, 'code', nextCode)}
            />
          </div>
        );
      })()}
    </div>
  );
};
