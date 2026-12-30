import React, { useMemo, useRef, useState } from 'react';
import { MousePointer2, GitBranch, Activity, Plus, Minus, Trash2 } from 'lucide-react';
import { DOMAIN_COLORS, getComponentDef, GRID_SIZE, snapToGrid } from '../../shared/catalog.ts';
import { checkWireCompatibility } from '../../shared/drc.ts';
import type {
  PortDef,
  SchematicEdge,
  SchematicGraph,
  SchematicNode,
  SchematicTool,
  SignalDomain,
} from '../../shared/types.ts';
import { SchematicBlockSvg, getPortAnchor } from './SchematicBlockSvg.tsx';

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
  onDropComponent: (type: string, x: number, y: number) => void;
  onWireRejected: (message: string) => void;
  onProbeInspect: (target: { kind: 'node' | 'edge'; label: string; info: string }) => void;
}

/**
 * STRICT GRID-SNAPPED 90-degree orthogonal polyline router.
 * Every vertex (start, end, bend, horizontal, and vertical segment) lands EXACTLY
 * on a GRID_SIZE (16px) dot — zero in-between lines and zero rounded corners.
 */
function buildOrthogonalPoints(
  rawX1: number,
  rawY1: number,
  rawX2: number,
  rawY2: number,
  sourceSide: PortDef['side'] = 'right',
  targetSide: PortDef['side'] = 'left'
): { x: number; y: number }[] {
  const x1 = snapToGrid(rawX1);
  const y1 = snapToGrid(rawY1);
  const x2 = snapToGrid(rawX2);
  const y2 = snapToGrid(rawY2);

  // Straight horizontal or vertical line directly on grid dots
  if (y1 === y2 && ((sourceSide === 'right' && targetSide === 'left' && x2 >= x1) || (sourceSide === 'left' && targetSide === 'right' && x2 <= x1))) {
    return [
      { x: x1, y: y1 },
      { x: x2, y: y1 },
    ];
  }

  // Top-mounted ground / vertical exit
  if (sourceSide === 'top') {
    const exitY = Math.min(y1 - GRID_SIZE, y2);
    const trunkX = targetSide === 'left' ? x2 - GRID_SIZE * 2 : x2 + GRID_SIZE * 2;
    if (exitY === y2) {
      return [
        { x: x1, y: y1 },
        { x: x1, y: y2 },
        { x: x2, y: y2 },
      ];
    }
    return [
      { x: x1, y: y1 },
      { x: x1, y: exitY },
      { x: trunkX, y: exitY },
      { x: trunkX, y: y2 },
      { x: x2, y: y2 },
    ];
  }

  // Standard forward left -> right route snapped to 16px mid column
  if (sourceSide === 'right' && targetSide === 'left' && x2 >= x1 + GRID_SIZE * 2) {
    const midX = snapToGrid((x1 + x2) / 2);
    return [
      { x: x1, y: y1 },
      { x: midX, y: y1 },
      { x: midX, y: y2 },
      { x: x2, y: y2 },
    ];
  }

  // Reverse / wrap-around route (e.g. Opamp out -> Filter in, Compare ISR -> ISR flag)
  const stub = GRID_SIZE * 2;
  const outX = snapToGrid(sourceSide === 'left' ? x1 - stub : x1 + stub);
  const inX = snapToGrid(targetSide === 'right' ? x2 + stub : x2 - stub);
  const midY = snapToGrid((y1 + y2) / 2);

  if (outX === inX) {
    return [
      { x: x1, y: y1 },
      { x: outX, y: y1 },
      { x: outX, y: y2 },
      { x: x2, y: y2 },
    ];
  }

  return [
    { x: x1, y: y1 },
    { x: outX, y: y1 },
    { x: outX, y: midY },
    { x: inX, y: midY },
    { x: inX, y: y2 },
    { x: x2, y: y2 },
  ];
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
  onDropComponent,
  onWireRejected,
  onProbeInspect,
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
      onUpdateGraph(
        (prev) => ({
          ...prev,
          nodes: prev.nodes.map((n) => (n.id === dragState.nodeId ? { ...n, x: nx, y: ny } : n)),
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
      setDragState(null);
      if (wasNodeDrag) {
        onUpdateGraph(
          (prev) => ({
            ...prev,
            edges: prev.edges.map((edge) => ({ ...edge, waypoints: undefined })),
          }),
          true
        );
      }
    }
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
    const srcDef = srcNode ? getComponentDef(srcNode.type) : undefined;
    const srcPort = srcDef?.ports.find((p) => p.id === wireDraft.sourcePortId);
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

  // Precompute all snapped orthogonal edge polylines + exact branch junction points
  const routedEdges = useMemo(() => {
    return graph.edges
      .map((edge) => {
        const srcNode = nodeMap.get(edge.sourceNodeId);
        const dstNode = nodeMap.get(edge.targetNodeId);
        if (!srcNode || !dstNode) return null;
        const srcDef = getComponentDef(srcNode.type);
        const dstDef = getComponentDef(dstNode.type);
        const srcPort = srcDef?.ports.find((p) => p.id === edge.sourcePortId);
        const dstPort = dstDef?.ports.find((p) => p.id === edge.targetPortId);
        if (!srcPort || !dstPort) return null;

        const p1 = getPortAnchor(srcNode, srcPort);
        const p2 = getPortAnchor(dstNode, dstPort);
        const pts = buildOrthogonalPoints(p1.x, p1.y, p2.x, p2.y, srcPort.side, dstPort.side);
        return { edge, pts, color: DOMAIN_COLORS[edge.domain] || '#1a7f37' };
      })
      .filter((item): item is { edge: SchematicEdge; pts: { x: number; y: number }[]; color: string } => Boolean(item));
  }, [graph.edges, nodeMap]);

  // Detect exact grid-snapped branch junctions where 2+ routed wires share a bend or stem vertex
  const junctions = useMemo(() => {
    const map = new Map<string, { x: number; y: number; color: string; count: number }>();
    for (const { pts, color } of routedEdges) {
      // Check interior vertices (bends / trunk splits)
      for (let i = 1; i < pts.length - 1; i++) {
        const key = `${pts[i].x},${pts[i].y}`;
        const prev = map.get(key);
        if (prev) prev.count += 1;
        else map.set(key, { x: pts[i].x, y: pts[i].y, color, count: 1 });
      }
    }
    return Array.from(map.values()).filter((j) => j.count >= 2);
  }, [routedEdges]);

  // Minimap bounds
  const minimapBounds = useMemo(() => {
    if (graph.nodes.length === 0) return { minX: 0, minY: 0, width: 800, height: 600 };
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const n of graph.nodes) {
      const def = getComponentDef(n.type);
      minX = Math.min(minX, n.x);
      minY = Math.min(minY, n.y);
      maxX = Math.max(maxX, n.x + (def?.width ?? 144));
      maxY = Math.max(maxY, n.y + (def?.height ?? 96));
    }
    const pad = 48;
    return {
      minX: minX - pad,
      minY: minY - pad,
      width: Math.max(400, maxX - minX + pad * 2),
      height: Math.max(300, maxY - minY + pad * 2),
    };
  }, [graph.nodes]);

  const gridStepScreen = GRID_SIZE * viewport.zoom;
  const gridOffsetX = ((viewport.x % gridStepScreen) + gridStepScreen) % gridStepScreen;
  const gridOffsetY = ((viewport.y % gridStepScreen) + gridStepScreen) % gridStepScreen;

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
      <div className="absolute top-3 left-3 z-20 flex items-center border border-[#d0d7de] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.06)]">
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

      {/* Main SVG Schematic Scene with 1:1 Synchronized Dot-Grid Pattern */}
      <svg className="w-full h-full block" onMouseDown={handleCanvasMouseDown}>
        <defs>
          <pattern
            id="mlc-dot-grid"
            width={gridStepScreen}
            height={gridStepScreen}
            x={gridOffsetX}
            y={gridOffsetY}
            patternUnits="userSpaceOnUse"
          >
            <circle cx={0} cy={0} r={Math.max(0.8, 0.95 * viewport.zoom)} fill="#aeb9c6" />
          </pattern>
        </defs>

        {/* Grid background layer guaranteed synced with scene coordinates (0,0) */}
        <rect x="0" y="0" width="100%" height="100%" fill="url(#mlc-dot-grid)" pointerEvents="none" />

        <g transform={`translate(${viewport.x}, ${viewport.y}) scale(${viewport.zoom})`}>
          {/* Orthogonal Wires Layer (STRICT 16px grid-snapped 90° miter joints, ZERO rounded corners) */}
          {routedEdges.map(({ edge, pts, color }) => {
            const isSel = selectedEdgeId === edge.id;
            const isErr = errorEdgeIds.has(edge.id);
            const isWarn = warningEdgeIds.has(edge.id);
            const strokeColor = isErr ? '#cf222e' : isSel ? '#CC0000' : isWarn ? '#9a6700' : color;
            return (
              <g
                key={edge.id}
                onClick={(e) => {
                  e.stopPropagation();
                  if (tool === 'probe') {
                    onProbeInspect({
                      kind: 'edge',
                      label: `${edge.sourceNodeId}.${edge.sourcePortId} → ${edge.targetNodeId}.${edge.targetPortId}`,
                      info: `Signal Domain: ${edge.domain.toUpperCase()}${isErr ? ' · DRC ERROR' : isWarn ? ' · DRC WARNING' : ' · DRC OK'}`,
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
                  strokeWidth={isErr || isSel ? 2.4 : 1.6}
                  strokeDasharray={isWarn && !isErr ? '5 3' : undefined}
                  strokeLinejoin="miter"
                  strokeLinecap="square"
                />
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

          {/* Active Wire Draft (snapped live to 16px grid dots) */}
          {wireDraft && (
            <polyline
              points={pointsToSvgString(
                buildOrthogonalPoints(
                  wireDraft.startX,
                  wireDraft.startY,
                  wireDraft.currX,
                  wireDraft.currY,
                  wireDraft.sourceSide,
                  'left'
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
          {graph.nodes.map((node) => {
            const pinName = String(node.pin || node.params.pin || '').toUpperCase();
            let portCompatibility: Record<string, 'compatible' | 'incompatible' | 'source'> | undefined;
            if (wireDraft) {
              const srcNode = nodeMap.get(wireDraft.sourceNodeId);
              const srcDef = srcNode ? getComponentDef(srcNode.type) : undefined;
              const srcPort = srcDef?.ports.find((p) => p.id === wireDraft.sourcePortId);
              const dstDef = getComponentDef(node.type);
              if (srcNode && srcPort && dstDef) {
                portCompatibility = {};
                for (const p of dstDef.ports) {
                  if (node.id === srcNode.id && p.id === srcPort.id) {
                    portCompatibility[p.id] = 'source';
                  } else {
                    const c = checkWireCompatibility(graph, srcNode, srcPort, node, p);
                    portCompatibility[p.id] = c.allowed ? 'compatible' : 'incompatible';
                  }
                }
              }
            }
            return (
              <SchematicBlockSvg
                key={node.id}
                node={node}
                selected={selectedNodeId === node.id}
                hasConflict={Boolean((pinName && conflictPins.has(pinName)) || errorNodeIds.has(node.id))}
                hasWarning={warningNodeIds.has(node.id)}
                wiringActive={Boolean(wireDraft) || tool === 'wire'}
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
            className="h-7 w-11 flex items-center justify-center border-b border-[#d0d7de] hover:bg-[#f3f5f7] text-[#000000] cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setZoom(1)}
            title="Reset zoom to 100%"
            className="h-7 w-11 flex items-center justify-center border-b border-[#d0d7de] hover:bg-[#f3f5f7] text-[11px] font-medium tabular-nums text-[#000000] cursor-pointer"
          >
            {Math.round(viewport.zoom * 100)}%
          </button>
          <button
            type="button"
            onClick={() => setZoom(viewport.zoom - 0.1)}
            aria-label="Zoom out"
            className="h-7 w-11 flex items-center justify-center hover:bg-[#f3f5f7] text-[#000000] cursor-pointer"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="hidden sm:block w-[124px] h-[84px] border border-[#d0d7de] bg-white p-1 shadow-[0_1px_2px_rgba(0,0,0,0.06)]">
          <svg
            viewBox={`${minimapBounds.minX} ${minimapBounds.minY} ${minimapBounds.width} ${minimapBounds.height}`}
            className="w-full h-full bg-[#f8fafc] border border-[#e8ecf0]"
          >
            {graph.nodes.map((n) => {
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
                  width={def?.width ?? 128}
                  height={def?.height ?? 64}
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
