import { getComponentDef } from './catalog.ts';
import { getPinMuxInfo, resolvePinSignalMacro } from './pinmux.ts';
import type {
  PortDef,
  ProblemEntry,
  SchematicGraph,
  SchematicNode,
  SignalDomain,
} from './types.ts';

export interface WireCompatibilityResult {
  allowed: boolean;
  severity: 'ok' | 'warning' | 'error';
  code: string;
  message: string;
  canonicalDirection?: {
    sourceNodeId: string;
    sourcePortId: string;
    targetNodeId: string;
    targetPortId: string;
    domain: SignalDomain;
  };
}

export interface DrcReport {
  errors: ProblemEntry[];
  warnings: ProblemEntry[];
  problems: ProblemEntry[];
  errorEdgeIds: Set<string>;
  warningEdgeIds: Set<string>;
  errorNodeIds: Set<string>;
  warningNodeIds: Set<string>;
  conflictPins: Set<string>;
}

const SINGLE_INSTANCE_PREFIXES = new Set([
  'adc12',
  'opa',
  'dac12',
  'comp',
  'timer_g',
  'pwm_timer',
  'uart',
  'i2c',
  'spi',
  'mcan',
  'dma',
  'sysclock',
  'systick',
  'rtc',
]);

function isDomainCompatible(
  srcNode: SchematicNode,
  srcPort: PortDef,
  dstNode: SchematicNode,
  dstPort: PortDef
): { ok: boolean; warning?: string; reason?: string } {
  const s = srcPort.domain;
  const d = dstPort.domain;

  // Exact domain match is always valid
  if (s === d) return { ok: true };

  // Special real hardware rule: Vss/GND (power) can connect to analog negative reference inputs (v_in-, -)
  if (
    srcNode.type === 'vss_gnd' &&
    d === 'analog' &&
    (dstPort.id === 'v_in_neg' || dstPort.id === 'in_neg')
  ) {
    return { ok: true };
  }

  // Special real hardware rule: Timer terminal count / clock output can trigger ADC SOC or DMA DRQ (both are clock domain anyway)
  // Strict rejection for cross-domain electrical mismatches
  const msg = `Domain mismatch: cannot connect ${s.toUpperCase()} (${srcNode.label}.${srcPort.label}) to ${d.toUpperCase()} (${dstNode.label}.${dstPort.label}).`;
  return { ok: false, reason: msg };
}

/**
 * Validates whether two schematic ports can be electrically connected.
 * Automatically normalizes direction if the user drags from input -> output.
 */
export function checkWireCompatibility(
  graph: SchematicGraph,
  aNode: SchematicNode,
  aPort: PortDef,
  bNode: SchematicNode,
  bPort: PortDef,
  ignoreEdgeId?: string
): WireCompatibilityResult {
  if (aNode.id === bNode.id) {
    return {
      allowed: false,
      severity: 'error',
      code: 'DRC_SELF_LOOP',
      message: `Cannot wire ${aNode.label}.${aPort.label} back to the same block (${bNode.label}.${bPort.label}).`,
    };
  }

  if (aPort.direction === bPort.direction) {
    return {
      allowed: false,
      severity: 'error',
      code: 'DRC_DIR_MISMATCH',
      message:
        aPort.direction === 'out'
          ? `Output contention: cannot connect two OUTPUT ports (${aNode.label}.${aPort.label} ↔ ${bNode.label}.${bPort.label}).`
          : `Invalid wire: cannot connect two INPUT ports (${aNode.label}.${aPort.label} ↔ ${bNode.label}.${bPort.label}).`,
    };
  }

  // Canonicalize so source is ALWAYS 'out' and target is ALWAYS 'in'
  const srcNode = aPort.direction === 'out' ? aNode : bNode;
  const srcPort = aPort.direction === 'out' ? aPort : bPort;
  const dstNode = aPort.direction === 'in' ? aNode : bNode;
  const dstPort = aPort.direction === 'in' ? aPort : bPort;

  const duplicate = graph.edges.some(
    (e) =>
      e.id !== ignoreEdgeId &&
      e.sourceNodeId === srcNode.id &&
      e.sourcePortId === srcPort.id &&
      e.targetNodeId === dstNode.id &&
      e.targetPortId === dstPort.id
  );
  if (duplicate) {
    return {
      allowed: false,
      severity: 'warning',
      code: 'DRC_DUPLICATE_WIRE',
      message: `Connection ${srcNode.label}.${srcPort.label} → ${dstNode.label}.${dstPort.label} already exists.`,
    };
  }

  const dom = isDomainCompatible(srcNode, srcPort, dstNode, dstPort);
  if (!dom.ok) {
    return {
      allowed: false,
      severity: 'error',
      code: 'DRC_DOMAIN_MISMATCH',
      message: dom.reason || 'Incompatible signal domains.',
    };
  }

  // Single-driver rule: prevent two different sources driving the same input port
  const existingDrivers = graph.edges.filter(
    (e) => e.id !== ignoreEdgeId && e.targetNodeId === dstNode.id && e.targetPortId === dstPort.id
  );
  if (existingDrivers.length > 0) {
    return {
      allowed: false,
      severity: 'error',
      code: 'DRC_MULTI_DRIVER',
      message: `Multi-driver conflict on input ${dstNode.label}.${dstPort.label}: already driven by another wire.`,
    };
  }

  // Vref block can only feed VREF power ports
  if (srcNode.type === 'vref' && dstPort.domain === 'power' && dstPort.id !== 'vref') {
    return {
      allowed: false,
      severity: 'error',
      code: 'DRC_VREF_TARGET',
      message: `Vref output must connect to a peripheral 'vref' input pin, not ${dstNode.label}.${dstPort.label}.`,
    };
  }

  return {
    allowed: true,
    severity: dom.warning ? 'warning' : 'ok',
    code: 'DRC_OK',
    message: dom.warning || `Compatible (${srcPort.domain.toUpperCase()}): ${srcNode.label}.${srcPort.label} → ${dstNode.label}.${dstPort.label}`,
    canonicalDirection: {
      sourceNodeId: srcNode.id,
      sourcePortId: srcPort.id,
      targetNodeId: dstNode.id,
      targetPortId: dstPort.id,
      domain: srcPort.domain,
    },
  };
}

/**
 * Full deterministic Electrical, Pinmux, Instance, and Parameter DRC audit.
 * Output feeds Canvas visual highlighting, Bottom Problems tab, C code #error/#warning guards,
 * and pre-build backend checks.
 */
export function runSchematicDRC(graph: SchematicGraph): DrcReport {
  const errors: ProblemEntry[] = [];
  const warnings: ProblemEntry[] = [];
  const errorEdgeIds = new Set<string>();
  const warningEdgeIds = new Set<string>();
  const errorNodeIds = new Set<string>();
  const warningNodeIds = new Set<string>();
  const conflictPins = new Set<string>();

  const nodeMap = new Map(graph.nodes.map((n) => [n.id, n]));
  const hasSysTick = graph.nodes.some((n) => n.type === 'systick');
  const mainClock = graph.nodes.find((n) => n.type === 'sysclock');
  const mclkMhz = Number(mainClock?.params.mclkMhz ?? 80);
  const busClkMhz = mclkMhz > 32 && mainClock?.params.source !== 'SYSOSC' ? mclkMhz / 2 : Math.min(32, mclkMhz);

  const pushErr = (code: string, message: string, opts?: Partial<ProblemEntry>) => {
    const entry: ProblemEntry = {
      id: `drc-${code}-${errors.length + 1}`,
      severity: 'error',
      source: opts?.source || 'drc',
      code,
      message,
      ...opts,
    };
    errors.push(entry);
    if (opts?.edgeId) errorEdgeIds.add(opts.edgeId);
    if (opts?.nodeId) errorNodeIds.add(opts.nodeId);
    if (opts?.pin) conflictPins.add(opts.pin.toUpperCase());
  };

  const pushWarn = (code: string, message: string, opts?: Partial<ProblemEntry>) => {
    const entry: ProblemEntry = {
      id: `drc-${code}-${warnings.length + 1}`,
      severity: 'warning',
      source: opts?.source || 'drc',
      code,
      message,
      ...opts,
    };
    warnings.push(entry);
    if (opts?.edgeId) warningEdgeIds.add(opts.edgeId);
    if (opts?.nodeId) warningNodeIds.add(opts.nodeId);
  };

  // 1. Validate every edge (direction, domain, dangling endpoints, multi-driver)
  const driversByTarget = new Map<string, string[]>();
  for (const edge of graph.edges) {
    const srcNode = nodeMap.get(edge.sourceNodeId);
    const dstNode = nodeMap.get(edge.targetNodeId);
    if (!srcNode || !dstNode) {
      pushErr('DRC_DANGLING_WIRE', `Dangling wire ${edge.id}: endpoint block no longer exists.`, { edgeId: edge.id });
      continue;
    }
    const srcDef = getComponentDef(srcNode.type);
    const dstDef = getComponentDef(dstNode.type);
    const srcPort = srcDef?.ports.find((p) => p.id === edge.sourcePortId);
    const dstPort = dstDef?.ports.find((p) => p.id === edge.targetPortId);
    if (!srcPort || !dstPort) {
      pushErr(
        'DRC_MISSING_PORT',
        `Wire ${srcNode.label}.${edge.sourcePortId} → ${dstNode.label}.${edge.targetPortId} references an invalid port.`,
        { edgeId: edge.id, nodeId: srcNode.id }
      );
      continue;
    }

    const compat = checkWireCompatibility(graph, srcNode, srcPort, dstNode, dstPort, edge.id);
    if (!compat.allowed) {
      pushErr(compat.code, compat.message, { edgeId: edge.id, nodeId: dstNode.id });
    } else if (edge.sourceNodeId !== compat.canonicalDirection?.sourceNodeId) {
      pushErr('DRC_REVERSED_WIRE', `Reversed wire direction on ${srcNode.label}.${srcPort.label} → ${dstNode.label}.${dstPort.label}.`, {
        edgeId: edge.id,
      });
    }

    const targetKey = `${dstNode.id}:${dstPort.id}`;
    const list = driversByTarget.get(targetKey) ?? [];
    list.push(edge.id);
    driversByTarget.set(targetKey, list);
  }

  for (const [key, edgeIds] of driversByTarget.entries()) {
    if (edgeIds.length > 1) {
      const [nid, pid] = key.split(':');
      const node = nodeMap.get(nid);
      for (const eid of edgeIds) {
        pushErr('DRC_MULTI_DRIVER', `Multiple drivers connected to input ${node?.label || nid}.${pid}.`, {
          edgeId: eid,
          nodeId: nid,
        });
      }
    }
  }

  // 2. Validate physical pin assignments & datasheet IOMUX_PINCM compatibility
  const pinOwners = new Map<string, SchematicNode[]>();
  const instanceOwners = new Map<string, SchematicNode[]>();
  const cIdentOwners = new Map<string, SchematicNode[]>();

  for (const node of graph.nodes) {
    // Check duplicate C identifiers
    const ident = node.label.replace(/[^a-zA-Z0-9_]/g, '_').replace(/^(\d)/, '_$1').toUpperCase();
    const identList = cIdentOwners.get(ident) ?? [];
    identList.push(node);
    cIdentOwners.set(ident, identList);

    // Track hardware peripheral instance ownership
    if (SINGLE_INSTANCE_PREFIXES.has(node.type)) {
      const instKey =
        node.type === 'sysclock' || node.type === 'systick' || node.type === 'rtc'
          ? node.type.toUpperCase()
          : node.type === 'dma'
            ? String(node.params.channel || 'DMA_CH0').toUpperCase()
            : String(node.params.instance || '').toUpperCase();
      if (instKey) {
        const list = instanceOwners.get(instKey) ?? [];
        list.push(node);
        instanceOwners.set(instKey, list);
      }
    }

    // Physical Pin checks
    if (node.type.startsWith('pin_')) {
      const pin = String(node.pin || node.params.pin || '').trim().toUpperCase();
      const sig = String(node.signal || node.params.signal || '').trim().toUpperCase();
      if (!pin) {
        pushErr('DRC_MISSING_PIN', `Pin block ${node.label} has no physical MSPM0G3507 pin assigned.`, {
          nodeId: node.id,
          source: 'pin_planner',
        });
      } else {
        const owners = pinOwners.get(pin) ?? [];
        owners.push(node);
        pinOwners.set(pin, owners);

        const mux = getPinMuxInfo(pin);
        if (!mux) {
          pushErr('DRC_INVALID_PIN', `Pin '${pin}' on ${node.label} is not a valid exposed GPIO pad on WeAct Studio MSPM0G3507SRHB.`, {
            nodeId: node.id,
            pin,
            source: 'pin_planner',
          });
        } else if (sig) {
          const entry = resolvePinSignalMacro(pin, sig);
          if (!entry) {
            pushErr(
              'DRC_INVALID_PINMUX',
              `Pinmux error: ${pin} does NOT support signal '${sig}' on MSPM0G3507SRHB (${node.label}). Valid: ${mux.signals.map((s) => s.signal).join(', ')}.`,
              { nodeId: node.id, pin, source: 'pin_planner' }
            );
          } else {
            // Check pin block type matches selected signal kind
            if (node.type === 'pin_analog_in' && entry.kind !== 'analog') {
              pushErr('DRC_SIGNAL_TYPE', `${node.label} is Analog Input Pin, but '${sig}' is ${entry.kind.toUpperCase()}.`, {
                nodeId: node.id,
                pin,
                source: 'pin_planner',
              });
            } else if (node.type === 'pin_pwm_out' && entry.kind !== 'pwm') {
              pushErr('DRC_SIGNAL_TYPE', `${node.label} is PWM Output Pin, but '${sig}' is not a timer CCP output.`, {
                nodeId: node.id,
                pin,
                source: 'pin_planner',
              });
            } else if (node.type === 'pin_uart' && !entry.kind.startsWith('uart')) {
              pushErr('DRC_SIGNAL_TYPE', `${node.label} is UART Pin, but '${sig}' is not a UART function.`, {
                nodeId: node.id,
                pin,
                source: 'pin_planner',
              });
            } else if (node.type === 'pin_uart_rx' && entry.kind !== 'uart_rx') {
              pushErr('DRC_SIGNAL_TYPE', `${node.label} is UART RX Pin, but '${sig}' is not a UART RX function.`, {
                nodeId: node.id,
                pin,
                source: 'pin_planner',
              });
            } else if (node.type === 'pin_i2c' && entry.kind !== 'i2c') {
              pushErr('DRC_SIGNAL_TYPE', `${node.label} is I2C Pin, but '${sig}' is not an I2C function.`, {
                nodeId: node.id,
                pin,
                source: 'pin_planner',
              });
            } else if (node.type === 'pin_spi' && entry.kind !== 'spi') {
              pushErr('DRC_SIGNAL_TYPE', `${node.label} is SPI Pin, but '${sig}' is not an SPI function.`, {
                nodeId: node.id,
                pin,
                source: 'pin_planner',
              });
            } else if (node.type === 'pin_mcan_tx' && entry.kind !== 'mcan_tx') {
              pushErr('DRC_SIGNAL_TYPE', `${node.label} is CAN-FD TX Pin, but '${sig}' is not CANFD0_TX.`, {
                nodeId: node.id,
                pin,
                source: 'pin_planner',
              });
            } else if (node.type === 'pin_mcan_rx' && entry.kind !== 'mcan_rx') {
              pushErr('DRC_SIGNAL_TYPE', `${node.label} is CAN-FD RX Pin, but '${sig}' is not CANFD0_RX.`, {
                nodeId: node.id,
                pin,
                source: 'pin_planner',
              });
            }
          }
        }
        // Warn when overwriting SWD debug pins PA19 / PA20
        if ((pin === 'PA19' || pin === 'PA20') && sig !== 'SWDIO' && sig !== 'SWCLK') {
          pushWarn('DRC_SWD_PIN', `${node.label} uses ${pin}, which shares the WeAct SWD debug header. Reprogramming may require BSL recovery.`, {
            nodeId: node.id,
            pin,
            source: 'pin_planner',
          });
        }
      }
    }

    // 3. Hardware parameter sanity checks per component type
    if (node.type === 'opa') {
      if (node.params.mode === 'PGA' && String(node.params.gain) === '1') {
        pushWarn('DRC_OPA_GAIN1', `${node.label}: PGA mode with 1x gain uses Unity Buffer topology (NSEL=OUTPUT, MSEL=OPEN). Consider setting Topology to Unity Buffer.`, {
          nodeId: node.id,
        });
      }
    } else if (node.type === 'adc12') {
      const ch = Number(node.params.channel ?? 0);
      if (!Number.isInteger(ch) || ch < 0 || ch > 12) {
        pushErr('DRC_ADC_CHAN', `${node.label}: ADC channel ${ch} out of valid range (0–12).`, { nodeId: node.id });
      }
      if (node.params.vrefSource === 'VREF_INTERNAL' && !graph.nodes.some((n) => n.type === 'vref')) {
        pushWarn('DRC_ADC_VREF', `${node.label} selects Internal VREF, but no Vref block is placed on the schematic (default 1.4V VREF will not be initialized).`, {
          nodeId: node.id,
        });
      }
    } else if (node.type === 'pwm_timer') {
      const duty = Number(node.params.dutyPct ?? 50);
      const freq = Number(node.params.freqHz ?? 10000);
      if (duty < 0 || duty > 100) {
        pushErr('DRC_PWM_DUTY', `${node.label}: Duty cycle ${duty}% must be between 0% and 100%.`, { nodeId: node.id });
      }
      const periodCounts = (busClkMhz * 1_000_000) / Math.max(1, freq);
      if (periodCounts < 2) {
        pushErr('DRC_PWM_FREQ', `${node.label}: Carrier ${freq} Hz exceeds BUSCLK (${busClkMhz} MHz) timer limit.`, { nodeId: node.id });
      } else if (periodCounts > 65535) {
        pushWarn('DRC_PWM_PRESCALE', `${node.label}: ${freq} Hz requires prescaler division on 16-bit timer at ${busClkMhz} MHz BUSCLK.`, { nodeId: node.id });
      }
    } else if (node.type === 'timer_g') {
      const periodMs = Number(node.params.periodMs ?? 100);
      if (periodMs <= 0) {
        pushErr('DRC_TIMER_PERIOD', `${node.label}: Period must be > 0 ms.`, { nodeId: node.id });
      }
    } else if (node.type === 'spi') {
      const mhz = Number(node.params.bitRateMhz ?? 4);
      if (mhz > busClkMhz / 2) {
        pushWarn('DRC_SPI_SPEED', `${node.label}: SPI ${mhz} MHz exceeds max BUSCLK/2 (${(busClkMhz / 2).toFixed(1)} MHz).`, { nodeId: node.id });
      }
    } else if (node.type === 'rtos_task' && !hasSysTick) {
      pushWarn('DRC_TASK_NO_SYSTICK', `${node.label} requires a SysTick block on the schematic to drive g_systick_ms.`, {
        nodeId: node.id,
      });
    } else if (node.type === 'ctrl_reg') {
      const val = String(node.params.initValue ?? '0').trim();
      if (!/^(0x[0-9a-fA-F]+|\d+)$/.test(val)) {
        pushErr('DRC_INVALID_LITERAL', `${node.label}: Reset value '${val}' must be a valid decimal or hex literal (e.g. 0x00).`, { nodeId: node.id });
      }
    } else if (node.type === 'pin_pwm_out') {
      // Check connected PWM timer matches signal peripheral instance
      const incoming = graph.edges.filter((e) => e.targetNodeId === node.id);
      for (const edge of incoming) {
        const src = nodeMap.get(edge.sourceNodeId);
        if (src?.type === 'pwm_timer') {
          const pwmInst = String(src.params.instance || 'TIMA0').toUpperCase();
          const pinSig = String(node.signal || node.params.signal || '').toUpperCase();
          if (pinSig && !pinSig.startsWith(pwmInst)) {
            pushErr(
              'DRC_PWM_INSTANCE_MISMATCH',
              `Peripheral mismatch: ${src.label} uses ${pwmInst}, but ${node.label} is mapped to ${pinSig}.`,
              { edgeId: edge.id, nodeId: node.id, pin: String(node.pin || node.params.pin || '') }
            );
          }
        }
      }
    } else if (node.type === 'pin_uart') {
      const incoming = graph.edges.filter((e) => e.targetNodeId === node.id);
      for (const edge of incoming) {
        const src = nodeMap.get(edge.sourceNodeId);
        if (src?.type === 'uart') {
          const uartInst = String(src.params.instance || 'UART0').toUpperCase();
          const pinSig = String(node.signal || node.params.signal || '').toUpperCase();
          if (pinSig && !pinSig.startsWith(uartInst)) {
            pushErr(
              'DRC_UART_INSTANCE_MISMATCH',
              `Peripheral mismatch: ${src.label} uses ${uartInst}, but ${node.label} is mapped to ${pinSig}.`,
              { edgeId: edge.id, nodeId: node.id, pin: String(node.pin || node.params.pin || '') }
            );
          }
        }
      }
    } else if (node.type === 'pin_uart_rx') {
      const outgoing = graph.edges.filter((e) => e.sourceNodeId === node.id);
      for (const edge of outgoing) {
        const dst = nodeMap.get(edge.targetNodeId);
        if (dst?.type === 'uart') {
          const uartInst = String(dst.params.instance || 'UART0').toUpperCase();
          const pinSig = String(node.signal || node.params.signal || '').toUpperCase();
          if (pinSig && !pinSig.startsWith(uartInst)) {
            pushErr(
              'DRC_UART_INSTANCE_MISMATCH',
              `Peripheral mismatch: ${dst.label} uses ${uartInst}, but ${node.label} is mapped to ${pinSig}.`,
              { edgeId: edge.id, nodeId: node.id, pin: String(node.pin || node.params.pin || '') }
            );
          }
        }
      }
    } else if (node.type === 'pin_i2c') {
      const incoming = graph.edges.filter((e) => e.targetNodeId === node.id);
      for (const edge of incoming) {
        const src = nodeMap.get(edge.sourceNodeId);
        if (src?.type === 'i2c') {
          const inst = String(src.params.instance || 'I2C0').toUpperCase();
          const pinSig = String(node.signal || node.params.signal || '').toUpperCase();
          if (pinSig && !pinSig.startsWith(inst)) {
            pushErr(
              'DRC_I2C_INSTANCE_MISMATCH',
              `Peripheral mismatch: ${src.label} uses ${inst}, but ${node.label} is mapped to ${pinSig}.`,
              { edgeId: edge.id, nodeId: node.id, pin: String(node.pin || node.params.pin || '') }
            );
          }
        }
      }
    } else if (node.type === 'pin_spi') {
      const incoming = graph.edges.filter((e) => e.targetNodeId === node.id);
      for (const edge of incoming) {
        const src = nodeMap.get(edge.sourceNodeId);
        if (src?.type === 'spi') {
          const inst = String(src.params.instance || 'SPI0').toUpperCase();
          const pinSig = String(node.signal || node.params.signal || '').toUpperCase();
          if (pinSig && !pinSig.startsWith(inst)) {
            pushErr(
              'DRC_SPI_INSTANCE_MISMATCH',
              `Peripheral mismatch: ${src.label} uses ${inst}, but ${node.label} is mapped to ${pinSig}.`,
              { edgeId: edge.id, nodeId: node.id, pin: String(node.pin || node.params.pin || '') }
            );
          }
        }
      }
    }

    // 4. Floating required input checks
    const hasInput = (portId: string) =>
      graph.edges.some((e) => e.targetNodeId === node.id && e.targetPortId === portId);

    if (node.type === 'adc12' && !hasInput('v_in_pos')) {
      pushWarn('DRC_FLOATING_INPUT', `${node.label}.v_in+ is unconnected.`, { nodeId: node.id });
    }
    if (node.type === 'opa' && !hasInput('in_pos')) {
      pushWarn('DRC_FLOATING_INPUT', `${node.label}.+ is unconnected.`, { nodeId: node.id });
    }
    if (node.type === 'filter_lp' && !hasInput('in')) {
      pushWarn('DRC_FLOATING_INPUT', `${node.label}.in is unconnected.`, { nodeId: node.id });
    }
    if (node.type === 'compare' && !hasInput('in')) {
      pushWarn('DRC_FLOATING_INPUT', `${node.label}.in is unconnected.`, { nodeId: node.id });
    }
    if (node.type === 'pid' && (!hasInput('sp') || !hasInput('fb'))) {
      pushWarn('DRC_FLOATING_INPUT', `${node.label} has unconnected setpoint/feedback input.`, { nodeId: node.id });
    }
    if (
      (node.type === 'pin_digital_out' || node.type === 'pin_pwm_out') &&
      !hasInput('in')
    ) {
      pushWarn('DRC_FLOATING_PIN', `Output pin ${node.label} has no driving block connected.`, {
        nodeId: node.id,
        pin: String(node.pin || node.params.pin || ''),
      });
    }
  }

  // Duplicate physical pin errors
  for (const [pin, nodes] of pinOwners.entries()) {
    if (nodes.length > 1) {
      for (const n of nodes) {
        errorNodeIds.add(n.id);
      }
      pushErr(
        'DRC_PIN_CONFLICT',
        `Pin conflict on ${pin}: assigned to ${nodes.map((n) => `${n.label} (${n.signal || n.params.signal || 'GPIO'})`).join(' and ')}.`,
        { pin, source: 'pin_planner', nodeId: nodes[0].id }
      );
    }
  }

  // Duplicate peripheral instance errors
  for (const [inst, nodes] of instanceOwners.entries()) {
    if (nodes.length > 1) {
      for (const n of nodes) errorNodeIds.add(n.id);
      pushErr(
        'DRC_INSTANCE_CONFLICT',
        `Hardware instance conflict on ${inst}: used by ${nodes.map((n) => n.label).join(' and ')}.`,
        { nodeId: nodes[0].id }
      );
    }
  }

  // Duplicate C symbol identifier errors
  for (const [ident, nodes] of cIdentOwners.entries()) {
    if (nodes.length > 1) {
      for (const n of nodes) errorNodeIds.add(n.id);
      pushErr(
        'DRC_SYMBOL_DUPLICATE',
        `Duplicate C identifier '${ident}': rename one of ${nodes.map((n) => n.label).join(', ')}.`,
        { nodeId: nodes[0].id }
      );
    }
  }

  return {
    errors,
    warnings,
    problems: [...errors, ...warnings],
    errorEdgeIds,
    warningEdgeIds,
    errorNodeIds,
    warningNodeIds,
    conflictPins,
  };
}
