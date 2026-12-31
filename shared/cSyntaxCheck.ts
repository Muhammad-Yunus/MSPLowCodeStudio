import type {
  CDiagnostic,
  CustomCPortConfig,
  CustomCType,
  SchematicGraph,
  SchematicNode,
  ScopeSymbol,
} from './types.ts';

export const CUSTOM_C_TYPES: { value: CustomCType; label: string; short: string; defaultInit: string }[] = [
  { value: 'uint32_t', label: 'uint32_t', short: 'u32', defaultInit: '0U' },
  { value: 'int32_t', label: 'int32_t', short: 'i32', defaultInit: '0' },
  { value: 'uint16_t', label: 'uint16_t', short: 'u16', defaultInit: '0U' },
  { value: 'int16_t', label: 'int16_t', short: 'i16', defaultInit: '0' },
  { value: 'uint8_t', label: 'uint8_t', short: 'u8', defaultInit: '0U' },
  { value: 'int8_t', label: 'int8_t', short: 'i8', defaultInit: '0' },
  { value: 'float', label: 'float', short: 'f32', defaultInit: '0.0f' },
  { value: 'double', label: 'double', short: 'f64', defaultInit: '0.0' },
  { value: 'bool', label: 'bool', short: 'bool', defaultInit: 'false' },
  { value: 'char', label: 'char', short: 'char', defaultInit: "'\\0'" },
  { value: 'string', label: 'string (char*)', short: 'str', defaultInit: '""' },
  { value: 'void_ptr', label: 'void* (object)', short: 'void*', defaultInit: 'NULL' },
];

export const VALID_CUSTOM_C_TYPE_SET = new Set<string>([
  ...CUSTOM_C_TYPES.map((t) => t.value),
  'custom',
]);
const VALID_TYPE_SET = VALID_CUSTOM_C_TYPE_SET;

export const C_KEYWORDS = new Set([
  'auto', 'break', 'case', 'char', 'const', 'continue', 'default', 'do', 'double',
  'else', 'enum', 'extern', 'float', 'for', 'goto', 'if', 'inline', 'int', 'long',
  'register', 'restrict', 'return', 'short', 'signed', 'sizeof', 'static', 'struct',
  'switch', 'typedef', 'union', 'unsigned', 'void', 'volatile', 'while',
  // C++ extras
  'bool', 'true', 'false', 'class', 'namespace', 'template', 'typename', 'using',
  'public', 'private', 'protected', 'virtual', 'override', 'consteval', 'constexpr',
  'nullptr', 'new', 'delete', 'this', 'try', 'catch', 'throw',
]);

export const C_TYPE_TOKENS = new Set([
  'void', 'char', 'short', 'int', 'long', 'float', 'double', 'signed', 'unsigned',
  'bool', 'size_t', 'ssize_t', 'ptrdiff_t', 'intptr_t', 'uintptr_t',
  'int8_t', 'int16_t', 'int32_t', 'int64_t',
  'uint8_t', 'uint16_t', 'uint32_t', 'uint64_t',
]);

const RESERVED_IDENT_SET = new Set([...C_KEYWORDS].filter((k) => k !== 'true' && k !== 'false'));

export function sanitizeCFuncName(label: string): string {
  const cleaned = String(label || 'Custom_C')
    .replace(/[^a-zA-Z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '');
  if (!cleaned) return 'Custom_C';
  return /^[0-9]/.test(cleaned) ? `_${cleaned}` : cleaned;
}

export function isValidCIdent(name: string): boolean {
  return /^[A-Za-z_][A-Za-z0-9_]*$/.test(name) && !RESERVED_IDENT_SET.has(name);
}

export function isValidCTypeExpr(raw: string): boolean {
  const s = String(raw || '').trim();
  if (!s || s.length > 80) return false;
  return /^(?:const\s+|volatile\s+)?(?:struct\s+|union\s+|enum\s+)?[A-Za-z_][A-Za-z0-9_]*(?:\s*\*){0,2}$/.test(s);
}

export function resolveCustomPortCType(p: CustomCPortConfig): {
  baseType: string;
  rawBaseName: string;
  isPointer: boolean;
  isString: boolean;
  isVoidPtr: boolean;
  isCustom: boolean;
  bufLen: number;
} {
  if (p.type === 'string') {
    const bufLen = p.arrayLen && p.arrayLen > 1 ? Math.min(256, Math.round(p.arrayLen)) : 32;
    return {
      baseType: 'char',
      rawBaseName: 'char',
      isPointer: false,
      isString: true,
      isVoidPtr: false,
      isCustom: false,
      bufLen,
    };
  }
  if (p.type === 'void_ptr') {
    return {
      baseType: 'void *',
      rawBaseName: 'void',
      isPointer: true,
      isString: false,
      isVoidPtr: true,
      isCustom: false,
      bufLen: 1,
    };
  }
  if (p.type === 'custom') {
    const expr = String(p.customType || '').trim();
    const valid = isValidCTypeExpr(expr) ? expr : 'void *';
    const isPointer = /\*\s*$/.test(valid);
    const rawBaseName = valid
      .replace(/\s*\*+/g, '')
      .replace(/^(?:const|volatile)\s+/g, '')
      .replace(/^(?:struct|union|enum)\s+/g, '')
      .trim();
    return {
      baseType: valid,
      rawBaseName,
      isPointer,
      isString: false,
      isVoidPtr: valid.replace(/\s+/g, '') === 'void*',
      isCustom: true,
      bufLen: p.arrayLen && p.arrayLen > 1 ? Math.min(256, Math.round(p.arrayLen)) : 1,
    };
  }
  return {
    baseType: p.type,
    rawBaseName: p.type,
    isPointer: false,
    isString: false,
    isVoidPtr: false,
    isCustom: false,
    bufLen: p.arrayLen && p.arrayLen > 1 ? Math.min(256, Math.round(p.arrayLen)) : 1,
  };
}

export function getTypeDefaultInit(type: CustomCType, arrayLen?: number, customType?: string): string {
  if (type === 'string') return arrayLen && arrayLen > 1 ? '{0}' : '""';
  if (type === 'void_ptr') return arrayLen && arrayLen > 1 ? '{0}' : 'NULL';
  if (type === 'custom') {
    const expr = String(customType || '').trim();
    if (arrayLen && arrayLen > 1) return '{0}';
    if (/\*\s*$/.test(expr)) return 'NULL';
    return '{0}';
  }
  if (arrayLen && arrayLen > 1) return '{0}';
  return CUSTOM_C_TYPES.find((t) => t.value === type)?.defaultInit ?? '0U';
}

export function getTypeShortLabel(type: CustomCType, arrayLen?: number, customType?: string): string {
  let base: string;
  if (type === 'custom') {
    const expr = String(customType || '').trim() || 'obj*';
    const compact = expr.replace(/\s+\*/g, '*').replace(/^(?:struct|union|enum)\s+/g, '');
    base = compact.length > 14 ? `${compact.slice(0, 12)}..` : compact;
  } else {
    base = CUSTOM_C_TYPES.find((t) => t.value === type)?.short ?? type;
  }
  return arrayLen && arrayLen > 1 ? `${base}[${arrayLen}]` : base;
}

const DEFAULT_INPUTS: CustomCPortConfig[] = [{ id: 'in', name: 'in', type: 'uint32_t' }];
const DEFAULT_OUTPUTS: CustomCPortConfig[] = [{ id: 'out', name: 'out', type: 'uint32_t' }];

function normalizePortList(raw: unknown, fallback: CustomCPortConfig[], prefix: string): CustomCPortConfig[] {
  if (typeof raw !== 'string') return fallback.map((p) => ({ ...p }));
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return fallback.map((p) => ({ ...p }));
    return parsed.map((item, idx) => {
      const id = typeof item?.id === 'string' && item.id.trim() ? item.id.trim() : `${prefix}${idx}`;
      const name = typeof item?.name === 'string' ? item.name.trim() : `${prefix}${idx}`;
      const type: CustomCType = VALID_TYPE_SET.has(String(item?.type)) ? item.type : 'uint32_t';
      const arr = Number(item?.arrayLen);
      const arrayLen = Number.isFinite(arr) && arr > 1 ? Math.min(256, Math.round(arr)) : undefined;
      const customType =
        type === 'custom' && typeof item?.customType === 'string' && item.customType.trim()
          ? item.customType.trim().slice(0, 100)
          : undefined;
      const refLabel =
        typeof item?.refLabel === 'string' && item.refLabel.trim()
          ? item.refLabel.trim().slice(0, 120)
          : undefined;
      return {
        id,
        name,
        type,
        ...(customType ? { customType } : {}),
        ...(arrayLen ? { arrayLen } : {}),
        ...(refLabel ? { refLabel } : {}),
      };
    });
  } catch {
    return fallback.map((p) => ({ ...p }));
  }
}

export function parseCustomCPorts(params: Record<string, string | number | boolean>): {
  inputs: CustomCPortConfig[];
  outputs: CustomCPortConfig[];
} {
  return {
    inputs: normalizePortList(params.inputsJson, DEFAULT_INPUTS, 'in'),
    outputs: normalizePortList(params.outputsJson, DEFAULT_OUTPUTS, 'out'),
  };
}

export function formatInputParamDecl(p: CustomCPortConfig): string {
  const name = p.name || p.id;
  const info = resolveCustomPortCType(p);
  if (info.isString) {
    return p.arrayLen && p.arrayLen > 1 ? `const char ${name}[${info.bufLen}]` : `const char *${name}`;
  }
  if (info.isVoidPtr) {
    return p.arrayLen && p.arrayLen > 1 ? `const void *${name}[${info.bufLen}]` : `const void *${name}`;
  }
  if (info.isCustom) {
    if (info.isPointer) {
      const ptrBase = info.baseType.endsWith('*') ? info.baseType : `${info.baseType} *`;
      return p.arrayLen && p.arrayLen > 1 ? `${ptrBase} ${name}[${info.bufLen}]` : `${ptrBase} ${name}`;
    }
    return p.arrayLen && p.arrayLen > 1
      ? `const ${info.baseType} ${name}[${info.bufLen}]`
      : `const ${info.baseType} *${name}`;
  }
  if (p.arrayLen && p.arrayLen > 1) {
    return `const ${info.baseType} ${name}[${info.bufLen}]`;
  }
  return `${info.baseType} ${name}`;
}

export function formatOutputParamDecl(p: CustomCPortConfig): string {
  const name = p.name || p.id;
  const info = resolveCustomPortCType(p);
  if (info.isString) {
    return `char ${name}[${info.bufLen}]`;
  }
  if (info.isVoidPtr) {
    return p.arrayLen && p.arrayLen > 1 ? `void *${name}[${info.bufLen}]` : `void **${name}`;
  }
  if (info.isCustom) {
    if (info.isPointer) {
      const ptrBase = info.baseType.endsWith('*') ? info.baseType : `${info.baseType} *`;
      return p.arrayLen && p.arrayLen > 1 ? `${ptrBase} ${name}[${info.bufLen}]` : `${ptrBase}*${name}`;
    }
    return p.arrayLen && p.arrayLen > 1 ? `${info.baseType} ${name}[${info.bufLen}]` : `${info.baseType} *${name}`;
  }
  if (p.arrayLen && p.arrayLen > 1) {
    return `${info.baseType} ${name}[${info.bufLen}]`;
  }
  return `${info.baseType} *${name}`;
}

export function buildCustomCFunctionSignature(
  label: string,
  inputs: CustomCPortConfig[],
  outputs: CustomCPortConfig[]
): string {
  const fnName = `${sanitizeCFuncName(label)}_fn`;
  const params = [
    ...inputs.map(formatInputParamDecl),
    ...outputs.map(formatOutputParamDecl),
  ];
  return `static void ${fnName}(${params.length > 0 ? params.join(', ') : 'void'})`;
}

export function buildCustomCFullSource(
  label: string,
  inputs: CustomCPortConfig[],
  outputs: CustomCPortConfig[],
  body: string,
  opts?: { signatureOverride?: string; scopeStubs?: string[] }
): { source: string; bodyStartLine: number } {
  const sig = opts?.signatureOverride || buildCustomCFunctionSignature(label, inputs, outputs);
  const stubs = (opts?.scopeStubs || [])
    .filter(Boolean)
    .flatMap((s) => s.replace(/\r\n/g, '\n').split('\n'));

  // Emit opaque typedef stubs for any custom struct/object types referenced by inputs/outputs
  // that aren't already declared inside scopeStubs.
  const stubCorpus = stubs.join('\n');
  const autoTypeStubs: string[] = [];
  const emittedTypes = new Set<string>();
  for (const p of [...inputs, ...outputs]) {
    if (p.type !== 'custom') continue;
    const expr = String(p.customType || '').trim();
    if (!isValidCTypeExpr(expr)) continue;
    if (/^(?:struct|union|enum)\s+/.test(expr)) continue;
    const info = resolveCustomPortCType(p);
    const base = info.rawBaseName;
    if (!base || C_TYPE_TOKENS.has(base) || emittedTypes.has(base)) continue;
    const alreadyDeclared = new RegExp(`\\btypedef\\b[^\\n]*\\b${escapeRegExp(base)}\\s*;`).test(stubCorpus);
    if (!alreadyDeclared) {
      autoTypeStubs.push(`typedef struct { int _opaque; } ${base};`);
      emittedTypes.add(base);
    }
  }

  const headerLines = [
    '#include <stdint.h>',
    '#include <stdbool.h>',
    '#include <stddef.h>',
    ...(autoTypeStubs.length > 0 ? ['', '/* Custom interface type stubs (syntax check) */', ...autoTypeStubs] : []),
    ...(stubs.length > 0 ? ['', '/* Public canvas runtime scope declarations (syntax check stubs) */', ...stubs] : []),
    '',
    `${sig} {`,
  ];
  const bodyLines = (body || '').replace(/\r\n/g, '\n').split('\n');
  const lines = [
    ...headerLines,
    ...bodyLines.map((l) => `    ${l}`),
    '}',
    '',
  ];
  return { source: lines.join('\n'), bodyStartLine: headerLines.length + 1 };
}

export interface CanvasInterfaceTypeOption {
  key: string;
  label: string;
  group: 'object' | 'output';
  type: CustomCType;
  customType?: string;
  arrayLen?: number;
  refLabel: string;
  defaultExpr?: string;
}

const PERIPH_REGS_TYPE: Record<string, string> = {
  adc12: 'ADC12_Regs *',
  opa: 'OA_Regs *',
  dac12: 'DAC12_Regs *',
  comp: 'COMP_Regs *',
  timer_g: 'GPTIMER_Regs *',
  pwm_timer: 'GPTIMER_Regs *',
  uart: 'UART_Regs *',
  i2c: 'I2C_Regs *',
  spi: 'SPI_Regs *',
  mcan: 'MCAN_Regs *',
};

/**
 * Discovers real C object/struct/handle types and typed block output interfaces
 * currently present on the schematic canvas so Custom C ports can connect directly
 * to existing canvas logic without hardcoding only primitives.
 */
export function extractAvailableInterfaceTypes(
  graph: SchematicGraph,
  currentNode: SchematicNode
): { canvasTypes: CanvasInterfaceTypeOption[]; canvasOutputs: CanvasInterfaceTypeOption[] } {
  const canvasTypes: CanvasInterfaceTypeOption[] = [];
  const canvasOutputs: CanvasInterfaceTypeOption[] = [];
  const seenTypeKeys = new Set<string>();
  const seenOutputKeys = new Set<string>();

  const pushType = (opt: CanvasInterfaceTypeOption) => {
    if (seenTypeKeys.has(opt.key)) return;
    seenTypeKeys.add(opt.key);
    canvasTypes.push(opt);
  };
  const pushOutput = (opt: CanvasInterfaceTypeOption) => {
    if (seenOutputKeys.has(opt.key)) return;
    seenOutputKeys.add(opt.key);
    canvasOutputs.push(opt);
  };

  for (const node of graph.nodes) {
    if (node.id === currentNode.id) continue;
    const id = sanitizeCFuncName(node.label);
    const idUp = id.toUpperCase();

    if (node.type === 'filter_lp') {
      const stateType = `${id}_state_t`;
      pushType({
        key: `obj:${stateType}`,
        label: `${stateType} (${node.label} state)`,
        group: 'object',
        type: 'custom',
        customType: stateType,
        refLabel: `${node.label} state`,
        defaultExpr: `&g_${id}`,
      });
      pushOutput({
        key: `out:${node.id}:out`,
        label: `${node.label}.out → int32_t`,
        group: 'output',
        type: 'int32_t',
        refLabel: `${node.label}.out`,
      });
    } else if (node.type === 'pid') {
      const stateType = `${id}_state_t`;
      pushType({
        key: `obj:${stateType}`,
        label: `${stateType} (${node.label} state)`,
        group: 'object',
        type: 'custom',
        customType: stateType,
        refLabel: `${node.label} state`,
        defaultExpr: `&g_${id}`,
      });
      pushOutput({
        key: `out:${node.id}:out`,
        label: `${node.label}.out → float`,
        group: 'output',
        type: 'float',
        refLabel: `${node.label}.out`,
      });
    } else if (node.type === 'adc12') {
      pushType({
        key: `obj:${PERIPH_REGS_TYPE.adc12}`,
        label: `${PERIPH_REGS_TYPE.adc12} (${node.label})`,
        group: 'object',
        type: 'custom',
        customType: PERIPH_REGS_TYPE.adc12,
        refLabel: `${node.label} handle`,
        defaultExpr: `${idUp}_INST`,
      });
      pushOutput({
        key: `out:${node.id}:data`,
        label: `${node.label}.data → uint16_t`,
        group: 'output',
        type: 'uint16_t',
        refLabel: `${node.label}.data`,
      });
    } else if (PERIPH_REGS_TYPE[node.type]) {
      const regsType = PERIPH_REGS_TYPE[node.type];
      pushType({
        key: `obj:${regsType}`,
        label: `${regsType} (${node.label})`,
        group: 'object',
        type: 'custom',
        customType: regsType,
        refLabel: `${node.label} handle`,
        defaultExpr: `${idUp}_INST`,
      });
    } else if (node.type.startsWith('pin_')) {
      pushType({
        key: 'obj:GPIO_Regs *',
        label: `GPIO_Regs * (${node.label})`,
        group: 'object',
        type: 'custom',
        customType: 'GPIO_Regs *',
        refLabel: `${node.label} port`,
        defaultExpr: `${idUp}_PORT`,
      });
      if (node.type === 'pin_digital_in') {
        pushOutput({
          key: `out:${node.id}:out`,
          label: `${node.label}.out → bool`,
          group: 'output',
          type: 'bool',
          refLabel: `${node.label}.out`,
        });
      }
    } else if (node.type === 'ctrl_reg' || node.type === 'stat_reg') {
      pushOutput({
        key: `out:${node.id}:out`,
        label: `${node.label}.out → uint32_t`,
        group: 'output',
        type: 'uint32_t',
        refLabel: `${node.label}.out`,
      });
    } else if (node.type === 'mathacl') {
      pushOutput({
        key: `out:${node.id}:out`,
        label: `${node.label}.out → uint32_t`,
        group: 'output',
        type: 'uint32_t',
        refLabel: `${node.label}.out`,
      });
    } else if (node.type === 'compare' || node.type === 'comp' || node.type === 'logic_and' || node.type === 'logic_or' || node.type === 'logic_not' || node.type === 'delay') {
      pushOutput({
        key: `out:${node.id}:out`,
        label: `${node.label}.out → bool`,
        group: 'output',
        type: 'bool',
        refLabel: `${node.label}.out`,
      });
    } else if (node.type === 'custom_c') {
      const { outputs } = parseCustomCPorts(node.params);
      for (const out of outputs) {
        const short = getTypeShortLabel(out.type, out.arrayLen, out.customType);
        pushOutput({
          key: `out:${node.id}:${out.id}`,
          label: `${node.label}.${out.name || out.id} → ${short}`,
          group: 'output',
          type: out.type,
          customType: out.customType,
          arrayLen: out.arrayLen,
          refLabel: `${node.label}.${out.name || out.id}`,
        });
      }
    }
  }

  return { canvasTypes, canvasOutputs };
}

/**
 * Extracts strictly PUBLIC / GLOBAL runtime symbols accessible from a C code block.
 * Private locals inside other blocks are never exposed.
 * - `custom_c` lives in `main.c`: sees all `ti_msp_dl_config.h` globals/macros/instances/functions + other `custom_c` `*_fn` functions.
 * - `rtos_task` and `isr_event` live in `ti_msp_dl_config.c`: see only `ti_msp_dl_config.h` globals/macros/instances/functions.
 */
export function extractRuntimeScope(
  graph: SchematicGraph,
  currentNode: SchematicNode
): ScopeSymbol[] {
  const symbols: ScopeSymbol[] = [];
  const seen = new Set<string>();
  const add = (sym: ScopeSymbol) => {
    if (seen.has(sym.symbol)) return;
    seen.add(sym.symbol);
    symbols.push(sym);
  };

  const toId = (label: string) => sanitizeCFuncName(label);
  const isMainFileScope = currentNode.type === 'custom_c';

  // 1. Local function parameters (for custom_c only)
  if (currentNode.type === 'custom_c') {
    const { inputs, outputs } = parseCustomCPorts(currentNode.params);
    for (const inp of inputs) {
      const name = inp.name || inp.id;
      if (!name) continue;
      const isArr = Boolean(inp.arrayLen && inp.arrayLen > 1);
      add({
        symbol: name,
        insertText: isArr ? `${name}[0]` : name,
        kind: 'param',
        type: isArr ? `const ${inp.type}[${inp.arrayLen}]` : inp.type,
        detail: `Local input · ${currentNode.label}`,
      });
    }
    for (const out of outputs) {
      const name = out.name || out.id;
      if (!name) continue;
      const isArr = Boolean(out.arrayLen && out.arrayLen > 1);
      add({
        symbol: name,
        insertText: isArr ? `${name}[0] = ` : `*${name} = `,
        kind: 'param',
        type: isArr ? `${out.type}[${out.arrayLen}]` : `${out.type} *`,
        detail: `Local output · ${currentNode.label}`,
      });
    }
  }

  // 2. Global runtime symbols declared in ti_msp_dl_config.h (accessible to all 3 block types)
  for (const node of graph.nodes) {
    const id = toId(node.label);
    const idUp = id.toUpperCase();

    if (node.type === 'ctrl_reg') {
      add({
        symbol: `g_${id}`,
        kind: 'global',
        type: 'volatile uint32_t',
        detail: `Control Register · ${node.label}`,
        declStub: `extern volatile uint32_t g_${id};`,
      });
    } else if (node.type === 'stat_reg') {
      add({
        symbol: `g_${id}`,
        kind: 'global',
        type: 'volatile uint32_t',
        detail: `Status Register · ${node.label}`,
        declStub: `extern volatile uint32_t g_${id};`,
      });
    } else if (node.type === 'systick') {
      add({
        symbol: 'g_systick_ms',
        kind: 'global',
        type: 'volatile uint32_t',
        detail: 'SysTick millisecond counter',
        declStub: 'extern volatile uint32_t g_systick_ms;',
      });
    } else if (node.type === 'rtos_task') {
      add({
        symbol: `g_${id}_due`,
        kind: 'global',
        type: 'volatile bool',
        detail: `Task due flag · ${node.label}`,
        declStub: `extern volatile bool g_${id}_due;`,
      });
      if (node.id !== currentNode.id) {
        add({
          symbol: `${id}_run`,
          insertText: `${id}_run()`,
          kind: 'func',
          type: 'void(void)',
          detail: `Task runner · ${node.label}`,
          declStub: `void ${id}_run(void);`,
        });
      }
    } else if (node.type === 'filter_lp') {
      const stateType = `${id}_state_t`;
      add({
        symbol: `g_${id}`,
        kind: 'global',
        type: stateType,
        detail: `Filter state · ${node.label}`,
        declStub: `typedef struct { int32_t _s; } ${stateType}; extern ${stateType} g_${id};`,
      });
      add({
        symbol: `${id}_apply`,
        insertText: `${id}_apply(&g_${id}, 0)`,
        kind: 'func',
        type: `int32_t(${stateType}*, int32_t)`,
        detail: `Apply filter · ${node.label}`,
        declStub: `int32_t ${id}_apply(${stateType} *ctx, int32_t sample);`,
      });
    } else if (node.type === 'pid') {
      const stateType = `${id}_state_t`;
      add({
        symbol: `g_${id}`,
        kind: 'global',
        type: stateType,
        detail: `PID state · ${node.label}`,
        declStub: `typedef struct { float _s; } ${stateType}; extern ${stateType} g_${id};`,
      });
      add({
        symbol: `${id}_step`,
        insertText: `${id}_step(&g_${id}, sp, fb, dt_s)`,
        kind: 'func',
        type: `float(${stateType}*, float, float, float)`,
        detail: `Step PID · ${node.label}`,
        declStub: `float ${id}_step(${stateType} *ctx, float setpoint, float feedback, float dt_s);`,
      });
    } else if (node.type === 'logic_not') {
      const is32 = node.params.width === '32-bit';
      const t = is32 ? 'uint32_t' : 'bool';
      add({
        symbol: `${id}_eval`,
        insertText: `${id}_eval(a)`,
        kind: 'func',
        type: `${t}(${t})`,
        detail: `NOT gate · ${node.label}`,
        declStub: `${t} ${id}_eval(${t} a);`,
      });
    } else if (node.type === 'logic_and' || node.type === 'logic_or') {
      const is32 = node.params.width === '32-bit';
      const t = is32 ? 'uint32_t' : 'bool';
      add({
        symbol: `${id}_eval`,
        insertText: `${id}_eval(a, b)`,
        kind: 'func',
        type: `${t}(${t}, ${t})`,
        detail: `${node.type === 'logic_and' ? 'AND' : 'OR'} gate · ${node.label}`,
        declStub: `${t} ${id}_eval(${t} a, ${t} b);`,
      });
    } else if (node.type === 'delay') {
      if (node.params.mode === 'BLOCKING') {
        add({
          symbol: `${id}_wait`,
          insertText: `${id}_wait()`,
          kind: 'func',
          type: 'void(void)',
          detail: `Blocking delay · ${node.label}`,
          declStub: `void ${id}_wait(void);`,
        });
      } else {
        add({
          symbol: `${id}_elapsed`,
          insertText: `${id}_elapsed()`,
          kind: 'func',
          type: 'bool(void)',
          detail: `Non-blocking timer · ${node.label}`,
          declStub: `bool ${id}_elapsed(void);`,
        });
      }
    } else if (node.type.startsWith('pin_')) {
      const pinName = String(node.pin || node.params.pin || 'PA0');
      add({
        symbol: `${idUp}_PORT`,
        kind: 'macro',
        type: 'GPIO_Regs*',
        detail: `GPIO port macro · ${node.label} [${pinName}]`,
        declStub: `#ifndef ${idUp}_PORT\n#define ${idUp}_PORT ((void*)0)\n#endif`,
      });
      add({
        symbol: `${idUp}_PIN`,
        kind: 'macro',
        type: 'uint32_t',
        detail: `GPIO pin mask · ${node.label} [${pinName}]`,
        declStub: `#ifndef ${idUp}_PIN\n#define ${idUp}_PIN (1U)\n#endif`,
      });
    } else if (
      node.type === 'adc12' ||
      node.type === 'opa' ||
      node.type === 'dac12' ||
      node.type === 'comp' ||
      node.type === 'timer_g' ||
      node.type === 'pwm_timer' ||
      node.type === 'uart' ||
      node.type === 'i2c' ||
      node.type === 'spi' ||
      node.type === 'mcan'
    ) {
      const inst = String(node.params.instance || node.type.toUpperCase());
      add({
        symbol: `${idUp}_INST`,
        kind: 'instance',
        type: `${inst} regs*`,
        detail: `Peripheral instance · ${node.label} (${inst})`,
        declStub: `#ifndef ${idUp}_INST\n#define ${idUp}_INST ((void*)0)\n#endif`,
      });
      if (node.type === 'adc12' || node.type === 'comp' || node.type === 'timer_g' || node.type === 'pwm_timer' || node.type === 'uart') {
        add({
          symbol: `${idUp}_INST_INT_IRQN`,
          kind: 'macro',
          type: 'IRQn_Type',
          detail: `NVIC IRQ macro · ${node.label} (${inst})`,
          declStub: `#ifndef ${idUp}_INST_INT_IRQN\n#define ${idUp}_INST_INT_IRQN (0)\n#endif`,
        });
      }
    } else if (node.type === 'custom_c' && isMainFileScope && node.id !== currentNode.id) {
      // Only main.c-local custom_c functions are callable from another custom_c block (never from ti_msp_dl_config.c)
      const { inputs, outputs } = parseCustomCPorts(node.params);
      const fnName = `${id}_fn`;
      const sig = buildCustomCFunctionSignature(node.label, inputs, outputs);
      const callArgs = [
        ...inputs.map((p) => p.name || p.id),
        ...outputs.map((p) => (p.arrayLen && p.arrayLen > 1 ? p.name || p.id : `&${p.name || p.id}`)),
      ].join(', ');
      add({
        symbol: fnName,
        insertText: `${fnName}(${callArgs})`,
        kind: 'func',
        type: sig.replace(/^static void\s+[A-Za-z0-9_]+/, 'void'),
        detail: `Function block · ${node.label}`,
        declStub: `${sig.replace(/^static\s+/, 'extern ')};`,
      });
    }
  }

  return symbols;
}

export function generateDefaultCustomCBody(
  inputs: CustomCPortConfig[],
  outputs: CustomCPortConfig[]
): string {
  const lines: string[] = [];
  if (outputs.length === 0) {
    if (inputs.length > 0) {
      for (const inp of inputs) lines.push(`(void)${inp.name};`);
    } else {
      lines.push('/* No inputs or outputs defined */');
    }
    return lines.join('\n');
  }
  outputs.forEach((out, idx) => {
    const src = inputs[idx] ?? inputs[0];
    const outInfo = resolveCustomPortCType(out);
    if (outInfo.isString) {
      if (src && src.type === 'string') {
        lines.push(`for (int i = 0; i < ${outInfo.bufLen - 1} && ${src.name}[i] != '\\0'; i++) {`);
        lines.push(`    ${out.name}[i] = ${src.name}[i];`);
        lines.push('}');
        lines.push(`${out.name}[${outInfo.bufLen - 1}] = '\\0';`);
      } else {
        lines.push(`${out.name}[0] = '\\0';`);
      }
    } else if (outInfo.isVoidPtr || (outInfo.isCustom && outInfo.isPointer)) {
      if (src && (src.type === 'void_ptr' || (src.type === 'custom' && resolveCustomPortCType(src).isPointer))) {
        lines.push(`*${out.name} = ${src.name};`);
      } else {
        lines.push(`*${out.name} = NULL;`);
      }
    } else if (outInfo.isCustom) {
      if (out.arrayLen && out.arrayLen > 1) {
        lines.push(`(void)${out.name}; /* populate ${outInfo.baseType} array elements */`);
      } else if (src && src.type === 'custom' && src.customType === out.customType && (!src.arrayLen || src.arrayLen <= 1)) {
        lines.push(`if (${src.name} != NULL) { *${out.name} = *${src.name}; }`);
      } else {
        lines.push(`(void)${out.name}; /* assign ${outInfo.baseType} fields via ${out.name}->... */`);
      }
    } else if (out.arrayLen && out.arrayLen > 1) {
      lines.push(`for (int i = 0; i < ${out.arrayLen}; i++) {`);
      if (src && src.arrayLen && src.arrayLen > 1 && src.type !== 'string' && src.type !== 'custom' && src.type !== 'void_ptr') {
        lines.push(`    ${out.name}[i] = (${out.type})${src.name}[i < ${src.arrayLen} ? i : 0];`);
      } else if (src && src.type !== 'string' && src.type !== 'custom' && src.type !== 'void_ptr') {
        lines.push(`    ${out.name}[i] = (${out.type})${src.name};`);
      } else {
        lines.push(`    ${out.name}[i] = ${getTypeDefaultInit(out.type)};`);
      }
      lines.push('}');
    } else if (src && (!src.arrayLen || src.arrayLen <= 1) && src.type !== 'string' && src.type !== 'custom' && src.type !== 'void_ptr') {
      lines.push(`*${out.name} = ${src.type === out.type ? src.name : `(${out.type})${src.name}`};`);
    } else if (src && src.arrayLen && src.arrayLen > 1 && src.type !== 'string' && src.type !== 'custom' && src.type !== 'void_ptr') {
      lines.push(`*${out.name} = (${out.type})${src.name}[0];`);
    } else {
      lines.push(`*${out.name} = ${getTypeDefaultInit(out.type)};`);
    }
  });
  return lines.join('\n');
}

export interface SyntaxToken {
  text: string;
  kind: 'plain' | 'keyword' | 'type' | 'number' | 'string' | 'comment' | 'preproc' | 'param' | 'func' | 'op';
}

export function tokenizeCLine(
  line: string,
  startInBlockComment: boolean,
  paramNames: Set<string>
): { tokens: SyntaxToken[]; endInBlockComment: boolean } {
  const tokens: SyntaxToken[] = [];
  let i = 0;
  const n = line.length;
  let inBlock = startInBlockComment;

  const push = (kind: SyntaxToken['kind'], text: string) => {
    if (!text) return;
    if (tokens.length > 0 && tokens[tokens.length - 1].kind === kind) {
      tokens[tokens.length - 1].text += text;
    } else {
      tokens.push({ kind, text });
    }
  };

  if (!inBlock && /^\s*#/.test(line)) {
    return { tokens: [{ kind: 'preproc', text: line }], endInBlockComment: false };
  }

  while (i < n) {
    if (inBlock) {
      const end = line.indexOf('*/', i);
      if (end === -1) {
        push('comment', line.slice(i));
        return { tokens, endInBlockComment: true };
      }
      push('comment', line.slice(i, end + 2));
      i = end + 2;
      inBlock = false;
      continue;
    }

    const ch = line[i];
    const next = line[i + 1];

    if (ch === '/' && next === '/') {
      push('comment', line.slice(i));
      break;
    }
    if (ch === '/' && next === '*') {
      const end = line.indexOf('*/', i + 2);
      if (end === -1) {
        push('comment', line.slice(i));
        return { tokens, endInBlockComment: true };
      }
      push('comment', line.slice(i, end + 2));
      i = end + 2;
      continue;
    }
    if (ch === '"' || ch === "'") {
      let j = i + 1;
      while (j < n) {
        if (line[j] === '\\') {
          j += 2;
          continue;
        }
        if (line[j] === ch) {
          j++;
          break;
        }
        j++;
      }
      push('string', line.slice(i, j));
      i = j;
      continue;
    }
    if (/[0-9]/.test(ch) || (ch === '.' && /[0-9]/.test(next || ''))) {
      let j = i;
      if (ch === '0' && (next === 'x' || next === 'X' || next === 'b' || next === 'B')) {
        j += 2;
        while (j < n && /[0-9a-fA-FuUlL']/.test(line[j])) j++;
      } else {
        while (j < n && /[0-9.eE+-fFuUlL]/.test(line[j])) {
          if ((line[j] === '+' || line[j] === '-') && line[j - 1] !== 'e' && line[j - 1] !== 'E') break;
          j++;
        }
      }
      push('number', line.slice(i, j));
      i = j;
      continue;
    }
    if (/[A-Za-z_]/.test(ch)) {
      let j = i + 1;
      while (j < n && /[A-Za-z0-9_]/.test(line[j])) j++;
      const word = line.slice(i, j);
      const afterSpaces = line.slice(j).trimStart();
      if (C_TYPE_TOKENS.has(word)) {
        push('type', word);
      } else if (C_KEYWORDS.has(word)) {
        push('keyword', word);
      } else if (paramNames.has(word)) {
        push('param', word);
      } else if (afterSpaces.startsWith('(')) {
        push('func', word);
      } else {
        push('plain', word);
      }
      i = j;
      continue;
    }
    if (/[+\-*/%&|^~!=<>?:;]/.test(ch)) {
      push('op', ch);
      i++;
      continue;
    }
    push('plain', ch);
    i++;
  }

  return { tokens, endInBlockComment: inBlock };
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function checkCSyntax(
  code: string,
  inputs: CustomCPortConfig[],
  outputs: CustomCPortConfig[]
): CDiagnostic[] {
  const diags: CDiagnostic[] = [];

  // 1. Validate port identifiers
  const seenNames = new Set<string>();
  for (const p of [...inputs, ...outputs]) {
    if (!p.name) {
      diags.push({ line: 1, severity: 'error', source: 'semantic', message: 'Input/output port name cannot be empty.' });
      continue;
    }
    if (!isValidCIdent(p.name)) {
      diags.push({
        line: 1,
        severity: 'error',
        source: 'semantic',
        message: `Invalid C identifier "${p.name}". Use letters/digits/underscores and avoid C keywords.`,
      });
    }
    if (seenNames.has(p.name)) {
      diags.push({
        line: 1,
        severity: 'error',
        source: 'semantic',
        message: `Duplicate parameter name "${p.name}" across inputs/outputs.`,
      });
    }
    seenNames.add(p.name);
    if (p.type === 'custom' && !isValidCTypeExpr(p.customType || '')) {
      diags.push({
        line: 1,
        severity: 'error',
        source: 'semantic',
        message: `Invalid custom C type "${p.customType || ''}" on port "${p.name}". Example: Filter_1_state_t, UART_Regs *, or MyPacket_t.`,
      });
    }
  }

  // 2. Lex & structural check (comments, strings, brackets)
  const rawLines = (code || '').replace(/\r\n/g, '\n').split('\n');
  const cleanLines: string[] = [];
  const stack: { ch: string; line: number; col: number }[] = [];
  const matchOpen: Record<string, string> = { ')': '(', '}': '{', ']': '[' };
  const expectClose: Record<string, string> = { '(': ')', '{': '}', '[': ']' };

  let inBlock = false;
  let blockStartLine = 1;

  for (let li = 0; li < rawLines.length; li++) {
    const lineNum = li + 1;
    const line = rawLines[li];
    let stripped = '';

    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      const next = line[i + 1];

      if (inBlock) {
        if (ch === '*' && next === '/') {
          inBlock = false;
          i++;
          stripped += '  ';
        } else {
          stripped += ' ';
        }
        continue;
      }

      if (ch === '/' && next === '/') {
        break;
      }
      if (ch === '/' && next === '*') {
        inBlock = true;
        blockStartLine = lineNum;
        i++;
        stripped += '  ';
        continue;
      }
      if (ch === '"' || ch === "'") {
        const quote = ch;
        let closed = false;
        let j = i + 1;
        while (j < line.length) {
          if (line[j] === '\\') {
            j += 2;
            continue;
          }
          if (line[j] === quote) {
            closed = true;
            j++;
            break;
          }
          j++;
        }
        if (!closed) {
          diags.push({
            line: lineNum,
            column: i + 1,
            severity: 'error',
            source: 'syntax',
            message: quote === '"' ? 'Unterminated string literal.' : 'Unterminated character literal.',
          });
        }
        stripped += quote + ' ' + quote;
        i = j - 1;
        continue;
      }

      stripped += ch;
      if (ch === '(' || ch === '{' || ch === '[') {
        stack.push({ ch, line: lineNum, col: i + 1 });
      } else if (ch === ')' || ch === '}' || ch === ']') {
        const top = stack.pop();
        if (!top) {
          diags.push({
            line: lineNum,
            column: i + 1,
            severity: 'error',
            source: 'syntax',
            message: `Unmatched closing "${ch}".`,
          });
        } else if (top.ch !== matchOpen[ch]) {
          diags.push({
            line: lineNum,
            column: i + 1,
            severity: 'error',
            source: 'syntax',
            message: `Mismatched bracket: expected "${expectClose[top.ch]}" (opened on line ${top.line}), found "${ch}".`,
          });
        }
      }
    }

    cleanLines.push(stripped);
  }

  if (inBlock) {
    diags.push({
      line: blockStartLine,
      severity: 'error',
      source: 'syntax',
      message: 'Unterminated block comment (missing "*/").',
    });
  }
  for (const unclosed of stack) {
    diags.push({
      line: unclosed.line,
      column: unclosed.col,
      severity: 'error',
      source: 'syntax',
      message: `Unclosed "${unclosed.ch}" (missing "${expectClose[unclosed.ch]}").`,
    });
  }

  // 3. Per-line statement checks (semicolons, return value in void, common typos)
  let parenDepth = 0;
  for (let li = 0; li < cleanLines.length; li++) {
    const lineNum = li + 1;
    const raw = rawLines[li];
    const clean = cleanLines[li].trim();
    const prevParenDepth = parenDepth;

    for (const ch of clean) {
      if (ch === '(') parenDepth++;
      else if (ch === ')' && parenDepth > 0) parenDepth--;
    }

    if (!clean) continue;
    if (raw.trimStart().startsWith('#')) continue;

    if (/\belseif\b/.test(clean)) {
      diags.push({
        line: lineNum,
        severity: 'error',
        source: 'syntax',
        message: 'Invalid keyword "elseif". In C/C++, use "else if".',
      });
    }

    if (/\breturn\s+(?!;)[^;]+;/.test(clean)) {
      const hint = outputs[0]?.name
        ? outputs[0].arrayLen && outputs[0].arrayLen > 1
          ? `write to ${outputs[0].name}[i]`
          : `assign *${outputs[0].name} = ...;`
        : 'use "return;" without a value';
      diags.push({
        line: lineNum,
        severity: 'error',
        source: 'semantic',
        message: `Function block has void return type; ${hint} instead of returning a value.`,
      });
    }

    // Check missing semicolon heuristically when not inside multi-line parens
    if (prevParenDepth === 0 && parenDepth === 0) {
      const nextClean = (cleanLines.slice(li + 1).find((l) => l.trim().length > 0) || '').trim();
      const endsOk = /[;{},:\\]$/.test(clean);
      const isControlHeader =
        /^(?:else\s+)?(?:if|for|while|switch)\s*\(.*\)$/.test(clean) ||
        /^else$/.test(clean) ||
        /^do$/.test(clean) ||
        /^case\b.*:$/.test(clean) ||
        /^default\s*:$/.test(clean);
      const continued =
        nextClean.startsWith('{') ||
        nextClean.startsWith('.') ||
        nextClean.startsWith('->') ||
        nextClean.startsWith('?') ||
        nextClean.startsWith(':') ||
        /^(?:[+\-*/%&|^]|&&|\|\|)/.test(nextClean) ||
        /[+\-*/%&|^=<>?:,(]$/.test(clean);
      if (!endsOk && !isControlHeader && !continued) {
        diags.push({
          line: lineNum,
          severity: 'warning',
          source: 'syntax',
          message: 'Possible missing semicolon ";" at end of statement.',
        });
      }
    }
  }

  // 4. Semantic check: unassigned outputs / unused inputs
  const corpus = cleanLines.join('\n');
  for (const out of outputs) {
    if (!out.name || !isValidCIdent(out.name)) continue;
    const esc = escapeRegExp(out.name);
    const outInfo = resolveCustomPortCType(out);
    const isArrayOrBuf = Boolean((out.arrayLen && out.arrayLen > 1) || outInfo.isString);
    const written = isArrayOrBuf
      ? new RegExp(`\\b${esc}\\s*\\[`).test(corpus) ||
        new RegExp(`\\b(memcpy|memset|strcpy|strncpy|snprintf)\\s*\\(\\s*${esc}\\b`).test(corpus) ||
        new RegExp(`\\(\\s*void\\s*\\)\\s*${esc}\\b`).test(corpus)
      : new RegExp(`\\*\\s*${esc}\\s*([+\\-*/%&|^]?=)`).test(corpus) ||
        new RegExp(`\\b${esc}\\s*->`).test(corpus) ||
        new RegExp(`\\(\\s*\\*\\s*${esc}\\s*\\)\\s*\\.`).test(corpus) ||
        new RegExp(`\\(\\s*void\\s*\\)\\s*${esc}\\b`).test(corpus) ||
        new RegExp(`\\b${esc}\\b`).test(corpus);
    if (!written) {
      diags.push({
        line: 1,
        severity: 'warning',
        source: 'semantic',
        message: outInfo.isString
          ? `Output string buffer "${out.name}[${outInfo.bufLen}]" is never written in the function body.`
          : out.arrayLen && out.arrayLen > 1
            ? `Output array "${out.name}[${out.arrayLen}]" is never written in the function body.`
            : `Output "*${out.name}" is never assigned in the function body.`,
      });
    } else if (
      !isArrayOrBuf &&
      !outInfo.isCustom &&
      !new RegExp(`\\*\\s*${esc}\\s*([+\\-*/%&|^]?=)`).test(corpus) &&
      !new RegExp(`\\(\\s*void\\s*\\)\\s*${esc}\\b`).test(corpus) &&
      new RegExp(`\\b${esc}\\s*=`).test(corpus)
    ) {
      diags.push({
        line: 1,
        severity: 'warning',
        source: 'semantic',
        message: `Assigning "${out.name} = ..." overwrites the pointer address. Did you mean "*${out.name} = ..."?`,
      });
    }
  }

  for (const inp of inputs) {
    if (!inp.name || !isValidCIdent(inp.name)) continue;
    const esc = escapeRegExp(inp.name);
    if (!new RegExp(`\\b${esc}\\b`).test(corpus)) {
      diags.push({
        line: 1,
        severity: 'info',
        source: 'semantic',
        message: `Input "${inp.name}" is unused (reference it or add "(void)${inp.name};").`,
      });
    }
  }

  return diags;
}
