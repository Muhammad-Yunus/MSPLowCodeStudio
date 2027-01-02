import { getComponentDef, getNodeExecutionRegion } from './catalog.ts';
import {
  buildCustomCFunctionSignature,
  extractAvailableInterfaceTypes,
  getTypeDefaultInit,
  parseCustomCPorts,
  resolveCustomPortCType,
  sanitizeCFuncName,
} from './cSyntaxCheck.ts';
import { runSchematicDRC } from './drc.ts';
import { getPinMuxInfo, resolvePinSignalMacro } from './pinmux.ts';
import type {
  GeneratedFiles,
  PinAssignmentRecord,
  SchematicGraph,
  SchematicNode,
} from './types.ts';

function sanitizeCIdent(name: string): string {
  const cleaned = name.replace(/[^a-zA-Z0-9_]/g, '_').replace(/^(\d)/, '_$1');
  return cleaned.length > 0 ? cleaned : 'BLOCK';
}

function sanitizeCLiteral(raw: string): string {
  const s = raw.trim();
  if (/^(0x[0-9a-fA-F]+|\d+)$/.test(s)) return s;
  return '0U';
}

function pinToIomuxDefine(pin: string): string {
  return getPinMuxInfo(pin)?.pincm || 'IOMUX_PINCM1';
}

function pinToDlPin(pin: string): string {
  const info = getPinMuxInfo(pin);
  return info ? `DL_GPIO_PIN_${info.dioNum}` : 'DL_GPIO_PIN_0';
}

function pinToSignalPf(pin: string, signal: string): string {
  const resolved = resolvePinSignalMacro(pin, signal);
  if (resolved) return resolved.pfMacro;
  const info = getPinMuxInfo(pin);
  return `${info?.pincm || 'IOMUX_PINCM1'}_PF_UNCONNECTED`;
}

export function extractPinAssignments(projectId: string, graph: SchematicGraph): PinAssignmentRecord[] {
  const assignments: PinAssignmentRecord[] = [];
  for (const node of graph.nodes) {
    const pin =
      typeof node.pin === 'string' && node.pin.trim()
        ? node.pin.trim().toUpperCase()
        : typeof node.params.pin === 'string' && node.params.pin.trim()
          ? node.params.pin.trim().toUpperCase()
          : '';
    if (!pin) continue;

    const signal =
      typeof node.signal === 'string' && node.signal.trim()
        ? node.signal.trim()
        : typeof node.params.signal === 'string' && node.params.signal.trim()
          ? node.params.signal.trim()
          : 'GPIO';
    const peripheral = node.peripheral || (signal.includes('_') ? signal.split('_')[0] : 'GPIO');
    const def = getComponentDef(node.type);
    const direction =
      node.direction ||
      (node.type.includes('in') ? 'INPUT' : node.type.includes('out') || node.type.includes('uart') ? 'OUTPUT' : 'BIDIR');
    const label =
      typeof node.params.comment === 'string' && node.params.comment.trim()
        ? node.params.comment.trim()
        : def?.shortName || node.label;

    assignments.push({
      projectId,
      pinName: pin,
      peripheral,
      signal,
      direction,
      label,
      isLocked: true,
    });
  }
  return assignments.sort((a, b) => a.pinName.localeCompare(b.pinName));
}

export function detectLocalPinConflicts(assignments: PinAssignmentRecord[]): { pin: string; labels: string[] }[] {
  const byPin = new Map<string, string[]>();
  for (const a of assignments) {
    const arr = byPin.get(a.pinName) ?? [];
    arr.push(`${a.signal} (${a.label})`);
    byPin.set(a.pinName, arr);
  }
  const conflicts: { pin: string; labels: string[] }[] = [];
  for (const [pin, labels] of byPin.entries()) {
    if (labels.length > 1) {
      conflicts.push({ pin, labels });
    }
  }
  return conflicts;
}

function getConnectedTargets(graph: SchematicGraph, sourceNodeId: string, sourcePortId?: string): SchematicNode[] {
  const nodeMap = new Map(graph.nodes.map((n) => [n.id, n]));
  return graph.edges
    .filter((e) => e.sourceNodeId === sourceNodeId && (!sourcePortId || e.sourcePortId === sourcePortId))
    .map((e) => nodeMap.get(e.targetNodeId))
    .filter((n): n is SchematicNode => Boolean(n));
}

function getConnectedSources(graph: SchematicGraph, targetNodeId: string, targetPortId?: string): SchematicNode[] {
  const nodeMap = new Map(graph.nodes.map((n) => [n.id, n]));
  return graph.edges
    .filter((e) => e.targetNodeId === targetNodeId && (!targetPortId || e.targetPortId === targetPortId))
    .map((e) => nodeMap.get(e.sourceNodeId))
    .filter((n): n is SchematicNode => Boolean(n));
}

/**
 * Compute exact TI MSPM0G3507 SYSPLL dividers from SYSOSC (32 MHz) for target MCLK.
 * Hardware formula (SLAU846):
 *   f_LOOPIN = f_SYSOSC / PDIV  = 32 MHz / 2 = 16 MHz  (in [16, 32) MHz band)
 *   f_VCO    = f_LOOPIN * (QDIV + 1)                   (must be 80..400 MHz)
 *   f_CLK2X  = (2 * f_VCO) / (RDIVCLK2X + 1)           (CLK2X has an internal 2x doubler)
 * With PDIV=2 (16 MHz) and RDIVCLK2X=3 (/4): f_CLK2X = f_VCO / 2 = 8 * (QDIV + 1) MHz.
 */
function computeSyspllConfig(targetMhz: number): { qdiv: number; vcoMhz: number; actualMhz: number } {
  const clamped = Math.min(80, Math.max(40, Math.round(targetMhz)));
  if (clamped >= 76) return { qdiv: 9, vcoMhz: 160, actualMhz: 80 }; // 2*160 / 4 = 80 MHz
  if (clamped >= 60) return { qdiv: 7, vcoMhz: 128, actualMhz: 64 }; // 2*128 / 4 = 64 MHz
  if (clamped >= 44) return { qdiv: 5, vcoMhz: 96, actualMhz: 48 };  // 2*96  / 4 = 48 MHz
  return { qdiv: 4, vcoMhz: 80, actualMhz: 40 };                     // 2*80  / 4 = 40 MHz
}

/**
 * Compute exact 16-bit timer prescaler + divide ratio + load value for target periodMs.
 */
function computeTimerDivider(clockHz: number, periodMs: number): {
  divRatioEnum: string;
  prescale: number;
  loadVal: number;
} {
  const divs = [1, 2, 3, 4, 5, 6, 7, 8];
  for (const d of divs) {
    const baseHz = clockHz / d;
    const totalTicks = (baseHz / 1000) * periodMs;
    const prescale = Math.max(1, Math.ceil(totalTicks / 65535));
    if (prescale <= 256) {
      const loadVal = Math.min(65535, Math.max(1, Math.round(totalTicks / prescale) - 1));
      return { divRatioEnum: `DL_TIMER_CLOCK_DIVIDE_${d}`, prescale: prescale - 1, loadVal };
    }
  }
  return { divRatioEnum: 'DL_TIMER_CLOCK_DIVIDE_8', prescale: 255, loadVal: 65535 };
}

function mapDacSampleRate(ksps: string | number): string {
  const n = Number(ksps);
  if (n >= 1000) return 'DL_DAC12_SAMPLES_PER_SECOND_1M';
  if (n >= 500) return 'DL_DAC12_SAMPLES_PER_SECOND_500K';
  if (n >= 200) return 'DL_DAC12_SAMPLES_PER_SECOND_200K';
  if (n >= 100) return 'DL_DAC12_SAMPLES_PER_SECOND_100K';
  if (n >= 16) return 'DL_DAC12_SAMPLES_PER_SECOND_16K';
  if (n >= 8) return 'DL_DAC12_SAMPLES_PER_SECOND_8K';
  if (n >= 4) return 'DL_DAC12_SAMPLES_PER_SECOND_4K';
  if (n >= 2) return 'DL_DAC12_SAMPLES_PER_SECOND_2K';
  return 'DL_DAC12_SAMPLES_PER_SECOND_1K';
}

function mapDmaTrigger(src: string): { enumName: string; triggerType: string } {
  switch (src) {
    case 'ADC1':
      return { enumName: 'DMA_ADC1_EVT_GEN_BD_TRIG', triggerType: 'DL_DMA_TRIGGER_TYPE_EXTERNAL' };
    case 'UART0_TX':
      return { enumName: 'DMA_UART0_TX_TRIG', triggerType: 'DL_DMA_TRIGGER_TYPE_EXTERNAL' };
    case 'UART0_RX':
      return { enumName: 'DMA_UART0_RX_TRIG', triggerType: 'DL_DMA_TRIGGER_TYPE_EXTERNAL' };
    case 'SPI0_TX':
      return { enumName: 'DMA_SPI0_TX_TRIG', triggerType: 'DL_DMA_TRIGGER_TYPE_EXTERNAL' };
    case 'SOFTWARE':
      return { enumName: 'DMA_SW_TRIG', triggerType: 'DL_DMA_TRIGGER_TYPE_INTERNAL' };
    default:
      return { enumName: 'DMA_ADC0_EVT_GEN_BD_TRIG', triggerType: 'DL_DMA_TRIGGER_TYPE_EXTERNAL' };
  }
}

/**
 * Deterministic 1:1 Schematic -> TI MSPM0G3507 DriverLib C (.h/.c), main.c, and SysConfig (.syscfg).
 * Embeds real electrical/pinmux DRC status and compiles cleanly against TI CCS 21.0.0 + MSPM0 SDK.
 */
export function generateProjectCode(projectName: string, graph: SchematicGraph): GeneratedFiles {
  const drc = runSchematicDRC(graph);

  const clockNodes = graph.nodes.filter((n) => n.type === 'sysclock');
  const vrefNodes = graph.nodes.filter((n) => n.type === 'vref');
  const opaNodes = graph.nodes.filter((n) => n.type === 'opa');
  const adcNodes = graph.nodes.filter((n) => n.type === 'adc12');
  const dacNodes = graph.nodes.filter((n) => n.type === 'dac12');
  const compNodes = graph.nodes.filter((n) => n.type === 'comp');
  const timerNodes = graph.nodes.filter((n) => n.type === 'timer_g');
  const pwmNodes = graph.nodes.filter((n) => n.type === 'pwm_timer');
  const systickNodes = graph.nodes.filter((n) => n.type === 'systick');
  const dmaNodes = graph.nodes.filter((n) => n.type === 'dma');
  const rtcNodes = graph.nodes.filter((n) => n.type === 'rtc');
  const logicNodes = graph.nodes.filter((n) => n.type === 'logic_and' || n.type === 'logic_or' || n.type === 'logic_not');
  const ctrlRegNodes = graph.nodes.filter((n) => n.type === 'ctrl_reg');
  const statRegNodes = graph.nodes.filter((n) => n.type === 'stat_reg');
  const filterNodes = graph.nodes.filter((n) => n.type === 'filter_lp');
  const mathaclNodes = graph.nodes.filter((n) => n.type === 'mathacl');
  const pidNodes = graph.nodes.filter((n) => n.type === 'pid');
  const compareNodes = graph.nodes.filter((n) => n.type === 'compare');
  const uartNodes = graph.nodes.filter((n) => n.type === 'uart');
  const i2cNodes = graph.nodes.filter((n) => n.type === 'i2c');
  const spiNodes = graph.nodes.filter((n) => n.type === 'spi');
  const mcanNodes = graph.nodes.filter((n) => n.type === 'mcan');
  const isrNodes = graph.nodes.filter((n) => n.type === 'isr_event');
  const taskNodes = graph.nodes.filter((n) => n.type === 'rtos_task');
  const delayNodes = graph.nodes.filter((n) => n.type === 'delay');
  const customCNodes = graph.nodes.filter((n) => n.type === 'custom_c');
  const execRegions = graph.nodes.filter((n) => n.type === 'exec_region');
  const periodicRegions = execRegions.filter((n) => n.params.regionKind === 'periodic');
  const needsAdcUartTick =
    uartNodes.length > 0 &&
    adcNodes.some((adc) => {
      if (getConnectedSources(graph, adc.id, 'soc').some((s) => s.type === 'timer_g')) return false;
      const dataTargets = getConnectedTargets(graph, adc.id, 'data');
      return (
        dataTargets.some((t) => t.type === 'uart') ||
        dataTargets
          .filter((t) => t.type === 'filter_lp')
          .some((f) => getConnectedTargets(graph, f.id, 'out').some((u) => u.type === 'uart'))
      );
    });
  const needsSysTick =
    systickNodes.length > 0 ||
    taskNodes.length > 0 ||
    periodicRegions.length > 0 ||
    needsAdcUartTick ||
    delayNodes.some((d) => d.params.mode !== 'BLOCKING');
  const autoSysTick = systickNodes.length === 0 && (periodicRegions.length > 0 || needsAdcUartTick);
  const pinNodes = graph.nodes.filter((n) => n.type.startsWith('pin_'));

  const assignments = extractPinAssignments('local', graph);
  const mainClock = clockNodes[0];
  const requestedMhz = Number(mainClock?.params.mclkMhz ?? 80);
  const usePll = requestedMhz > 32 && mainClock?.params.source !== 'SYSOSC';
  const pll = computeSyspllConfig(requestedMhz);
  const mclkMhz = usePll ? pll.actualMhz : Math.min(32, Math.max(4, requestedMhz));
  const mclkHz = mclkMhz * 1_000_000;
  // On MSPM0G3507: max ULPCLK (BUSCLK for UART/I2C/SPI/TIMG/TIMA) is 40 MHz -> divide MCLK by 2 when PLL > 40 MHz
  const busClkHz = usePll ? Math.floor(mclkHz / 2) : mclkHz;
  const gpioIrqPins = pinNodes.filter(
    (n) => n.type === 'pin_digital_in' && String(n.params.interrupt || 'NONE') !== 'NONE'
  );

  // ---------------- ti_msp_dl_config.h ----------------
  const hLines: string[] = [
    `/*`,
    ` * Generated deterministically (1:1) by MSP Low Code Studio`,
    ` * Project: ${projectName}`,
    ` * Target:  WeAct Studio MSPM0G3507SRHB (MCLK ${mclkMhz} MHz | BUSCLK ${busClkHz / 1_000_000} MHz)`,
    ` * SDK:     TI MSPM0 SDK DriverLib (CCS 21.0.0 / tiarmclang)`,
    ` * DRC:     ${drc.errors.length} error(s), ${drc.warnings.length} warning(s)`,
    ` */`,
    `#ifndef ti_msp_dl_config_h`,
    `#define ti_msp_dl_config_h`,
    ``,
  ];

  // Reflect fatal DRC errors directly into generated header so standalone CCS refuses invalid configs
  for (const err of drc.errors) {
    hLines.push(`#error "DRC [${err.code}]: ${err.message.replace(/"/g, "'")}"`);
  }
  if (drc.errors.length > 0) hLines.push(``);

  hLines.push(
    `#include <stdint.h>`,
    `#include <stdbool.h>`,
    `#include <ti/devices/msp/msp.h>`,
    `#include <ti/driverlib/driverlib.h>`,
    `#include <ti/driverlib/m0p/dl_core.h>`,
    ``,
    `#define CPUCLK_FREQ                            (${mclkHz}U)`,
    `#define BUSCLK_FREQ                            (${busClkHz}U)`,
    `#define POWER_STARTUP_DELAY                    (32U)`,
    ``
  );

  // Pins
  for (const node of pinNodes) {
    const id = sanitizeCIdent(node.label).toUpperCase();
    const pin = String(node.pin || node.params.pin || 'PA0').toUpperCase();
    const sig = String(node.signal || node.params.signal || 'GPIO_OUT');
    hLines.push(`/* Pin: ${node.label} -> ${pin} (${sig}) */`);
    hLines.push(`#define ${id}_PORT                     (GPIOA)`);
    hLines.push(`#define ${id}_PIN                      (${pinToDlPin(pin)})`);
    hLines.push(`#define ${id}_IOMUX                    (${pinToIomuxDefine(pin)})`);
    hLines.push(`#define ${id}_IOMUX_FUNC               (${pinToSignalPf(pin, sig)})`);
    hLines.push(``);
  }

  // Analog
  for (const node of adcNodes) {
    const id = sanitizeCIdent(node.label).toUpperCase();
    const inst = String(node.params.instance || 'ADC0');
    const ch = Math.max(0, Math.min(12, Number(node.params.channel ?? 0)));
    hLines.push(`#define ${id}_INST                     (${inst})`);
    hLines.push(`#define ${id}_INST_IRQHandler          (${inst}_IRQHandler)`);
    hLines.push(`#define ${id}_INST_INT_IRQN            (${inst}_INT_IRQn)`);
    hLines.push(`#define ${id}_ADCMEM_CH0               (DL_ADC12_MEM_IDX_0)`);
    hLines.push(`#define ${id}_INPUT_CHAN               (DL_ADC12_INPUT_CHAN_${ch})`);
    hLines.push(``);
  }
  for (const node of opaNodes) {
    hLines.push(`#define ${sanitizeCIdent(node.label).toUpperCase()}_INST                     (${String(node.params.instance || 'OPA0')})`);
  }
  for (const node of dacNodes) {
    hLines.push(`#define ${sanitizeCIdent(node.label).toUpperCase()}_INST                     (${String(node.params.instance || 'DAC0')})`);
  }
  for (const node of compNodes) {
    const id = sanitizeCIdent(node.label).toUpperCase();
    const inst = String(node.params.instance || 'COMP0');
    hLines.push(`#define ${id}_INST                     (${inst})`);
    hLines.push(`#define ${id}_INST_INT_IRQN            (${inst}_INT_IRQn)`);
  }
  if (opaNodes.length || dacNodes.length || compNodes.length) hLines.push(``);

  // Timers (computed accurately from BUSCLK or 32768 Hz LFCLK)
  for (const node of timerNodes) {
    const id = sanitizeCIdent(node.label).toUpperCase();
    const inst = String(node.params.instance || 'TIMG0');
    const periodMs = Math.max(1, Number(node.params.periodMs ?? 100));
    const useLf = node.params.clockSrc === 'LFCLK';
    const clkHz = useLf ? 32768 : busClkHz;
    const div = computeTimerDivider(clkHz, periodMs);
    hLines.push(`#define ${id}_INST                     (${inst})`);
    hLines.push(`#define ${id}_INST_INT_IRQN            (${inst}_INT_IRQn)`);
    hLines.push(`#define ${id}_LOAD_VALUE               (${div.loadVal}U)`);
    hLines.push(``);
  }

  // PWM (computed accurately from BUSCLK)
  for (const node of pwmNodes) {
    const id = sanitizeCIdent(node.label).toUpperCase();
    const inst = String(node.params.instance || 'TIMA0');
    const freqHz = Math.max(100, Number(node.params.freqHz ?? 10000));
    const alignCenter = node.params.alignMode === 'CENTER';
    const periodRaw = alignCenter ? Math.round(busClkHz / (2 * freqHz)) : Math.round(busClkHz / freqHz);
    const periodCounts = Math.max(1, Math.min(65535, periodRaw - 1));
    const dutyPct = Math.min(100, Math.max(0, Number(node.params.dutyPct ?? 50)));
    const ccVal = Math.round((periodCounts * dutyPct) / 100);
    hLines.push(`#define ${id}_INST                     (${inst})`);
    hLines.push(`#define ${id}_PERIOD_COUNTS            (${periodCounts}U)`);
    hLines.push(`#define ${id}_DEFAULT_CC               (${ccVal}U)`);
    hLines.push(``);
  }

  for (const node of systickNodes) {
    const id = sanitizeCIdent(node.label).toUpperCase();
    const tickMs = Math.max(1, Number(node.params.tickMs ?? 1));
    const reload = Math.min(0x00ffffff, Math.max(1, Math.round((mclkHz / 1000) * tickMs)));
    hLines.push(`#define ${id}_PERIOD_CYCLES            (${reload}U)`);
    hLines.push(``);
  }
  if (autoSysTick) {
    const reload = Math.min(0x00ffffff, Math.max(1, Math.round(mclkHz / 1000)));
    hLines.push(`#define SYSTICK_AUTO_PERIOD_CYCLES       (${reload}U)`);
    hLines.push(``);
  }

  for (const node of dmaNodes) {
    const id = sanitizeCIdent(node.label).toUpperCase();
    const ch = String(node.params.channel || 'DMA_CH0').replace('DMA_CH', '');
    hLines.push(`#define ${id}_CHAN_ID                  (${ch}U)`);
    hLines.push(`#define ${id}_TRANSFER_LEN             (${Math.max(1, Number(node.params.transferSize ?? 64))}U)`);
    hLines.push(``);
  }

  for (const node of rtcNodes) {
    const id = sanitizeCIdent(node.label).toUpperCase();
    hLines.push(`#define ${id}_ALARM_SECONDS            (${Math.max(0, Math.min(59, Number(node.params.alarmSeconds ?? 30)))}U)`);
    hLines.push(``);
  }

  // Communication (computed from exact BUSCLK = ULPCLK)
  for (const node of uartNodes) {
    const id = sanitizeCIdent(node.label).toUpperCase();
    const inst = String(node.params.instance || 'UART0');
    const baud = Math.max(1200, Number(node.params.baudRate ?? 115200));
    const divFloat = busClkHz / (16 * baud);
    let ibrd = Math.floor(divFloat);
    let fbrd = Math.round((divFloat - ibrd) * 64);
    if (fbrd >= 64) {
      ibrd += 1;
      fbrd = 0;
    }
    hLines.push(`#define ${id}_INST                     (${inst})`);
    hLines.push(`#define ${id}_BAUD_RATE                (${baud}U)`);
    hLines.push(`#define ${id}_IBRD_VAL                 (${ibrd}U)`);
    hLines.push(`#define ${id}_FBRD_VAL                 (${fbrd}U)`);
    hLines.push(`#define ${id}_INST_INT_IRQN            (${inst}_INT_IRQn)`);
    hLines.push(`extern volatile uint32_t g_${id}_tx_count;`);
    hLines.push(``);
  }

  for (const node of i2cNodes) {
    const id = sanitizeCIdent(node.label).toUpperCase();
    const inst = String(node.params.instance || 'I2C0');
    const khz = Math.max(10, Number(node.params.busSpeedKhz ?? 400));
    const tpr = Math.max(1, Math.round(busClkHz / (20 * khz * 1000)) - 1);
    hLines.push(`#define ${id}_INST                     (${inst})`);
    hLines.push(`#define ${id}_TIMER_PERIOD             (${tpr}U)`);
    hLines.push(``);
  }

  for (const node of spiNodes) {
    const id = sanitizeCIdent(node.label).toUpperCase();
    const inst = String(node.params.instance || 'SPI0');
    const mhz = Math.max(1, Number(node.params.bitRateMhz ?? 4));
    const scr = Math.max(0, Math.round(busClkHz / (2 * mhz * 1_000_000)) - 1);
    hLines.push(`#define ${id}_INST                     (${inst})`);
    hLines.push(`#define ${id}_BITRATE_SCR              (${scr}U)`);
    hLines.push(``);
  }

  for (const node of mcanNodes) {
    const id = sanitizeCIdent(node.label).toUpperCase();
    const inst = String(node.params.instance || 'CANFD0');
    hLines.push(`#define ${id}_INST                     (${inst})`);
    hLines.push(`#define ${id}_NOMINAL_KBPS             (${Number(node.params.nominalKbps ?? 500)}U)`);
    hLines.push(`#define ${id}_DATA_KBPS                (${Number(node.params.dataKbps ?? 2000)}U)`);
    hLines.push(``);
  }

  // Digital Logic Registers
  for (const r of ctrlRegNodes) {
    hLines.push(`extern volatile uint32_t g_${sanitizeCIdent(r.label)};`);
  }
  for (const r of statRegNodes) {
    hLines.push(`extern volatile uint32_t g_${sanitizeCIdent(r.label)};`);
  }
  if (ctrlRegNodes.length || statRegNodes.length) hLines.push(``);

  if (needsSysTick) {
    hLines.push(`extern volatile uint32_t g_systick_ms;`);
    hLines.push(``);
  }

  // Filters
  for (const node of filterNodes) {
    const id = sanitizeCIdent(node.label);
    const topo = String(node.params.topology || 'BIQUAD_IIR');
    if (topo === 'MOVING_AVG') {
      hLines.push(`typedef struct { int32_t buf[8]; uint8_t idx; int32_t sum; } ${id}_state_t;`);
    } else if (topo === 'BIQUAD_IIR') {
      hLines.push(`typedef struct { int32_t z1; int32_t z2; int32_t b0; int32_t b1; int32_t b2; int32_t a1; int32_t a2; } ${id}_state_t;`);
    } else {
      hLines.push(`typedef struct { int32_t state; int32_t alpha_q15; } ${id}_state_t;`);
    }
    hLines.push(`extern ${id}_state_t g_${id};`);
    hLines.push(`int32_t ${id}_apply(${id}_state_t *ctx, int32_t sample);`);
    hLines.push(``);
  }

  // PID Controllers
  for (const node of pidNodes) {
    const id = sanitizeCIdent(node.label);
    hLines.push(`typedef struct { float kp; float ki; float kd; float integral; float prev_err; float out_max; } ${id}_state_t;`);
    hLines.push(`extern ${id}_state_t g_${id};`);
    hLines.push(`float ${id}_step(${id}_state_t *ctx, float setpoint, float feedback, float dt_s);`);
    hLines.push(``);
  }

  // MathACL
  for (const node of mathaclNodes) {
    const id = sanitizeCIdent(node.label);
    hLines.push(`uint32_t ${id}_compute(uint32_t op1, uint32_t op2);`);
  }
  if (mathaclNodes.length > 0) hLines.push(``);

  // Logic gate prototypes (one per block!)
  for (const node of logicNodes) {
    const id = sanitizeCIdent(node.label);
    const is32 = node.params.width === '32-bit';
    if (node.type === 'logic_not') {
      hLines.push(`${is32 ? 'uint32_t' : 'bool'} ${id}_eval(${is32 ? 'uint32_t a' : 'bool a'});`);
    } else {
      hLines.push(`${is32 ? 'uint32_t' : 'bool'} ${id}_eval(${is32 ? 'uint32_t a, uint32_t b' : 'bool a, bool b'});`);
    }
  }
  if (logicNodes.length > 0) hLines.push(``);

  // Periodic Tasks, Execution Regions & Delays
  for (const node of taskNodes) {
    const id = sanitizeCIdent(node.label);
    hLines.push(`extern volatile bool g_${id}_due;`);
    hLines.push(`void ${id}_run(void);`);
  }
  for (const reg of periodicRegions) {
    const rid = sanitizeCIdent(reg.label);
    hLines.push(`extern volatile bool g_${rid}_due;`);
  }
  for (const node of delayNodes) {
    const id = sanitizeCIdent(node.label);
    hLines.push(node.params.mode === 'BLOCKING' ? `void ${id}_wait(void);` : `bool ${id}_elapsed(void);`);
  }
  if (taskNodes.length || periodicRegions.length || delayNodes.length) hLines.push(``);

  // Init prototypes
  hLines.push(`void SYSCFG_DL_init(void);`);
  hLines.push(`void SYSCFG_DL_SYSCTL_init(void);`);
  if (pinNodes.length > 0) hLines.push(`void SYSCFG_DL_GPIO_init(void);`);
  if (vrefNodes.length > 0) hLines.push(`void SYSCFG_DL_VREF_init(void);`);
  if (opaNodes.length > 0) hLines.push(`void SYSCFG_DL_OPA_init(void);`);
  if (adcNodes.length > 0) hLines.push(`void SYSCFG_DL_ADC12_init(void);`);
  if (dacNodes.length > 0) hLines.push(`void SYSCFG_DL_DAC12_init(void);`);
  if (compNodes.length > 0) hLines.push(`void SYSCFG_DL_COMP_init(void);`);
  if (timerNodes.length > 0 || pwmNodes.length > 0) hLines.push(`void SYSCFG_DL_Timer_init(void);`);
  if (systickNodes.length > 0 || autoSysTick) hLines.push(`void SYSCFG_DL_SYSTICK_init(void);`);
  if (dmaNodes.length > 0) hLines.push(`void SYSCFG_DL_DMA_init(void);`);
  if (rtcNodes.length > 0) hLines.push(`void SYSCFG_DL_RTC_init(void);`);
  if (mathaclNodes.length > 0) hLines.push(`void SYSCFG_DL_MATHACL_init(void);`);
  if (uartNodes.length > 0) hLines.push(`void SYSCFG_DL_UART_init(void);`);
  if (i2cNodes.length > 0) hLines.push(`void SYSCFG_DL_I2C_init(void);`);
  if (spiNodes.length > 0) hLines.push(`void SYSCFG_DL_SPI_init(void);`);
  if (mcanNodes.length > 0) hLines.push(`void SYSCFG_DL_MCAN_init(void);`);
  hLines.push(``, `#endif /* ti_msp_dl_config_h */`);

  // ---------------- ti_msp_dl_config.c ----------------
  const cLines: string[] = [`#include "ti_msp_dl_config.h"`, ``];

  if (usePll) {
    cLines.push(`static const DL_SYSCTL_SYSPLLConfig gSYSPLLConfig = {`);
    cLines.push(`    .inputFreq              = DL_SYSCTL_SYSPLL_INPUT_FREQ_16_32_MHZ,`);
    cLines.push(`    .rDivClk2x              = 3, /* f_CLK2X = (2 * ${pll.vcoMhz} MHz VCO) / (3 + 1) = ${pll.actualMhz} MHz */`);
    cLines.push(`    .rDivClk1               = 0,`);
    cLines.push(`    .rDivClk0               = 0,`);
    cLines.push(`    .enableCLK2x            = DL_SYSCTL_SYSPLL_CLK2X_ENABLE,`);
    cLines.push(`    .enableCLK1             = DL_SYSCTL_SYSPLL_CLK1_DISABLE,`);
    cLines.push(`    .enableCLK0             = DL_SYSCTL_SYSPLL_CLK0_DISABLE,`);
    cLines.push(`    .sysPLLMCLK             = DL_SYSCTL_SYSPLL_MCLK_CLK2X,`);
    cLines.push(`    .sysPLLRef              = DL_SYSCTL_SYSPLL_REF_SYSOSC,`);
    cLines.push(`    .qDiv                   = ${pll.qdiv},`);
    cLines.push(`    .pDiv                   = DL_SYSCTL_SYSPLL_PDIV_2,`);
    cLines.push(`};`, ``);
  }

  // Backing storage
  for (const r of ctrlRegNodes) {
    const id = sanitizeCIdent(r.label);
    const val = sanitizeCLiteral(String(r.params.initValue ?? '0x00'));
    cLines.push(`volatile uint32_t g_${id} = ${val}U;`);
  }
  for (const r of statRegNodes) {
    cLines.push(`volatile uint32_t g_${sanitizeCIdent(r.label)} = 0U;`);
  }
  if (ctrlRegNodes.length || statRegNodes.length) cLines.push(``);

  if (needsSysTick) {
    cLines.push(`volatile uint32_t g_systick_ms = 0U;`);
    for (const t of taskNodes) {
      cLines.push(`volatile bool g_${sanitizeCIdent(t.label)}_due = false;`);
    }
    for (const reg of periodicRegions) {
      cLines.push(`volatile bool g_${sanitizeCIdent(reg.label)}_due = false;`);
    }
    cLines.push(``);
  }
  for (const u of uartNodes) {
    cLines.push(`volatile uint32_t g_${sanitizeCIdent(u.label).toUpperCase()}_tx_count __attribute__((used)) = 0U;`);
  }
  if (uartNodes.length > 0) cLines.push(``);

  // Master init
  cLines.push(`void SYSCFG_DL_init(void) {`);
  cLines.push(`    SYSCFG_DL_SYSCTL_init();`);
  if (pinNodes.length > 0) cLines.push(`    SYSCFG_DL_GPIO_init();`);
  if (vrefNodes.length > 0) cLines.push(`    SYSCFG_DL_VREF_init();`);
  if (opaNodes.length > 0) cLines.push(`    SYSCFG_DL_OPA_init();`);
  if (adcNodes.length > 0) cLines.push(`    SYSCFG_DL_ADC12_init();`);
  if (dacNodes.length > 0) cLines.push(`    SYSCFG_DL_DAC12_init();`);
  if (compNodes.length > 0) cLines.push(`    SYSCFG_DL_COMP_init();`);
  if (timerNodes.length > 0 || pwmNodes.length > 0) cLines.push(`    SYSCFG_DL_Timer_init();`);
  if (dmaNodes.length > 0) cLines.push(`    SYSCFG_DL_DMA_init();`);
  if (rtcNodes.length > 0) cLines.push(`    SYSCFG_DL_RTC_init();`);
  if (mathaclNodes.length > 0) cLines.push(`    SYSCFG_DL_MATHACL_init();`);
  if (uartNodes.length > 0) cLines.push(`    SYSCFG_DL_UART_init();`);
  if (i2cNodes.length > 0) cLines.push(`    SYSCFG_DL_I2C_init();`);
  if (spiNodes.length > 0) cLines.push(`    SYSCFG_DL_SPI_init();`);
  if (mcanNodes.length > 0) cLines.push(`    SYSCFG_DL_MCAN_init();`);
  if (systickNodes.length > 0 || autoSysTick) cLines.push(`    SYSCFG_DL_SYSTICK_init();`);
  cLines.push(`}`, ``);

  // SYSCTL
  cLines.push(`void SYSCFG_DL_SYSCTL_init(void) {`);
  cLines.push(`    DL_SYSCTL_setBORThreshold(DL_SYSCTL_BOR_THRESHOLD_LEVEL_0);`);
  cLines.push(`    DL_SYSCTL_setPowerPolicyRUN0SLEEP0();`);
  if (usePll) {
    cLines.push(`    DL_SYSCTL_setFlashWaitState(DL_SYSCTL_FLASH_WAIT_STATE_2);`);
    cLines.push(`    DL_SYSCTL_setSYSOSCFreq(DL_SYSCTL_SYSOSC_FREQ_BASE);`);
    cLines.push(`    DL_SYSCTL_configSYSPLL((DL_SYSCTL_SYSPLLConfig *) &gSYSPLLConfig);`);
    cLines.push(`    DL_SYSCTL_setULPCLKDivider(DL_SYSCTL_ULPCLK_DIV_2);`);
    cLines.push(`    DL_SYSCTL_setMCLKSource(SYSOSC, HSCLK, DL_SYSCTL_HSCLK_SOURCE_SYSPLL);`);
  } else {
    cLines.push(`    DL_SYSCTL_setSYSOSCFreq(DL_SYSCTL_SYSOSC_FREQ_BASE);`);
  }
  cLines.push(`}`, ``);

  // GPIO
  if (pinNodes.length > 0) {
    cLines.push(`void SYSCFG_DL_GPIO_init(void) {`);
    cLines.push(`    DL_GPIO_reset(GPIOA);`);
    cLines.push(`    DL_GPIO_enablePower(GPIOA);`);
    cLines.push(`    delay_cycles(POWER_STARTUP_DELAY);`);
    for (const node of pinNodes) {
      const id = sanitizeCIdent(node.label).toUpperCase();
      if (node.type === 'pin_analog_in') {
        cLines.push(`    DL_GPIO_initPeripheralAnalogFunction(${id}_IOMUX);`);
      } else if (node.type === 'pin_digital_in') {
        const pull = String(node.params.pull || 'NONE');
        const res =
          pull === 'PULL_UP'
            ? 'DL_GPIO_RESISTOR_PULL_UP'
            : pull === 'PULL_DOWN'
              ? 'DL_GPIO_RESISTOR_PULL_DOWN'
              : 'DL_GPIO_RESISTOR_NONE';
        cLines.push(`    DL_GPIO_initDigitalInputFeatures(${id}_IOMUX, DL_GPIO_INVERSION_DISABLE, ${res}, DL_GPIO_HYSTERESIS_DISABLE, DL_GPIO_WAKEUP_DISABLE);`);
        const irqMode = String(node.params.interrupt || 'NONE');
        if (irqMode !== 'NONE') {
          const pin = String(node.pin || node.params.pin || 'PA0').toUpperCase();
          const dioNum = getPinMuxInfo(pin)?.dioNum ?? 0;
          const polEnum =
            irqMode === 'RISE'
              ? `DL_GPIO_PIN_${dioNum}_EDGE_RISE`
              : irqMode === 'FALL'
                ? `DL_GPIO_PIN_${dioNum}_EDGE_FALL`
                : `DL_GPIO_PIN_${dioNum}_EDGE_RISE_FALL`;
          const fn = dioNum < 16 ? 'DL_GPIO_setLowerPinsPolarity' : 'DL_GPIO_setUpperPinsPolarity';
          cLines.push(`    ${fn}(${id}_PORT, ${polEnum});`);
          cLines.push(`    DL_GPIO_clearInterruptStatus(${id}_PORT, ${id}_PIN);`);
          cLines.push(`    DL_GPIO_enableInterrupt(${id}_PORT, ${id}_PIN);`);
        }
      } else if (node.type === 'pin_digital_out') {
        const drv = node.params.driveStrength === 'HIGH' ? 'DL_GPIO_DRIVE_STRENGTH_HIGH' : 'DL_GPIO_DRIVE_STRENGTH_LOW';
        cLines.push(`    DL_GPIO_initDigitalOutputFeatures(${id}_IOMUX, DL_GPIO_INVERSION_DISABLE, DL_GPIO_RESISTOR_NONE, ${drv}, DL_GPIO_HIZ_DISABLE);`);
        cLines.push(
          String(node.params.initialState) === 'HIGH'
            ? `    DL_GPIO_setPins(${id}_PORT, ${id}_PIN);`
            : `    DL_GPIO_clearPins(${id}_PORT, ${id}_PIN);`
        );
        cLines.push(`    DL_GPIO_enableOutput(${id}_PORT, ${id}_PIN);`);
      } else if (node.type === 'pin_pwm_out') {
        cLines.push(`    DL_GPIO_initPeripheralOutputFunction(${id}_IOMUX, ${id}_IOMUX_FUNC);`);
        cLines.push(`    DL_GPIO_enableOutput(${id}_PORT, ${id}_PIN);`);
      } else if (node.type === 'pin_uart') {
        const sig = String(node.signal || node.params.signal || '').toUpperCase();
        if (sig.includes('RX') || sig.includes('CTS')) {
          cLines.push(`    DL_GPIO_initPeripheralInputFunction(${id}_IOMUX, ${id}_IOMUX_FUNC);`);
        } else {
          cLines.push(`    DL_GPIO_initPeripheralOutputFunction(${id}_IOMUX, ${id}_IOMUX_FUNC);`);
        }
      } else if (node.type === 'pin_uart_rx' || node.type === 'pin_mcan_rx') {
        cLines.push(`    DL_GPIO_initPeripheralInputFunction(${id}_IOMUX, ${id}_IOMUX_FUNC);`);
      } else if (node.type === 'pin_mcan_tx') {
        cLines.push(`    DL_GPIO_initPeripheralOutputFunction(${id}_IOMUX, ${id}_IOMUX_FUNC);`);
        cLines.push(`    DL_GPIO_enableOutput(${id}_PORT, ${id}_PIN);`);
      } else if (node.type === 'pin_i2c') {
        cLines.push(`    DL_GPIO_initPeripheralInputFunctionFeatures(${id}_IOMUX, ${id}_IOMUX_FUNC, DL_GPIO_INVERSION_DISABLE, DL_GPIO_RESISTOR_PULL_UP, DL_GPIO_HYSTERESIS_DISABLE, DL_GPIO_WAKEUP_DISABLE);`);
        cLines.push(`    DL_GPIO_enableHiZ(${id}_IOMUX);`);
      } else if (node.type === 'pin_spi') {
        const sig = String(node.signal || node.params.signal || '').toUpperCase();
        const spiSrc = getConnectedSources(graph, node.id, 'in')[0];
        const isPeripheral = spiSrc?.params.mode === 'PERIPHERAL';
        const isInputPin = isPeripheral ? !sig.includes('POCI') : sig.includes('POCI');
        if (isInputPin) {
          cLines.push(`    DL_GPIO_initPeripheralInputFunctionFeatures(${id}_IOMUX, ${id}_IOMUX_FUNC, DL_GPIO_INVERSION_DISABLE, DL_GPIO_RESISTOR_NONE, DL_GPIO_HYSTERESIS_DISABLE, DL_GPIO_WAKEUP_DISABLE);`);
        } else {
          cLines.push(`    DL_GPIO_initPeripheralOutputFunction(${id}_IOMUX, ${id}_IOMUX_FUNC);`);
          cLines.push(`    DL_GPIO_enableOutput(${id}_PORT, ${id}_PIN);`);
        }
      } else {
        cLines.push(`    DL_GPIO_initPeripheralInputFunctionFeatures(${id}_IOMUX, ${id}_IOMUX_FUNC, DL_GPIO_INVERSION_DISABLE, DL_GPIO_RESISTOR_NONE, DL_GPIO_HYSTERESIS_DISABLE, DL_GPIO_WAKEUP_DISABLE);`);
      }
    }
    if (gpioIrqPins.length > 0) {
      cLines.push(`    NVIC_EnableIRQ(GPIOA_INT_IRQn);`);
    }
    cLines.push(`}`, ``);
  }

  // VREF
  if (vrefNodes.length > 0) {
    const v = String(vrefNodes[0].params.voltage || '1.4V');
    const isExt = v === 'EXT';
    const vrefEnum = v === '2.5V' ? 'DL_VREF_BUFCONFIG_OUTPUT_2_5V' : 'DL_VREF_BUFCONFIG_OUTPUT_1_4V';
    cLines.push(`void SYSCFG_DL_VREF_init(void) {`);
    cLines.push(`    static const DL_VREF_ClockConfig clkCfg = {`);
    cLines.push(`        .clockSel    = DL_VREF_CLOCK_BUSCLK,`);
    cLines.push(`        .divideRatio = DL_VREF_CLOCK_DIVIDE_1,`);
    cLines.push(`    };`);
    cLines.push(`    static const DL_VREF_Config refCfg = {`);
    cLines.push(`        .vrefEnable     = ${isExt ? 'DL_VREF_ENABLE_DISABLE' : 'DL_VREF_ENABLE_ENABLE'},`);
    cLines.push(`        .bufConfig      = ${vrefEnum},`);
    cLines.push(`        .shModeEnable   = DL_VREF_SHMODE_DISABLE,`);
    cLines.push(`        .holdCycleCount = 0,`);
    cLines.push(`        .shCycleCount   = 0,`);
    cLines.push(`    };`);
    cLines.push(`    DL_VREF_reset(VREF);`);
    cLines.push(`    DL_VREF_enablePower(VREF);`);
    cLines.push(`    delay_cycles(POWER_STARTUP_DELAY);`);
    cLines.push(`    DL_VREF_setClockConfig(VREF, (DL_VREF_ClockConfig *) &clkCfg);`);
    cLines.push(`    DL_VREF_configReference(VREF, (DL_VREF_Config *) &refCfg);`);
    cLines.push(`}`, ``);
  }

  // OPA
  if (opaNodes.length > 0) {
    cLines.push(`void SYSCFG_DL_OPA_init(void) {`);
    for (const node of opaNodes) {
      const id = sanitizeCIdent(node.label).toUpperCase();
      const mode = String(node.params.mode || 'PGA');
      const g = Math.max(1, Number(node.params.gain || 4));
      let nsel = 'DL_OPA_NSEL_RTAP';
      let msel = 'DL_OPA_MSEL_GND';
      let gainEnum = `DL_OPA_GAIN_N${g - 1}_P${g}`;
      if (mode === 'BUFFER' || (mode === 'PGA' && g === 1)) {
        nsel = 'DL_OPA_NSEL_OUTPUT';
        msel = 'DL_OPA_MSEL_OPEN';
        gainEnum = 'DL_OPA_GAIN_N0_P1';
      } else if (mode === 'GENERAL') {
        nsel = 'DL_OPA_NSEL_IN0_NEG';
        msel = 'DL_OPA_MSEL_OPEN';
        gainEnum = 'DL_OPA_GAIN_N0_P1';
      }
      const gbw = node.params.gbwp === 'LOW' ? 'DL_OPA_GBW_LOW' : 'DL_OPA_GBW_HIGH';
      cLines.push(`    static const DL_OPA_Config cfg_${id} = {`);
      cLines.push(`        .pselChannel    = DL_OPA_PSEL_IN0_POS,`);
      cLines.push(`        .nselChannel    = ${nsel},`);
      cLines.push(`        .mselChannel    = ${msel},`);
      cLines.push(`        .gain           = ${gainEnum},`);
      cLines.push(`        .outputPinState = DL_OPA_OUTPUT_PIN_ENABLED,`);
      cLines.push(`        .choppingMode   = DL_OPA_CHOPPING_MODE_DISABLE,`);
      cLines.push(`    };`);
      cLines.push(`    DL_OPA_reset(${id}_INST);`);
      cLines.push(`    DL_OPA_enablePower(${id}_INST);`);
      cLines.push(`    delay_cycles(POWER_STARTUP_DELAY);`);
      cLines.push(`    DL_OPA_init(${id}_INST, (DL_OPA_Config *) &cfg_${id});`);
      cLines.push(`    DL_OPA_setGainBandwidth(${id}_INST, ${gbw});`);
      if (node.params.railToRail !== false) {
        cLines.push(`    DL_OPA_enableRailToRailInput(${id}_INST);`);
      }
      cLines.push(`    DL_OPA_enable(${id}_INST);`);
    }
    cLines.push(`}`, ``);
  }

  // ADC12
  if (adcNodes.length > 0) {
    cLines.push(`void SYSCFG_DL_ADC12_init(void) {`);
    for (const node of adcNodes) {
      const id = sanitizeCIdent(node.label).toUpperCase();
      const res = String(node.params.resolution || '12-bit');
      const resEnum =
        res === '8-bit'
          ? 'DL_ADC12_SAMP_CONV_RES_8_BIT'
          : res === '10-bit'
            ? 'DL_ADC12_SAMP_CONV_RES_10_BIT'
            : 'DL_ADC12_SAMP_CONV_RES_12_BIT';
      const vrefConnected = getConnectedSources(graph, node.id, 'vref').length > 0;
      const vrefSrc = String(node.params.vrefSource || 'VREF_INTERNAL');
      const vrefSel =
        vrefSrc === 'VREF_EXT'
          ? 'DL_ADC12_REFERENCE_VOLTAGE_EXTREF'
          : vrefConnected || vrefSrc === 'VREF_INTERNAL'
            ? 'DL_ADC12_REFERENCE_VOLTAGE_INTREF'
            : 'DL_ADC12_REFERENCE_VOLTAGE_VDDA';
      const socSources = getConnectedSources(graph, node.id, 'soc');
      const isHwTriggered = socSources.some((s) => s.type === 'timer_g');
      const trigSrcEnum = isHwTriggered ? 'DL_ADC12_TRIG_SRC_EVENT' : 'DL_ADC12_TRIG_SRC_SOFTWARE';
      const repeatModeEnum = isHwTriggered ? 'DL_ADC12_REPEAT_MODE_ENABLED' : 'DL_ADC12_REPEAT_MODE_ENABLED';
      const avg = Number(node.params.averaging || 1);
      const avgEnum = avg > 1 ? 'DL_ADC12_AVERAGING_MODE_ENABLED' : 'DL_ADC12_AVERAGING_MODE_DISABLED';
      cLines.push(`    static const DL_ADC12_ClockConfig clk_${id} = {`);
      cLines.push(`        .clockSel    = DL_ADC12_CLOCK_SYSOSC,`);
      cLines.push(`        .divideRatio = DL_ADC12_CLOCK_DIVIDE_8,`);
      cLines.push(`        .freqRange   = DL_ADC12_CLOCK_FREQ_RANGE_24_TO_32,`);
      cLines.push(`    };`);
      cLines.push(`    DL_ADC12_reset(${id}_INST);`);
      cLines.push(`    DL_ADC12_enablePower(${id}_INST);`);
      cLines.push(`    delay_cycles(POWER_STARTUP_DELAY);`);
      cLines.push(`    DL_ADC12_setClockConfig(${id}_INST, (DL_ADC12_ClockConfig *) &clk_${id});`);
      cLines.push(`    DL_ADC12_initSingleSample(${id}_INST, ${repeatModeEnum}, DL_ADC12_SAMPLING_SOURCE_AUTO, ${trigSrcEnum}, ${resEnum}, DL_ADC12_SAMP_CONV_DATA_FORMAT_UNSIGNED);`);
      if (isHwTriggered) {
        cLines.push(`    DL_ADC12_setSubscriberChanID(${id}_INST, 1U);`);
      }
      if (avg > 1) {
        cLines.push(`    DL_ADC12_configHwAverage(${id}_INST, DL_ADC12_HW_AVG_NUM_ACC_${avg}, DL_ADC12_HW_AVG_DEN_DIV_BY_${avg});`);
      }
      cLines.push(`    DL_ADC12_setSampleTime0(${id}_INST, ${Math.min(1023, Math.max(1, Math.round(Number(node.params.sampleTimeNs ?? 500) / 250)))}U);`);
      cLines.push(`    DL_ADC12_configConversionMem(${id}_INST, ${id}_ADCMEM_CH0, ${id}_INPUT_CHAN, ${vrefSel}, DL_ADC12_SAMPLE_TIMER_SOURCE_SCOMP0, ${avgEnum}, DL_ADC12_BURN_OUT_SOURCE_DISABLED, DL_ADC12_TRIGGER_MODE_AUTO_NEXT, DL_ADC12_WINDOWS_COMP_MODE_DISABLED);`);
      if (node.params.enableIrq !== false) {
        cLines.push(`    DL_ADC12_clearInterruptStatus(${id}_INST, DL_ADC12_INTERRUPT_MEM0_RESULT_LOADED);`);
        cLines.push(`    DL_ADC12_enableInterrupt(${id}_INST, DL_ADC12_INTERRUPT_MEM0_RESULT_LOADED);`);
        cLines.push(`    NVIC_EnableIRQ(${id}_INST_INT_IRQN);`);
      }
      cLines.push(`    DL_ADC12_enableConversions(${id}_INST);`);
    }
    cLines.push(`}`, ``);
  }

  // DAC12
  if (dacNodes.length > 0) {
    cLines.push(`void SYSCFG_DL_DAC12_init(void) {`);
    for (const node of dacNodes) {
      const id = sanitizeCIdent(node.label).toUpperCase();
      const hasVref = getConnectedSources(graph, node.id, 'vref').length > 0;
      const srEnum = mapDacSampleRate(node.params.sampleRateKsps as string | number);
      cLines.push(`    static const DL_DAC12_Config cfg_${id} = {`);
      cLines.push(`        .outputEnable              = DL_DAC12_OUTPUT_ENABLED,`);
      cLines.push(`        .resolution                = DL_DAC12_RESOLUTION_12BIT,`);
      cLines.push(`        .representation            = DL_DAC12_REPRESENTATION_BINARY,`);
      cLines.push(`        .voltageReferenceSource    = ${hasVref ? 'DL_DAC12_VREF_SOURCE_VEREFP_VEREFN' : 'DL_DAC12_VREF_SOURCE_VDDA_VSSA'},`);
      cLines.push(`        .amplifierSetting          = ${node.params.outputBuffer !== false ? 'DL_DAC12_AMP_ON' : 'DL_DAC12_AMP_OFF_0V'},`);
      cLines.push(`        .fifoEnable                = DL_DAC12_FIFO_DISABLED,`);
      cLines.push(`        .fifoTriggerSource         = DL_DAC12_FIFO_TRIGGER_SAMPLETIMER,`);
      cLines.push(`        .dmaTriggerEnable          = DL_DAC12_DMA_TRIGGER_DISABLED,`);
      cLines.push(`        .dmaTriggerThreshold       = DL_DAC12_FIFO_THRESHOLD_ONE_QTR_EMPTY,`);
      cLines.push(`        .sampleTimeGeneratorEnable = DL_DAC12_SAMPLETIMER_ENABLE,`);
      cLines.push(`        .sampleRate                = ${srEnum},`);
      cLines.push(`    };`);
      cLines.push(`    DL_DAC12_reset(${id}_INST);`);
      cLines.push(`    DL_DAC12_enablePower(${id}_INST);`);
      cLines.push(`    delay_cycles(POWER_STARTUP_DELAY);`);
      cLines.push(`    DL_DAC12_init(${id}_INST, (DL_DAC12_Config *) &cfg_${id});`);
      cLines.push(`    DL_DAC12_enable(${id}_INST);`);
    }
    cLines.push(`}`, ``);
  }

  // COMP
  if (compNodes.length > 0) {
    cLines.push(`void SYSCFG_DL_COMP_init(void) {`);
    for (const node of compNodes) {
      const id = sanitizeCIdent(node.label).toUpperCase();
      const hyst = String(node.params.hysteresis || '20mV');
      const hystEnum =
        hyst === 'NONE'
          ? 'DL_COMP_HYSTERESIS_NONE'
          : hyst === '10mV'
            ? 'DL_COMP_HYSTERESIS_10'
            : hyst === '30mV'
              ? 'DL_COMP_HYSTERESIS_30'
              : 'DL_COMP_HYSTERESIS_20';
      const speedEnum = node.params.speedMode === 'ULP' ? 'DL_COMP_MODE_ULP' : 'DL_COMP_MODE_FAST';
      cLines.push(`    static const DL_COMP_Config cfg_${id} = {`);
      cLines.push(`        .channelEnable = DL_COMP_ENABLE_CHANNEL_POS,`);
      cLines.push(`        .mode          = ${speedEnum},`);
      cLines.push(`        .negChannel    = DL_COMP_IMSEL_CHANNEL_0,`);
      cLines.push(`        .posChannel    = DL_COMP_IPSEL_CHANNEL_0,`);
      cLines.push(`        .hysteresis    = ${hystEnum},`);
      cLines.push(`        .polarity      = DL_COMP_POLARITY_NON_INV,`);
      cLines.push(`    };`);
      cLines.push(`    DL_COMP_reset(${id}_INST);`);
      cLines.push(`    DL_COMP_enablePower(${id}_INST);`);
      cLines.push(`    delay_cycles(POWER_STARTUP_DELAY);`);
      cLines.push(`    DL_COMP_init(${id}_INST, (DL_COMP_Config *) &cfg_${id});`);
      if (getConnectedTargets(graph, node.id, 'isr').some((n) => n.type === 'isr_event')) {
        cLines.push(`    DL_COMP_clearInterruptStatus(${id}_INST, DL_COMP_INTERRUPT_OUTPUT_EDGE);`);
        cLines.push(`    DL_COMP_enableInterrupt(${id}_INST, DL_COMP_INTERRUPT_OUTPUT_EDGE);`);
        cLines.push(`    NVIC_EnableIRQ(${id}_INST_INT_IRQN);`);
      }
      cLines.push(`    DL_COMP_enable(${id}_INST);`);
    }
    cLines.push(`}`, ``);
  }

  // Timers & PWM (using EXACT DL_TimerG_* vs DL_TimerA_* APIs!)
  if (timerNodes.length > 0 || pwmNodes.length > 0) {
    cLines.push(`void SYSCFG_DL_Timer_init(void) {`);
    for (const node of timerNodes) {
      const id = sanitizeCIdent(node.label).toUpperCase();
      const periodMs = Math.max(1, Number(node.params.periodMs ?? 100));
      const useLf = node.params.clockSrc === 'LFCLK';
      const div = computeTimerDivider(useLf ? 32768 : busClkHz, periodMs);
      cLines.push(`    static const DL_TimerG_ClockConfig clk_${id} = {`);
      cLines.push(`        .clockSel    = ${useLf ? 'DL_TIMER_CLOCK_LFCLK' : 'DL_TIMER_CLOCK_BUSCLK'},`);
      cLines.push(`        .divideRatio = ${div.divRatioEnum},`);
      cLines.push(`        .prescale    = ${div.prescale}U,`);
      cLines.push(`    };`);
      cLines.push(`    static const DL_TimerG_TimerConfig cfg_${id} = {`);
      cLines.push(`        .period     = ${id}_LOAD_VALUE,`);
      cLines.push(`        .timerMode  = ${node.params.autoReload !== false ? 'DL_TIMER_TIMER_MODE_PERIODIC' : 'DL_TIMER_TIMER_MODE_ONE_SHOT'},`);
      cLines.push(`        .startTimer = DL_TIMER_START,`);
      cLines.push(`    };`);
      cLines.push(`    DL_TimerG_reset(${id}_INST);`);
      cLines.push(`    DL_TimerG_enablePower(${id}_INST);`);
      cLines.push(`    delay_cycles(POWER_STARTUP_DELAY);`);
      cLines.push(`    DL_TimerG_setClockConfig(${id}_INST, (DL_TimerG_ClockConfig *) &clk_${id});`);
      cLines.push(`    DL_TimerG_initTimerMode(${id}_INST, (DL_TimerG_TimerConfig *) &cfg_${id});`);
      const tcTargets = getConnectedTargets(graph, node.id, 'tc');
      if (tcTargets.some((t) => t.type === 'adc12' || t.type === 'dma')) {
        cLines.push(`    DL_TimerG_setPublisherChanID(${id}_INST, DL_TIMER_PUBLISHER_INDEX_0, 1U);`);
        cLines.push(`    DL_TimerG_enableEvent(${id}_INST, DL_TIMER_EVENT_ROUTE_1, DL_TIMER_EVENT_ZERO_EVENT);`);
      }
      cLines.push(`    DL_TimerG_clearInterruptStatus(${id}_INST, DL_TIMERG_INTERRUPT_ZERO_EVENT);`);
      cLines.push(`    DL_TimerG_enableInterrupt(${id}_INST, DL_TIMERG_INTERRUPT_ZERO_EVENT);`);
      cLines.push(`    NVIC_EnableIRQ(${id}_INST_INT_IRQN);`);
      cLines.push(`    DL_TimerG_enableClock(${id}_INST);`);
      cLines.push(`    DL_TimerG_startCounter(${id}_INST);`);
    }
    for (const node of pwmNodes) {
      const id = sanitizeCIdent(node.label).toUpperCase();
      const inst = String(node.params.instance || 'TIMA0').toUpperCase();
      const isTimG = inst.startsWith('TIMG');
      const api = isTimG ? 'DL_TimerG' : 'DL_TimerA';
      const ccEnum = node.params.ccChannel === 'CC1' ? 'DL_TIMER_CC_1_INDEX' : 'DL_TIMER_CC_0_INDEX';
      const outMode = node.params.ccChannel === 'CC1' ? 'DL_TIMER_CC_OCTL_INIT_VAL_LOW' : 'DL_TIMER_CC_OCTL_INIT_VAL_LOW';
      const alignEnum =
        node.params.alignMode === 'CENTER'
          ? 'DL_TIMER_PWM_MODE_CENTER_ALIGN'
          : 'DL_TIMER_PWM_MODE_EDGE_ALIGN';
      cLines.push(`    static const ${api}_ClockConfig clk_${id} = {`);
      cLines.push(`        .clockSel    = DL_TIMER_CLOCK_BUSCLK,`);
      cLines.push(`        .divideRatio = DL_TIMER_CLOCK_DIVIDE_1,`);
      cLines.push(`        .prescale    = 0U,`);
      cLines.push(`    };`);
      cLines.push(`    static const ${api}_PWMConfig cfg_${id} = {`);
      cLines.push(`        .pwmMode           = ${alignEnum},`);
      cLines.push(`        .period            = ${id}_PERIOD_COUNTS,`);
      if (!isTimG) {
        cLines.push(`        .isTimerWithFourCC = ${inst === 'TIMA0' ? 'true' : 'false'},`);
      }
      cLines.push(`        .startTimer        = DL_TIMER_START,`);
      cLines.push(`    };`);
      cLines.push(`    ${api}_reset(${id}_INST);`);
      cLines.push(`    ${api}_enablePower(${id}_INST);`);
      cLines.push(`    delay_cycles(POWER_STARTUP_DELAY);`);
      cLines.push(`    ${api}_setClockConfig(${id}_INST, (${api}_ClockConfig *) &clk_${id});`);
      cLines.push(`    ${api}_initPWMMode(${id}_INST, (${api}_PWMConfig *) &cfg_${id});`);
      cLines.push(`    ${api}_setCaptureCompareOutCtl(${id}_INST, ${outMode}, DL_TIMER_CC_OCTL_INV_OUT_DISABLED, DL_TIMER_CC_OCTL_SRC_FUNCVAL, ${ccEnum});`);
      cLines.push(`    ${api}_setCaptureCompareUpdateMethod(${id}_INST, DL_TIMER_CC_UPDATE_METHOD_IMMEDIATE, ${ccEnum});`);
      cLines.push(`    ${api}_setCaptureCompareValue(${id}_INST, ${id}_DEFAULT_CC, ${ccEnum});`);
      const hasPwm1 = getConnectedTargets(graph, node.id, 'pwm1').length > 0;
      if (hasPwm1 && ccEnum !== 'DL_TIMER_CC_1_INDEX') {
        cLines.push(`    ${api}_setCaptureCompareOutCtl(${id}_INST, DL_TIMER_CC_OCTL_INIT_VAL_LOW, DL_TIMER_CC_OCTL_INV_OUT_DISABLED, DL_TIMER_CC_OCTL_SRC_FUNCVAL, DL_TIMER_CC_1_INDEX);`);
        cLines.push(`    ${api}_setCaptureCompareUpdateMethod(${id}_INST, DL_TIMER_CC_UPDATE_METHOD_IMMEDIATE, DL_TIMER_CC_1_INDEX);`);
        cLines.push(`    ${api}_setCaptureCompareValue(${id}_INST, ${id}_DEFAULT_CC, DL_TIMER_CC_1_INDEX);`);
      }
      if (getConnectedTargets(graph, node.id, 'isr').some((n) => n.type === 'isr_event')) {
        const irqFlag = isTimG ? 'DL_TIMERG_INTERRUPT_ZERO_EVENT' : 'DL_TIMERA_INTERRUPT_ZERO_EVENT';
        cLines.push(`    ${api}_enableInterrupt(${id}_INST, ${irqFlag});`);
        cLines.push(`    NVIC_EnableIRQ(${inst}_INT_IRQn);`);
      }
      cLines.push(`    ${api}_enableClock(${id}_INST);`);
      cLines.push(`    ${api}_startCounter(${id}_INST);`);
    }
    cLines.push(`}`, ``);
  }

  // SysTick (explicit block or auto-enabled by periodic execution regions)
  if (systickNodes.length > 0) {
    const st = systickNodes[0];
    const id = sanitizeCIdent(st.label).toUpperCase();
    cLines.push(`void SYSCFG_DL_SYSTICK_init(void) {`);
    if (st.params.enableIrq !== false) {
      cLines.push(`    DL_SYSTICK_config(${id}_PERIOD_CYCLES);`);
    } else {
      cLines.push(`    DL_SYSTICK_setPeriod(${id}_PERIOD_CYCLES);`);
      cLines.push(`    DL_SYSTICK_enable();`);
    }
    cLines.push(`}`, ``);
    if (st.params.enableIrq !== false) {
      cLines.push(`void SysTick_Handler(void) {`);
      cLines.push(`    g_systick_ms++;`);
      for (const t of taskNodes) {
        const tid = sanitizeCIdent(t.label);
        const p = Math.max(1, Number(t.params.periodMs ?? 10));
        cLines.push(`    if ((g_systick_ms % ${p}U) == 0U) {`);
        cLines.push(`        g_${tid}_due = true;`);
        cLines.push(`    }`);
      }
      for (const reg of periodicRegions) {
        const rid = sanitizeCIdent(reg.label);
        const p = Math.max(1, Number(reg.params.periodMs ?? 1000));
        cLines.push(`    if ((g_systick_ms % ${p}U) == 0U) {`);
        cLines.push(`        g_${rid}_due = true;`);
        cLines.push(`    }`);
      }
      cLines.push(`}`, ``);
    }
  } else if (autoSysTick) {
    cLines.push(`void SYSCFG_DL_SYSTICK_init(void) {`);
    cLines.push(`    DL_SYSTICK_config(SYSTICK_AUTO_PERIOD_CYCLES);`);
    cLines.push(`}`, ``);
    cLines.push(`void SysTick_Handler(void) {`);
    cLines.push(`    g_systick_ms++;`);
    for (const reg of periodicRegions) {
      const rid = sanitizeCIdent(reg.label);
      const p = Math.max(1, Number(reg.params.periodMs ?? 1000));
      cLines.push(`    if ((g_systick_ms % ${p}U) == 0U) {`);
      cLines.push(`        g_${rid}_due = true;`);
      cLines.push(`    }`);
    }
    cLines.push(`}`, ``);
  }

  // DMA
  if (dmaNodes.length > 0) {
    cLines.push(`void SYSCFG_DL_DMA_init(void) {`);
    for (const node of dmaNodes) {
      const id = sanitizeCIdent(node.label).toUpperCase();
      const mode = String(node.params.mode || 'REPEAT_SINGLE');
      const modeEnum =
        mode === 'SINGLE'
          ? 'DL_DMA_SINGLE_TRANSFER_MODE'
          : mode === 'BLOCK'
            ? 'DL_DMA_SINGLE_BLOCK_TRANSFER_MODE'
            : 'DL_DMA_FULL_CH_REPEAT_SINGLE_TRANSFER_MODE';
      const trig = mapDmaTrigger(String(node.params.triggerSource || 'ADC0'));
      cLines.push(`    static const DL_DMA_Config cfg_${id} = {`);
      cLines.push(`        .transferMode   = ${modeEnum},`);
      cLines.push(`        .extendedMode   = DL_DMA_NORMAL_MODE,`);
      cLines.push(`        .destIncrement  = DL_DMA_ADDR_INCREMENT,`);
      cLines.push(`        .srcIncrement   = DL_DMA_ADDR_UNCHANGED,`);
      cLines.push(`        .destWidth      = DL_DMA_WIDTH_HALF_WORD,`);
      cLines.push(`        .srcWidth       = DL_DMA_WIDTH_HALF_WORD,`);
      cLines.push(`        .trigger        = ${trig.enumName},`);
      cLines.push(`        .triggerType    = ${trig.triggerType},`);
      cLines.push(`    };`);
      cLines.push(`    DL_DMA_initChannel(DMA, ${id}_CHAN_ID, (DL_DMA_Config *) &cfg_${id});`);
      cLines.push(`    DL_DMA_setTransferSize(DMA, ${id}_CHAN_ID, ${id}_TRANSFER_LEN);`);
      if (getConnectedTargets(graph, node.id, 'done').some((n) => n.type === 'isr_event')) {
        cLines.push(`    DL_DMA_enableInterrupt(DMA, DL_DMA_INTERRUPT_CHANNEL0 << ${id}_CHAN_ID);`);
        cLines.push(`    NVIC_EnableIRQ(DMA_INT_IRQn);`);
      }
      cLines.push(`    DL_DMA_enableChannel(DMA, ${id}_CHAN_ID);`);
    }
    cLines.push(`}`, ``);
  }

  // RTC
  if (rtcNodes.length > 0) {
    const node = rtcNodes[0];
    const id = sanitizeCIdent(node.label).toUpperCase();
    const isBcd = node.params.format === 'BCD';
    cLines.push(`void SYSCFG_DL_RTC_init(void) {`);
    cLines.push(`    static const DL_RTC_Calendar initCal = {`);
    cLines.push(`        .seconds    = 0x00,`);
    cLines.push(`        .minutes    = 0x00,`);
    cLines.push(`        .hours      = 0x00,`);
    cLines.push(`        .dayOfWeek  = 0x01,`);
    cLines.push(`        .dayOfMonth = 0x01,`);
    cLines.push(`        .month      = 0x01,`);
    cLines.push(`        .year       = ${isBcd ? '0x2026' : '2026'},`);
    cLines.push(`    };`);
    cLines.push(`    DL_RTC_enablePower(RTC);`);
    cLines.push(`    delay_cycles(POWER_STARTUP_DELAY);`);
    cLines.push(`    DL_RTC_setClockDivider(RTC, DL_RTC_CLOCK_DIVIDE_1);`);
    cLines.push(`    DL_RTC_initCalendar(RTC, (DL_RTC_Calendar *) &initCal, ${isBcd ? 'DL_RTC_FORMAT_BCD' : 'DL_RTC_FORMAT_BINARY'});`);
    cLines.push(`    DL_RTC_enableInterrupt(RTC, DL_RTC_INTERRUPT_CALENDAR_ALARM1);`);
    cLines.push(`    DL_RTC_enableClockControl(RTC);`);
    cLines.push(`    NVIC_EnableIRQ(RTC_INT_IRQn);`);
    cLines.push(`    (void)${id}_ALARM_SECONDS;`);
    cLines.push(`}`, ``);
  }

  // MATHACL (real operation-specific APIs + waitForOperation!)
  if (mathaclNodes.length > 0) {
    cLines.push(`void SYSCFG_DL_MATHACL_init(void) {`);
    cLines.push(`    DL_MathACL_reset(MATHACL);`);
    cLines.push(`    DL_MathACL_enablePower(MATHACL);`);
    cLines.push(`    delay_cycles(POWER_STARTUP_DELAY);`);
    cLines.push(`}`, ``);
    for (const node of mathaclNodes) {
      const id = sanitizeCIdent(node.label);
      const op = String(node.params.operation || 'SQRT');
      const qType = node.params.format === 'IQ24' ? 'DL_MATHACL_Q_TYPE_Q24' : 'DL_MATHACL_Q_TYPE_Q15';
      const opEnum =
        op === 'SINCOS'
          ? 'DL_MATHACL_OP_TYPE_SINCOS'
          : op === 'DIV'
            ? 'DL_MATHACL_OP_TYPE_DIV'
            : op === 'ATAN2'
              ? 'DL_MATHACL_OP_TYPE_ATAN2'
              : 'DL_MATHACL_OP_TYPE_SQRT';
      cLines.push(`uint32_t ${id}_compute(uint32_t op1, uint32_t op2) {`);
      cLines.push(`    static const DL_MathACL_operationConfig cfg = {`);
      cLines.push(`        .opType      = ${opEnum},`);
      cLines.push(`        .opSign      = DL_MATHACL_OPSIGN_UNSIGNED,`);
      cLines.push(`        .iterations  = 31,`);
      cLines.push(`        .scaleFactor = 0,`);
      cLines.push(`        .qType       = ${qType},`);
      cLines.push(`    };`);
      if (op === 'DIV') {
        cLines.push(`    DL_MathACL_startDivOperation(MATHACL, &cfg, op1, op2);`);
      } else if (op === 'SINCOS') {
        cLines.push(`    (void)op2;`);
        cLines.push(`    DL_MathACL_startSinCosOperation(MATHACL, &cfg, op1);`);
      } else if (op === 'ATAN2') {
        cLines.push(`    DL_MathACL_startAtan2Operation(MATHACL, &cfg, op1, op2);`);
      } else {
        cLines.push(`    (void)op2;`);
        cLines.push(`    DL_MathACL_startSqrtOperation(MATHACL, &cfg, op1);`);
      }
      cLines.push(`    DL_MathACL_waitForOperation(MATHACL);`);
      cLines.push(`    return DL_MathACL_getResultOne(MATHACL);`);
      cLines.push(`}`, ``);
    }
  }

  // UART
  if (uartNodes.length > 0) {
    cLines.push(`void SYSCFG_DL_UART_init(void) {`);
    for (const node of uartNodes) {
      const id = sanitizeCIdent(node.label).toUpperCase();
      const parity = String(node.params.parity || 'NONE');
      const parityEnum =
        parity === 'EVEN'
          ? 'DL_UART_MAIN_PARITY_EVEN'
          : parity === 'ODD'
            ? 'DL_UART_MAIN_PARITY_ODD'
            : 'DL_UART_MAIN_PARITY_NONE';
      const wordEnum =
        String(node.params.dataBits || '8') === '7'
          ? 'DL_UART_MAIN_WORD_LENGTH_7_BITS'
          : 'DL_UART_MAIN_WORD_LENGTH_8_BITS';
      const stopEnum =
        String(node.params.stopBits || '1') === '2'
          ? 'DL_UART_MAIN_STOP_BITS_TWO'
          : 'DL_UART_MAIN_STOP_BITS_ONE';
      cLines.push(`    static const DL_UART_Main_ClockConfig clk_${id} = {`);
      cLines.push(`        .clockSel    = DL_UART_MAIN_CLOCK_BUSCLK,`);
      cLines.push(`        .divideRatio = DL_UART_MAIN_CLOCK_DIVIDE_RATIO_1,`);
      cLines.push(`    };`);
      cLines.push(`    static const DL_UART_Main_Config cfg_${id} = {`);
      cLines.push(`        .mode        = DL_UART_MAIN_MODE_NORMAL,`);
      cLines.push(`        .direction   = DL_UART_MAIN_DIRECTION_TX_RX,`);
      cLines.push(`        .flowControl = DL_UART_MAIN_FLOW_CONTROL_NONE,`);
      cLines.push(`        .parity      = ${parityEnum},`);
      cLines.push(`        .wordLength  = ${wordEnum},`);
      cLines.push(`        .stopBits    = ${stopEnum},`);
      cLines.push(`    };`);
      cLines.push(`    DL_UART_Main_reset(${id}_INST);`);
      cLines.push(`    DL_UART_Main_enablePower(${id}_INST);`);
      cLines.push(`    delay_cycles(POWER_STARTUP_DELAY);`);
      cLines.push(`    DL_UART_Main_setClockConfig(${id}_INST, (DL_UART_Main_ClockConfig *) &clk_${id});`);
      cLines.push(`    DL_UART_Main_init(${id}_INST, (DL_UART_Main_Config *) &cfg_${id});`);
      cLines.push(`    DL_UART_Main_setOversampling(${id}_INST, DL_UART_OVERSAMPLING_RATE_16X);`);
      cLines.push(`    DL_UART_Main_setBaudRateDivisor(${id}_INST, ${id}_IBRD_VAL, ${id}_FBRD_VAL);`);
      if (getConnectedTargets(graph, node.id, 'isr').some((n) => n.type === 'isr_event')) {
        cLines.push(`    DL_UART_Main_clearInterruptStatus(${id}_INST, DL_UART_MAIN_INTERRUPT_RX);`);
        cLines.push(`    DL_UART_Main_enableInterrupt(${id}_INST, DL_UART_MAIN_INTERRUPT_RX);`);
        cLines.push(`    NVIC_EnableIRQ(${id}_INST_INT_IRQN);`);
      }
      cLines.push(`    DL_UART_Main_enableFIFOs(${id}_INST);`);
      cLines.push(`    DL_UART_Main_enable(${id}_INST);`);
    }
    cLines.push(`}`, ``);
  }

  // I2C
  if (i2cNodes.length > 0) {
    cLines.push(`void SYSCFG_DL_I2C_init(void) {`);
    for (const node of i2cNodes) {
      const id = sanitizeCIdent(node.label).toUpperCase();
      cLines.push(`    static const DL_I2C_ClockConfig clk_${id} = {`);
      cLines.push(`        .clockSel    = DL_I2C_CLOCK_BUSCLK,`);
      cLines.push(`        .divideRatio = DL_I2C_CLOCK_DIVIDE_1,`);
      cLines.push(`    };`);
      cLines.push(`    DL_I2C_reset(${id}_INST);`);
      cLines.push(`    DL_I2C_enablePower(${id}_INST);`);
      cLines.push(`    delay_cycles(POWER_STARTUP_DELAY);`);
      cLines.push(`    DL_I2C_setClockConfig(${id}_INST, (DL_I2C_ClockConfig *) &clk_${id});`);
      cLines.push(`    DL_I2C_setAnalogGlitchFilterPulseWidth(${id}_INST, DL_I2C_ANALOG_GLITCH_FILTER_WIDTH_50NS);`);
      if (String(node.params.role || 'CONTROLLER') === 'TARGET') {
        cLines.push(`    DL_I2C_enableTarget(${id}_INST);`);
      } else {
        cLines.push(`    DL_I2C_resetControllerTransfer(${id}_INST);`);
        cLines.push(`    DL_I2C_setTimerPeriod(${id}_INST, ${id}_TIMER_PERIOD);`);
        cLines.push(`    DL_I2C_enableController(${id}_INST);`);
      }
    }
    cLines.push(`}`, ``);
  }

  // SPI
  if (spiNodes.length > 0) {
    cLines.push(`void SYSCFG_DL_SPI_init(void) {`);
    for (const node of spiNodes) {
      const id = sanitizeCIdent(node.label).toUpperCase();
      const fmt = String(node.params.frameFormat || 'MOTO4_POL0_PHA0');
      const modeEnum = node.params.mode === 'PERIPHERAL' ? 'DL_SPI_MODE_PERIPHERAL' : 'DL_SPI_MODE_CONTROLLER';
      cLines.push(`    static const DL_SPI_ClockConfig clk_${id} = {`);
      cLines.push(`        .clockSel    = DL_SPI_CLOCK_BUSCLK,`);
      cLines.push(`        .divideRatio = DL_SPI_CLOCK_DIVIDE_RATIO_1,`);
      cLines.push(`    };`);
      cLines.push(`    static const DL_SPI_Config cfg_${id} = {`);
      cLines.push(`        .mode          = ${modeEnum},`);
      cLines.push(`        .frameFormat   = DL_SPI_FRAME_FORMAT_${fmt},`);
      cLines.push(`        .parity        = DL_SPI_PARITY_NONE,`);
      cLines.push(`        .dataSize      = DL_SPI_DATA_SIZE_8,`);
      cLines.push(`        .bitOrder      = DL_SPI_BIT_ORDER_MSB_FIRST,`);
      cLines.push(`        .chipSelectPin = DL_SPI_CHIP_SELECT_0,`);
      cLines.push(`    };`);
      cLines.push(`    DL_SPI_reset(${id}_INST);`);
      cLines.push(`    DL_SPI_enablePower(${id}_INST);`);
      cLines.push(`    delay_cycles(POWER_STARTUP_DELAY);`);
      cLines.push(`    DL_SPI_setClockConfig(${id}_INST, (DL_SPI_ClockConfig *) &clk_${id});`);
      cLines.push(`    DL_SPI_init(${id}_INST, (DL_SPI_Config *) &cfg_${id});`);
      if (modeEnum === 'DL_SPI_MODE_CONTROLLER') {
        cLines.push(`    DL_SPI_setBitRateSerialClockDivider(${id}_INST, ${id}_BITRATE_SCR);`);
      }
      cLines.push(`    DL_SPI_enable(${id}_INST);`);
    }
    cLines.push(`}`, ``);
  }

  // MCAN / CAN-FD
  if (mcanNodes.length > 0) {
    cLines.push(`void SYSCFG_DL_MCAN_init(void) {`);
    for (const node of mcanNodes) {
      const id = sanitizeCIdent(node.label).toUpperCase();
      const nomKbps = Math.max(125, Number(node.params.nominalKbps ?? 500));
      const dataKbps = Math.max(500, Number(node.params.dataKbps ?? 2000));
      const nomPresc = Math.max(0, Math.round(40000 / (nomKbps * 20)) - 1);
      const dataPresc = Math.max(0, Math.round(40000 / (dataKbps * 10)) - 1);
      cLines.push(`    static const DL_MCAN_BitTimingParams bitTimes_${id} = {`);
      cLines.push(`        .nomRatePrescalar   = ${nomPresc}U,`);
      cLines.push(`        .nomTimeSeg1        = 14U,`);
      cLines.push(`        .nomTimeSeg2        = 3U,`);
      cLines.push(`        .nomSynchJumpWidth  = 3U,`);
      cLines.push(`        .dataRatePrescalar  = ${dataPresc}U,`);
      cLines.push(`        .dataTimeSeg1       = 6U,`);
      cLines.push(`        .dataTimeSeg2       = 1U,`);
      cLines.push(`        .dataSynchJumpWidth = 1U,`);
      cLines.push(`    };`);
      cLines.push(`    DL_MCAN_reset(${id}_INST);`);
      cLines.push(`    DL_MCAN_enablePower(${id}_INST);`);
      cLines.push(`    delay_cycles(POWER_STARTUP_DELAY);`);
      cLines.push(`    DL_MCAN_setClockDivider(${id}_INST, DL_MCAN_CCLK_DIV_1);`);
      cLines.push(`    DL_MCAN_setOpMode(${id}_INST, DL_MCAN_OPERATION_MODE_SW_INIT);`);
      cLines.push(`    while (DL_MCAN_getOpMode(${id}_INST) != DL_MCAN_OPERATION_MODE_SW_INIT) {}`);
      cLines.push(`    DL_MCAN_setBitTime(${id}_INST, (DL_MCAN_BitTimingParams *) &bitTimes_${id});`);
      cLines.push(`    DL_MCAN_setOpMode(${id}_INST, DL_MCAN_OPERATION_MODE_NORMAL);`);
    }
    cLines.push(`}`, ``);
  }

  // Unique logic evaluation function for EVERY logic gate block
  for (const node of logicNodes) {
    const id = sanitizeCIdent(node.label);
    const is32 = node.params.width === '32-bit';
    if (node.type === 'logic_not') {
      cLines.push(`${is32 ? 'uint32_t' : 'bool'} ${id}_eval(${is32 ? 'uint32_t a' : 'bool a'}) {`);
      cLines.push(`    return ${is32 ? '~a' : '!a'};`);
      cLines.push(`}`, ``);
    } else if (node.type === 'logic_and') {
      cLines.push(`${is32 ? 'uint32_t' : 'bool'} ${id}_eval(${is32 ? 'uint32_t a, uint32_t b' : 'bool a, bool b'}) {`);
      cLines.push(`    return ${is32 ? '(a & b)' : '(a && b)'};`);
      cLines.push(`}`, ``);
    } else {
      cLines.push(`${is32 ? 'uint32_t' : 'bool'} ${id}_eval(${is32 ? 'uint32_t a, uint32_t b' : 'bool a, bool b'}) {`);
      cLines.push(`    return ${is32 ? '(a | b)' : '(a || b)'};`);
      cLines.push(`}`, ``);
    }
  }

  // Filters
  for (const node of filterNodes) {
    const id = sanitizeCIdent(node.label);
    const topo = String(node.params.topology || 'BIQUAD_IIR');
    const alpha = Math.max(1, Math.min(32767, Number(node.params.alphaQ15 ?? 4096)));
    if (topo === 'MOVING_AVG') {
      cLines.push(`${id}_state_t g_${id} = { .buf = {0}, .idx = 0, .sum = 0 };`);
      cLines.push(`int32_t ${id}_apply(${id}_state_t *ctx, int32_t sample) {`);
      cLines.push(`    ctx->sum -= ctx->buf[ctx->idx];`);
      cLines.push(`    ctx->buf[ctx->idx] = sample;`);
      cLines.push(`    ctx->sum += sample;`);
      cLines.push(`    ctx->idx = (uint8_t)((ctx->idx + 1U) & 7U);`);
      cLines.push(`    return ctx->sum >> 3;`);
      cLines.push(`}`, ``);
    } else if (topo === 'BIQUAD_IIR') {
      cLines.push(`${id}_state_t g_${id} = { .z1 = 0, .z2 = 0, .b0 = 2048, .b1 = 4096, .b2 = 2048, .a1 = -16384, .a2 = 8192 };`);
      cLines.push(`int32_t ${id}_apply(${id}_state_t *ctx, int32_t sample) {`);
      cLines.push(`    int32_t out = ((ctx->b0 * sample) + ctx->z1) >> 15;`);
      cLines.push(`    ctx->z1 = (ctx->b1 * sample) - (ctx->a1 * out) + ctx->z2;`);
      cLines.push(`    ctx->z2 = (ctx->b2 * sample) - (ctx->a2 * out);`);
      cLines.push(`    return out;`);
      cLines.push(`}`, ``);
    } else {
      cLines.push(`${id}_state_t g_${id} = { .state = 0, .alpha_q15 = ${alpha} };`);
      cLines.push(`int32_t ${id}_apply(${id}_state_t *ctx, int32_t sample) {`);
      cLines.push(`    ctx->state += ((sample - ctx->state) * ctx->alpha_q15) >> 15;`);
      cLines.push(`    return ctx->state;`);
      cLines.push(`}`, ``);
    }
  }

  // PID Controllers
  for (const node of pidNodes) {
    const id = sanitizeCIdent(node.label);
    const kp = Number(node.params.kp ?? 1.2);
    const ki = Number(node.params.ki ?? 0.05);
    const kd = Number(node.params.kd ?? 0.01);
    const max = Number(node.params.outMax ?? 1000);
    cLines.push(`${id}_state_t g_${id} = { .kp = ${kp}f, .ki = ${ki}f, .kd = ${kd}f, .integral = 0.0f, .prev_err = 0.0f, .out_max = ${max}f };`);
    cLines.push(`float ${id}_step(${id}_state_t *ctx, float setpoint, float feedback, float dt_s) {`);
    cLines.push(`    float err = setpoint - feedback;`);
    cLines.push(`    ctx->integral += err * dt_s;`);
    cLines.push(`    float deriv = (dt_s > 0.0f) ? ((err - ctx->prev_err) / dt_s) : 0.0f;`);
    cLines.push(`    ctx->prev_err = err;`);
    cLines.push(`    float u = (ctx->kp * err) + (ctx->ki * ctx->integral) + (ctx->kd * deriv);`);
    cLines.push(`    if (u > ctx->out_max) {`);
    cLines.push(`        u = ctx->out_max;`);
    cLines.push(`    }`);
    cLines.push(`    if (u < -ctx->out_max) {`);
    cLines.push(`        u = -ctx->out_max;`);
    cLines.push(`    }`);
    cLines.push(`    return u;`);
    cLines.push(`}`, ``);
  }

  // Periodic Tasks & Delays
  for (const t of taskNodes) {
    const id = sanitizeCIdent(t.label);
    cLines.push(`void ${id}_run(void) {`);
    cLines.push(`    ${String(t.params.taskCode || '/* Periodic task body */').trim()}`);
    cLines.push(`}`, ``);
  }
  for (const d of delayNodes) {
    const id = sanitizeCIdent(d.label);
    const ms = Math.max(1, Number(d.params.delayMs ?? 50));
    if (d.params.mode === 'BLOCKING') {
      const cycles = Math.round((mclkHz / 1000) * ms);
      cLines.push(`void ${id}_wait(void) {`);
      cLines.push(`    delay_cycles(${cycles}U);`);
      cLines.push(`}`, ``);
    } else {
      cLines.push(`bool ${id}_elapsed(void) {`);
      cLines.push(`    static uint32_t last_ms = 0U;`);
      cLines.push(`    if ((uint32_t)(g_systick_ms - last_ms) >= ${ms}U) {`);
      cLines.push(`        last_ms = g_systick_ms;`);
      cLines.push(`        return true;`);
      cLines.push(`    }`);
      cLines.push(`    return false;`);
      cLines.push(`}`, ``);
    }
  }

  // Helper for reliable ASCII/byte UART telemetry from ADC/compare ISRs (no stdio bloat)
  const anyAdcUsesUart =
    uartNodes.length > 0 &&
    adcNodes.some((adc) => {
      const dataTargets = getConnectedTargets(graph, adc.id, 'data');
      const flts = dataTargets.filter((n) => n.type === 'filter_lp');
      const cmps = [
        ...dataTargets.filter((n) => n.type === 'compare'),
        ...flts.flatMap((f) => getConnectedTargets(graph, f.id, 'out').filter((n) => n.type === 'compare')),
      ];
      return (
        dataTargets.some((t) => t.type === 'uart') ||
        flts.some((f) => getConnectedTargets(graph, f.id, 'out').some((t) => t.type === 'uart')) ||
        cmps.length > 0
      );
    });
  if (anyAdcUsesUart) {
    cLines.push(`static void mls_uart_tx_byte(UART_Regs *uart, volatile uint32_t *tx_count, uint8_t ch) {`);
    cLines.push(`    uint32_t wait = 0U;`);
    cLines.push(`    while (DL_UART_Main_isTXFIFOFull(uart) && (wait < 50000U)) {`);
    cLines.push(`        wait++;`);
    cLines.push(`    }`);
    cLines.push(`    if (wait < 50000U) {`);
    cLines.push(`        DL_UART_Main_transmitData(uart, ch);`);
    cLines.push(`        (*tx_count)++;`);
    cLines.push(`    }`);
    cLines.push(`}`);
    cLines.push(`static void mls_uart_tx_str(UART_Regs *uart, volatile uint32_t *tx_count, const char *s) {`);
    cLines.push(`    while (*s != '\\0') {`);
    cLines.push(`        mls_uart_tx_byte(uart, tx_count, (uint8_t)(*s++));`);
    cLines.push(`    }`);
    cLines.push(`}`);
    cLines.push(`static void mls_uart_tx_u32(UART_Regs *uart, volatile uint32_t *tx_count, uint32_t val) {`);
    cLines.push(`    char buf[10];`);
    cLines.push(`    uint32_t len = 0U;`);
    cLines.push(`    if (val == 0U) {`);
    cLines.push(`        mls_uart_tx_byte(uart, tx_count, '0');`);
    cLines.push(`        return;`);
    cLines.push(`    }`);
    cLines.push(`    while (val > 0U && len < 10U) {`);
    cLines.push(`        buf[len++] = (char)('0' + (val % 10U));`);
    cLines.push(`        val /= 10U;`);
    cLines.push(`    }`);
    cLines.push(`    while (len > 0U) {`);
    cLines.push(`        mls_uart_tx_byte(uart, tx_count, (uint8_t)buf[--len]);`);
    cLines.push(`    }`);
    cLines.push(`}`);
    cLines.push(`static void mls_uart_tx_adc(UART_Regs *uart, volatile uint32_t *tx_count, uint32_t raw, uint32_t max_cnt, uint32_t vref_mv) {`);
    cLines.push(`    uint32_t mv = (raw * vref_mv) / max_cnt;`);
    cLines.push(`    mls_uart_tx_str(uart, tx_count, "ADC=");`);
    cLines.push(`    mls_uart_tx_u32(uart, tx_count, raw);`);
    cLines.push(`    mls_uart_tx_str(uart, tx_count, " (");`);
    cLines.push(`    mls_uart_tx_u32(uart, tx_count, mv);`);
    cLines.push(`    mls_uart_tx_str(uart, tx_count, "mV)\\r\\n");`);
    cLines.push(`}`, ``);
  }

  // Deterministic ADC IRQ Handler (following REAL wired data edges!)
  for (const adc of adcNodes) {
    const adcId = sanitizeCIdent(adc.label).toUpperCase();
    const inst = String(adc.params.instance || 'ADC0');
    const adcRes = String(adc.params.resolution || '12-bit');
    const adcMaxCnt = adcRes === '8-bit' ? 255 : adcRes === '10-bit' ? 1023 : 4095;
    const adcVrefNodes = getConnectedSources(graph, adc.id, 'vref');
    const adcVrefMv = adcVrefNodes.some((v) => v.params.voltage === '2.5V')
      ? 2500
      : adcVrefNodes.some((v) => v.params.voltage === '1.4V') || adc.params.vrefSource === 'VREF_INTERNAL'
        ? 1400
        : 3300;
    const adcIsHwTriggered = getConnectedSources(graph, adc.id, 'soc').some((s) => s.type === 'timer_g');
    const dataTargets = getConnectedTargets(graph, adc.id, 'data');
    const connectedFilters = dataTargets.filter((n) => n.type === 'filter_lp');
    const connectedCompares = [
      ...dataTargets.filter((n) => n.type === 'compare'),
      ...connectedFilters.flatMap((f) => getConnectedTargets(graph, f.id, 'out').filter((n) => n.type === 'compare')),
    ];
    const emitCompareBlock = (cmp: SchematicNode, varExpr: string) => {
      const op = String(cmp.params.operator || '>');
      const thresh = Number(cmp.params.threshold ?? 2048);
      const connectedIsrs = getConnectedTargets(graph, cmp.id, 'isr').filter((n) => n.type === 'isr_event');
      const cmpOutPins = getConnectedTargets(graph, cmp.id, 'out').filter((n) => n.type === 'pin_digital_out');
      const cmpOutRegs = getConnectedTargets(graph, cmp.id, 'out').filter((n) => n.type === 'stat_reg');
      cLines.push(`            if (${varExpr} ${op} ${thresh}) {`);
      for (const p of cmpOutPins) {
        const pid = sanitizeCIdent(p.label).toUpperCase();
        cLines.push(`                DL_GPIO_setPins(${pid}_PORT, ${pid}_PIN);`);
      }
      for (const r of cmpOutRegs) {
        cLines.push(`                g_${sanitizeCIdent(r.label)} = 1U;`);
      }
      if (connectedIsrs.length > 0) {
        for (const isr of connectedIsrs) {
          const code = String(isr.params.handlerCode || '').trim();
          cLines.push(`                /* ${isr.label} */`);
          if (code) cLines.push(`                ${code}`);
        }
      } else if (cmpOutPins.length === 0 && cmpOutRegs.length === 0 && uartNodes.length > 0) {
        const uId = sanitizeCIdent(uartNodes[0].label).toUpperCase();
        cLines.push(`                mls_uart_tx_adc(${uId}_INST, &g_${uId}_tx_count, (uint32_t)(${varExpr}), ${adcMaxCnt}U, ${adcVrefMv}U);`);
      } else if (cmpOutPins.length === 0 && cmpOutRegs.length === 0) {
        cLines.push(`                __NOP();`);
      }
      cLines.push(`            }`);
      if (cmpOutPins.length > 0 || cmpOutRegs.length > 0) {
        cLines.push(`            else {`);
        for (const p of cmpOutPins) {
          const pid = sanitizeCIdent(p.label).toUpperCase();
          cLines.push(`                DL_GPIO_clearPins(${pid}_PORT, ${pid}_PIN);`);
        }
        for (const r of cmpOutRegs) {
          cLines.push(`                g_${sanitizeCIdent(r.label)} = 0U;`);
        }
        cLines.push(`            }`);
      }
    };

    const emitDataSinks = (targets: SchematicNode[], varExpr: string) => {
      for (const tgt of targets) {
        if (tgt.type === 'dac12') {
          const dId = sanitizeCIdent(tgt.label).toUpperCase();
          cLines.push(`            DL_DAC12_output12(${dId}_INST, (uint32_t)(${varExpr} & 0x0FFF));`);
        } else if (tgt.type === 'stat_reg') {
          cLines.push(`            g_${sanitizeCIdent(tgt.label)} = (uint32_t)${varExpr};`);
        } else if (tgt.type === 'uart') {
          const uId = sanitizeCIdent(tgt.label).toUpperCase();
          const txIntervalMs = Math.max(0, Number(tgt.params.txIntervalMs ?? 500));
          if (!adcIsHwTriggered && txIntervalMs > 0) {
            cLines.push(`            {`);
            cLines.push(`                static uint32_t _last_ms_${adcId}_${uId} = 0U;`);
            cLines.push(`                if ((uint32_t)(g_systick_ms - _last_ms_${adcId}_${uId}) >= ${txIntervalMs}U) {`);
            cLines.push(`                    _last_ms_${adcId}_${uId} = g_systick_ms;`);
            cLines.push(`                    mls_uart_tx_adc(${uId}_INST, &g_${uId}_tx_count, (uint32_t)(${varExpr}), ${adcMaxCnt}U, ${adcVrefMv}U);`);
            cLines.push(`                }`);
            cLines.push(`            }`);
          } else {
            cLines.push(`            mls_uart_tx_adc(${uId}_INST, &g_${uId}_tx_count, (uint32_t)(${varExpr}), ${adcMaxCnt}U, ${adcVrefMv}U);`);
          }
        } else if (tgt.type === 'pwm_timer' && !taskNodes.some((t) => String(t.params.taskCode || '').includes(sanitizeCIdent(tgt.label).toUpperCase()))) {
          const pId = sanitizeCIdent(tgt.label).toUpperCase();
          const pApi = String(tgt.params.instance || 'TIMA0').toUpperCase().startsWith('TIMG') ? 'DL_TimerG' : 'DL_TimerA';
          const ccEnum = tgt.params.ccChannel === 'CC1' ? 'DL_TIMER_CC_1_INDEX' : 'DL_TIMER_CC_0_INDEX';
          cLines.push(`            DL_Timer${pApi.endsWith('G') ? 'G' : 'A'}_setCaptureCompareValue(${pId}_INST, ((uint32_t)${varExpr} * ${pId}_PERIOD_COUNTS) / 4095U, ${ccEnum});`);
        }
      }
    };

    cLines.push(`void ${inst}_IRQHandler(void) {`);
    cLines.push(`    switch (DL_ADC12_getPendingInterrupt(${adcId}_INST)) {`);
    cLines.push(`        case DL_ADC12_IIDX_MEM0_RESULT_LOADED: {`);
    cLines.push(`            uint16_t raw_val = DL_ADC12_getMemResult(${adcId}_INST, ${adcId}_ADCMEM_CH0);`);
    if (connectedFilters.length > 0) {
      const f = connectedFilters[0];
      const fId = sanitizeCIdent(f.label);
      const fltTargets = getConnectedTargets(graph, f.id, 'out');
      cLines.push(`            int32_t filtered = ${fId}_apply(&g_${fId}, (int32_t)raw_val);`);
      emitDataSinks(fltTargets, 'filtered');
      if (connectedCompares.length > 0) {
        emitCompareBlock(connectedCompares[0], 'filtered');
      }
    } else if (connectedCompares.length > 0) {
      emitCompareBlock(connectedCompares[0], 'raw_val');
    } else {
      emitDataSinks(dataTargets, 'raw_val');
      if (dataTargets.every((t) => !['dac12', 'stat_reg', 'uart', 'pwm_timer'].includes(t.type))) {
        cLines.push(`            (void)raw_val;`);
      }
    }
    const eocIsrs = getConnectedTargets(graph, adc.id, 'eoc').filter((n) => n.type === 'isr_event');
    for (const isr of eocIsrs) {
      const code = String(isr.params.handlerCode || '').trim();
      cLines.push(`            /* ${isr.label} */`);
      if (code) cLines.push(`            ${code}`);
    }
    cLines.push(`            break;`);
    cLines.push(`        }`);
    cLines.push(`        default: break;`);
    cLines.push(`    }`);
    cLines.push(`}`, ``);
  }

  // Real GROUP1_IRQHandler for GPIOA edge interrupts on MSPM0G3507
  if (gpioIrqPins.length > 0) {
    cLines.push(`void GROUP1_IRQHandler(void) {`);
    cLines.push(`    uint32_t pending = DL_GPIO_getEnabledInterruptStatus(GPIOA, 0xFFFFFFFFU);`);
    for (const gp of gpioIrqPins) {
      const id = sanitizeCIdent(gp.label).toUpperCase();
      cLines.push(`    if (pending & ${id}_PIN) {`);
      cLines.push(`        DL_GPIO_clearInterruptStatus(${id}_PORT, ${id}_PIN);`);
      cLines.push(`    }`);
    }
    cLines.push(`}`, ``);
  }

  // Timer G IRQ handlers (routes connected isr_event body directly)
  for (const tg of timerNodes) {
    const inst = String(tg.params.instance || 'TIMG0');
    const id = sanitizeCIdent(tg.label).toUpperCase();
    const isrs = getConnectedTargets(graph, tg.id, 'isr').filter((n) => n.type === 'isr_event');
    cLines.push(`void ${inst}_IRQHandler(void) {`);
    cLines.push(`    if (DL_TimerG_getPendingInterrupt(${id}_INST) == DL_TIMER_IIDX_ZERO) {`);
    if (isrs.length > 0) {
      for (const isr of isrs) {
        cLines.push(`        /* ${isr.label} */`);
        for (const line of String(isr.params.handlerCode || '__NOP();').trim().split('\n')) {
          cLines.push(`        ${line}`);
        }
      }
    } else {
      cLines.push(`        __NOP();`);
    }
    cLines.push(`    }`);
    cLines.push(`}`, ``);
  }

  // PWM timer IRQ handlers (only emitted if an isr_event is wired)
  for (const pw of pwmNodes) {
    const isrs = getConnectedTargets(graph, pw.id, 'isr').filter((n) => n.type === 'isr_event');
    if (isrs.length === 0) continue;
    const inst = String(pw.params.instance || 'TIMA0').toUpperCase();
    const api = inst.startsWith('TIMG') ? 'DL_TimerG' : 'DL_TimerA';
    const id = sanitizeCIdent(pw.label).toUpperCase();
    cLines.push(`void ${inst}_IRQHandler(void) {`);
    cLines.push(`    if (${api}_getPendingInterrupt(${id}_INST) == DL_TIMER_IIDX_ZERO) {`);
    for (const isr of isrs) {
      cLines.push(`        /* ${isr.label} */`);
      for (const line of String(isr.params.handlerCode || '__NOP();').trim().split('\n')) {
        cLines.push(`        ${line}`);
      }
    }
    cLines.push(`    }`);
    cLines.push(`}`, ``);
  }

  // Analog Comparator IRQ handlers
  for (const cp of compNodes) {
    const isrs = getConnectedTargets(graph, cp.id, 'isr').filter((n) => n.type === 'isr_event');
    if (isrs.length === 0) continue;
    const inst = String(cp.params.instance || 'COMP0').toUpperCase();
    const id = sanitizeCIdent(cp.label).toUpperCase();
    cLines.push(`void ${inst}_IRQHandler(void) {`);
    cLines.push(`    switch (DL_COMP_getPendingInterrupt(${id}_INST)) {`);
    cLines.push(`        case DL_COMP_IIDX_OUTPUT_EDGE:`);
    for (const isr of isrs) {
      cLines.push(`            /* ${isr.label} */`);
      for (const line of String(isr.params.handlerCode || '__NOP();').trim().split('\n')) {
        cLines.push(`            ${line}`);
      }
    }
    cLines.push(`            break;`);
    cLines.push(`        default: break;`);
    cLines.push(`    }`);
    cLines.push(`}`, ``);
  }

  // UART RX IRQ handlers
  for (const u of uartNodes) {
    const isrs = getConnectedTargets(graph, u.id, 'isr').filter((n) => n.type === 'isr_event');
    if (isrs.length === 0) continue;
    const inst = String(u.params.instance || 'UART0').toUpperCase();
    const id = sanitizeCIdent(u.label).toUpperCase();
    cLines.push(`void ${inst}_IRQHandler(void) {`);
    cLines.push(`    switch (DL_UART_Main_getPendingInterrupt(${id}_INST)) {`);
    cLines.push(`        case DL_UART_MAIN_IIDX_RX: {`);
    for (const isr of isrs) {
      cLines.push(`            /* ${isr.label} */`);
      for (const line of String(isr.params.handlerCode || '__NOP();').trim().split('\n')) {
        cLines.push(`            ${line}`);
      }
    }
    cLines.push(`            break;`);
    cLines.push(`        }`);
    cLines.push(`        default: break;`);
    cLines.push(`    }`);
    cLines.push(`}`, ``);
  }

  // DMA IRQ handler
  const dmaWithIsr = dmaNodes.filter((d) =>
    getConnectedTargets(graph, d.id, 'done').some((n) => n.type === 'isr_event')
  );
  if (dmaWithIsr.length > 0) {
    cLines.push(`void DMA_IRQHandler(void) {`);
    cLines.push(`    switch (DL_DMA_getPendingInterrupt(DMA)) {`);
    for (const d of dmaWithIsr) {
      const ch = String(d.params.channel || 'DMA_CH0').replace('DMA_CH', '');
      const isrs = getConnectedTargets(graph, d.id, 'done').filter((n) => n.type === 'isr_event');
      cLines.push(`        case DL_DMA_IIDX_CH${ch}:`);
      for (const isr of isrs) {
        cLines.push(`            /* ${isr.label} */`);
        for (const line of String(isr.params.handlerCode || '__NOP();').trim().split('\n')) {
          cLines.push(`            ${line}`);
        }
      }
      cLines.push(`            break;`);
    }
    cLines.push(`        default: break;`);
    cLines.push(`    }`);
    cLines.push(`}`, ``);
  }

  // RTC IRQ handler
  if (rtcNodes.length > 0) {
    const rtcIsrs = getConnectedTargets(graph, rtcNodes[0].id, 'alarm').filter((n) => n.type === 'isr_event');
    if (rtcIsrs.length > 0) {
      cLines.push(`void RTC_IRQHandler(void) {`);
      cLines.push(`    switch (DL_RTC_getPendingInterrupt(RTC)) {`);
      cLines.push(`        case DL_RTC_IIDX_ALARM1:`);
      for (const isr of rtcIsrs) {
        cLines.push(`            /* ${isr.label} */`);
        for (const line of String(isr.params.handlerCode || '__NOP();').trim().split('\n')) {
          cLines.push(`            ${line}`);
        }
      }
      cLines.push(`            break;`);
      cLines.push(`        default: break;`);
      cLines.push(`    }`);
      cLines.push(`}`, ``);
    }
  }

  // CAN-FD IRQ handler
  for (const mc of mcanNodes) {
    const isrs = getConnectedTargets(graph, mc.id, 'isr').filter((n) => n.type === 'isr_event');
    if (isrs.length === 0) continue;
    const id = sanitizeCIdent(mc.label).toUpperCase();
    cLines.push(`void CANFD0_IRQHandler(void) {`);
    cLines.push(`    uint32_t status = DL_MCAN_getIntrStatus(${id}_INST);`);
    cLines.push(`    DL_MCAN_clearIntrStatus(${id}_INST, status, DL_MCAN_INTR_SRC_RX_FIFO0_NEW_MSG);`);
    for (const isr of isrs) {
      cLines.push(`    /* ${isr.label} */`);
      for (const line of String(isr.params.handlerCode || '__NOP();').trim().split('\n')) {
        cLines.push(`    ${line}`);
      }
    }
    cLines.push(`}`, ``);
  }

  // Standalone ISR stubs (only for unwired ISR event blocks)
  const routedTypes = new Set(['compare', 'adc12', 'timer_g', 'pwm_timer', 'comp', 'uart', 'dma', 'rtc', 'mcan']);
  for (const isr of isrNodes) {
    const incoming = getConnectedSources(graph, isr.id, 'in');
    if (incoming.some((n) => routedTypes.has(n.type))) continue;
    const fn = sanitizeCIdent(isr.label);
    cLines.push(`void ${fn}_Handler(void) {`);
    cLines.push(`    ${String(isr.params.handlerCode || '__NOP();').trim()}`);
    cLines.push(`}`, ``);
  }

  // ---------------- main.c ----------------
  const buildBoolExpr = (node: SchematicNode, visited = new Set<string>()): string | null => {
    if (visited.has(node.id)) return null;
    visited.add(node.id);
    if (node.type === 'pin_digital_in') {
      const pid = sanitizeCIdent(node.label).toUpperCase();
      return `(DL_GPIO_readPins(${pid}_PORT, ${pid}_PIN) != 0U)`;
    }
    if (node.type === 'ctrl_reg') {
      return `(g_${sanitizeCIdent(node.label)} != 0U)`;
    }
    if (node.type === 'comp') {
      const cid = sanitizeCIdent(node.label).toUpperCase();
      return `DL_COMP_getComparatorOutput(${cid}_INST)`;
    }
    if (node.type === 'logic_not') {
      const src = getConnectedSources(graph, node.id, 'in')[0];
      const inner = src ? buildBoolExpr(src, visited) : null;
      return inner ? `${sanitizeCIdent(node.label)}_eval(${inner})` : null;
    }
    if (node.type === 'logic_and' || node.type === 'logic_or') {
      const aSrc = getConnectedSources(graph, node.id, 'a')[0];
      const bSrc = getConnectedSources(graph, node.id, 'b')[0];
      const aExpr = aSrc ? buildBoolExpr(aSrc, new Set(visited)) : 'false';
      const bExpr = bSrc ? buildBoolExpr(bSrc, new Set(visited)) : 'false';
      return `${sanitizeCIdent(node.label)}_eval(${aExpr || 'false'}, ${bExpr || 'false'})`;
    }
    return null;
  };

  // Detect pins/regs already explicitly written by custom_c or isr_event/task blocks to prevent duplicate conflicting writes
  const userCodeCorpus = [
    ...customCNodes.map((n) => String(n.params.code || '')),
    ...isrNodes.map((n) => String(n.params.handlerCode || '')),
    ...taskNodes.map((n) => String(n.params.taskCode || '')),
  ].join('\n');

  const wireLoopLines: string[] = [];
  for (const outPin of pinNodes.filter((n) => n.type === 'pin_digital_out')) {
    const pid = sanitizeCIdent(outPin.label).toUpperCase();
    if (userCodeCorpus.includes(`${pid}_PIN`)) continue;
    const src = getConnectedSources(graph, outPin.id, 'in')[0];
    if (!src) continue;
    const expr = buildBoolExpr(src);
    if (expr) {
      wireLoopLines.push(`        /* Wire: ${src.label} -> ${outPin.label} */`);
      wireLoopLines.push(`        if (${expr}) {`);
      wireLoopLines.push(`            DL_GPIO_setPins(${pid}_PORT, ${pid}_PIN);`);
      wireLoopLines.push(`        } else {`);
      wireLoopLines.push(`            DL_GPIO_clearPins(${pid}_PORT, ${pid}_PIN);`);
      wireLoopLines.push(`        }`);
    }
  }
  for (const sreg of statRegNodes) {
    const sid = sanitizeCIdent(sreg.label);
    if (userCodeCorpus.includes(`g_${sid}`)) continue;
    const src = getConnectedSources(graph, sreg.id, 'in')[0];
    if (!src) continue;
    const expr = buildBoolExpr(src);
    if (expr) {
      wireLoopLines.push(`        /* Wire: ${src.label} -> ${sreg.label} */`);
      wireLoopLines.push(`        g_${sid} = (${expr}) ? 1U : 0U;`);
    }
  }

  const subLoopRegions = execRegions.filter((r) => String(r.params.regionKind || 'main_loop') === 'sub_loop');
  const execRegionById = new Map(execRegions.map((r) => [r.id, r]));
  const callNodes = graph.nodes.filter((n) => n.type === 'call_region');

  const customCFuncDecls: string[] = [];
  const customCOutputExprs = new Map<string, string>();

  // First pass: emit all custom_c function definitions and register their output variable names
  for (const custom of customCNodes) {
    const fnId = sanitizeCFuncName(custom.label);
    const { inputs, outputs } = parseCustomCPorts(custom.params);
    const sig = buildCustomCFunctionSignature(custom.label, inputs, outputs);
    const body = String(custom.params.code || '').replace(/\r\n/g, '\n');

    customCFuncDecls.push(`/* Function Block: ${custom.label} */`);
    customCFuncDecls.push(`volatile uint32_t g_${fnId}_runs = 0U;`);
    for (const out of outputs) {
      const outInfo = resolveCustomPortCType(out);
      if (outInfo.isString) {
        const gVar = `g_${fnId}_${sanitizeCFuncName(out.name)}`;
        customCFuncDecls.push(`char ${gVar}[${outInfo.bufLen}] = {0};`);
      }
    }
    customCFuncDecls.push(`${sig} {`);
    for (const inp of inputs) {
      if (!new RegExp(`\\b${inp.name}\\b`).test(body)) {
        customCFuncDecls.push(`    (void)${inp.name};`);
      }
    }
    for (const out of outputs) {
      if (!new RegExp(`\\b${out.name}\\b`).test(body)) {
        customCFuncDecls.push(`    (void)${out.name};`);
      }
    }
    for (const line of body.split('\n')) {
      customCFuncDecls.push(`    ${line}`);
    }
    customCFuncDecls.push(`}`);
    customCFuncDecls.push(``);

    for (const out of outputs) {
      const outName = sanitizeCFuncName(out.name);
      const outInfo = resolveCustomPortCType(out);
      const varName = outInfo.isString ? `g_${fnId}_${outName}` : `${fnId}_${outName}`;
      customCOutputExprs.set(`${custom.id}:${out.id}`, varName);
    }
  }

  // Helper to emit a custom_c call block with active wire-driven peripheral sink propagation
  const emitCustomCCall = (custom: SchematicNode, indent: string, outLines: string[]) => {
    const fnId = sanitizeCFuncName(custom.label);
    const { inputs, outputs } = parseCustomCPorts(custom.params);
    const body = String(custom.params.code || '').replace(/\r\n/g, '\n');
    const innerIndent = `${indent}    `;

    const { canvasTypes } = extractAvailableInterfaceTypes(graph, custom);
    const findDefaultCanvasExpr = (customType?: string): string | undefined => {
      if (!customType) return undefined;
      const norm = customType.replace(/\s+/g, '');
      return canvasTypes.find((t) => (t.customType || '').replace(/\s+/g, '') === norm)?.defaultExpr;
    };

    outLines.push(`${indent}/* Function Block Call: ${custom.label} */`);
    outLines.push(`${indent}{`);
    const callArgs: string[] = [];
    for (const inp of inputs) {
      const inVar = `${fnId}_in_${sanitizeCFuncName(inp.name)}`;
      const srcEdge = graph.edges.find((e) => e.targetNodeId === custom.id && e.targetPortId === inp.id);
      const srcNode = srcEdge ? graph.nodes.find((n) => n.id === srcEdge.sourceNodeId) : undefined;
      const inpInfo = resolveCustomPortCType(inp);
      const prevCustomExpr =
        srcNode && srcEdge ? customCOutputExprs.get(`${srcNode.id}:${srcEdge.sourcePortId}`) : undefined;

      if (inpInfo.isString) {
        if (inp.arrayLen && inp.arrayLen > 1) {
          outLines.push(`${innerIndent}char ${inVar}[${inpInfo.bufLen}] = {0};`);
        } else {
          const initExpr = prevCustomExpr || '""';
          outLines.push(`${innerIndent}const char *${inVar} = ${initExpr};`);
        }
        callArgs.push(inVar);
      } else if (inpInfo.isVoidPtr) {
        if (inp.arrayLen && inp.arrayLen > 1) {
          outLines.push(`${innerIndent}const void *${inVar}[${inpInfo.bufLen}] = {0};`);
        } else {
          const initExpr = prevCustomExpr || 'NULL';
          outLines.push(`${innerIndent}const void *${inVar} = ${initExpr};`);
        }
        callArgs.push(inVar);
      } else if (inpInfo.isCustom) {
        if (inp.arrayLen && inp.arrayLen > 1) {
          outLines.push(`${innerIndent}${inpInfo.baseType} ${inVar}[${inpInfo.bufLen}] = {0};`);
          callArgs.push(inVar);
        } else if (inpInfo.isPointer) {
          const initExpr = prevCustomExpr || findDefaultCanvasExpr(inp.customType) || 'NULL';
          outLines.push(`${innerIndent}${inpInfo.baseType} ${inVar} = ${initExpr};`);
          callArgs.push(inVar);
        } else {
          const initExpr = prevCustomExpr ? `&${prevCustomExpr}` : findDefaultCanvasExpr(inp.customType) || 'NULL';
          outLines.push(`${innerIndent}const ${inpInfo.baseType} *${inVar} = ${initExpr};`);
          callArgs.push(inVar);
        }
      } else if (inp.arrayLen && inp.arrayLen > 1) {
        outLines.push(`${innerIndent}${inpInfo.baseType} ${inVar}[${inpInfo.bufLen}] = {0};`);
        callArgs.push(inVar);
      } else {
        let initExpr = getTypeDefaultInit(inp.type, inp.arrayLen, inp.customType);
        if (srcNode && srcEdge) {
          if (prevCustomExpr) {
            initExpr = `(${inpInfo.baseType})(${prevCustomExpr})`;
          } else if (srcNode.type === 'ctrl_reg' || srcNode.type === 'stat_reg') {
            initExpr = `(${inpInfo.baseType})g_${sanitizeCIdent(srcNode.label)}`;
          } else if (srcNode.type === 'pin_digital_in') {
            const pid = sanitizeCIdent(srcNode.label).toUpperCase();
            initExpr = `(${inpInfo.baseType})(DL_GPIO_readPins(${pid}_PORT, ${pid}_PIN) != 0U)`;
          } else if (srcNode.type === 'adc12') {
            initExpr = `(${inpInfo.baseType})g_${sanitizeCIdent(srcNode.label)}_raw`;
          } else if (srcNode.type === 'filter_lp') {
            const fid = sanitizeCIdent(srcNode.label);
            const topo = String(srcNode.params.topology || 'BIQUAD_IIR');
            const expr = topo === 'MOVING_AVG' ? `(g_${fid}.sum >> 3)` : topo === 'BIQUAD_IIR' ? `g_${fid}.z1` : `g_${fid}.state`;
            initExpr = `(${inpInfo.baseType})(${expr})`;
          } else {
            const bExpr = buildBoolExpr(srcNode);
            if (bExpr) initExpr = `(${inpInfo.baseType})(${bExpr})`;
          }
        }
        outLines.push(`${innerIndent}${inpInfo.baseType} ${inVar} = ${initExpr};`);
        callArgs.push(inVar);
      }
    }
    for (const out of outputs) {
      const outName = sanitizeCFuncName(out.name);
      const outVar = `${fnId}_${outName}`;
      const outInfo = resolveCustomPortCType(out);
      if (outInfo.isString) {
        callArgs.push(`g_${fnId}_${outName}`);
      } else if (outInfo.isVoidPtr) {
        if (out.arrayLen && out.arrayLen > 1) {
          outLines.push(`${innerIndent}void *${outVar}[${outInfo.bufLen}] = {0};`);
          callArgs.push(outVar);
        } else {
          outLines.push(`${innerIndent}void *${outVar} = NULL;`);
          callArgs.push(`&${outVar}`);
        }
      } else if (outInfo.isCustom) {
        if (out.arrayLen && out.arrayLen > 1) {
          outLines.push(`${innerIndent}${outInfo.baseType} ${outVar}[${outInfo.bufLen}] = {0};`);
          callArgs.push(outVar);
        } else if (outInfo.isPointer) {
          outLines.push(`${innerIndent}${outInfo.baseType} ${outVar} = NULL;`);
          callArgs.push(`&${outVar}`);
        } else {
          outLines.push(`${innerIndent}${outInfo.baseType} ${outVar} = {0};`);
          callArgs.push(`&${outVar}`);
        }
      } else if (out.arrayLen && out.arrayLen > 1) {
        outLines.push(`${innerIndent}${outInfo.baseType} ${outVar}[${outInfo.bufLen}] = {0};`);
        callArgs.push(outVar);
      } else {
        outLines.push(`${innerIndent}${outInfo.baseType} ${outVar} = ${getTypeDefaultInit(out.type, out.arrayLen, out.customType)};`);
        callArgs.push(`&${outVar}`);
      }
    }
    outLines.push(`${innerIndent}${fnId}_fn(${callArgs.join(', ')});`);
    outLines.push(`${innerIndent}g_${fnId}_runs++;`);

    // Active wire-driven peripheral sink propagation (skip only if user code already drives the same peripheral directly)
    for (const out of outputs) {
      const outName = sanitizeCFuncName(out.name);
      const outInfo = resolveCustomPortCType(out);
      const outVar = outInfo.isString ? `g_${fnId}_${outName}` : `${fnId}_${outName}`;
      const isArray = Boolean(out.arrayLen && out.arrayLen > 1);
      const dstEdges = graph.edges.filter((e) => e.sourceNodeId === custom.id && e.sourcePortId === out.id);
      let propagated = false;

      for (const de of dstEdges) {
        const dst = graph.nodes.find((n) => n.id === de.targetNodeId);
        if (!dst) continue;

        if (dst.type === 'uart' && de.targetPortId === 'data') {
          const uId = sanitizeCIdent(dst.label).toUpperCase();
          if (body.includes(`${uId}_INST`) && body.includes('DL_UART_')) continue;
          if (outInfo.isString) {
            outLines.push(`${innerIndent}/* Wire sink: ${custom.label}.${out.name} -> ${dst.label}.data (string) */`);
            outLines.push(`${innerIndent}for (uint32_t _i = 0U; _i < ${outInfo.bufLen}U && ${outVar}[_i] != '\\0'; _i++) {`);
            outLines.push(`${innerIndent}    uint32_t _tx_wait = 0U;`);
            outLines.push(`${innerIndent}    while (DL_UART_Main_isTXFIFOFull(${uId}_INST) && (_tx_wait < 500000U)) {`);
            outLines.push(`${innerIndent}        _tx_wait++;`);
            outLines.push(`${innerIndent}    }`);
            outLines.push(`${innerIndent}    if (_tx_wait < 500000U) {`);
            outLines.push(`${innerIndent}        DL_UART_Main_transmitData(${uId}_INST, (uint8_t)${outVar}[_i]);`);
            outLines.push(`${innerIndent}        g_${uId}_tx_count++;`);
            outLines.push(`${innerIndent}    }`);
            outLines.push(`${innerIndent}}`);
            propagated = true;
          } else if (!outInfo.isVoidPtr && !outInfo.isCustom && isArray) {
            outLines.push(`${innerIndent}/* Wire sink: ${custom.label}.${out.name} -> ${dst.label}.data (array) */`);
            outLines.push(`${innerIndent}for (uint32_t _i = 0U; _i < ${outInfo.bufLen}U; _i++) {`);
            outLines.push(`${innerIndent}    uint32_t _tx_wait = 0U;`);
            outLines.push(`${innerIndent}    while (DL_UART_Main_isTXFIFOFull(${uId}_INST) && (_tx_wait < 500000U)) {`);
            outLines.push(`${innerIndent}        _tx_wait++;`);
            outLines.push(`${innerIndent}    }`);
            outLines.push(`${innerIndent}    if (_tx_wait < 500000U) {`);
            outLines.push(`${innerIndent}        DL_UART_Main_transmitData(${uId}_INST, (uint8_t)${outVar}[_i]);`);
            outLines.push(`${innerIndent}        g_${uId}_tx_count++;`);
            outLines.push(`${innerIndent}    }`);
            outLines.push(`${innerIndent}}`);
            propagated = true;
          } else if (!outInfo.isVoidPtr && !outInfo.isCustom) {
            outLines.push(`${innerIndent}/* Wire sink: ${custom.label}.${out.name} -> ${dst.label}.data */`);
            const castExpr =
              out.type === 'uint8_t' || out.type === 'char'
                ? `(uint8_t)${outVar}`
                : `(uint8_t)((uint32_t)${outVar} & 0xFFU)`;
            outLines.push(`${innerIndent}{`);
            outLines.push(`${innerIndent}    uint32_t _tx_wait = 0U;`);
            outLines.push(`${innerIndent}    while (DL_UART_Main_isTXFIFOFull(${uId}_INST) && (_tx_wait < 500000U)) {`);
            outLines.push(`${innerIndent}        _tx_wait++;`);
            outLines.push(`${innerIndent}    }`);
            outLines.push(`${innerIndent}    if (_tx_wait < 500000U) {`);
            outLines.push(`${innerIndent}        DL_UART_Main_transmitData(${uId}_INST, ${castExpr});`);
            outLines.push(`${innerIndent}        g_${uId}_tx_count++;`);
            outLines.push(`${innerIndent}    }`);
            outLines.push(`${innerIndent}}`);
            propagated = true;
          }
        } else if (dst.type === 'dac12' && de.targetPortId === 'data' && !outInfo.isString && !outInfo.isVoidPtr && !outInfo.isCustom && !isArray) {
          const dId = sanitizeCIdent(dst.label).toUpperCase();
          if (body.includes(`${dId}_INST`) && body.includes('DL_DAC12_')) continue;
          outLines.push(`${innerIndent}/* Wire sink: ${custom.label}.${out.name} -> ${dst.label}.data */`);
          outLines.push(`${innerIndent}DL_DAC12_output12(${dId}_INST, (uint32_t)(${outVar} & 0x0FFFU));`);
          propagated = true;
        } else if (dst.type === 'pwm_timer' && de.targetPortId === 'en' && !outInfo.isString && !outInfo.isVoidPtr && !outInfo.isCustom && !isArray) {
          const pId = sanitizeCIdent(dst.label).toUpperCase();
          if (body.includes(`${pId}_INST`) && body.includes('setCaptureCompareValue')) continue;
          const pApi = String(dst.params.instance || 'TIMA0').toUpperCase().startsWith('TIMG') ? 'DL_TimerG' : 'DL_TimerA';
          const ccEnum = dst.params.ccChannel === 'CC1' ? 'DL_TIMER_CC_1_INDEX' : 'DL_TIMER_CC_0_INDEX';
          outLines.push(`${innerIndent}/* Wire sink: ${custom.label}.${out.name} -> ${dst.label}.en (duty 0..100%) */`);
          outLines.push(`${innerIndent}{`);
          outLines.push(`${innerIndent}    uint32_t _duty = (uint32_t)(${outVar});`);
          outLines.push(`${innerIndent}    if (_duty > 100U) {`);
          outLines.push(`${innerIndent}        _duty = 100U;`);
          outLines.push(`${innerIndent}    }`);
          outLines.push(`${innerIndent}    ${pApi}_setCaptureCompareValue(`);
          outLines.push(`${innerIndent}        ${pId}_INST,`);
          outLines.push(`${innerIndent}        (${pId}_PERIOD_COUNTS * _duty) / 100U,`);
          outLines.push(`${innerIndent}        ${ccEnum}`);
          outLines.push(`${innerIndent}    );`);
          outLines.push(`${innerIndent}}`);
          propagated = true;
        } else if (dst.type === 'stat_reg' && !outInfo.isString && !outInfo.isVoidPtr && !outInfo.isCustom && !isArray) {
          const sid = sanitizeCIdent(dst.label);
          if (!body.includes(`g_${sid}`)) {
            outLines.push(`${innerIndent}g_${sid} = (uint32_t)(${outVar});`);
            propagated = true;
          }
        } else if (dst.type === 'pin_digital_out' && !outInfo.isString && !outInfo.isVoidPtr && !outInfo.isCustom && !isArray) {
          const pid = sanitizeCIdent(dst.label).toUpperCase();
          if (!body.includes(`${pid}_PIN`)) {
            outLines.push(`${innerIndent}/* Wire sink: ${custom.label}.${out.name} -> ${dst.label}.in */`);
            outLines.push(`${innerIndent}if (${outVar}) {`);
            outLines.push(`${innerIndent}    DL_GPIO_setPins(${pid}_PORT, ${pid}_PIN);`);
            outLines.push(`${innerIndent}} else {`);
            outLines.push(`${innerIndent}    DL_GPIO_clearPins(${pid}_PORT, ${pid}_PIN);`);
            outLines.push(`${innerIndent}}`);
            propagated = true;
          }
        }
      }

      if (!propagated) {
        outLines.push(`${innerIndent}(void)${outVar};`);
      }
    }
    outLines.push(`${indent}}`);
  };

  // Helper to emit a call_region invocation
  const emitRegionCall = (callNode: SchematicNode, indent: string, outLines: string[]) => {
    const targetId = String(callNode.params.targetRegion || '').trim();
    const target = execRegionById.get(targetId);
    if (!target || String(target.params.regionKind || 'main_loop') !== 'sub_loop') {
      outLines.push(`${indent}/* ${callNode.label}: invalid or missing target Sub-Loop */`);
      return;
    }
    const targetFn = sanitizeCIdent(target.label);
    outLines.push(`${indent}/* Call Sub-Loop: ${callNode.label} -> ${target.label} */`);
    outLines.push(`${indent}${targetFn}_run();`);
  };

  // Group all executable items (custom_c + call_region) by enclosing exec_region, sorted by (y, x)
  const regionItems = new Map<string, { region: SchematicNode | null; nodes: SchematicNode[] }>();
  for (const node of [...customCNodes, ...callNodes]) {
    const region = getNodeExecutionRegion(graph, node) ?? null;
    const key = region ? region.id : '__global__';
    let entry = regionItems.get(key);
    if (!entry) {
      entry = { region, nodes: [] };
      regionItems.set(key, entry);
    }
    entry.nodes.push(node);
  }
  for (const entry of regionItems.values()) {
    entry.nodes.sort((a, b) => (a.y !== b.y ? a.y - b.y : a.x - b.x));
  }

  // Forward prototypes and definitions for callable sub_loop regions
  const subLoopFuncDecls: string[] = [];
  if (subLoopRegions.length > 0) {
    subLoopFuncDecls.push(`/* Callable Sub-Loop forward declarations */`);
    for (const reg of subLoopRegions) {
      subLoopFuncDecls.push(`static void ${sanitizeCIdent(reg.label)}_run(void);`);
    }
    subLoopFuncDecls.push(``);
  }
  for (const reg of subLoopRegions) {
    const rid = sanitizeCIdent(reg.label);
    const mode = String(reg.params.loopMode || 'count');
    const items = regionItems.get(reg.id)?.nodes ?? [];
    const bodyIndent = '        ';
    const bodyLines: string[] = [];
    for (const item of items) {
      if (item.type === 'custom_c') emitCustomCCall(item, bodyIndent, bodyLines);
      else if (item.type === 'call_region') emitRegionCall(item, bodyIndent, bodyLines);
    }
    if (bodyLines.length === 0) {
      bodyLines.push(`${bodyIndent}__NOP();`);
    }

    subLoopFuncDecls.push(`/* Callable Sub-Loop Region: ${reg.label} (${mode}) */`);
    subLoopFuncDecls.push(`static void ${rid}_run(void) {`);
    if (mode === 'while') {
      const cond = String(reg.params.loopCond || 'true').trim() || 'true';
      const maxIter = Math.max(0, Math.round(Number(reg.params.maxIterations ?? 1000)));
      if (maxIter > 0) {
        subLoopFuncDecls.push(`    uint32_t _guard = 0U;`);
        subLoopFuncDecls.push(`    while ((${cond}) && (_guard < ${maxIter}U)) {`);
        subLoopFuncDecls.push(`        _guard++;`);
      } else {
        subLoopFuncDecls.push(`    while (${cond}) {`);
      }
      subLoopFuncDecls.push(...bodyLines);
      subLoopFuncDecls.push(`    }`);
    } else if (mode === 'do_while') {
      const cond = String(reg.params.loopCond || 'false').trim() || 'false';
      const maxIter = Math.max(0, Math.round(Number(reg.params.maxIterations ?? 1000)));
      if (maxIter > 0) {
        subLoopFuncDecls.push(`    uint32_t _guard = 0U;`);
        subLoopFuncDecls.push(`    do {`);
        subLoopFuncDecls.push(`        _guard++;`);
        subLoopFuncDecls.push(...bodyLines);
        subLoopFuncDecls.push(`    } while ((${cond}) && (_guard < ${maxIter}U));`);
      } else {
        subLoopFuncDecls.push(`    do {`);
        subLoopFuncDecls.push(...bodyLines);
        subLoopFuncDecls.push(`    } while (${cond});`);
      }
    } else {
      const count = Math.max(1, Math.round(Number(reg.params.loopCount ?? 10)));
      subLoopFuncDecls.push(`    for (uint32_t _iter = 0U; _iter < ${count}U; _iter++) {`);
      subLoopFuncDecls.push(...bodyLines);
      subLoopFuncDecls.push(`    }`);
    }
    subLoopFuncDecls.push(`}`);
    subLoopFuncDecls.push(``);
  }

  // Partition remaining region items into init (runs once before while(1)) vs while(1) body
  const initRegionLines: string[] = [];
  const mainLoopCallLines: string[] = [];
  for (const { region, nodes } of regionItems.values()) {
    if (region && String(region.params.regionKind || 'main_loop') === 'sub_loop') continue;
    const kind = region ? String(region.params.regionKind || 'main_loop') : 'main_loop';

    if (kind === 'init' && region) {
      initRegionLines.push(`    /* Execution Region: ${region.label} (Init — runs once) */`);
      for (const item of nodes) {
        if (item.type === 'custom_c') emitCustomCCall(item, '    ', initRegionLines);
        else if (item.type === 'call_region') emitRegionCall(item, '    ', initRegionLines);
      }
    } else if (kind === 'periodic' && region) {
      const rid = sanitizeCIdent(region.label);
      const periodMs = Math.max(1, Number(region.params.periodMs ?? 1000));
      mainLoopCallLines.push(`        /* Execution Region: ${region.label} (Periodic every ${periodMs} ms) */`);
      mainLoopCallLines.push(`        if (g_${rid}_due) {`);
      mainLoopCallLines.push(`            g_${rid}_due = false;`);
      for (const item of nodes) {
        if (item.type === 'custom_c') emitCustomCCall(item, '            ', mainLoopCallLines);
        else if (item.type === 'call_region') emitRegionCall(item, '            ', mainLoopCallLines);
      }
      mainLoopCallLines.push(`        }`);
    } else if (kind === 'isr' && region) {
      mainLoopCallLines.push(`        /* Execution Region: ${region.label} (ISR context — avoid blocking calls) */`);
      for (const item of nodes) {
        if (item.type === 'custom_c') emitCustomCCall(item, '        ', mainLoopCallLines);
        else if (item.type === 'call_region') emitRegionCall(item, '        ', mainLoopCallLines);
      }
    } else {
      if (region) {
        mainLoopCallLines.push(`        /* Execution Region: ${region.label} (while 1) */`);
      }
      for (const item of nodes) {
        if (item.type === 'custom_c') emitCustomCCall(item, '        ', mainLoopCallLines);
        else if (item.type === 'call_region') emitRegionCall(item, '        ', mainLoopCallLines);
      }
    }
  }

  const mainLines: string[] = [
    `#include "ti_msp_dl_config.h"`,
    ``,
    ...customCFuncDecls,
    ...subLoopFuncDecls,
    `int main(void) {`,
    `    SYSCFG_DL_init();`,
  ];
  // Only software-start ADCs that are NOT triggered by a TimerG hardware event
  const swStartAdcs = adcNodes.filter(
    (adc) => !getConnectedSources(graph, adc.id, 'soc').some((s) => s.type === 'timer_g')
  );
  if (swStartAdcs.length > 0) {
    mainLines.push(``);
    for (const adc of swStartAdcs) {
      const adcId = sanitizeCIdent(adc.label).toUpperCase();
      mainLines.push(`    DL_ADC12_startConversion(${adcId}_INST);`);
    }
  }
  if (initRegionLines.length > 0) {
    mainLines.push(``);
    mainLines.push(...initRegionLines);
  }
  mainLines.push(``, `    while (1) {`);
  for (const line of wireLoopLines) {
    mainLines.push(line);
  }
  for (const t of taskNodes) {
    const tid = sanitizeCIdent(t.label);
    mainLines.push(`        if (g_${tid}_due) {`);
    mainLines.push(`            g_${tid}_due = false;`);
    mainLines.push(`            ${tid}_run();`);
    mainLines.push(`        }`);
  }
  for (const line of mainLoopCallLines) {
    mainLines.push(line);
  }
  if (wireLoopLines.length === 0 && taskNodes.length === 0 && mainLoopCallLines.length === 0 && periodicRegions.length === 0) {
    mainLines.push(`        __WFI();`);
  }
  mainLines.push(`    }`, `}`);

  // ---------------- project.syscfg ----------------
  const sysLines: string[] = [
    `/**`,
    ` * TI SysConfig script generated 1:1 from MSP Low Code Studio`,
    ` * Project: ${projectName}`,
    ` * Target:  MSPM0G3507SRHB (VQFN-32)`,
    ` * DRC:     ${drc.errors.length} error(s), ${drc.warnings.length} warning(s)`,
    ` */`,
    `const SYSCTL = scripting.addModule("/ti/driverlib/SYSCTL");`,
    `SYSCTL.forceDefaultClkConfig = true;`,
    ...(usePll
      ? [
          `SYSCTL.waitState = "2";`,
          `SYSCTL.SYSPLL_Pdiv = 2;`,
          `SYSCTL.SYSPLL_Qdiv = ${pll.qdiv + 1};`,
          `SYSCTL.SYSPLL_CLK0En = true;`,
          `SYSCTL.HSCLKSource = "SYSPLLCLK0";`,
          `SYSCTL.MCLKSource = "HSCLK";`,
        ]
      : [`SYSCTL.MCLKSource = "SYSOSC";`]),
    ``,
  ];
  const syscfgGpioPins = pinNodes.filter(
    (p) => p.type === 'pin_digital_in' || p.type === 'pin_digital_out'
  );
  if (syscfgGpioPins.length > 0) {
    sysLines.push(`const GPIO = scripting.addModule("/ti/driverlib/GPIO", {}, false);`);
    syscfgGpioPins.forEach((p, idx) => {
      const pName = sanitizeCIdent(p.label);
      const pin = String(p.pin || p.params.pin || 'PA0').toUpperCase();
      const dioNum = getPinMuxInfo(pin)?.dioNum ?? 0;
      const isInputPin = p.type === 'pin_digital_in';
      sysLines.push(`const GPIO${idx + 1} = GPIO.addInstance();`);
      sysLines.push(`GPIO${idx + 1}.$name = "${pName}";`);
      sysLines.push(`GPIO${idx + 1}.associatedPins.create(1);`);
      sysLines.push(`GPIO${idx + 1}.associatedPins[0].$name = "${pName}_PIN";`);
      sysLines.push(`GPIO${idx + 1}.associatedPins[0].assignedPort = "PORTA";`);
      sysLines.push(`GPIO${idx + 1}.associatedPins[0].assignedPin = "${dioNum}";`);
      sysLines.push(`GPIO${idx + 1}.associatedPins[0].direction = "${isInputPin ? 'INPUT' : 'OUTPUT'}";`);
      if (p.type === 'pin_digital_in' && p.params.pull && p.params.pull !== 'NONE') {
        sysLines.push(`GPIO${idx + 1}.associatedPins[0].internalResistor = "${p.params.pull}";`);
      }
      if (p.type === 'pin_digital_out' && p.params.initialState === 'HIGH') {
        sysLines.push(`GPIO${idx + 1}.associatedPins[0].initialValue = "SET";`);
      }
    });
    sysLines.push(``);
  }
  for (const a of vrefNodes) {
    sysLines.push(`const VREF = scripting.addModule("/ti/driverlib/VREF");`);
    sysLines.push(
      `VREF.basicIntVolt = "${a.params.voltage === '2.5V' ? 'DL_VREF_BUFCONFIG_OUTPUT_2_5V' : 'DL_VREF_BUFCONFIG_OUTPUT_1_4V'}";`
    );
  }
  for (const a of adcNodes) {
    const id = sanitizeCIdent(a.label);
    sysLines.push(`const ${id} = scripting.addModule("/ti/driverlib/ADC12").addInstance();`);
    sysLines.push(`${id}.$name = "${id}";`);
    sysLines.push(`${id}.peripheral.$assign = "${a.params.instance || 'ADC0'}";`);
    sysLines.push(`${id}.adcMem0chansel = "DL_ADC12_INPUT_CHAN_${Number(a.params.channel ?? 0)}";`);
  }
  for (const a of opaNodes) {
    const id = sanitizeCIdent(a.label);
    sysLines.push(`const ${id} = scripting.addModule("/ti/driverlib/OPA").addInstance();`);
    sysLines.push(`${id}.$name = "${id}";`);
    sysLines.push(`${id}.peripheral.$assign = "${a.params.instance || 'OPA0'}";`);
    sysLines.push(`${id}.cfg0Gain = "${String(a.params.gain || '4')}";`);
  }
  for (const a of dacNodes) {
    const id = sanitizeCIdent(a.label);
    sysLines.push(`const ${id} = scripting.addModule("/ti/driverlib/DAC12").addInstance();`);
    sysLines.push(`${id}.$name = "${id}";`);
  }
  for (const a of compNodes) {
    const id = sanitizeCIdent(a.label);
    sysLines.push(`const ${id} = scripting.addModule("/ti/driverlib/COMP").addInstance();`);
    sysLines.push(`${id}.$name = "${id}";`);
    sysLines.push(`${id}.peripheral.$assign = "${a.params.instance || 'COMP0'}";`);
  }
  for (const a of timerNodes) {
    const id = sanitizeCIdent(a.label);
    sysLines.push(`const ${id} = scripting.addModule("/ti/driverlib/TIMER").addInstance();`);
    sysLines.push(`${id}.$name = "${id}";`);
    sysLines.push(`${id}.peripheral.$assign = "${a.params.instance || 'TIMG0'}";`);
    sysLines.push(`${id}.timerPeriod = "${Number(a.params.periodMs ?? 100)} ms";`);
  }
  for (const a of pwmNodes) {
    const id = sanitizeCIdent(a.label);
    sysLines.push(`const ${id} = scripting.addModule("/ti/driverlib/PWM").addInstance();`);
    sysLines.push(`${id}.$name = "${id}";`);
    sysLines.push(`${id}.peripheral.$assign = "${a.params.instance || 'TIMA0'}";`);
  }
  for (const a of uartNodes) {
    const id = sanitizeCIdent(a.label);
    sysLines.push(`const ${id} = scripting.addModule("/ti/driverlib/UART").addInstance();`);
    sysLines.push(`${id}.$name = "${id}";`);
    sysLines.push(`${id}.peripheral.$assign = "${a.params.instance || 'UART0'}";`);
    sysLines.push(`${id}.targetBaudRate = ${Number(a.params.baudRate || 115200)};`);
  }
  for (const a of i2cNodes) {
    const id = sanitizeCIdent(a.label);
    sysLines.push(`const ${id} = scripting.addModule("/ti/driverlib/I2C").addInstance();`);
    sysLines.push(`${id}.$name = "${id}";`);
    sysLines.push(`${id}.peripheral.$assign = "${a.params.instance || 'I2C0'}";`);
    sysLines.push(`${id}.basicControllerStandardBusSpeed = ${Number(a.params.busSpeedKhz || 400) * 1000};`);
  }
  for (const a of spiNodes) {
    const id = sanitizeCIdent(a.label);
    sysLines.push(`const ${id} = scripting.addModule("/ti/driverlib/SPI").addInstance();`);
    sysLines.push(`${id}.$name = "${id}";`);
    sysLines.push(`${id}.peripheral.$assign = "${a.params.instance || 'SPI0'}";`);
    sysLines.push(`${id}.targetBitRate = ${Number(a.params.bitRateMhz || 4) * 1_000_000};`);
  }
  for (const a of mcanNodes) {
    const id = sanitizeCIdent(a.label);
    sysLines.push(`const ${id} = scripting.addModule("/ti/driverlib/MCAN").addInstance();`);
    sysLines.push(`${id}.$name = "${id}";`);
  }
  if (mathaclNodes.length > 0) sysLines.push(`scripting.addModule("/ti/driverlib/MATHACL");`);
  if (systickNodes.length > 0) sysLines.push(`scripting.addModule("/ti/driverlib/SYSTICK");`);
  if (rtcNodes.length > 0) sysLines.push(`scripting.addModule("/ti/driverlib/RTC");`);
  if (dmaNodes.length > 0) sysLines.push(`scripting.addModule("/ti/driverlib/DMA");`);

  if (assignments.length > 0) {
    sysLines.push(``, `/* Active Pin Assignments (${assignments.length}) */`);
    for (const asgn of assignments) {
      sysLines.push(`/* ${asgn.pinName} -> ${asgn.signal} (${asgn.label}) */`);
    }
  }

  return {
    configH: hLines.join('\n') + '\n',
    configC: cLines.join('\n') + '\n',
    mainC: mainLines.join('\n') + '\n',
    syscfg: sysLines.join('\n') + '\n',
  };
}
