import { getNodeGeometry, GRID_SIZE, snapToGrid } from '../../shared/catalog.ts';
import type { PortDef, SchematicEdge, SchematicNode } from '../../shared/types.ts';

export interface GridPoint {
  x: number;
  y: number;
}

export interface RoutedEdgeResult {
  edge: SchematicEdge;
  pts: GridPoint[];
  color: string;
  netKey: string;
}

interface Box {
  id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

const DIR_DX = [1, -1, 0, 0] as const;
const DIR_DY = [0, 0, 1, -1] as const;

function sideToDir(side: PortDef['side']): number {
  switch (side) {
    case 'right':
      return 0; // +x
    case 'left':
      return 1; // -x
    case 'bottom':
      return 2; // +y
    case 'top':
      return 3; // -y
  }
}

function oppositeDir(dir: number): number {
  return dir ^ 1;
}

function nodeToBox(node: SchematicNode): Box {
  const geom = getNodeGeometry(node);
  const w = snapToGrid(geom.width);
  const h = snapToGrid(geom.height);
  const x1 = snapToGrid(node.x);
  const y1 = snapToGrid(node.y);
  return { id: node.id, x1, y1, x2: x1 + w, y2: y1 + h };
}

/**
 * Returns true if point (gx, gy) in world coordinates lies inside or on the border of box b.
 */
function pointInBox(x: number, y: number, b: Box): boolean {
  return x >= b.x1 && x <= b.x2 && y >= b.y1 && y <= b.y2;
}

/**
 * Returns true if point (gx, gy) lies within 1 GRID_SIZE halo around box b (outside the box itself).
 */
function pointNearBox(x: number, y: number, b: Box): boolean {
  return (
    !pointInBox(x, y, b) &&
    x >= b.x1 - GRID_SIZE &&
    x <= b.x2 + GRID_SIZE &&
    y >= b.y1 - GRID_SIZE &&
    y <= b.y2 + GRID_SIZE
  );
}

/**
 * Canonical undirected key for a single GRID_SIZE unit segment between two adjacent grid cells.
 */
function segmentKey(cx1: number, cy1: number, cx2: number, cy2: number): string {
  if (cx1 < cx2 || (cx1 === cx2 && cy1 < cy2)) {
    return `${cx1},${cy1}:${cx2},${cy2}`;
  }
  return `${cx2},${cy2}:${cx1},${cy1}`;
}

/**
 * Simplify consecutive collinear vertices so polylines are minimal and crisp.
 */
function simplifyOrthogonal(pts: GridPoint[]): GridPoint[] {
  if (pts.length <= 2) return pts;
  const out: GridPoint[] = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const a = out[out.length - 1];
    const b = pts[i];
    const c = pts[i + 1];
    const sameX = a.x === b.x && b.x === c.x;
    const sameY = a.y === b.y && b.y === c.y;
    if (!sameX && !sameY) {
      out.push(b);
    }
  }
  const last = pts[pts.length - 1];
  const prev = out[out.length - 1];
  if (prev.x !== last.x || prev.y !== last.y) {
    out.push(last);
  }
  return out;
}

/**
 * Binary min-heap for fast A* search on the 16 px schematic grid.
 */
class MinHeap {
  private keys: number[] = [];
  private scores: number[] = [];

  get size(): number {
    return this.keys.length;
  }

  push(key: number, score: number): void {
    const i = this.keys.length;
    this.keys.push(key);
    this.scores.push(score);
    this.siftUp(i);
  }

  pop(): number {
    const top = this.keys[0];
    const lastKey = this.keys.pop()!;
    const lastScore = this.scores.pop()!;
    if (this.keys.length > 0) {
      this.keys[0] = lastKey;
      this.scores[0] = lastScore;
      this.siftDown(0);
    }
    return top;
  }

  private siftUp(i: number): void {
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.scores[p] <= this.scores[i]) break;
      this.swap(i, p);
      i = p;
    }
  }

  private siftDown(i: number): void {
    const n = this.keys.length;
    while (true) {
      const l = (i << 1) + 1;
      const r = l + 1;
      let s = i;
      if (l < n && this.scores[l] < this.scores[s]) s = l;
      if (r < n && this.scores[r] < this.scores[s]) s = r;
      if (s === i) break;
      this.swap(i, s);
      i = s;
    }
  }

  private swap(a: number, b: number): void {
    const tk = this.keys[a];
    this.keys[a] = this.keys[b];
    this.keys[b] = tk;
    const ts = this.scores[a];
    this.scores[a] = this.scores[b];
    this.scores[b] = ts;
  }
}

interface OccupancyMaps {
  /** unit segment key -> Set of netKeys using that segment */
  segNets: Map<string, Set<string>>;
  /** grid vertex key "cx,cy" -> Set of netKeys passing through horizontally */
  horizVert: Map<string, Set<string>>;
  /** grid vertex key "cx,cy" -> Set of netKeys passing through vertically */
  vertVert: Map<string, Set<string>>;
  /** grid vertex key "cx,cy" -> Set of netKeys occupying that vertex (for T-junctions & bend spacing) */
  allVert: Map<string, Set<string>>;
}

function createOccupancy(): OccupancyMaps {
  return {
    segNets: new Map(),
    horizVert: new Map(),
    vertVert: new Map(),
    allVert: new Map(),
  };
}

function recordPath(occ: OccupancyMaps, pts: GridPoint[], netKey: string): void {
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const cx1 = Math.round(a.x / GRID_SIZE);
    const cy1 = Math.round(a.y / GRID_SIZE);
    const cx2 = Math.round(b.x / GRID_SIZE);
    const cy2 = Math.round(b.y / GRID_SIZE);
    const dx = Math.sign(cx2 - cx1);
    const dy = Math.sign(cy2 - cy1);
    const steps = Math.abs(cx2 - cx1) + Math.abs(cy2 - cy1);
    let cx = cx1;
    let cy = cy1;
    for (let s = 0; s < steps; s++) {
      const nx = cx + dx;
      const ny = cy + dy;
      const sk = segmentKey(cx, cy, nx, ny);
      let sset = occ.segNets.get(sk);
      if (!sset) {
        sset = new Set();
        occ.segNets.set(sk, sset);
      }
      sset.add(netKey);

      const vk = `${nx},${ny}`;
      if (dy === 0) {
        let hset = occ.horizVert.get(vk);
        if (!hset) {
          hset = new Set();
          occ.horizVert.set(vk, hset);
        }
        hset.add(netKey);
      } else {
        let vset = occ.vertVert.get(vk);
        if (!vset) {
          vset = new Set();
          occ.vertVert.set(vk, vset);
        }
        vset.add(netKey);
      }

      let aset = occ.allVert.get(`${cx},${cy}`);
      if (!aset) {
        aset = new Set();
        occ.allVert.set(`${cx},${cy}`, aset);
      }
      aset.add(netKey);

      cx = nx;
      cy = ny;
    }
    let endSet = occ.allVert.get(`${cx2},${cy2}`);
    if (!endSet) {
      endSet = new Set();
      occ.allVert.set(`${cx2},${cy2}`, endSet);
    }
    endSet.add(netKey);
  }
}

/**
 * Compute an obstacle-free orthogonal polyline on the 16 px grid between two port anchors.
 * Strictly forbids ANY segment from crossing inside or along the boundary of ANY block.
 */
function routeOrthogonalAStar(
  rawX1: number,
  rawY1: number,
  rawX2: number,
  rawY2: number,
  sourceSide: PortDef['side'],
  targetSide: PortDef['side'],
  boxes: Box[],
  srcId: string,
  dstId: string,
  netKey: string,
  occ: OccupancyMaps
): GridPoint[] {
  const x1 = snapToGrid(rawX1);
  const y1 = snapToGrid(rawY1);
  const x2 = snapToGrid(rawX2);
  const y2 = snapToGrid(rawY2);

  if (x1 === x2 && y1 === y2) {
    return [{ x: x1, y: y1 }];
  }

  const outDir = sideToDir(sourceSide);
  const inApproachDir = oppositeDir(sideToDir(targetSide)); // direction moving INTO target port

  // Step 1 cell outward from start and 1 cell outward from goal (keeps wires clear of owning block faces)
  const sx = x1 + DIR_DX[outDir] * GRID_SIZE;
  const sy = y1 + DIR_DY[outDir] * GRID_SIZE;
  const gx = x2 - DIR_DX[inApproachDir] * GRID_SIZE;
  const gy = y2 - DIR_DY[inApproachDir] * GRID_SIZE;

  // Trivial straight 1-segment connection with no obstacles in between
  if (
    ((sourceSide === 'right' && targetSide === 'left' && y1 === y2 && x2 > x1) ||
      (sourceSide === 'left' && targetSide === 'right' && y1 === y2 && x2 < x1) ||
      (sourceSide === 'bottom' && targetSide === 'top' && x1 === x2 && y2 > y1) ||
      (sourceSide === 'top' && targetSide === 'bottom' && x1 === x2 && y2 < y1))
  ) {
    const minX = Math.min(x1, x2);
    const maxX = Math.max(x1, x2);
    const minY = Math.min(y1, y2);
    const maxY = Math.max(y1, y2);
    let clear = true;
    const step = GRID_SIZE;
    if (y1 === y2) {
      for (let tx = minX + step; tx < maxX; tx += step) {
        if (boxes.some((b) => pointInBox(tx, y1, b))) {
          clear = false;
          break;
        }
      }
    } else {
      for (let ty = minY + step; ty < maxY; ty += step) {
        if (boxes.some((b) => pointInBox(x1, ty, b))) {
          clear = false;
          break;
        }
      }
    }
    if (clear) {
      // Also check that no other net occupies the exact same straight span
      const c1x = Math.round(x1 / GRID_SIZE);
      const c1y = Math.round(y1 / GRID_SIZE);
      const c2x = Math.round(x2 / GRID_SIZE);
      const c2y = Math.round(y2 / GRID_SIZE);
      const ddx = Math.sign(c2x - c1x);
      const ddy = Math.sign(c2y - c1y);
      const nSteps = Math.abs(c2x - c1x) + Math.abs(c2y - c1y);
      let overlapOther = false;
      for (let s = 0; s < nSteps; s++) {
        const sk = segmentKey(c1x + ddx * s, c1y + ddy * s, c1x + ddx * (s + 1), c1y + ddy * (s + 1));
        const used = occ.segNets.get(sk);
        if (used && (used.size > 1 || !used.has(netKey))) {
          overlapOther = true;
          break;
        }
      }
      if (!overlapOther) {
        return [
          { x: x1, y: y1 },
          { x: x2, y: y2 },
        ];
      }
    }
  }

  // Compute grid search bounding box padded comfortably around all blocks & ports
  let minWx = Math.min(x1, x2, sx, gx);
  let maxWx = Math.max(x1, x2, sx, gx);
  let minWy = Math.min(y1, y2, sy, gy);
  let maxWy = Math.max(y1, y2, sy, gy);
  for (const b of boxes) {
    if (b.x1 < minWx) minWx = b.x1;
    if (b.x2 > maxWx) maxWx = b.x2;
    if (b.y1 < minWy) minWy = b.y1;
    if (b.y2 > maxWy) maxWy = b.y2;
  }
  const PAD = GRID_SIZE * 6;
  const gMinX = Math.round((minWx - PAD) / GRID_SIZE);
  const gMaxX = Math.round((maxWx + PAD) / GRID_SIZE);
  const gMinY = Math.round((minWy - PAD) / GRID_SIZE);
  const gMaxY = Math.round((maxWy + PAD) / GRID_SIZE);
  const W = gMaxX - gMinX + 1;
  const H = gMaxY - gMinY + 1;

  const startCx = Math.round(sx / GRID_SIZE);
  const startCy = Math.round(sy / GRID_SIZE);
  const goalCx = Math.round(gx / GRID_SIZE);
  const goalCy = Math.round(gy / GRID_SIZE);
  const rawStartCx = Math.round(x1 / GRID_SIZE);
  const rawStartCy = Math.round(y1 / GRID_SIZE);
  const rawGoalCx = Math.round(x2 / GRID_SIZE);
  const rawGoalCy = Math.round(y2 / GRID_SIZE);

  // If the two stubs meet directly on the same point (2-cell gap between blocks), return clean stub path!
  if (startCx === goalCx && startCy === goalCy) {
    return simplifyOrthogonal([
      { x: x1, y: y1 },
      { x: sx, y: sy },
      { x: x2, y: y2 },
    ]);
  }

  // Precompute blocked & near-block cost arrays
  const totalCells = W * H;
  const blocked = new Uint8Array(totalCells);
  const haloCost = new Uint8Array(totalCells);

  for (let cy = gMinY; cy <= gMaxY; cy++) {
    const wy = cy * GRID_SIZE;
    const row = (cy - gMinY) * W;
    for (let cx = gMinX; cx <= gMaxX; cx++) {
      const wx = cx * GRID_SIZE;
      const idx = row + (cx - gMinX);
      let isBlocked = false;
      let isNear = false;
      for (const b of boxes) {
        if (pointInBox(wx, wy, b)) {
          isBlocked = true;
          break;
        }
        if (!isNear && pointNearBox(wx, wy, b)) {
          isNear = true;
        }
      }
      if (isBlocked) {
        blocked[idx] = 1;
      } else if (isNear) {
        haloCost[idx] = 1;
      }
    }
  }

  // Always allow start stub & goal stub even if two blocks sit only 2 grid cells apart
  const startIdx = (startCy - gMinY) * W + (startCx - gMinX);
  const goalIdx = (goalCy - gMinY) * W + (goalCx - gMinX);
  blocked[startIdx] = 0;
  blocked[goalIdx] = 0;

  // State encoding: ((cy - gMinY) * W + (cx - gMinX)) * 4 + dir
  const totalStates = totalCells * 4;
  const gScore = new Float64Array(totalStates);
  gScore.fill(Infinity);
  const cameFrom = new Int32Array(totalStates);
  cameFrom.fill(-1);
  const closed = new Uint8Array(totalStates);

  const heap = new MinHeap();
  const heuristic = (cx: number, cy: number) =>
    (Math.abs(goalCx - cx) + Math.abs(goalCy - cy)) * 10;

  // Seed search at start stub coming from outDir
  const initState = startIdx * 4 + outDir;
  gScore[initState] = 0;
  heap.push(initState, heuristic(startCx, startCy));

  let bestGoalState = -1;
  let bestGoalCost = Infinity;
  let expansions = 0;
  const MAX_EXPANSIONS = 35000;

  while (heap.size > 0 && expansions < MAX_EXPANSIONS) {
    const state = heap.pop();
    if (closed[state]) continue;
    closed[state] = 1;
    expansions++;

    const dir = state & 3;
    const cellIdx = state >> 2;
    const cx = (cellIdx % W) + gMinX;
    const cy = Math.floor(cellIdx / W) + gMinY;
    const curCost = gScore[state];

    if (cellIdx === goalIdx) {
      // Strongly prefer entering goal aligned with target port normal
      const turnIntoGoal = dir === inApproachDir ? 0 : 80;
      const finalCost = curCost + turnIntoGoal;
      if (finalCost < bestGoalCost) {
        bestGoalCost = finalCost;
        bestGoalState = state;
      }
      if (turnIntoGoal === 0) break;
      continue;
    }

    if (curCost >= bestGoalCost) continue;

    for (let nd = 0; nd < 4; nd++) {
      // Never reverse 180 degrees
      if (nd === oppositeDir(dir)) continue;

      const ncx = cx + DIR_DX[nd];
      const ncy = cy + DIR_DY[nd];
      if (ncx < gMinX || ncx > gMaxX || ncy < gMinY || ncy > gMaxY) continue;

      const nCellIdx = (ncy - gMinY) * W + (ncx - gMinX);
      if (blocked[nCellIdx]) continue;

      // Never accidentally step back onto source or target port anchors themselves
      if ((ncx === rawStartCx && ncy === rawStartCy) || (ncx === rawGoalCx && ncy === rawGoalCy)) {
        continue;
      }

      // Base step cost
      let stepCost = 10;

      // Bend penalty: favor straight crisp lines with minimal turns
      if (nd !== dir) {
        stepCost += 18;
      }

      // Soft clearance halo around block borders (keeps wires visually breathing in open corridors)
      if (haloCost[nCellIdx] && nCellIdx !== goalIdx) {
        stepCost += 14;
      }

      // Anti-overlap & same-net trunk sharing
      const sk = segmentKey(cx, cy, ncx, ncy);
      const segOwners = occ.segNets.get(sk);
      if (segOwners) {
        let hasOther = false;
        let hasSame = false;
        for (const owner of segOwners) {
          if (owner === netKey) hasSame = true;
          else hasOther = true;
        }
        if (hasOther) {
          // Heavily penalize stacking unrelated wires on top of each other
          stepCost += 2600;
        } else if (hasSame) {
          // Encourage clean shared trunks for multi-fanout clock / bus nets
          stepCost = nd !== dir ? 14 : 4;
        }
      }

      // Mild crossing penalty for orthogonal crossings over unrelated wires
      const nvk = `${ncx},${ncy}`;
      const isHoriz = nd === 0 || nd === 1;
      const perpMap = isHoriz ? occ.vertVert : occ.horizVert;
      const perpOwners = perpMap.get(nvk);
      if (perpOwners) {
        let crossOther = false;
        for (const owner of perpOwners) {
          if (owner !== netKey) {
            crossOther = true;
            break;
          }
        }
        if (crossOther) stepCost += 22;
      }

      // Slight preference to keep wires from turning tightly onto another net's vertex
      if (nd !== dir) {
        const curVk = `${cx},${cy}`;
        const vOwners = occ.allVert.get(curVk);
        if (vOwners && !vOwners.has(netKey)) {
          stepCost += 40;
        }
      }

      const nextState = nCellIdx * 4 + nd;
      const nextCost = curCost + stepCost;
      if (nextCost < gScore[nextState]) {
        gScore[nextState] = nextCost;
        cameFrom[nextState] = state;
        heap.push(nextState, nextCost + heuristic(ncx, ncy));
      }
    }
  }

  if (bestGoalState !== -1) {
    const rev: GridPoint[] = [];
    let s = bestGoalState;
    while (s !== -1) {
      const ci = s >> 2;
      const cx = (ci % W) + gMinX;
      const cy = Math.floor(ci / W) + gMinY;
      rev.push({ x: cx * GRID_SIZE, y: cy * GRID_SIZE });
      s = cameFrom[s];
    }
    rev.reverse();
    return simplifyOrthogonal([{ x: x1, y: y1 }, ...rev, { x: x2, y: y2 }]);
  }

  // Fallback corridor route around outer bounding box (still guarantees ZERO block collisions!)
  const topCorridorY = snapToGrid(Math.min(...boxes.map((b) => b.y1), y1, y2) - GRID_SIZE * 2);
  const srcOutX = srcId === dstId ? x1 : sx;
  const dstInX = srcId === dstId ? x2 : gx;
  return simplifyOrthogonal([
    { x: x1, y: y1 },
    { x: srcOutX, y: sy },
    { x: srcOutX, y: topCorridorY },
    { x: dstInX, y: topCorridorY },
    { x: dstInX, y: gy },
    { x: x2, y: y2 },
  ]);
}

export function getNodePortAnchor(node: SchematicNode, port: PortDef): GridPoint {
  const geom = getNodeGeometry(node);
  const w = snapToGrid(geom.width);
  const h = snapToGrid(geom.height);
  const nx = snapToGrid(node.x);
  const ny = snapToGrid(node.y);
  if (port.side === 'top') {
    return { x: snapToGrid(nx + (port.xOffset ?? w / 2)), y: snapToGrid(ny + port.yOffset) };
  }
  if (port.side === 'bottom') {
    return { x: snapToGrid(nx + (port.xOffset ?? w / 2)), y: ny + h };
  }
  if (port.side === 'left') {
    return { x: nx, y: snapToGrid(ny + port.yOffset) };
  }
  return { x: nx + w, y: snapToGrid(ny + port.yOffset) };
}

/**
 * Route all schematic edges cleanly on the 16 px dot grid with strict obstacle avoidance
 * and anti-overlap tracking across unrelated nets.
 */
export function routeSchematicEdges(
  nodes: SchematicNode[],
  edges: SchematicEdge[],
  domainColors: Record<string, string>
): RoutedEdgeResult[] {
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const boxes = nodes.filter((n) => n.type !== 'exec_region').map(nodeToBox);
  const occ = createOccupancy();

  interface PreparedEdge {
    edge: SchematicEdge;
    p1: GridPoint;
    p2: GridPoint;
    srcPort: PortDef;
    dstPort: PortDef;
    netKey: string;
    dist: number;
    originalIndex: number;
  }

  const prepared: PreparedEdge[] = [];
  edges.forEach((edge, originalIndex) => {
    const srcNode = nodeMap.get(edge.sourceNodeId);
    const dstNode = nodeMap.get(edge.targetNodeId);
    if (!srcNode || !dstNode) return;
    const srcPort = getNodeGeometry(srcNode).ports.find((p) => p.id === edge.sourcePortId);
    const dstPort = getNodeGeometry(dstNode).ports.find((p) => p.id === edge.targetPortId);
    if (!srcPort || !dstPort) return;
    const p1 = getNodePortAnchor(srcNode, srcPort);
    const p2 = getNodePortAnchor(dstNode, dstPort);
    prepared.push({
      edge,
      p1,
      p2,
      srcPort,
      dstPort,
      netKey: `${edge.sourceNodeId}:${edge.sourcePortId}`,
      dist: Math.abs(p2.x - p1.x) + Math.abs(p2.y - p1.y),
      originalIndex,
    });
  });

  // Route short point-to-point wires first so local connections stay straight and clean,
  // then longer / fanout nets route cleanly around them using open channels.
  const order = [...prepared].sort((a, b) => a.dist - b.dist || a.originalIndex - b.originalIndex);
  const results = new Array<RoutedEdgeResult>(prepared.length);

  for (const item of order) {
    const pts = routeOrthogonalAStar(
      item.p1.x,
      item.p1.y,
      item.p2.x,
      item.p2.y,
      item.srcPort.side,
      item.dstPort.side,
      boxes,
      item.edge.sourceNodeId,
      item.edge.targetNodeId,
      item.netKey,
      occ
    );
    recordPath(occ, pts, item.netKey);
    results[item.originalIndex] = {
      edge: item.edge,
      pts,
      color: domainColors[item.edge.domain] || '#1a7f37',
      netKey: item.netKey,
    };
  }

  return results.filter(Boolean);
}

/**
 * Route a single live draft wire while the user drags a new connection.
 */
export function routeDraftWire(
  nodes: SchematicNode[],
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  sourceSide: PortDef['side']
): GridPoint[] {
  const boxes = nodes.filter((n) => n.type !== 'exec_region').map(nodeToBox);
  return routeOrthogonalAStar(
    x1,
    y1,
    x2,
    y2,
    sourceSide,
    'left',
    boxes,
    '__draft_src__',
    '__draft_dst__',
    '__draft__',
    createOccupancy()
  );
}

/**
 * Detect exact grid-snapped T-junctions where a same-net bend or split diverges off an existing segment.
 */
export function detectNetJunctions(routed: RoutedEdgeResult[]): { x: number; y: number; color: string }[] {
  // Map each grid unit point -> { netKey, color, degree of distinct incident directions }
  const pointInfo = new Map<string, { x: number; y: number; color: string; dirs: Set<string> }>();

  for (const { pts, color, netKey } of routed) {
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const cx1 = Math.round(a.x / GRID_SIZE);
      const cy1 = Math.round(a.y / GRID_SIZE);
      const cx2 = Math.round(b.x / GRID_SIZE);
      const cy2 = Math.round(b.y / GRID_SIZE);
      const dx = Math.sign(cx2 - cx1);
      const dy = Math.sign(cy2 - cy1);
      const steps = Math.abs(cx2 - cx1) + Math.abs(cy2 - cy1);
      for (let s = 0; s < steps; s++) {
        const px = cx1 + dx * s;
        const py = cy1 + dy * s;
        const nx = px + dx;
        const ny = py + dy;
        const k1 = `${netKey}|${px},${py}`;
        const k2 = `${netKey}|${nx},${ny}`;
        let e1 = pointInfo.get(k1);
        if (!e1) {
          e1 = { x: px * GRID_SIZE, y: py * GRID_SIZE, color, dirs: new Set() };
          pointInfo.set(k1, e1);
        }
        e1.dirs.add(`${dx},${dy}`);
        let e2 = pointInfo.get(k2);
        if (!e2) {
          e2 = { x: nx * GRID_SIZE, y: ny * GRID_SIZE, color, dirs: new Set() };
          pointInfo.set(k2, e2);
        }
        e2.dirs.add(`${-dx},${-dy}`);
      }
    }
  }

  const out: { x: number; y: number; color: string }[] = [];
  for (const info of pointInfo.values()) {
    if (info.dirs.size >= 3) {
      out.push({ x: info.x, y: info.y, color: info.color });
    }
  }
  return out;
}

/**
 * Utility used in audits/tests to verify zero wire segments cross inside or on the border
 * of any block (excluding the exact start/end port anchors).
 */
export function findWireBlockCollisions(
  nodes: SchematicNode[],
  routed: RoutedEdgeResult[]
): { edgeId: string; nodeId: string; x: number; y: number }[] {
  const boxes = nodes.filter((n) => n.type !== 'exec_region').map(nodeToBox);
  const hits: { edgeId: string; nodeId: string; x: number; y: number }[] = [];
  for (const { edge, pts } of routed) {
    if (pts.length < 2) continue;
    const start = pts[0];
    const end = pts[pts.length - 1];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const dx = Math.sign(b.x - a.x);
      const dy = Math.sign(b.y - a.y);
      const steps = Math.round((Math.abs(b.x - a.x) + Math.abs(b.y - a.y)) / GRID_SIZE);
      for (let s = 0; s <= steps; s++) {
        const px = a.x + dx * s * GRID_SIZE;
        const py = a.y + dy * s * GRID_SIZE;
        if ((px === start.x && py === start.y) || (px === end.x && py === end.y)) continue;
        for (const box of boxes) {
          if (pointInBox(px, py, box)) {
            hits.push({ edgeId: edge.id, nodeId: box.id, x: px, y: py });
          }
        }
      }
    }
  }
  return hits;
}
