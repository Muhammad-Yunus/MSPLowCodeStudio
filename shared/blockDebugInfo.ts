import { getComponentDef, getNodeExecutionRegion, getNodeGeometry } from './catalog.ts';
import { parseCustomCPorts, sanitizeCFuncName } from './cSyntaxCheck.ts';
import type {
  BlockConnectionInfo,
  BlockDebugInfo,
  BlockDebugVariable,
  BlockExecutionPhase,
  BlockExecutionStep,
  GeneratedFiles,
  NodeDebugDescriptor,
  SchematicGraph,
  SchematicNode,
} from './types.ts';

function sanitizeCIdent(name: string): string {
  const cleaned = name.replace(/[^a-zA-Z0-9_]/g, '_').replace(/^(\d)/, '_$1');
  return cleaned.length > 0 ? cleaned : 'BLOCK';
}

/**
 * Extracts C code lines relevant to a given node from generated source files
 * using deterministic identifier/comment matching (works generically for all blocks).
 */
function extractLinesMatching(source: string, patterns: RegExp[], maxLines = 18): string {
  if (!source) return '';
  const lines = source.split('\n');
  const hits: number[] = [];

  for (let i = 0; i < lines.length; i++) {
    if (patterns.some((re) => re.test(lines[i]))) {
      hits.push(i);
    }
  }
  if (hits.length === 0) return '';

  // Collect tight contiguous windows around each match
  const included = new Set<number>();
  for (const idx of hits) {
    const line = lines[idx];
    // If match starts a C function or block comment, include a few lines forward until closing brace
    if (/\{\s*$/.test(line) || /\/\*.*\*\/$/.test(line.trim())) {
      const start = Math.max(0, idx);
      let end = Math.min(lines.length - 1, idx + 8);
      if (/\{\s*$/.test(line)) {
        let depth = 0;
        for (let k = idx; k < Math.min(lines.length, idx + maxLines + 4); k++) {
          for (const ch of lines[k]) {
            if (ch === '{') depth++;
            else if (ch === '}') depth--;
          }
          end = k;
          if (depth <= 0 && k > idx) break;
        }
      }
      for (let k = start; k <= end; k++) included.add(k);
    } else {
      included.add(idx);
    }
    if (included.size >= maxLines) break;
  }

  const sorted = Array.from(included).sort((a, b) => a - b).slice(0, maxLines);
  const out: string[] = [];
  for (let i = 0; i < sorted.length; i++) {
    if (i > 0 && sorted[i] > sorted[i - 1] + 1) out.push('    /* ... */');
    out.push(lines[sorted[i]]);
  }
  return out.join('\n').trimEnd();
}

/**
 * Parses local C variable declarations from a custom_c function body so users
 * can see what internal variables exist inside any custom block.
 */
function parseLocalCVars(code: string): BlockDebugVariable[] {
  const vars: BlockDebugVariable[] = [];
  const seen = new Set<string>();
  const declRe =
    /\b(?:static\s+|const\s+|volatile\s+)*(uint8_t|uint16_t|uint32_t|uint64_t|int8_t|int16_t|int32_t|int64_t|float|double|bool|char|size_t|unsigned\s+int|int)\s*\*?\s+([a-zA-Z_]\w*)(?:\s*\[[^\]]*\])?\s*(?:=[^;,]+)?[;,]/g;
  const cleaned = code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
  let m: RegExpExecArray | null;
  while ((m = declRe.exec(cleaned)) !== null) {
    const dataType = m[1].trim();
    const name = m[2].trim();
    if (seen.has(name) || name === 'return') continue;
    // Skip function prototype parameter matches inside parentheses that end with `,` followed by another type
    seen.add(name);
    vars.push({
      key: `local_${name}`,
      name,
      kind: 'local',
      dataType,
      note: 'Local C variable',
    });
  }
  return vars;
}

function buildPhaseLabel(phase: BlockExecutionPhase, region?: SchematicNode): string {
  switch (phase) {
    case 'init':
      return region ? `Init (Once) · ${region.label}` : 'Init (Once)';
    case 'main_loop':
      return region ? `while (1) · ${region.label}` : 'while (1) Main Loop';
    case 'periodic': {
      const ms = Math.max(1, Number(region?.params.periodMs ?? 1000));
      return `Periodic ${ms} ms · ${region?.label || 'Region'}`;
    }
    case 'sub_loop':
      return region ? `Sub-Loop · ${region.label}` : 'Sub-Loop';
    case 'isr':
      return region ? `ISR Context · ${region.label}` : 'ISR Context';
    case 'boot_init':
      return 'Boot Init · SYSCFG_DL_init()';
    default:
      return 'Hardware / Passive Signal';
  }
}

function buildNodeCodeSnippet(
  node: SchematicNode,
  generatedFiles?: GeneratedFiles
): { initCode: string; runtimeCode: string; codeSourceFile: BlockDebugInfo['codeSourceFile'] } {
  const id = sanitizeCIdent(node.label);
  const idUpper = id.toUpperCase();
  const fnName = sanitizeCFuncName(node.label);
  const escapedId = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const escapedUpper = idUpper.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const escapedLabel = node.label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  const configC = generatedFiles?.configC || '';
  const mainC = generatedFiles?.mainC || '';

  if (node.type === 'custom_c') {
    const { inputs, outputs } = parseCustomCPorts(node.params);
    const body = String(node.params.code || '');
    const sigArgs = [
      ...inputs.map((i) => `${i.type} ${i.name}`),
      ...outputs.map((o) => `${o.type} *${o.name}`),
    ];
    const customFn = `static void ${fnName}_eval(${sigArgs.join(', ') || 'void'}) {\n${body
      .split('\n')
      .map((l) => `    ${l}`)
      .join('\n')}\n}`;
    const callSite = mainC
      ? extractLinesMatching(mainC, [new RegExp(`\\b${fnName}_eval\\s*\\(`)], 10)
      : '';
    return {
      initCode: '',
      runtimeCode: callSite ? `${customFn}\n\n/* Call site in main.c */\n${callSite}` : customFn,
      codeSourceFile: 'main.c',
    };
  }

  if (node.type === 'exec_region') {
    const kind = String(node.params.regionKind || 'main_loop');
    const code =
      kind === 'sub_loop'
        ? extractLinesMatching(
            mainC,
            [new RegExp(`static void ${escapedId}_run\\(void\\)`), new RegExp(`Region:\\s*${escapedLabel}\\b`)],
            22
          )
        : extractLinesMatching(mainC, [new RegExp(`Region:\\s*${escapedLabel}\\b`)], 16);
    return {
      initCode: '',
      runtimeCode: code || `/* Execution Region: ${node.label} (${kind}) */`,
      codeSourceFile: 'main.c',
    };
  }

  if (node.type === 'call_region') {
    const target = String(node.params.targetRegion || '').trim();
    const code = extractLinesMatching(
      mainC,
      [new RegExp(`Call Sub-Loop:\\s*${escapedLabel}\\b`), target ? new RegExp(`_run\\(\\);`) : /$^/],
      8
    );
    return {
      initCode: '',
      runtimeCode: code || `/* Calls target Sub-Loop region */`,
      codeSourceFile: 'main.c',
    };
  }

  const initPatterns = [
    new RegExp(`\\b${escapedUpper}_INST\\b`),
    new RegExp(`\\b${escapedUpper}_PORT\\b`),
    new RegExp(`\\b${escapedUpper}_PIN\\b`),
    new RegExp(`\\bcfg_${escapedId}\\b`),
    new RegExp(`\\b${escapedId}_init\\b`),
    new RegExp(`\\bSYSCFG_DL_${escapedId}_init\\b`),
    new RegExp(`\\bSYSCFG_DL_${escapedUpper}_init\\b`),
  ];

  const runtimePatterns = [
    new RegExp(`\\b${escapedId}_eval\\b`),
    new RegExp(`\\b${escapedId}_run\\b`),
    new RegExp(`\\b${escapedId}_apply\\b`),
    new RegExp(`\\b${escapedId}_update\\b`),
    new RegExp(`\\bg_${escapedId}\\b`),
    new RegExp(`\\bg_${escapedId}_due\\b`),
    new RegExp(`\\b${escapedUpper}_INST\\b`),
    new RegExp(`\\b${escapedUpper}_PORT\\b`),
    new RegExp(`\\b${escapedUpper}_PIN\\b`),
    new RegExp(`\\b${escapedLabel}\\b`),
  ];

  const initCode = extractLinesMatching(configC, initPatterns, 14);
  const runtimeCode = extractLinesMatching(mainC, runtimePatterns, 12);

  return {
    initCode,
    runtimeCode,
    codeSourceFile: runtimeCode ? 'main.c' : 'ti_msp_dl_config.c',
  };
}

function buildNodeVariables(
  node: SchematicNode,
  desc?: NodeDebugDescriptor
): BlockDebugVariable[] {
  const vars: BlockDebugVariable[] = [];
  const id = sanitizeCIdent(node.label);

  // 1. Custom C explicit interface ports + parsed local variables
  if (node.type === 'custom_c') {
    const { inputs, outputs } = parseCustomCPorts(node.params);
    const body = String(node.params.code || '');
    for (const inp of inputs) {
      vars.push({
        key: `in_${inp.name}`,
        name: inp.name,
        kind: 'input',
        dataType: inp.type,
        note: 'Function input arg',
      });
    }
    for (const out of outputs) {
      vars.push({
        key: `out_${out.name}`,
        name: `*${out.name}`,
        kind: 'output',
        dataType: `${out.type}*`,
        note: 'Function output pointer',
      });
    }
    vars.push(...parseLocalCVars(body));
  }

  // 2. Hardware MMIO registers / SRAM symbols / derived probes from debug target map
  if (desc) {
    for (const p of desc.probes) {
      vars.push({
        key: `probe_${p.key}`,
        name: p.symbol || (p.peripheral && p.registerName ? `${p.peripheral}->${p.registerName}` : p.label),
        kind: p.source === 'symbol' ? 'global' : p.source === 'mmio' ? 'register' : 'state',
        dataType: p.format === 'bool' ? 'bool (1-bit)' : p.format === 'float' ? 'float' : 'uint32_t',
        note: p.writable ? 'Writable via SWD' : p.label,
      });
    }
  }

  // 3. Key block-specific state/global hints not already listed
  if (node.type === 'filter_lp' || node.type === 'pid') {
    const sym = `g_${id}`;
    if (!vars.some((v) => v.name === sym)) {
      vars.push({
        key: `state_${sym}`,
        name: sym,
        kind: 'state',
        dataType: `${id}_state_t`,
        note: 'DSP/Control state struct in SRAM',
      });
    }
  }

  return vars;
}

function buildNodeConnections(
  node: SchematicNode,
  graph: SchematicGraph,
  nodeMap: Map<string, SchematicNode>
): BlockConnectionInfo[] {
  const conns: BlockConnectionInfo[] = [];
  const geom = getNodeGeometry(node);
  const portLabelById = new Map(geom.ports.map((p) => [p.id, p.label]));

  for (const edge of graph.edges) {
    if (edge.targetNodeId === node.id) {
      const peer = nodeMap.get(edge.sourceNodeId);
      const peerGeom = peer ? getNodeGeometry(peer) : undefined;
      const peerPort = peerGeom?.ports.find((p) => p.id === edge.sourcePortId)?.label || edge.sourcePortId;
      conns.push({
        edgeId: edge.id,
        direction: 'in',
        localPort: portLabelById.get(edge.targetPortId) || edge.targetPortId,
        peerNodeId: edge.sourceNodeId,
        peerLabel: peer?.label || edge.sourceNodeId,
        peerPort,
        domain: edge.domain,
      });
    } else if (edge.sourceNodeId === node.id) {
      const peer = nodeMap.get(edge.targetNodeId);
      const peerGeom = peer ? getNodeGeometry(peer) : undefined;
      const peerPort = peerGeom?.ports.find((p) => p.id === edge.targetPortId)?.label || edge.targetPortId;
      conns.push({
        edgeId: edge.id,
        direction: 'out',
        localPort: portLabelById.get(edge.sourcePortId) || edge.sourcePortId,
        peerNodeId: edge.targetNodeId,
        peerLabel: peer?.label || edge.targetNodeId,
        peerPort,
        domain: edge.domain,
      });
    }
  }
  return conns;
}

function summarizeStep(node: SchematicNode, phase: BlockExecutionPhase, nodeMap: Map<string, SchematicNode>): string {
  if (node.type === 'custom_c') {
    const { inputs, outputs } = parseCustomCPorts(node.params);
    return `${sanitizeCFuncName(node.label)}_eval(${inputs.length} in → ${outputs.length} out)`;
  }
  if (node.type === 'call_region') {
    const tid = String(node.params.targetRegion || '').trim();
    const target = tid ? nodeMap.get(tid) : undefined;
    return target ? `Calls ${target.label}_run()` : 'Calls target Sub-Loop';
  }
  if (node.type === 'logic_not') return 'Inverts digital input (y = !in)';
  if (node.type === 'logic_and') return 'Computes digital AND (y = a && b)';
  if (node.type === 'logic_or') return 'Computes digital OR (y = a || b)';
  if (node.type === 'compare') return `Compares signal ${String(node.params.operator || '>')} ${node.params.threshold ?? 2048}`;
  if (node.type === 'pin_digital_out') return `Drives GPIO ${String(node.pin || node.params.pin || 'PA0')}`;
  if (node.type === 'pin_digital_in') return `Samples GPIO ${String(node.pin || node.params.pin || 'PA0')}`;
  if (node.type === 'adc12') return `Reads ${String(node.params.instance || 'ADC0')} MEMRES0`;
  if (node.type === 'pwm_timer') return `Outputs PWM on ${String(node.params.instance || 'TIMA0')}`;
  if (node.type === 'uart') return `UART ${String(node.params.instance || 'UART0')} @ ${node.params.baudRate || 115200} bps`;
  if (node.type === 'i2c') return `I2C ${String(node.params.instance || 'I2C0')} @ ${node.params.busSpeedKhz || 400} kHz`;
  if (node.type === 'spi') return `SPI ${String(node.params.instance || 'SPI0')} @ ${node.params.bitRateMhz || 4} MHz`;
  if (node.type === 'filter_lp') return `Low-pass filter (${node.params.cutoffHz || 500} Hz)`;
  if (node.type === 'pid') return `PID loop (Kp=${node.params.kp ?? 1.2})`;
  if (node.type === 'ctrl_reg') return `Control register g_${sanitizeCIdent(node.label)}`;
  if (node.type === 'stat_reg') return `Status register g_${sanitizeCIdent(node.label)}`;
  if (phase === 'boot_init') return `Configured in SYSCFG_DL_init()`;
  const def = getComponentDef(node.type);
  return def?.name || node.type;
}

const BOOT_INIT_TYPES = new Set([
  'sysclock',
  'vref',
  'opa',
  'adc12',
  'dac12',
  'comp',
  'timer_g',
  'pwm_timer',
  'systick',
  'dma',
  'rtc',
  'uart',
  'i2c',
  'spi',
  'mcan',
  'pin_analog_in',
  'pin_digital_in',
  'pin_digital_out',
  'pin_pwm_out',
  'pin_uart',
  'pin_uart_rx',
  'pin_i2c',
  'pin_spi',
  'pin_mcan_tx',
  'pin_mcan_rx',
]);

const WIRE_EVAL_TYPES = new Set([
  'logic_not',
  'logic_and',
  'logic_or',
  'compare',
  'filter_lp',
  'pid',
  'mathacl',
  'stat_reg',
]);

/**
 * Builds complete, generic per-block debug intelligence AND the ordered step-by-step
 * execution flow for ANY schematic graph and ANY generated code bundle.
 */
export function buildBlockDebugAnalysis(
  graph: SchematicGraph,
  targetMap: NodeDebugDescriptor[],
  generatedFiles?: GeneratedFiles
): {
  byNodeId: Record<string, BlockDebugInfo>;
  executionSteps: BlockExecutionStep[];
} {
  const nodeMap = new Map(graph.nodes.map((n) => [n.id, n]));
  const descMap = new Map(targetMap.map((d) => [d.nodeId, d]));
  const byNodeId: Record<string, BlockDebugInfo> = {};

  // Build deterministic execution step list following the real generated main.c order
  const ordered: { node: SchematicNode; phase: BlockExecutionPhase; region?: SchematicNode }[] = [];
  const placedIds = new Set<string>();

  // 1. Boot peripheral init blocks
  for (const node of graph.nodes) {
    if (BOOT_INIT_TYPES.has(node.type)) {
      ordered.push({ node, phase: 'boot_init' });
      placedIds.add(node.id);
    }
  }

  // 2. Partition executable blocks (custom_c, call_region, delay, rtos_task) by execution region
  const execCandidates = graph.nodes.filter(
    (n) => n.type === 'custom_c' || n.type === 'call_region' || n.type === 'rtos_task'
  );
  const sortByCanvas = (a: SchematicNode, b: SchematicNode) => (a.y !== b.y ? a.y - b.y : a.x - b.x);

  const initItems: { node: SchematicNode; region?: SchematicNode }[] = [];
  const mainItems: { node: SchematicNode; region?: SchematicNode }[] = [];
  const periodicItems: { node: SchematicNode; region?: SchematicNode }[] = [];
  const subLoopItems: { node: SchematicNode; region?: SchematicNode }[] = [];
  const isrItems: { node: SchematicNode; region?: SchematicNode }[] = [];

  for (const node of execCandidates) {
    const region = getNodeExecutionRegion(graph, node) ?? undefined;
    const kind = String(region?.params.regionKind || 'main_loop');
    if (node.type === 'rtos_task') periodicItems.push({ node, region });
    else if (kind === 'init') initItems.push({ node, region });
    else if (kind === 'periodic') periodicItems.push({ node, region });
    else if (kind === 'sub_loop') subLoopItems.push({ node, region });
    else if (kind === 'isr') isrItems.push({ node, region });
    else mainItems.push({ node, region });
  }

  initItems.sort((a, b) => sortByCanvas(a.node, b.node));
  for (const it of initItems) {
    ordered.push({ node: it.node, phase: 'init', region: it.region });
    placedIds.add(it.node.id);
  }

  // 3. Combinational / wire-evaluated blocks inside while(1)
  const wireNodes = graph.nodes.filter((n) => WIRE_EVAL_TYPES.has(n.type)).sort(sortByCanvas);
  for (const node of wireNodes) {
    const region = getNodeExecutionRegion(graph, node) ?? undefined;
    ordered.push({ node, phase: 'main_loop', region });
    placedIds.add(node.id);
  }

  // 4. Main loop executable blocks
  mainItems.sort((a, b) => sortByCanvas(a.node, b.node));
  for (const it of mainItems) {
    ordered.push({ node: it.node, phase: 'main_loop', region: it.region });
    placedIds.add(it.node.id);
  }

  // 5. Periodic tasks / periodic regions
  periodicItems.sort((a, b) => sortByCanvas(a.node, b.node));
  for (const it of periodicItems) {
    ordered.push({ node: it.node, phase: 'periodic', region: it.region });
    placedIds.add(it.node.id);
  }

  // 6. Sub-loop callable region bodies
  subLoopItems.sort((a, b) => sortByCanvas(a.node, b.node));
  for (const it of subLoopItems) {
    ordered.push({ node: it.node, phase: 'sub_loop', region: it.region });
    placedIds.add(it.node.id);
  }

  // 7. ISR handlers / ISR region bodies
  for (const node of graph.nodes.filter((n) => n.type === 'isr_event')) {
    ordered.push({ node, phase: 'isr' });
    placedIds.add(node.id);
  }
  isrItems.sort((a, b) => sortByCanvas(a.node, b.node));
  for (const it of isrItems) {
    ordered.push({ node: it.node, phase: 'isr', region: it.region });
    placedIds.add(it.node.id);
  }

  // Build execution steps (skip pure boot_init clutter? No, keep numbered separately or sequential)
  const executionSteps: BlockExecutionStep[] = ordered.map((item, idx) => {
    const stepNumber = idx + 1;
    const code = buildNodeCodeSnippet(item.node, generatedFiles);
    const codePreview = (code.runtimeCode || code.initCode || '')
      .split('\n')
      .find((l) => l.trim() && !l.trim().startsWith('/*') && !l.trim().startsWith('*'))
      ?.trim() || '';
    return {
      stepNumber,
      nodeId: item.node.id,
      label: item.node.label,
      type: item.node.type,
      phase: item.phase,
      regionLabel: item.region?.label || (item.phase === 'boot_init' ? 'SYSCFG_DL_init' : item.phase === 'isr' ? 'NVIC / IRQ' : 'main()'),
      summary: summarizeStep(item.node, item.phase, nodeMap),
      codePreview,
    };
  });

  const stepByNodeId = new Map(executionSteps.map((s) => [s.nodeId, s]));
  const phaseByNodeId = new Map(ordered.map((o) => [o.node.id, o]));

  // Populate full BlockDebugInfo for EVERY node in the graph (including exec_region, vss_gnd, ctrl_reg, etc.)
  for (const node of graph.nodes) {
    const desc = descMap.get(node.id);
    const code = buildNodeCodeSnippet(node, generatedFiles);
    const assigned = phaseByNodeId.get(node.id);
    const region = assigned?.region ?? getNodeExecutionRegion(graph, node) ?? undefined;

    let phase: BlockExecutionPhase = assigned?.phase ?? 'hardware';
    if (!assigned && node.type === 'exec_region') {
      const k = String(node.params.regionKind || 'main_loop');
      phase =
        k === 'init'
          ? 'init'
          : k === 'periodic'
            ? 'periodic'
            : k === 'sub_loop'
              ? 'sub_loop'
              : k === 'isr'
                ? 'isr'
                : 'main_loop';
    }

    const step = stepByNodeId.get(node.id);
    byNodeId[node.id] = {
      nodeId: node.id,
      label: node.label,
      type: node.type,
      phase,
      phaseLabel: buildPhaseLabel(phase, region),
      regionId: region?.id,
      regionLabel: region?.label,
      stepNumber: step?.stepNumber,
      initCode: code.initCode,
      runtimeCode: code.runtimeCode,
      codeSourceFile: code.codeSourceFile,
      variables: buildNodeVariables(node, desc),
      connections: buildNodeConnections(node, graph, nodeMap),
    };
  }

  return { byNodeId, executionSteps };
}
