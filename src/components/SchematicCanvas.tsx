import React, { useMemo, useRef, useState } from 'react';
import { MousePointer2, GitBranch, Activity, Plus, Minus, Trash2, Maximize, Undo2, Redo2 } from 'lucide-react';
import { DOMAIN_COLORS, getComponentDef, getNodeGeometry, GRID_SIZE, snapToGrid } from '../../shared/catalog.ts';
import { checkWireCompatibility } from '../../shared/drc.ts';
import type {
  BlockDebugInfo,
  DebugSnapshot,
  PortDef,
  SchematicEdge,
  SchematicGraph,
  SchematicNode,
  SchematicTool,
  SignalDomain,
} from '../../shared/types.ts';
import { SchematicBlockSvg, getPortAnchor } from './SchematicBlockSvg.tsx';
import {
  detectNetJunctions,
  routeDraftWire,
  routeSchematicEdges,
} from '../lib/schematicRouter.ts';

interface SchematicCanvasProps {
  graph: SchematicGraph;
  tool: SchematicTool;
  selectedNodeId: string | null;
  selectedEdgeId: string | null;
  conflictPins: Set<string>;
  errorEdgeIds: Set<string>;
  warningEdgeIds: Set<string>;
  errorNodeIds: Set<string>;
  warningNodeIds: Set<string>;
  onChangeTool: (tool: SchematicTool) => void;
  onSelectNode: (nodeId: string | null) => void;
  onSelectEdge: (edgeId: string | null) => void;
  onUpdateGraph: (updater: (prev: SchematicGraph) => SchematicGraph, commit?: boolean) => void;
  canUndo?: boolean;
  canRedo?: boolean;
  onUndo?: () => void;
  onRedo?: () => void;
  onDropComponent: (type: string, x: number, y: number) => void;
  onWireRejected: (message: string) => void;
  onProbeInspect: (target: { kind: 'node' | 'edge'; label: string; info: string }) => void;
  debugSnapshot?: DebugSnapshot | null;
  debugBreakpoints?: Set<string>;
  debugBlockInfoById?: Record<string, BlockDebugInfo>;
  debugShowSteps?: boolean;
  debugDetailedOverlays?: boolean;
}

function pointsToSvgString(pts: { x: number; y: number }[]): string {
  return pts.map((p) => `${p.x},${p.y}`).join(' ');
}

export const SchematicCanvas: React.FC<SchematicCanvasProps> = ({
  graph,
  tool,
  selectedNodeId,
  selectedEdgeId,
  conflictPins,
  errorEdgeIds,
  warningEdgeIds,
  errorNodeIds,
  warningNodeIds,
  onChangeTool,
  onSelectNode,
  onSelectEdge,
  onUpdateGraph,
  canUndo = false,
  canRedo = false,
  onUndo,
  onRedo,
  onDropComponent,
  onWireRejected,
  onProbeInspect,
  debugSnapshot,
  debugBreakpoints,
  debugBlockInfoById,
  debugShowSteps,
  debugDetailedOverlays,
}) => {
  const [wireToast, setWireToast] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [dragState, setDragState] = useState<
    | {
        kind: 'node';
        nodeId: string;
        startClientX: number;
        startClientY: number;
        originX: number;
        originY: number;
        members?: { id: string; originX: number; originY: number }[];
      }
    | {
        kind: 'resize_region';
        nodeId: string;
        startClientX: number;
        startClientY: number;
        originW: number;
        originH: number;
      }
    | {
        kind: 'pan';
        startClientX: number;
        startClientY: number;
        originX: number;
        originY: number;
      }
    | null
  >(null);

  const [wireDraft, setWireDraft] = useState<{
    sourceNodeId: string;
    sourcePortId: string;
    sourceSide: PortDef['side'];
    domain: SignalDomain;
    startX: number;
    startY: number;
    currX: number;
    currY: number;
  } | null>(null);

  const { viewport } = graph;
  const nodeMap = useMemo(() => new Map(graph.nodes.map((n) => [n.id, n])), [graph.nodes]);

  const clientToCanvas = (clientX: number, clientY: number) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return {
      x: (clientX - rect.left - viewport.x) / viewport.zoom,
      y: (clientY - rect.top - viewport.y) / viewport.zoom,
    };
  };

  const handleCanvasMouseDown = (e: React.MouseEvent) => {
    if (e.button === 1 || (e.button === 0 && tool === 'select' && e.target === e.currentTarget)) {
      onSelectNode(null);
      onSelectEdge(null);
      setWireDraft(null);
      setDragState({
        kind: 'pan',
        startClientX: e.clientX,
        startClientY: e.clientY,
        originX: viewport.x,
        originY: viewport.y,
      });
    } else if (e.target === e.currentTarget && wireDraft) {
      setWireDraft(null);
    }
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (dragState?.kind === 'node') {
      const dx = (e.clientX - dragState.startClientX) / viewport.zoom;
      const dy = (e.clientY - dragState.startClientY) / viewport.zoom;
      const nx = snapToGrid(dragState.originX + dx);
      const ny = snapToGrid(dragState.originY + dy);
      const snappedDx = nx - dragState.originX;
      const snappedDy = ny - dragState.originY;
      const memberOrigins = dragState.members
        ? new Map(dragState.members.map((m) => [m.id, m]))
        : null;
      onUpdateGraph(
        (prev) => ({
          ...prev,
          nodes: prev.nodes.map((n) => {
            if (n.id === dragState.nodeId) return { ...n, x: nx, y: ny };
            const mem = memberOrigins?.get(n.id);
            if (mem) return { ...n, x: snapToGrid(mem.originX + snappedDx), y: snapToGrid(mem.originY + snappedDy) };
            return n;
          }),
        }),
        false
      );
    } else if (dragState?.kind === 'resize_region') {
      const dx = (e.clientX - dragState.startClientX) / viewport.zoom;
      const dy = (e.clientY - dragState.startClientY) / viewport.zoom;
      const nw = Math.min(1600, Math.max(192, snapToGrid(dragState.originW + dx)));
      const nh = Math.min(1200, Math.max(128, snapToGrid(dragState.originH + dy)));
      onUpdateGraph(
        (prev) => ({
          ...prev,
          nodes: prev.nodes.map((n) =>
            n.id === dragState.nodeId ? { ...n, params: { ...n.params, width: nw, height: nh } } : n
          ),
        }),
        false
      );
    } else if (dragState?.kind === 'pan') {
      const dx = e.clientX - dragState.startClientX;
      const dy = e.clientY - dragState.startClientY;
      onUpdateGraph(
        (prev) => ({
          ...prev,
          viewport: { ...prev.viewport, x: dragState.originX + dx, y: dragState.originY + dy },
        }),
        false
      );
    } else if (wireDraft) {
      const p = clientToCanvas(e.clientX, e.clientY);
      setWireDraft({ ...wireDraft, currX: snapToGrid(p.x), currY: snapToGrid(p.y) });
    }
  };

  const handleMouseUp = () => {
    if (dragState) {
      const wasNodeDrag = dragState.kind === 'node';
      const wasResize = dragState.kind === 'resize_region';
      setDragState(null);
      if (wasNodeDrag) {
        onUpdateGraph(
          (prev) => ({
            ...prev,
            edges: prev.edges.map((edge) => ({ ...edge, waypoints: undefined })),
          }),
          true
        );
      } else if (wasResize) {
        onUpdateGraph((prev) => ({ ...prev }), true);
      }
    }
  };

  const handleRegionMouseDown = (e: React.MouseEvent, region: SchematicNode) => {
    e.stopPropagation();
    if (tool === 'probe') {
      const kind = String(region.params.regionKind || 'main_loop');
      const extra = kind === 'periodic' ? ` · ${Math.max(1, Number(region.params.periodMs ?? 1000))} ms` : '';
      onProbeInspect({
        kind: 'node',
        label: region.label,
        info: `Execution Region (${kind}${extra})`,
      });
      return;
    }
    if (tool !== 'select') return;
    onSelectNode(region.id);
    onSelectEdge(null);
    const rg = getNodeGeometry(region);
    const members = graph.nodes
      .filter((n) => {
        if (n.id === region.id || n.type === 'exec_region') return false;
        const ng = getNodeGeometry(n);
        const cx = n.x + ng.width / 2;
        const cy = n.y + ng.height / 2;
        return cx >= region.x && cx <= region.x + rg.width && cy >= region.y && cy <= region.y + rg.height;
      })
      .map((n) => ({ id: n.id, originX: snapToGrid(n.x), originY: snapToGrid(n.y) }));
    setDragState({
      kind: 'node',
      nodeId: region.id,
      startClientX: e.clientX,
      startClientY: e.clientY,
      originX: snapToGrid(region.x),
      originY: snapToGrid(region.y),
      members,
    });
  };

  const handleRegionResizeMouseDown = (e: React.MouseEvent, region: SchematicNode) => {
    e.stopPropagation();
    if (tool !== 'select') return;
    onSelectNode(region.id);
    onSelectEdge(null);
    const rg = getNodeGeometry(region);
    setDragState({
      kind: 'resize_region',
      nodeId: region.id,
      startClientX: e.clientX,
      startClientY: e.clientY,
      originW: rg.width,
      originH: rg.height,
    });
  };

  const handleNodeMouseDown = (e: React.MouseEvent, node: SchematicNode) => {
    e.stopPropagation();
    if (tool === 'probe') {
      const def = getComponentDef(node.type);
      onProbeInspect({
        kind: 'node',
        label: node.label,
        info: `${def?.name || node.type} · Params: ${JSON.stringify(node.params)}`,
      });
      return;
    }
    if (tool !== 'select') return;
    onSelectNode(node.id);
    onSelectEdge(null);
    setDragState({
      kind: 'node',
      nodeId: node.id,
      startClientX: e.clientX,
      startClientY: e.clientY,
      originX: snapToGrid(node.x),
      originY: snapToGrid(node.y),
    });
  };

  const handlePortMouseDown = (e: React.MouseEvent, node: SchematicNode, port: PortDef) => {
    if (tool === 'probe') {
      onProbeInspect({
        kind: 'edge',
        label: `${node.label}.${port.label}`,
        info: `Domain: ${port.domain} · Direction: ${port.direction}`,
      });
      return;
    }
    const anchor = getPortAnchor(node, port);
    const sx = snapToGrid(anchor.x);
    const sy = snapToGrid(anchor.y);
    setWireDraft({
      sourceNodeId: node.id,
      sourcePortId: port.id,
      sourceSide: port.side,
      domain: port.domain,
      startX: sx,
      startY: sy,
      currX: sx,
      currY: sy,
    });
  };

  const handlePortMouseUp = (_e: React.MouseEvent, node: SchematicNode, port: PortDef) => {
    if (!wireDraft) return;
    if (wireDraft.sourceNodeId === node.id && wireDraft.sourcePortId === port.id) {
      setWireDraft(null);
      return;
    }
    const srcNode = nodeMap.get(wireDraft.sourceNodeId);
    const srcGeom = srcNode ? getNodeGeometry(srcNode) : undefined;
    const srcPort = srcGeom?.ports.find((p) => p.id === wireDraft.sourcePortId);
    if (!srcNode || !srcPort) {
      setWireDraft(null);
      return;
    }

    const compat = checkWireCompatibility(graph, srcNode, srcPort, node, port);
    if (!compat.allowed || !compat.canonicalDirection) {
      setWireToast(compat.message);
      onWireRejected(compat.message);
      setTimeout(() => setWireToast((prev) => (prev === compat.message ? null : prev)), 4200);
      setWireDraft(null);
      return;
    }

    const newEdge: SchematicEdge = {
      id: `e_${Date.now().toString(36)}`,
      ...compat.canonicalDirection,
    };
    onUpdateGraph((prev) => ({ ...prev, edges: [...prev.edges, newEdge] }), true);
    onSelectEdge(newEdge.id);
    onSelectNode(null);
    setWireToast(null);
    setWireDraft(null);
  };

  const handleWheel = (e: React.WheelEvent) => {
    if (!e.ctrlKey && !e.metaKey && Math.abs(e.deltaY) < 40) return;
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.08 : 0.92;
    const nextZoom = Math.min(2, Math.max(0.4, Number((viewport.zoom * factor).toFixed(2))));
    onUpdateGraph((prev) => ({ ...prev, viewport: { ...prev.viewport, zoom: nextZoom } }), false);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const type = e.dataTransfer.getData('application/mlc-component');
    if (!type) return;
    const pos = clientToCanvas(e.clientX, e.clientY);
    const def = getComponentDef(type);
    onDropComponent(
      type,
      snapToGrid(pos.x - (def?.width ?? 128) / 2),
      snapToGrid(pos.y - (def?.height ?? 64) / 2)
    );
  };

  const setZoom = (nextZoom: number) => {
    const clamped = Math.min(2, Math.max(0.4, Number(nextZoom.toFixed(2))));
    onUpdateGraph((prev) => ({ ...prev, viewport: { ...prev.viewport, zoom: clamped } }), false);
  };

  const fitToCanvas = () => {
    const el = containerRef.current;
    if (!el || graph.nodes.length === 0) {
      onUpdateGraph((prev) => ({ ...prev, viewport: { x: 0, y: 0, zoom: 1 } }), false);
      return;
    }
    const pad = 48;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const n of graph.nodes) {
      const geo = getNodeGeometry(n);
      minX = Math.min(minX, n.x);
      minY = Math.min(minY, n.y);
      maxX = Math.max(maxX, n.x + geo.width);
      maxY = Math.max(maxY, n.y + geo.height);
    }
    const contentW = Math.max(1, maxX - minX);
    const contentH = Math.max(1, maxY - minY);
    const viewW = el.clientWidth;
    const viewH = el.clientHeight;
    const rawZoom = Math.min((viewW - pad * 2) / contentW, (viewH - pad * 2) / contentH);
    const zoom = Math.min(2, Math.max(0.4, Number(rawZoom.toFixed(2))));
    const x = Math.round((viewW - contentW * zoom) / 2 - minX * zoom);
    const y = Math.round((viewH - contentH * zoom) / 2 - minY * zoom);
    onUpdateGraph((prev) => ({ ...prev, viewport: { x, y, zoom } }), false);
  };

  const handleDeleteSelected = () => {
    if (selectedNodeId) {
      onUpdateGraph(
        (prev) => ({
          ...prev,
          nodes: prev.nodes.filter((n) => n.id !== selectedNodeId),
          edges: prev.edges.filter((e) => e.sourceNodeId !== selectedNodeId && e.targetNodeId !== selectedNodeId),
        }),
        true
      );
      onSelectNode(null);
    } else if (selectedEdgeId) {
      onUpdateGraph(
        (prev) => ({
          ...prev,
          edges: prev.edges.filter((e) => e.id !== selectedEdgeId),
        }),
        true
      );
      onSelectEdge(null);
    }
  };

  // Precompute all strict obstacle-avoiding orthogonal edge polylines + exact T-junction dots
  const routedEdges = useMemo(
    () => routeSchematicEdges(graph.nodes, graph.edges, DOMAIN_COLORS),
    [graph.nodes, graph.edges]
  );

  // Detect exact grid-snapped branch junctions where a same-net wire splits off a shared trunk
  const junctions = useMemo(() => detectNetJunctions(routedEdges), [routedEdges]);

  // Minimap bounds
  const minimapBounds = useMemo(() => {
    if (graph.nodes.length === 0) return { minX: 0, minY: 0, width: 800, height: 600 };
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const n of graph.nodes) {
      const g = getNodeGeometry(n);
      minX = Math.min(minX, n.x);
      minY = Math.min(minY, n.y);
      maxX = Math.max(maxX, n.x + g.width);
      maxY = Math.max(maxY, n.y + g.height);
    }
    const pad = 48;
    return {
      minX: minX - pad,
      minY: minY - pad,
      width: Math.max(400, maxX - minX + pad * 2),
      height: Math.max(300, maxY - minY + pad * 2),
    };
  }, [graph.nodes]);

  const dotRadiusWorld = Math.max(0.75, 1.0 / Math.sqrt(viewport.zoom));

  return (
    <div
      ref={containerRef}
      className="relative flex-1 h-full overflow-hidden bg-[#fbfcfd] select-none"
      onMouseDown={handleCanvasMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onWheel={handleWheel}
      onDragOver={handleDragOver}
      onDrop={handleDrop}
    >
      {/* Minimal Floating Toolbar: Select | Wire | Probe */}
      <div className="absolute top-3 left-3 z-20 flex items-center gap-2">
        <div className="flex items-center border border-[#d0d7de] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.06)]">
          <button
            type="button"
            onClick={() => onChangeTool('select')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-medium border-r border-[#d0d7de] cursor-pointer whitespace-nowrap ${
              tool === 'select' ? 'bg-[#fdecec] text-[#CC0000]' : 'text-[#000000] hover:bg-[#f3f5f7]'
            }`}
          >
            <MousePointer2 className="w-3.5 h-3.5" />
            Select
          </button>
          <button
            type="button"
            onClick={() => onChangeTool('wire')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-medium border-r border-[#d0d7de] cursor-pointer whitespace-nowrap ${
              tool === 'wire' ? 'bg-[#fdecec] text-[#CC0000]' : 'text-[#000000] hover:bg-[#f3f5f7]'
            }`}
          >
            <GitBranch className="w-3.5 h-3.5" />
            Wire
          </button>
          <button
            type="button"
            onClick={() => onChangeTool('probe')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-medium cursor-pointer whitespace-nowrap ${
              tool === 'probe' ? 'bg-[#fdecec] text-[#CC0000]' : 'text-[#000000] hover:bg-[#f3f5f7]'
            }`}
          >
            <Activity className="w-3.5 h-3.5" />
            Probe
          </button>
        </div>

        {(onUndo || onRedo) && (
          <div className="flex items-center border border-[#d0d7de] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.06)]">
            <button
              type="button"
              onClick={onUndo}
              disabled={!canUndo}
              title="Undo (Ctrl+Z)"
              aria-label="Undo"
              className="inline-flex items-center justify-center px-2 py-1.5 border-r border-[#d0d7de] text-[#000000] hover:bg-[#f3f5f7] cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed disabled:hover:bg-white"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onRedo}
              disabled={!canRedo}
              title="Redo (Ctrl+Y)"
              aria-label="Redo"
              className="inline-flex items-center justify-center px-2 py-1.5 text-[#000000] hover:bg-[#f3f5f7] cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed disabled:hover:bg-white"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Delete selected affordance when a node or wire is active */}
      {(selectedNodeId || selectedEdgeId) && (
        <button
          type="button"
          onClick={handleDeleteSelected}
          title="Delete selected (Del)"
          className="absolute top-3 right-3 z-20 inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium border border-[#d0d7de] bg-white text-[#cf222e] hover:bg-[#ffebe9] cursor-pointer"
        >
          <Trash2 className="w-3.5 h-3.5" />
          Remove
        </button>
      )}

      {/* DRC Wire Rejection Banner */}
      {wireToast && (
        <div className="absolute top-14 left-3 right-3 max-w-xl z-20 border border-[#cf222e] bg-[#ffebe9] text-[#cf222e] px-3 py-1.5 text-[11.5px] font-medium shadow-[0_2px_6px_rgba(0,0,0,0.08)]">
          [DRC Blocked] {wireToast}
        </div>
      )}

      {/* Main SVG Schematic Scene with exact world-space 16px dot-grid (zero clipping, zero drift) */}
      <svg className="w-full h-full block" onMouseDown={handleCanvasMouseDown}>
        <defs>
          <pattern
            id="mlc-dot-grid"
            width={GRID_SIZE}
            height={GRID_SIZE}
            x={-GRID_SIZE / 2}
            y={-GRID_SIZE / 2}
            patternUnits="userSpaceOnUse"
            patternTransform={`translate(${viewport.x} ${viewport.y}) scale(${viewport.zoom})`}
          >
            <circle
              cx={GRID_SIZE / 2}
              cy={GRID_SIZE / 2}
              r={dotRadiusWorld}
              fill="#aeb9c6"
              shapeRendering="geometricPrecision"
            />
          </pattern>
        </defs>

        {/* Grid background layer shares the exact same transform matrix as nodes, ports, and wires */}
        <rect x="0" y="0" width="100%" height="100%" fill="url(#mlc-dot-grid)" pointerEvents="none" />

        <g transform={`translate(${viewport.x}, ${viewport.y}) scale(${viewport.zoom})`}>
          {/* Execution Region Frames Layer (behind wires and blocks, never blocks wire routing) */}
          {graph.nodes
            .filter((n) => n.type === 'exec_region')
            .map((region) => {
              const geom = getNodeGeometry(region);
              const kind = String(region.params.regionKind || 'main_loop');
              const isSel = selectedNodeId === region.id;
              const palette =
                kind === 'periodic'
                  ? {
                      border: isSel ? '#CC0000' : '#9a6700',
                      fill: 'rgba(255, 251, 235, 0.58)',
                      headerBg: isSel ? '#fdecec' : '#fff3c4',
                      headerText: isSel ? '#CC0000' : '#7a5200',
                      badge: `PERIODIC ${Math.max(1, Number(region.params.periodMs ?? 1000))} ms`,
                    }
                  : kind === 'init'
                    ? {
                        border: isSel ? '#CC0000' : '#1a7f37',
                        fill: 'rgba(240, 253, 244, 0.58)',
                        headerBg: isSel ? '#fdecec' : '#dafbe1',
                        headerText: isSel ? '#CC0000' : '#116329',
                        badge: 'INIT (ONCE)',
                      }
                    : kind === 'sub_loop'
                      ? (() => {
                          const mode = String(region.params.loopMode || 'count');
                          const desc =
                            mode === 'while'
                              ? `WHILE (${String(region.params.loopCond || 'true').slice(0, 18)})`
                              : mode === 'do_while'
                                ? `DO-WHILE (${String(region.params.loopCond || 'true').slice(0, 14)})`
                                : `FOR ${Math.max(1, Math.round(Number(region.params.loopCount ?? 10)))}x`;
                          return {
                            border: isSel ? '#CC0000' : '#6639ba',
                            fill: 'rgba(245, 240, 255, 0.58)',
                            headerBg: isSel ? '#fdecec' : '#ede9fe',
                            headerText: isSel ? '#CC0000' : '#4c1d95',
                            badge: `SUB-LOOP · ${desc}`,
                          };
                        })()
                      : kind === 'isr'
                        ? {
                            border: isSel ? '#CC0000' : '#cf222e',
                            fill: 'rgba(255, 245, 245, 0.55)',
                            headerBg: isSel ? '#fdecec' : '#ffebe9',
                            headerText: isSel ? '#CC0000' : '#a40e26',
                            badge: 'ISR CONTEXT',
                          }
                        : {
                            border: isSel ? '#CC0000' : '#0969da',
                            fill: 'rgba(240, 247, 255, 0.52)',
                            headerBg: isSel ? '#fdecec' : '#ddf4ff',
                            headerText: isSel ? '#CC0000' : '#0550ae',
                            badge: 'WHILE (1)',
                          };
              const regionDbg = debugSnapshot?.connected ? debugSnapshot.regionStates[region.id] : undefined;
              const headerText = `${palette.badge} · ${region.label}${regionDbg?.badgeText ? ` [${regionDbg.badgeText}]` : ''}`;
              const headerW = Math.min(geom.width, Math.max(132, headerText.length * 6.8 + 20));
              const regionActive = Boolean(regionDbg?.active);
              return (
                <g key={region.id} transform={`translate(${snapToGrid(region.x)}, ${snapToGrid(region.y)})`}>
                  {/* Translucent frame body (pointerEvents=none so inner blocks & wires stay directly clickable) */}
                  <rect
                    x={0}
                    y={0}
                    width={geom.width}
                    height={geom.height}
                    fill={palette.fill}
                    stroke={regionActive ? '#1a7f37' : palette.border}
                    strokeWidth={isSel || regionActive ? 2.2 : 1.5}
                    strokeDasharray={regionActive ? undefined : '6 4'}
                    pointerEvents="none"
                  />
                  {/* Clickable dashed outline ring */}
                  <rect
                    x={0}
                    y={0}
                    width={geom.width}
                    height={geom.height}
                    fill="none"
                    stroke="transparent"
                    strokeWidth={8}
                    className={tool === 'select' ? 'cursor-move' : 'cursor-pointer'}
                    onMouseDown={(e) => handleRegionMouseDown(e, region)}
                  />
                  {/* Draggable header tab */}
                  <g
                    className={tool === 'select' ? 'cursor-move' : 'cursor-pointer'}
                    onMouseDown={(e) => handleRegionMouseDown(e, region)}
                  >
                    <rect
                      x={0}
                      y={0}
                      width={headerW}
                      height={22}
                      fill={palette.headerBg}
                      stroke={palette.border}
                      strokeWidth={isSel ? 2 : 1.25}
                    />
                    <text
                      x={8}
                      y={14.5}
                      fontSize={10}
                      fontWeight={700}
                      fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                      fill={palette.headerText}
                    >
                      {headerText}
                    </text>
                  </g>
                  {/* Bottom-right resize handle */}
                  {tool === 'select' && (
                    <g
                      className="cursor-nwse-resize"
                      onMouseDown={(e) => handleRegionResizeMouseDown(e, region)}
                    >
                      <rect
                        x={geom.width - 12}
                        y={geom.height - 12}
                        width={12}
                        height={12}
                        fill={palette.headerBg}
                        stroke={palette.border}
                        strokeWidth={1.25}
                      />
                      <line
                        x1={geom.width - 8}
                        y1={geom.height - 3}
                        x2={geom.width - 3}
                        y2={geom.height - 8}
                        stroke={palette.headerText}
                        strokeWidth={1}
                      />
                    </g>
                  )}
                </g>
              );
            })}

          {/* Orthogonal Wires Layer (STRICT 16px grid-snapped 90° miter joints, ZERO rounded corners) */}
          {routedEdges.map(({ edge, pts, color }) => {
            const isSel = selectedEdgeId === edge.id;
            const isErr = errorEdgeIds.has(edge.id);
            const isWarn = warningEdgeIds.has(edge.id);
            const edgeDbg = debugSnapshot?.connected ? debugSnapshot.edgeStates[edge.id] : undefined;
            const isFlowing = Boolean(edgeDbg?.active);
            const strokeColor = isErr ? '#cf222e' : isSel ? '#CC0000' : isFlowing ? '#1a7f37' : isWarn ? '#9a6700' : color;
            const midIdx = Math.floor(pts.length / 2);
            const midPt = pts.length >= 2
              ? {
                  x: (pts[Math.max(0, midIdx - 1)].x + pts[midIdx].x) / 2,
                  y: (pts[Math.max(0, midIdx - 1)].y + pts[midIdx].y) / 2,
                }
              : null;
            return (
              <g
                key={edge.id}
                onClick={(e) => {
                  e.stopPropagation();
                  if (tool === 'probe') {
                    onProbeInspect({
                      kind: 'edge',
                      label: `${edge.sourceNodeId}.${edge.sourcePortId} → ${edge.targetNodeId}.${edge.targetPortId}`,
                      info: `Signal Domain: ${edge.domain.toUpperCase()}${edgeDbg?.label ? ` · Live: ${edgeDbg.label}` : ''}${isErr ? ' · DRC ERROR' : isWarn ? ' · DRC WARNING' : ' · DRC OK'}`,
                    });
                    return;
                  }
                  onSelectEdge(edge.id);
                  onSelectNode(null);
                }}
                className="cursor-pointer"
              >
                <polyline
                  points={pointsToSvgString(pts)}
                  fill="none"
                  stroke="transparent"
                  strokeWidth={10}
                  strokeLinejoin="miter"
                  strokeLinecap="square"
                />
                <polyline
                  points={pointsToSvgString(pts)}
                  fill="none"
                  stroke={strokeColor}
                  strokeWidth={isErr || isSel ? 2.4 : isFlowing ? 2.1 : 1.6}
                  strokeDasharray={isWarn && !isErr && !isFlowing ? '5 3' : undefined}
                  strokeLinejoin="miter"
                  strokeLinecap="square"
                />
                {isFlowing && (
                  <polyline
                    points={pointsToSvgString(pts)}
                    fill="none"
                    stroke="#86efac"
                    strokeWidth={1.6}
                    strokeDasharray="6 10"
                    strokeLinejoin="miter"
                    strokeLinecap="square"
                    className="mlc-wire-flow"
                    pointerEvents="none"
                  />
                )}
                {edgeDbg?.label && midPt && (
                  <g pointerEvents="none">
                    <rect
                      x={midPt.x - Math.max(18, edgeDbg.label.length * 3 + 4)}
                      y={midPt.y - 8}
                      width={Math.max(36, edgeDbg.label.length * 6 + 8)}
                      height={14}
                      fill={isFlowing ? '#dafbe1' : '#f6f8fa'}
                      stroke={isFlowing ? '#1a7f37' : '#8c959f'}
                      strokeWidth={0.9}
                    />
                    <text
                      x={midPt.x}
                      y={midPt.y + 2.5}
                      textAnchor="middle"
                      fontSize={8.5}
                      fontWeight={700}
                      fontFamily="var(--font-mono)"
                      fill={isFlowing ? '#116329' : '#24292f'}
                    >
                      {edgeDbg.label}
                    </text>
                  </g>
                )}
              </g>
            );
          })}

          {/* Exact grid-snapped junction dots */}
          {junctions.map((j, idx) => (
            <rect
              key={`j-${idx}`}
              x={j.x - 2.5}
              y={j.y - 2.5}
              width={5}
              height={5}
              fill={j.color}
            />
          ))}

          {/* Active Wire Draft (snapped live to 16px grid dots, avoids blocks) */}
          {wireDraft && (
            <polyline
              points={pointsToSvgString(
                routeDraftWire(
                  graph.nodes,
                  wireDraft.startX,
                  wireDraft.startY,
                  wireDraft.currX,
                  wireDraft.currY,
                  wireDraft.sourceSide
                )
              )}
              fill="none"
              stroke={DOMAIN_COLORS[wireDraft.domain]}
              strokeWidth={1.6}
              strokeDasharray="4 3"
              strokeLinejoin="miter"
              strokeLinecap="square"
            />
          )}

          {/* Schematic Blocks Layer */}
          {graph.nodes
            .filter((node) => node.type !== 'exec_region')
            .map((node) => {
            const pinName = String(node.pin || node.params.pin || '').toUpperCase();
            let portCompatibility: Record<string, 'compatible' | 'incompatible' | 'source'> | undefined;
            if (wireDraft) {
              const srcNode = nodeMap.get(wireDraft.sourceNodeId);
              const srcGeom = srcNode ? getNodeGeometry(srcNode) : undefined;
              const srcPort = srcGeom?.ports.find((p) => p.id === wireDraft.sourcePortId);
              const dstGeom = getNodeGeometry(node);
              if (srcNode && srcPort) {
                portCompatibility = {};
                for (const p of dstGeom.ports) {
                  if (node.id === srcNode.id && p.id === srcPort.id) {
                    portCompatibility[p.id] = 'source';
                  } else {
                    const c = checkWireCompatibility(graph, srcNode, srcPort, node, p);
                    portCompatibility[p.id] = c.allowed ? 'compatible' : 'incompatible';
                  }
                }
              }
            }
            const callTargetLabel =
              node.type === 'call_region'
                ? (() => {
                    const tid = String(node.params.targetRegion || '').trim();
                    const tgt = tid ? nodeMap.get(tid) : undefined;
                    return tgt ? `→ ${tgt.label}()` : '(select target)';
                  })()
                : undefined;
            return (
              <SchematicBlockSvg
                key={node.id}
                node={node}
                selected={selectedNodeId === node.id}
                hasConflict={Boolean((pinName && conflictPins.has(pinName)) || errorNodeIds.has(node.id))}
                hasWarning={warningNodeIds.has(node.id)}
                wiringActive={Boolean(wireDraft) || tool === 'wire'}
                subtitleOverride={callTargetLabel}
                debugValue={debugSnapshot?.connected ? debugSnapshot.nodeValues[node.id] : undefined}
                debugStepNumber={debugBlockInfoById?.[node.id]?.stepNumber}
                debugShowStep={Boolean(debugShowSteps)}
                debugDetailed={Boolean(debugDetailedOverlays)}
                debugIsCurrentPc={Boolean(
                  debugSnapshot?.connected &&
                    debugSnapshot.pc !== null &&
                    debugSnapshot.nodeValues[node.id]?.breakpointAddress !== undefined &&
                    debugSnapshot.pc >= (debugSnapshot.nodeValues[node.id].breakpointAddress ?? 0) &&
                    debugSnapshot.pc < (debugSnapshot.nodeValues[node.id].breakpointAddress ?? 0) + 0x100
                )}
                hasBreakpoint={Boolean(debugBreakpoints?.has(node.id))}
                portCompatibility={portCompatibility}
                onMouseDown={handleNodeMouseDown}
                onPortMouseDown={handlePortMouseDown}
                onPortMouseUp={handlePortMouseUp}
              />
            );
          })}
        </g>
      </svg>

      {/* Bottom-left Zoom Controls + Compact Minimap */}
      <div className="absolute bottom-3 left-3 z-20 flex items-end gap-2">
        <div className="flex flex-col border border-[#d0d7de] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.06)]">
          <button
            type="button"
            onClick={() => setZoom(viewport.zoom + 0.1)}
            aria-label="Zoom in"
            title="Zoom in"
            className="h-7 w-7 flex items-center justify-center border-b border-[#d0d7de] hover:bg-[#f3f5f7] text-[#000000] cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={fitToCanvas}
            aria-label="Fit to canvas"
            title={`Fit to canvas (${Math.round(viewport.zoom * 100)}%)`}
            className="h-7 w-7 flex items-center justify-center border-b border-[#d0d7de] hover:bg-[#f3f5f7] text-[#000000] cursor-pointer"
          >
            <Maximize className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setZoom(viewport.zoom - 0.1)}
            aria-label="Zoom out"
            title="Zoom out"
            className="h-7 w-7 flex items-center justify-center hover:bg-[#f3f5f7] text-[#000000] cursor-pointer"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="hidden sm:block w-[124px] h-[84px] border border-[#d0d7de] bg-white p-1 shadow-[0_1px_2px_rgba(0,0,0,0.06)]">
          <svg
            viewBox={`${minimapBounds.minX} ${minimapBounds.minY} ${minimapBounds.width} ${minimapBounds.height}`}
            className="w-full h-full bg-[#f8fafc] border border-[#e8ecf0]"
          >
            {graph.nodes
              .slice()
              .sort((a, b) => (a.type === 'exec_region' ? -1 : b.type === 'exec_region' ? 1 : 0))
              .map((n) => {
                const geom = getNodeGeometry(n);
                if (n.type === 'exec_region') {
                  const kind = String(n.params.regionKind || 'main_loop');
                  const stroke =
                    kind === 'periodic'
                      ? '#9a6700'
                      : kind === 'init'
                        ? '#1a7f37'
                        : kind === 'sub_loop'
                          ? '#6639ba'
                          : kind === 'isr'
                            ? '#cf222e'
                            : '#0969da';
                  const fill =
                    kind === 'periodic'
                      ? 'rgba(255,251,235,0.6)'
                      : kind === 'init'
                        ? 'rgba(240,253,244,0.6)'
                        : kind === 'sub_loop'
                          ? 'rgba(245,240,255,0.6)'
                          : kind === 'isr'
                            ? 'rgba(255,245,245,0.6)'
                            : 'rgba(240,247,255,0.6)';
                  return (
                    <rect
                      key={n.id}
                      x={n.x}
                      y={n.y}
                      width={geom.width}
                      height={geom.height}
                      fill={fill}
                      stroke={stroke}
                      strokeWidth={6}
                      strokeDasharray="18 12"
                    />
                  );
                }
                const def = getComponentDef(n.type);
                const fill =
                  def?.theme === 'yellow'
                    ? '#f4d97d'
                    : def?.theme === 'blue'
                      ? '#b8d7f5'
                      : def?.theme === 'green'
                        ? '#b9e4c9'
                        : def?.theme === 'purple'
                          ? '#ded7f5'
                          : '#d0d7de';
                return (
                  <rect
                    key={n.id}
                    x={n.x}
                    y={n.y}
                    width={geom.width}
                    height={geom.height}
                    fill={fill}
                    stroke="#57606a"
                    strokeWidth={6}
                  />
                );
              })}
          </svg>
        </div>
      </div>

      {/* Empty canvas guidance */}
      {graph.nodes.length === 0 && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="border border-[#d0d7de] bg-white/95 px-5 py-4 text-center">
            <p className="text-[13px] font-semibold text-[#000000]">Empty Schematic Canvas</p>
            <p className="mt-1 text-[12px] text-[#57606a]">
              Click or drag components from the left catalog onto the dot grid to generate MSPM0 DriverLib C code.
            </p>
          </div>
        </div>
      )}
    </div>
  );
};
