import { getComponentDef } from './catalog.ts';
import { parseCustomCPorts, sanitizeCFuncName } from './cSyntaxCheck.ts';
import { getPinMuxInfo } from './pinmux.ts';
import type {
  DebugEdgeState,
  DebugNodeValue,
  DebugProbeDef,
  DebugRegionState,
  DebugSymbolEntry,
  NodeDebugDescriptor,
  SchematicGraph,
  SchematicNode,
} from './types.ts';

function sanitizeCIdent(name: string): string {
  const cleaned = name.replace(/[^a-zA-Z0-9_]/g, '_').replace(/^(\d)/, '_$1');
  return cleaned.length > 0 ? cleaned : 'BLOCK';
}

export function formatHex32(val: number): string {
  return `0x${(val >>> 0).toString(16).toUpperCase().padStart(8, '0')}`;
}

/**
 * Cortex-M0+ CoreDebug / SysTick standard addresses (ARMv6-M architecture).
 */
export const CORTEX_DEBUG_ADDR = {
  DHCSR: 0xe000edf0,
  DEMCR: 0xe000edfc,
  SYSTICK_CSR: 0xe000e010,
  SYSTICK_RVR: 0xe000e014,
  SYSTICK_CVR: 0xe000e018,
  ICSR: 0xe000ed04,
} as const;

/**
 * TI MSPM0G3507SRHB peripheral base addresses (from TI SLAU846 / mspm0g350x.h).
 * Offsets are standard TI DriverLib register block offsets verified for MSPM0G350x.
 */
export const MSPM0_PERIPH_BASE: Record<string, number> = {
  GPIOA: 0x400a0000,
  GPIOB: 0x400a2000,
  SYSCTL: 0x400af000,
  VREF: 0x40030000,
  ADC0: 0x40000000,
  ADC1: 0x40002000,
  DAC0: 0x40018000,
  OPA0: 0x40020000,
  OPA1: 0x40022000,
  COMP0: 0x40008000,
  COMP1: 0x4000a000,
  COMP2: 0x4000c000,
  TIMA0: 0x40860000,
  TIMA1: 0x40862000,
  TIMG0: 0x40084000,
  TIMG6: 0x40086000,
  TIMG7: 0x40088000,
  TIMG8: 0x40090000,
  TIMG12: 0x40870000,
  UART0: 0x40108000,
  UART1: 0x40100000,
  UART2: 0x40102000,
  UART3: 0x40500000,
  I2C0: 0x400f0000,
  I2C1: 0x400f2000,
  SPI0: 0x40468000,
  SPI1: 0x4046a000,
  RTC: 0x40094000,
  DMA: 0x4042a000,
  MATHACL: 0x40410000,
  CANFD0: 0x40504000,
};

function getGpioBase(pinName: string): { base: number; dioNum: number; port: 'GPIOA' | 'GPIOB' } {
  const upper = pinName.toUpperCase();
  const info = getPinMuxInfo(upper);
  const dioNum = info?.dioNum ?? (Number(upper.replace(/^P[AB]/, '')) || 0);
  const isB = upper.startsWith('PB');
  return {
    base: isB ? MSPM0_PERIPH_BASE.GPIOB : MSPM0_PERIPH_BASE.GPIOA,
    dioNum,
    port: isB ? 'GPIOB' : 'GPIOA',
  };
}

function getInstanceBase(node: SchematicNode, fallback: string): { inst: string; base: number } {
  const raw = String(node.params.instance || node.peripheral || fallback).toUpperCase();
  const base = MSPM0_PERIPH_BASE[raw] ?? MSPM0_PERIPH_BASE[fallback] ?? 0x40000000;
  return { inst: raw in MSPM0_PERIPH_BASE ? raw : fallback, base };
}

function resolveSymAddr(symbolMap: Map<string, number>, name?: string): number | undefined {
  if (!name) return undefined;
  return symbolMap.get(name);
}

/**
 * Builds a complete, schema-driven debug descriptor for EVERY node in ANY schematic graph.
 * Works uniformly for all catalog component types and all example presets.
 */
export function buildDebugTargetMap(
  graph: SchematicGraph,
  symbols: DebugSymbolEntry[] = []
): NodeDebugDescriptor[] {
  const symbolMap = new Map(symbols.map((s) => [s.name, s.address]));
  const nodeMap = new Map(graph.nodes.map((n) => [n.id, n]));

  return graph.nodes.map((node): NodeDebugDescriptor => {
    const def = getComponentDef(node.type);
    const id = sanitizeCIdent(node.label);
    const probes: DebugProbeDef[] = [];
    let breakpointSymbol: string | undefined;

    switch (node.type) {
      case 'pin_digital_in':
      case 'pin_digital_out':
      case 'pin_pwm_out':
      case 'pin_uart':
      case 'pin_uart_rx':
      case 'pin_i2c':
      case 'pin_spi':
      case 'pin_mcan_tx':
      case 'pin_mcan_rx': {
        const pinName = String(node.pin || node.params.pin || 'PA0').toUpperCase();
        const { base, dioNum, port } = getGpioBase(pinName);
        const mask = (1 << dioNum) >>> 0;
        const isOut =
          node.type === 'pin_digital_out' ||
          node.type === 'pin_pwm_out' ||
          node.type === 'pin_mcan_tx' ||
          node.type === 'pin_uart';
        const regOffset = isOut ? 0x1280 : 0x1380;
        probes.push({
          key: 'pin_state',
          label: `${pinName} ${isOut ? 'DOUT' : 'DIN'}`,
          source: 'mmio',
          peripheral: port,
          registerName: isOut ? 'DOUT31_0' : 'DIN31_0',
          address: (base + regOffset) >>> 0,
          bitShift: dioNum,
          bitMask: mask,
          format: 'bool',
          writable: node.type === 'pin_digital_out',
        });
        break;
      }

      case 'pin_analog_in': {
        const pinName = String(node.pin || node.params.pin || 'PA25').toUpperCase();
        const { base, dioNum, port } = getGpioBase(pinName);
        probes.push({
          key: 'pin_din',
          label: `${pinName} Analog`,
          source: 'mmio',
          peripheral: port,
          registerName: 'DIN31_0',
          address: (base + 0x1380) >>> 0,
          bitShift: dioNum,
          bitMask: (1 << dioNum) >>> 0,
          format: 'volt',
        });
        // Check downstream ADC/COMP/OPA to show converted voltage when available
        const adcEdge = graph.edges.find(
          (e) => e.sourceNodeId === node.id && nodeMap.get(e.targetNodeId)?.type === 'adc12'
        );
        if (adcEdge) {
          const adcNode = nodeMap.get(adcEdge.targetNodeId)!;
          const { inst, base: adcBase } = getInstanceBase(adcNode, 'ADC0');
          probes.push({
            key: 'adc_res',
            label: `${inst} MEMRES0`,
            source: 'mmio',
            peripheral: inst,
            registerName: 'MEMRES[0]',
            address: (adcBase + 0x1280) >>> 0,
            bitMask: 0x0fff,
            format: 'volt',
            unit: 'V',
          });
        }
        break;
      }

      case 'adc12': {
        const { inst, base } = getInstanceBase(node, 'ADC0');
        probes.push(
          {
            key: 'memres0',
            label: 'MEMRES[0]',
            source: 'mmio',
            peripheral: inst,
            registerName: 'MEMRES[0]',
            address: (base + 0x1280) >>> 0,
            bitMask: 0x0fff,
            format: 'dec',
            unit: 'cnt',
          },
          {
            key: 'status',
            label: 'STATUS',
            source: 'mmio',
            peripheral: inst,
            registerName: 'STATUS',
            address: (base + 0x1180) >>> 0,
            format: 'hex',
          }
        );
        breakpointSymbol = `${inst}_IRQHandler`;
        break;
      }

      case 'opa': {
        const { inst, base } = getInstanceBase(node, 'OPA0');
        probes.push(
          {
            key: 'ctl',
            label: 'CTL',
            source: 'mmio',
            peripheral: inst,
            registerName: 'CTL',
            address: (base + 0x1100) >>> 0,
            bitMask: 0x01,
            format: 'bool',
          },
          {
            key: 'cfg',
            label: 'CFG',
            source: 'mmio',
            peripheral: inst,
            registerName: 'CFG',
            address: (base + 0x1108) >>> 0,
            format: 'hex',
          }
        );
        break;
      }

      case 'dac12': {
        const { inst, base } = getInstanceBase(node, 'DAC0');
        probes.push(
          {
            key: 'data0',
            label: 'DATA0',
            source: 'mmio',
            peripheral: inst,
            registerName: 'DATA0',
            address: (base + 0x1200) >>> 0,
            bitMask: 0x0fff,
            format: 'dec',
            unit: 'cnt',
            writable: true,
          },
          {
            key: 'stat',
            label: 'STAT',
            source: 'mmio',
            peripheral: inst,
            registerName: 'STAT',
            address: (base + 0x1108) >>> 0,
            format: 'hex',
          }
        );
        break;
      }

      case 'comp': {
        const { inst, base } = getInstanceBase(node, 'COMP0');
        probes.push({
          key: 'stat',
          label: 'OUT',
          source: 'mmio',
          peripheral: inst,
          registerName: 'STAT',
          address: (base + 0x1108) >>> 0,
          bitMask: 0x01,
          format: 'bool',
        });
        breakpointSymbol = `${inst}_IRQHandler`;
        break;
      }

      case 'vref': {
        const base = MSPM0_PERIPH_BASE.VREF;
        probes.push(
          {
            key: 'ctl0',
            label: 'CTL0',
            source: 'mmio',
            peripheral: 'VREF',
            registerName: 'CTL0',
            address: (base + 0x1100) >>> 0,
            format: 'hex',
          },
          {
            key: 'ctl1',
            label: 'READY',
            source: 'mmio',
            peripheral: 'VREF',
            registerName: 'CTL1',
            address: (base + 0x1104) >>> 0,
            bitMask: 0x01,
            format: 'bool',
          }
        );
        break;
      }

      case 'vss_gnd': {
        probes.push({
          key: 'gnd',
          label: 'VSS Ref',
          source: 'derived',
          format: 'volt',
          unit: 'V',
        });
        break;
      }

      case 'sysclock': {
        const base = MSPM0_PERIPH_BASE.SYSCTL;
        probes.push(
          {
            key: 'mclkcfg',
            label: 'MCLKCFG',
            source: 'mmio',
            peripheral: 'SYSCTL',
            registerName: 'MCLKCFG',
            address: (base + 0x1104) >>> 0,
            format: 'hex',
          },
          {
            key: 'hsclkcfg',
            label: 'HSCLKCFG',
            source: 'mmio',
            peripheral: 'SYSCTL',
            registerName: 'HSCLKCFG',
            address: (base + 0x110c) >>> 0,
            format: 'hex',
          },
          {
            key: 'clkstatus',
            label: 'CLKSTATUS',
            source: 'mmio',
            peripheral: 'SYSCTL',
            registerName: 'CLKSTATUS',
            address: (base + 0x1204) >>> 0,
            format: 'hex',
          }
        );
        break;
      }

      case 'timer_g': {
        const { inst, base } = getInstanceBase(node, 'TIMG0');
        probes.push(
          {
            key: 'ctr',
            label: 'CTR',
            source: 'mmio',
            peripheral: inst,
            registerName: 'CTR',
            address: (base + 0x1800) >>> 0,
            bitMask: 0xffff,
            format: 'dec',
          },
          {
            key: 'load',
            label: 'LOAD',
            source: 'mmio',
            peripheral: inst,
            registerName: 'LOAD',
            address: (base + 0x1808) >>> 0,
            bitMask: 0xffff,
            format: 'dec',
          }
        );
        breakpointSymbol = `${inst}_IRQHandler`;
        break;
      }

      case 'pwm_timer': {
        const { inst, base } = getInstanceBase(node, 'TIMA0');
        const ccOff = node.params.ccChannel === 'CC1' ? 0x1814 : 0x1810;
        probes.push(
          {
            key: 'cc',
            label: String(node.params.ccChannel || 'CC0'),
            source: 'mmio',
            peripheral: inst,
            registerName: node.params.ccChannel === 'CC1' ? 'CC_01[1]' : 'CC_01[0]',
            address: (base + ccOff) >>> 0,
            format: 'pct',
            unit: '%',
            writable: true,
          },
          {
            key: 'load',
            label: 'LOAD',
            source: 'mmio',
            peripheral: inst,
            registerName: 'LOAD',
            address: (base + 0x1808) >>> 0,
            format: 'dec',
          },
          {
            key: 'ctr',
            label: 'CTR',
            source: 'mmio',
            peripheral: inst,
            registerName: 'CTR',
            address: (base + 0x1800) >>> 0,
            format: 'dec',
          }
        );
        breakpointSymbol = `${inst}_IRQHandler`;
        break;
      }

      case 'systick': {
        probes.push(
          {
            key: 'ms',
            label: 'g_systick_ms',
            source: 'symbol',
            symbol: 'g_systick_ms',
            address: resolveSymAddr(symbolMap, 'g_systick_ms'),
            format: 'ms',
            unit: 'ms',
          },
          {
            key: 'cvr',
            label: 'SYSTICK.CVR',
            source: 'mmio',
            peripheral: 'SYSTICK',
            registerName: 'CVR',
            address: CORTEX_DEBUG_ADDR.SYSTICK_CVR,
            bitMask: 0x00ffffff,
            format: 'dec',
          }
        );
        breakpointSymbol = 'SysTick_Handler';
        break;
      }

      case 'dma': {
        const base = MSPM0_PERIPH_BASE.DMA;
        const ch = Math.max(0, Math.min(6, Number(String(node.params.channel || 'DMA_CH0').replace('DMA_CH', '')) || 0));
        probes.push(
          {
            key: 'sz',
            label: `CH${ch} SZ`,
            source: 'mmio',
            peripheral: 'DMA',
            registerName: `DMASZ${ch}`,
            address: (base + 0x1118 + ch * 0x10) >>> 0,
            bitMask: 0xffff,
            format: 'dec',
          },
          {
            key: 'ctl',
            label: `CH${ch} CTL`,
            source: 'mmio',
            peripheral: 'DMA',
            registerName: `DMACTL${ch}`,
            address: (base + 0x1110 + ch * 0x10) >>> 0,
            format: 'hex',
          }
        );
        breakpointSymbol = 'DMA_IRQHandler';
        break;
      }

      case 'rtc': {
        const base = MSPM0_PERIPH_BASE.RTC;
        probes.push(
          {
            key: 'sec',
            label: 'SEC',
            source: 'mmio',
            peripheral: 'RTC',
            registerName: 'SEC',
            address: (base + 0x1120) >>> 0,
            bitMask: 0x7f,
            format: 'dec',
            unit: 's',
          },
          {
            key: 'min',
            label: 'MIN',
            source: 'mmio',
            peripheral: 'RTC',
            registerName: 'MIN',
            address: (base + 0x1124) >>> 0,
            bitMask: 0x7f,
            format: 'dec',
            unit: 'm',
          },
          {
            key: 'stat',
            label: 'STAT',
            source: 'mmio',
            peripheral: 'RTC',
            registerName: 'STAT',
            address: (base + 0x1110) >>> 0,
            format: 'hex',
          }
        );
        breakpointSymbol = 'RTC_IRQHandler';
        break;
      }

      case 'ctrl_reg':
      case 'stat_reg': {
        const sym = `g_${id}`;
        probes.push({
          key: 'reg',
          label: sym,
          source: 'symbol',
          symbol: sym,
          address: resolveSymAddr(symbolMap, sym),
          format: Number(node.params.bits || 8) === 1 ? 'bool' : 'hex',
          writable: node.type === 'ctrl_reg',
        });
        break;
      }

      case 'filter_lp': {
        const topo = String(node.params.topology || 'BIQUAD_IIR');
        const symBase = `g_${id}`;
        const field = topo === 'MOVING_AVG' ? 'sum' : topo === 'BIQUAD_IIR' ? 'z1' : 'state';
        const offset = topo === 'MOVING_AVG' ? 36 : 0;
        const baseAddr = resolveSymAddr(symbolMap, symBase);
        probes.push({
          key: 'state',
          label: `${symBase}.${field}`,
          source: 'symbol',
          symbol: symBase,
          address: baseAddr !== undefined ? (baseAddr + offset) >>> 0 : undefined,
          format: 'dec',
        });
        breakpointSymbol = `${id}_apply`;
        break;
      }

      case 'mathacl': {
        const base = MSPM0_PERIPH_BASE.MATHACL;
        probes.push(
          {
            key: 'res1',
            label: 'RES1',
            source: 'mmio',
            peripheral: 'MATHACL',
            registerName: 'RES1',
            address: (base + 0x1120) >>> 0,
            format: 'hex',
          },
          {
            key: 'status',
            label: 'STATUS',
            source: 'mmio',
            peripheral: 'MATHACL',
            registerName: 'STATUS',
            address: (base + 0x1104) >>> 0,
            format: 'hex',
          }
        );
        breakpointSymbol = `${id}_compute`;
        break;
      }

      case 'pid': {
        const symBase = `g_${id}`;
        const baseAddr = resolveSymAddr(symbolMap, symBase);
        probes.push(
          {
            key: 'integral',
            label: `${symBase}.integral`,
            source: 'symbol',
            symbol: symBase,
            address: baseAddr !== undefined ? (baseAddr + 12) >>> 0 : undefined,
            format: 'float',
          },
          {
            key: 'prev_err',
            label: `${symBase}.prev_err`,
            source: 'symbol',
            symbol: symBase,
            address: baseAddr !== undefined ? (baseAddr + 16) >>> 0 : undefined,
            format: 'float',
          }
        );
        breakpointSymbol = `${id}_step`;
        break;
      }

      case 'logic_and':
      case 'logic_or':
      case 'logic_not':
      case 'compare': {
        probes.push({
          key: 'eval',
          label: node.type === 'compare' ? `${node.params.operator || '>'} ${node.params.threshold ?? 2048}` : 'Output',
          source: 'derived',
          format: 'bool',
        });
        if (node.type !== 'compare') {
          breakpointSymbol = `${id}_eval`;
        }
        break;
      }

      case 'uart': {
        const { inst, base } = getInstanceBase(node, 'UART0');
        const txCountSym = `g_${id.toUpperCase()}_tx_count`;
        probes.push(
          {
            key: 'tx_count',
            label: 'TX bytes',
            source: 'symbol',
            symbol: txCountSym,
            address: resolveSymAddr(symbolMap, txCountSym),
            format: 'dec',
            unit: 'B',
          },
          {
            key: 'stat',
            label: 'STAT',
            source: 'mmio',
            peripheral: inst,
            registerName: 'STAT',
            address: (base + 0x1108) >>> 0,
            format: 'hex',
          },
          {
            key: 'ctl0',
            label: 'CTL0',
            source: 'mmio',
            peripheral: inst,
            registerName: 'CTL0',
            address: (base + 0x1100) >>> 0,
            format: 'hex',
          },
          {
            key: 'txdata',
            label: 'TXDATA',
            source: 'mmio',
            peripheral: inst,
            registerName: 'TXDATA',
            address: (base + 0x1120) >>> 0,
            bitMask: 0xff,
            format: 'hex',
          },
          {
            key: 'rxdata',
            label: 'RXDATA',
            source: 'mmio',
            peripheral: inst,
            registerName: 'RXDATA',
            address: (base + 0x1124) >>> 0,
            bitMask: 0xff,
            format: 'hex',
          }
        );
        breakpointSymbol = `${inst}_IRQHandler`;
        break;
      }

      case 'i2c': {
        const { inst, base } = getInstanceBase(node, 'I2C0');
        probes.push(
          {
            key: 'msr',
            label: 'MSR',
            source: 'mmio',
            peripheral: inst,
            registerName: 'MSR',
            address: (base + 0x1208) >>> 0,
            format: 'hex',
          },
          {
            key: 'mdr',
            label: 'MDR',
            source: 'mmio',
            peripheral: inst,
            registerName: 'MDR',
            address: (base + 0x120c) >>> 0,
            bitMask: 0xff,
            format: 'hex',
          }
        );
        break;
      }

      case 'spi': {
        const { inst, base } = getInstanceBase(node, 'SPI0');
        probes.push(
          {
            key: 'stat',
            label: 'STAT',
            source: 'mmio',
            peripheral: inst,
            registerName: 'STAT',
            address: (base + 0x1114) >>> 0,
            format: 'hex',
          },
          {
            key: 'rxdata',
            label: 'RXDATA',
            source: 'mmio',
            peripheral: inst,
            registerName: 'RXDATA',
            address: (base + 0x1130) >>> 0,
            bitMask: 0xffff,
            format: 'hex',
          }
        );
        break;
      }

      case 'mcan': {
        const base = MSPM0_PERIPH_BASE.CANFD0;
        probes.push(
          {
            key: 'cccr',
            label: 'CCCR',
            source: 'mmio',
            peripheral: 'CANFD0',
            registerName: 'CCCR',
            address: (base + 0x1018) >>> 0,
            format: 'hex',
          },
          {
            key: 'psr',
            label: 'PSR',
            source: 'mmio',
            peripheral: 'CANFD0',
            registerName: 'PSR',
            address: (base + 0x1044) >>> 0,
            format: 'hex',
          }
        );
        breakpointSymbol = 'CANFD0_IRQHandler';
        break;
      }

      case 'isr_event': {
        const srcEdge = graph.edges.find((e) => e.targetNodeId === node.id);
        const srcNode = srcEdge ? nodeMap.get(srcEdge.sourceNodeId) : undefined;
        if (srcNode?.type === 'timer_g' || srcNode?.type === 'pwm_timer' || srcNode?.type === 'comp' || srcNode?.type === 'uart' || srcNode?.type === 'adc12') {
          const inst = String(srcNode.params.instance || srcNode.peripheral || '').toUpperCase();
          if (inst) breakpointSymbol = `${inst}_IRQHandler`;
        } else if (srcNode?.type === 'dma') {
          breakpointSymbol = 'DMA_IRQHandler';
        } else if (srcNode?.type === 'rtc') {
          breakpointSymbol = 'RTC_IRQHandler';
        } else if (srcNode?.type === 'mcan') {
          breakpointSymbol = 'CANFD0_IRQHandler';
        } else {
          breakpointSymbol = `${id}_Handler`;
        }
        probes.push({
          key: 'irq',
          label: breakpointSymbol || 'IRQ',
          source: 'derived',
          format: 'bool',
        });
        break;
      }

      case 'rtos_task': {
        const dueSym = `g_${id}_due`;
        probes.push(
          {
            key: 'due',
            label: dueSym,
            source: 'symbol',
            symbol: dueSym,
            address: resolveSymAddr(symbolMap, dueSym),
            format: 'bool',
            writable: true,
          },
          {
            key: 'tick',
            label: 'g_systick_ms',
            source: 'symbol',
            symbol: 'g_systick_ms',
            address: resolveSymAddr(symbolMap, 'g_systick_ms'),
            format: 'ms',
            unit: 'ms',
          }
        );
        breakpointSymbol = `${id}_run`;
        break;
      }

      case 'delay': {
        probes.push({
          key: 'tick',
          label: 'g_systick_ms',
          source: 'symbol',
          symbol: 'g_systick_ms',
          address: resolveSymAddr(symbolMap, 'g_systick_ms'),
          format: 'ms',
          unit: 'ms',
        });
        breakpointSymbol = node.params.mode === 'BLOCKING' ? `${id}_wait` : `${id}_elapsed`;
        break;
      }

      case 'custom_c': {
        const fnId = sanitizeCFuncName(node.label);
        breakpointSymbol = `${fnId}_fn`;
        const { outputs } = parseCustomCPorts(node.params);
        const runsSym = `g_${fnId}_runs`;
        const runsAddr = resolveSymAddr(symbolMap, runsSym);

        for (const out of outputs) {
          if (String(out.type).toLowerCase() === 'string' || String(out.type).toLowerCase() === 'char*') {
            const outName = sanitizeCFuncName(out.name);
            const bufSym = `g_${fnId}_${outName}`;
            const bufAddr = resolveSymAddr(symbolMap, bufSym);
            if (bufAddr !== undefined) {
              probes.push({
                key: `out_${outName}`,
                label: `${out.name}[0..3]`,
                source: 'symbol',
                symbol: bufSym,
                address: bufAddr,
                format: 'ascii4',
              });
            }
          }
        }

        if (runsAddr !== undefined) {
          probes.push({
            key: 'runs',
            label: 'Runs',
            source: 'symbol',
            symbol: runsSym,
            address: runsAddr,
            format: 'dec',
            unit: '×',
          });
        } else {
          probes.push({
            key: 'fn_state',
            label: `${fnId}_fn`,
            source: 'derived',
            format: 'bool',
          });
        }
        break;
      }

      case 'exec_region': {
        const kind = String(node.params.regionKind || 'main_loop');
        if (kind === 'periodic') {
          const dueSym = `g_${id}_due`;
          probes.push({
            key: 'due',
            label: dueSym,
            source: 'symbol',
            symbol: dueSym,
            address: resolveSymAddr(symbolMap, dueSym),
            format: 'bool',
            writable: true,
          });
        } else if (kind === 'sub_loop') {
          breakpointSymbol = `${id}_run`;
          probes.push({
            key: 'entry',
            label: `${id}_run`,
            source: 'derived',
            format: 'bool',
          });
        } else {
          probes.push({
            key: 'active',
            label: kind === 'init' ? 'Init' : 'main()',
            source: 'derived',
            format: 'bool',
          });
        }
        break;
      }

      case 'call_region': {
        const targetId = String(node.params.targetRegion || '').trim();
        const target = targetId ? nodeMap.get(targetId) : undefined;
        if (target) {
          breakpointSymbol = `${sanitizeCIdent(target.label)}_run`;
        }
        probes.push({
          key: 'call',
          label: target ? `→ ${target.label}()` : 'Target',
          source: 'derived',
          format: 'bool',
        });
        break;
      }

      default: {
        probes.push({
          key: 'state',
          label: 'State',
          source: 'derived',
          format: 'hex',
        });
      }
    }

    return {
      nodeId: node.id,
      label: node.label,
      type: node.type,
      category: def?.category ?? 'code_control',
      probes,
      breakpointSymbol,
      breakpointAddress: resolveSymAddr(symbolMap, breakpointSymbol),
    };
  });
}

function uint32ToFloat(u: number): number {
  const buf = new ArrayBuffer(4);
  const view = new DataView(buf);
  view.setUint32(0, u >>> 0, true);
  return view.getFloat32(0, true);
}

function formatProbeValue(probe: DebugProbeDef, raw: number, context?: { loadVal?: number; vrefVolt?: number }): string {
  const masked = probe.bitMask !== undefined ? (raw >>> 0) & (probe.bitMask >>> 0) : raw >>> 0;
  const shifted = probe.bitShift ? masked >>> probe.bitShift : masked;
  switch (probe.format) {
    case 'bool':
      return shifted !== 0 ? 'HIGH' : 'LOW';
    case 'dec':
      return `${shifted | 0}${probe.unit ? ` ${probe.unit}` : ''}`;
    case 'hex':
      return `0x${(shifted >>> 0).toString(16).toUpperCase()}`;
    case 'ms':
      return `${shifted >>> 0} ms`;
    case 'hz':
      return `${shifted >>> 0} Hz`;
    case 'volt': {
      const refV = context?.vrefVolt ?? 3.3;
      const volts = (Math.min(4095, shifted & 0x0fff) / 4095) * refV;
      return `${volts.toFixed(2)} V`;
    }
    case 'pct': {
      const load = context?.loadVal && context.loadVal > 0 ? context.loadVal : 0;
      if (load > 0) {
        const pct = Math.min(100, Math.round((shifted / load) * 100));
        return `${pct}%`;
      }
      return `${shifted >>> 0}`;
    }
    case 'float': {
      const f = uint32ToFloat(raw);
      return Number.isFinite(f) ? f.toFixed(2) : 'NaN';
    }
    case 'ascii4': {
      const u = raw >>> 0;
      let s = '';
      for (let i = 0; i < 4; i++) {
        const b = (u >>> (i * 8)) & 0xff;
        if (b === 0) break;
        s += b >= 0x20 && b <= 0x7e ? String.fromCharCode(b) : '.';
      }
      return s.length > 0 ? `"${s}…"` : '""';
    }
    default:
      return `0x${(shifted >>> 0).toString(16).toUpperCase()}`;
  }
}

/**
 * Evaluates a real raw hardware memory read dictionary (address -> uint32 value)
 * into rich per-node badges, active wire states, and execution region states for ANY schematic.
 */
export function evaluateDebugSnapshot(
  graph: SchematicGraph,
  descriptors: NodeDebugDescriptor[],
  rawReads: Record<string, number>,
  pc: number | null,
  connected: boolean
): {
  nodeValues: Record<string, DebugNodeValue>;
  edgeStates: Record<string, DebugEdgeState>;
  regionStates: Record<string, DebugRegionState>;
} {
  const nodeMap = new Map(graph.nodes.map((n) => [n.id, n]));
  const nodeValues: Record<string, DebugNodeValue> = {};

  const getAddrVal = (addr?: number): number | null => {
    if (addr === undefined) return null;
    const k = formatHex32(addr);
    return k in rawReads ? rawReads[k] : null;
  };

  // Detect project VREF voltage if present for accurate ADC voltage formatting
  const vrefNode = graph.nodes.find((n) => n.type === 'vref');
  const vrefVolt =
    vrefNode?.params.voltage === '1.4V' ? 1.4 : vrefNode?.params.voltage === '2.5V' ? 2.5 : 3.3;

  // Pass 1: Hardware MMIO and SRAM symbol nodes
  for (const desc of descriptors) {
    const node = nodeMap.get(desc.nodeId);
    if (!node) continue;

    const details: DebugNodeValue['details'] = [];
    let primaryText = connected ? '—' : 'OFFLINE';
    let secondaryText: string | undefined;
    let rawValue: number | null = null;
    let active = false;
    let level = 0;
    let source: DebugNodeValue['source'] = 'unavailable';

    // Read LOAD register first if pwm_timer so duty % is exact
    let pwmLoad: number | undefined;
    if (node.type === 'pwm_timer') {
      const loadProbe = desc.probes.find((p) => p.key === 'load');
      const lv = getAddrVal(loadProbe?.address);
      if (lv !== null && lv > 0) pwmLoad = lv;
    }

    for (const p of desc.probes) {
      const val = getAddrVal(p.address);
      const text =
        p.key === 'gnd' && node.type === 'vss_gnd'
          ? '0.00 V'
          : val !== null
            ? formatProbeValue(p, val, { loadVal: pwmLoad, vrefVolt })
            : p.source === 'derived'
              ? '—'
              : 'unmapped';
      details.push({
        key: p.key,
        label: p.label,
        text,
        addressHex: p.address !== undefined ? formatHex32(p.address) : undefined,
        symbol: p.symbol,
        writable: p.writable,
        rawValue: val,
      });

      if (val !== null && source === 'unavailable') {
        rawValue = val;
        primaryText = text;
        source = 'hardware';
        const masked = p.bitMask !== undefined ? (val >>> 0) & (p.bitMask >>> 0) : val >>> 0;
        const shifted = p.bitShift ? masked >>> p.bitShift : masked;
        if (p.format === 'bool') {
          active = shifted !== 0;
          level = active ? 1 : 0;
        } else if (p.format === 'volt' || node.type === 'adc12' || node.type === 'dac12') {
          level = Math.min(1, (shifted & 0x0fff) / 4095);
          active = level > 0.01;
          if (node.type === 'adc12') {
            secondaryText = `${((shifted & 0x0fff) / 4095 * vrefVolt).toFixed(2)}V`;
          }
        } else if (p.format === 'pct' && pwmLoad) {
          level = Math.min(1, shifted / pwmLoad);
          active = level > 0.01;
        } else {
          active = shifted !== 0;
          level = active ? 0.75 : 0;
        }
      }
    }

    if (node.type === 'vss_gnd' && connected) {
      primaryText = '0.00 V';
      source = 'derived';
      rawValue = 0;
      active = false;
      level = 0;
    }

    if (node.type === 'sysclock' && source === 'hardware') {
      primaryText = `${Number(node.params.mclkMhz || 80)} MHz`;
      active = true;
      level = 1;
    }

    if (node.type === 'vref' && source === 'hardware') {
      primaryText = `${String(node.params.voltage || '1.4V')}`;
      active = true;
      level = 1;
    }

    // Highlight block if CPU PC currently sits near its function address
    const atBreakpoint =
      pc !== null &&
      desc.breakpointAddress !== undefined &&
      pc >= desc.breakpointAddress &&
      pc < desc.breakpointAddress + 0x100;
    if (atBreakpoint) {
      active = true;
      level = 1;
      secondaryText = `PC ${formatHex32(pc)}`;
    }

    nodeValues[node.id] = {
      nodeId: node.id,
      label: node.label,
      type: node.type,
      primaryText,
      secondaryText,
      rawValue,
      active,
      level,
      source,
      details,
      breakpointAddress: desc.breakpointAddress,
      breakpointSymbol: desc.breakpointSymbol,
    };
  }

  // Pass 2: Evaluate derived combinational blocks (logic_not, logic_and, logic_or, compare) up to 4 iterations
  const getInputVal = (nodeId: string, portId?: string): DebugNodeValue | undefined => {
    const edge = graph.edges.find(
      (e) => e.targetNodeId === nodeId && (!portId || e.targetPortId === portId)
    );
    return edge ? nodeValues[edge.sourceNodeId] : undefined;
  };

  for (let pass = 0; pass < 4; pass++) {
    for (const node of graph.nodes) {
      if (node.type === 'logic_not') {
        const src = getInputVal(node.id, 'in');
        if (src && src.source !== 'unavailable') {
          const out = !src.active;
          nodeValues[node.id] = {
            ...nodeValues[node.id],
            primaryText: out ? 'HIGH' : 'LOW',
            rawValue: out ? 1 : 0,
            active: out,
            level: out ? 1 : 0,
            source: 'derived',
          };
        }
      } else if (node.type === 'logic_and' || node.type === 'logic_or') {
        const a = getInputVal(node.id, 'a');
        const b = getInputVal(node.id, 'b');
        if (a && b && (a.source !== 'unavailable' || b.source !== 'unavailable')) {
          const out = node.type === 'logic_and' ? a.active && b.active : a.active || b.active;
          nodeValues[node.id] = {
            ...nodeValues[node.id],
            primaryText: out ? 'HIGH' : 'LOW',
            rawValue: out ? 1 : 0,
            active: out,
            level: out ? 1 : 0,
            source: 'derived',
          };
        }
      } else if (node.type === 'compare') {
        const inp = getInputVal(node.id, 'in');
        if (inp && inp.source !== 'unavailable' && inp.rawValue !== null) {
          const threshold = Number(node.params.threshold ?? 2048);
          const op = String(node.params.operator || '>');
          const v = inp.rawValue & 0x0fff;
          const out =
            op === '>'
              ? v > threshold
              : op === '>='
                ? v >= threshold
                : op === '<'
                  ? v < threshold
                  : op === '<='
                    ? v <= threshold
                    : v === threshold;
          nodeValues[node.id] = {
            ...nodeValues[node.id],
            primaryText: out ? 'TRIP' : 'OK',
            secondaryText: `${v}`,
            rawValue: out ? 1 : 0,
            active: out,
            level: out ? 1 : 0,
            source: 'derived',
          };
        }
      }
    }
  }

  // Pass 3: Execution region states & edge flow states
  const regionStates: Record<string, DebugRegionState> = {};
  for (const node of graph.nodes) {
    if (node.type !== 'exec_region') continue;
    const kind = String(node.params.regionKind || 'main_loop');
    const nv = nodeValues[node.id];
    const active = connected && (nv?.active || kind === 'main_loop');
    regionStates[node.id] = {
      nodeId: node.id,
      label: node.label,
      regionKind: kind,
      active,
      badgeText: !connected
        ? ''
        : kind === 'periodic'
          ? nv?.active
            ? 'DUE'
            : 'WAIT'
          : kind === 'sub_loop'
            ? nv?.active
              ? 'EXEC'
              : 'IDLE'
            : kind === 'init'
              ? 'BOOT'
              : kind === 'isr'
                ? nv?.active
                  ? 'IRQ'
                  : 'ARMED'
                : 'RUN',
    };
  }

  const edgeStates: Record<string, DebugEdgeState> = {};
  for (const edge of graph.edges) {
    const srcVal = nodeValues[edge.sourceNodeId];
    edgeStates[edge.id] = {
      edgeId: edge.id,
      active: Boolean(connected && srcVal?.active),
      level: connected ? srcVal?.level ?? 0 : 0,
      label: connected && srcVal && srcVal.source !== 'unavailable' ? srcVal.primaryText : '',
    };
  }

  return { nodeValues, edgeStates, regionStates };
}
