var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// server.ts
import express from "express";
import http from "node:http";
import path5 from "node:path";
import fs5 from "node:fs";
import { WebSocketServer, WebSocket } from "ws";
import { desc, eq as eq2 } from "drizzle-orm";
import { z } from "zod";

// shared/cSyntaxCheck.ts
var CUSTOM_C_TYPES = [
  { value: "uint32_t", label: "uint32_t", short: "u32", defaultInit: "0U" },
  { value: "int32_t", label: "int32_t", short: "i32", defaultInit: "0" },
  { value: "uint16_t", label: "uint16_t", short: "u16", defaultInit: "0U" },
  { value: "int16_t", label: "int16_t", short: "i16", defaultInit: "0" },
  { value: "uint8_t", label: "uint8_t", short: "u8", defaultInit: "0U" },
  { value: "int8_t", label: "int8_t", short: "i8", defaultInit: "0" },
  { value: "float", label: "float", short: "f32", defaultInit: "0.0f" },
  { value: "double", label: "double", short: "f64", defaultInit: "0.0" },
  { value: "bool", label: "bool", short: "bool", defaultInit: "false" },
  { value: "char", label: "char", short: "char", defaultInit: "'\\0'" },
  { value: "string", label: "string (char*)", short: "str", defaultInit: '""' },
  { value: "void_ptr", label: "void* (object)", short: "void*", defaultInit: "NULL" }
];
var VALID_CUSTOM_C_TYPE_SET = /* @__PURE__ */ new Set([
  ...CUSTOM_C_TYPES.map((t) => t.value),
  "custom"
]);
var VALID_TYPE_SET = VALID_CUSTOM_C_TYPE_SET;
var C_KEYWORDS = /* @__PURE__ */ new Set([
  "auto",
  "break",
  "case",
  "char",
  "const",
  "continue",
  "default",
  "do",
  "double",
  "else",
  "enum",
  "extern",
  "float",
  "for",
  "goto",
  "if",
  "inline",
  "int",
  "long",
  "register",
  "restrict",
  "return",
  "short",
  "signed",
  "sizeof",
  "static",
  "struct",
  "switch",
  "typedef",
  "union",
  "unsigned",
  "void",
  "volatile",
  "while",
  // C++ extras
  "bool",
  "true",
  "false",
  "class",
  "namespace",
  "template",
  "typename",
  "using",
  "public",
  "private",
  "protected",
  "virtual",
  "override",
  "consteval",
  "constexpr",
  "nullptr",
  "new",
  "delete",
  "this",
  "try",
  "catch",
  "throw"
]);
var C_TYPE_TOKENS = /* @__PURE__ */ new Set([
  "void",
  "char",
  "short",
  "int",
  "long",
  "float",
  "double",
  "signed",
  "unsigned",
  "bool",
  "size_t",
  "ssize_t",
  "ptrdiff_t",
  "intptr_t",
  "uintptr_t",
  "int8_t",
  "int16_t",
  "int32_t",
  "int64_t",
  "uint8_t",
  "uint16_t",
  "uint32_t",
  "uint64_t"
]);
var RESERVED_IDENT_SET = new Set([...C_KEYWORDS].filter((k) => k !== "true" && k !== "false"));
function sanitizeCFuncName(label) {
  const cleaned = String(label || "Custom_C").replace(/[^a-zA-Z0-9_]+/g, "_").replace(/^_+|_+$/g, "");
  if (!cleaned) return "Custom_C";
  return /^[0-9]/.test(cleaned) ? `_${cleaned}` : cleaned;
}
function isValidCIdent(name) {
  return /^[A-Za-z_][A-Za-z0-9_]*$/.test(name) && !RESERVED_IDENT_SET.has(name);
}
function isValidCTypeExpr(raw) {
  const s = String(raw || "").trim();
  if (!s || s.length > 80) return false;
  return /^(?:const\s+|volatile\s+)?(?:struct\s+|union\s+|enum\s+)?[A-Za-z_][A-Za-z0-9_]*(?:\s*\*){0,2}$/.test(s);
}
function resolveCustomPortCType(p) {
  if (p.type === "string") {
    const bufLen = p.arrayLen && p.arrayLen > 1 ? Math.min(256, Math.round(p.arrayLen)) : 32;
    return {
      baseType: "char",
      rawBaseName: "char",
      isPointer: false,
      isString: true,
      isVoidPtr: false,
      isCustom: false,
      bufLen
    };
  }
  if (p.type === "void_ptr") {
    return {
      baseType: "void *",
      rawBaseName: "void",
      isPointer: true,
      isString: false,
      isVoidPtr: true,
      isCustom: false,
      bufLen: 1
    };
  }
  if (p.type === "custom") {
    const expr = String(p.customType || "").trim();
    const valid = isValidCTypeExpr(expr) ? expr : "void *";
    const isPointer = /\*\s*$/.test(valid);
    const rawBaseName = valid.replace(/\s*\*+/g, "").replace(/^(?:const|volatile)\s+/g, "").replace(/^(?:struct|union|enum)\s+/g, "").trim();
    return {
      baseType: valid,
      rawBaseName,
      isPointer,
      isString: false,
      isVoidPtr: valid.replace(/\s+/g, "") === "void*",
      isCustom: true,
      bufLen: p.arrayLen && p.arrayLen > 1 ? Math.min(256, Math.round(p.arrayLen)) : 1
    };
  }
  return {
    baseType: p.type,
    rawBaseName: p.type,
    isPointer: false,
    isString: false,
    isVoidPtr: false,
    isCustom: false,
    bufLen: p.arrayLen && p.arrayLen > 1 ? Math.min(256, Math.round(p.arrayLen)) : 1
  };
}
function getTypeDefaultInit(type, arrayLen, customType) {
  if (type === "string") return arrayLen && arrayLen > 1 ? "{0}" : '""';
  if (type === "void_ptr") return arrayLen && arrayLen > 1 ? "{0}" : "NULL";
  if (type === "custom") {
    const expr = String(customType || "").trim();
    if (arrayLen && arrayLen > 1) return "{0}";
    if (/\*\s*$/.test(expr)) return "NULL";
    return "{0}";
  }
  if (arrayLen && arrayLen > 1) return "{0}";
  return CUSTOM_C_TYPES.find((t) => t.value === type)?.defaultInit ?? "0U";
}
function getTypeShortLabel(type, arrayLen, customType) {
  let base;
  if (type === "custom") {
    const expr = String(customType || "").trim() || "obj*";
    const compact = expr.replace(/\s+\*/g, "*").replace(/^(?:struct|union|enum)\s+/g, "");
    base = compact.length > 14 ? `${compact.slice(0, 12)}..` : compact;
  } else {
    base = CUSTOM_C_TYPES.find((t) => t.value === type)?.short ?? type;
  }
  return arrayLen && arrayLen > 1 ? `${base}[${arrayLen}]` : base;
}
var DEFAULT_INPUTS = [{ id: "in", name: "in", type: "uint32_t" }];
var DEFAULT_OUTPUTS = [{ id: "out", name: "out", type: "uint32_t" }];
function normalizePortList(raw, fallback, prefix) {
  if (typeof raw !== "string") return fallback.map((p) => ({ ...p }));
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return fallback.map((p) => ({ ...p }));
    return parsed.map((item, idx) => {
      const id = typeof item?.id === "string" && item.id.trim() ? item.id.trim() : `${prefix}${idx}`;
      const name = typeof item?.name === "string" ? item.name.trim() : `${prefix}${idx}`;
      const type = VALID_TYPE_SET.has(String(item?.type)) ? item.type : "uint32_t";
      const arr = Number(item?.arrayLen);
      const arrayLen = Number.isFinite(arr) && arr > 1 ? Math.min(256, Math.round(arr)) : void 0;
      const customType = type === "custom" && typeof item?.customType === "string" && item.customType.trim() ? item.customType.trim().slice(0, 100) : void 0;
      const refLabel = typeof item?.refLabel === "string" && item.refLabel.trim() ? item.refLabel.trim().slice(0, 120) : void 0;
      return {
        id,
        name,
        type,
        ...customType ? { customType } : {},
        ...arrayLen ? { arrayLen } : {},
        ...refLabel ? { refLabel } : {}
      };
    });
  } catch {
    return fallback.map((p) => ({ ...p }));
  }
}
function parseCustomCPorts(params) {
  return {
    inputs: normalizePortList(params.inputsJson, DEFAULT_INPUTS, "in"),
    outputs: normalizePortList(params.outputsJson, DEFAULT_OUTPUTS, "out")
  };
}
function formatInputParamDecl(p) {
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
      const ptrBase = info.baseType.endsWith("*") ? info.baseType : `${info.baseType} *`;
      return p.arrayLen && p.arrayLen > 1 ? `${ptrBase} ${name}[${info.bufLen}]` : `${ptrBase} ${name}`;
    }
    return p.arrayLen && p.arrayLen > 1 ? `const ${info.baseType} ${name}[${info.bufLen}]` : `const ${info.baseType} *${name}`;
  }
  if (p.arrayLen && p.arrayLen > 1) {
    return `const ${info.baseType} ${name}[${info.bufLen}]`;
  }
  return `${info.baseType} ${name}`;
}
function formatOutputParamDecl(p) {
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
      const ptrBase = info.baseType.endsWith("*") ? info.baseType : `${info.baseType} *`;
      return p.arrayLen && p.arrayLen > 1 ? `${ptrBase} ${name}[${info.bufLen}]` : `${ptrBase}*${name}`;
    }
    return p.arrayLen && p.arrayLen > 1 ? `${info.baseType} ${name}[${info.bufLen}]` : `${info.baseType} *${name}`;
  }
  if (p.arrayLen && p.arrayLen > 1) {
    return `${info.baseType} ${name}[${info.bufLen}]`;
  }
  return `${info.baseType} *${name}`;
}
function buildCustomCFunctionSignature(label, inputs, outputs) {
  const fnName = `${sanitizeCFuncName(label)}_fn`;
  const params = [
    ...inputs.map(formatInputParamDecl),
    ...outputs.map(formatOutputParamDecl)
  ];
  return `static void ${fnName}(${params.length > 0 ? params.join(", ") : "void"})`;
}
function buildCustomCFullSource(label, inputs, outputs, body, opts) {
  const sig = opts?.signatureOverride || buildCustomCFunctionSignature(label, inputs, outputs);
  const stubs = (opts?.scopeStubs || []).filter(Boolean).flatMap((s) => s.replace(/\r\n/g, "\n").split("\n"));
  const stubCorpus = stubs.join("\n");
  const autoTypeStubs = [];
  const emittedTypes = /* @__PURE__ */ new Set();
  for (const p of [...inputs, ...outputs]) {
    if (p.type !== "custom") continue;
    const expr = String(p.customType || "").trim();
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
    "#include <stdint.h>",
    "#include <stdbool.h>",
    "#include <stddef.h>",
    ...autoTypeStubs.length > 0 ? ["", "/* Custom interface type stubs (syntax check) */", ...autoTypeStubs] : [],
    ...stubs.length > 0 ? ["", "/* Public canvas runtime scope declarations (syntax check stubs) */", ...stubs] : [],
    "",
    `${sig} {`
  ];
  const bodyLines = (body || "").replace(/\r\n/g, "\n").split("\n");
  const lines = [
    ...headerLines,
    ...bodyLines.map((l) => `    ${l}`),
    "}",
    ""
  ];
  return { source: lines.join("\n"), bodyStartLine: headerLines.length + 1 };
}
var PERIPH_REGS_TYPE = {
  adc12: "ADC12_Regs *",
  opa: "OA_Regs *",
  dac12: "DAC12_Regs *",
  comp: "COMP_Regs *",
  timer_g: "GPTIMER_Regs *",
  pwm_timer: "GPTIMER_Regs *",
  uart: "UART_Regs *",
  i2c: "I2C_Regs *",
  spi: "SPI_Regs *",
  mcan: "MCAN_Regs *"
};
function extractAvailableInterfaceTypes(graph, currentNode) {
  const canvasTypes = [];
  const canvasOutputs = [];
  const seenTypeKeys = /* @__PURE__ */ new Set();
  const seenOutputKeys = /* @__PURE__ */ new Set();
  const pushType = (opt) => {
    if (seenTypeKeys.has(opt.key)) return;
    seenTypeKeys.add(opt.key);
    canvasTypes.push(opt);
  };
  const pushOutput = (opt) => {
    if (seenOutputKeys.has(opt.key)) return;
    seenOutputKeys.add(opt.key);
    canvasOutputs.push(opt);
  };
  for (const node of graph.nodes) {
    if (node.id === currentNode.id) continue;
    const id = sanitizeCFuncName(node.label);
    const idUp = id.toUpperCase();
    if (node.type === "filter_lp") {
      const stateType = `${id}_state_t`;
      pushType({
        key: `obj:${stateType}`,
        label: `${stateType} (${node.label} state)`,
        group: "object",
        type: "custom",
        customType: stateType,
        refLabel: `${node.label} state`,
        defaultExpr: `&g_${id}`
      });
      pushOutput({
        key: `out:${node.id}:out`,
        label: `${node.label}.out \u2192 int32_t`,
        group: "output",
        type: "int32_t",
        refLabel: `${node.label}.out`
      });
    } else if (node.type === "pid") {
      const stateType = `${id}_state_t`;
      pushType({
        key: `obj:${stateType}`,
        label: `${stateType} (${node.label} state)`,
        group: "object",
        type: "custom",
        customType: stateType,
        refLabel: `${node.label} state`,
        defaultExpr: `&g_${id}`
      });
      pushOutput({
        key: `out:${node.id}:out`,
        label: `${node.label}.out \u2192 float`,
        group: "output",
        type: "float",
        refLabel: `${node.label}.out`
      });
    } else if (node.type === "adc12") {
      pushType({
        key: `obj:${PERIPH_REGS_TYPE.adc12}`,
        label: `${PERIPH_REGS_TYPE.adc12} (${node.label})`,
        group: "object",
        type: "custom",
        customType: PERIPH_REGS_TYPE.adc12,
        refLabel: `${node.label} handle`,
        defaultExpr: `${idUp}_INST`
      });
      pushOutput({
        key: `out:${node.id}:data`,
        label: `${node.label}.data \u2192 uint16_t`,
        group: "output",
        type: "uint16_t",
        refLabel: `${node.label}.data`
      });
    } else if (PERIPH_REGS_TYPE[node.type]) {
      const regsType = PERIPH_REGS_TYPE[node.type];
      pushType({
        key: `obj:${regsType}`,
        label: `${regsType} (${node.label})`,
        group: "object",
        type: "custom",
        customType: regsType,
        refLabel: `${node.label} handle`,
        defaultExpr: `${idUp}_INST`
      });
    } else if (node.type.startsWith("pin_")) {
      pushType({
        key: "obj:GPIO_Regs *",
        label: `GPIO_Regs * (${node.label})`,
        group: "object",
        type: "custom",
        customType: "GPIO_Regs *",
        refLabel: `${node.label} port`,
        defaultExpr: `${idUp}_PORT`
      });
      if (node.type === "pin_digital_in") {
        pushOutput({
          key: `out:${node.id}:out`,
          label: `${node.label}.out \u2192 bool`,
          group: "output",
          type: "bool",
          refLabel: `${node.label}.out`
        });
      }
    } else if (node.type === "ctrl_reg" || node.type === "stat_reg") {
      pushOutput({
        key: `out:${node.id}:out`,
        label: `${node.label}.out \u2192 uint32_t`,
        group: "output",
        type: "uint32_t",
        refLabel: `${node.label}.out`
      });
    } else if (node.type === "mathacl") {
      pushOutput({
        key: `out:${node.id}:out`,
        label: `${node.label}.out \u2192 uint32_t`,
        group: "output",
        type: "uint32_t",
        refLabel: `${node.label}.out`
      });
    } else if (node.type === "compare" || node.type === "comp" || node.type === "logic_and" || node.type === "logic_or" || node.type === "logic_not" || node.type === "delay") {
      pushOutput({
        key: `out:${node.id}:out`,
        label: `${node.label}.out \u2192 bool`,
        group: "output",
        type: "bool",
        refLabel: `${node.label}.out`
      });
    } else if (node.type === "custom_c") {
      const { outputs } = parseCustomCPorts(node.params);
      for (const out of outputs) {
        const short = getTypeShortLabel(out.type, out.arrayLen, out.customType);
        pushOutput({
          key: `out:${node.id}:${out.id}`,
          label: `${node.label}.${out.name || out.id} \u2192 ${short}`,
          group: "output",
          type: out.type,
          customType: out.customType,
          arrayLen: out.arrayLen,
          refLabel: `${node.label}.${out.name || out.id}`
        });
      }
    }
  }
  return { canvasTypes, canvasOutputs };
}
function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
function checkCSyntax(code, inputs, outputs) {
  const diags = [];
  const seenNames = /* @__PURE__ */ new Set();
  for (const p of [...inputs, ...outputs]) {
    if (!p.name) {
      diags.push({ line: 1, severity: "error", source: "semantic", message: "Input/output port name cannot be empty." });
      continue;
    }
    if (!isValidCIdent(p.name)) {
      diags.push({
        line: 1,
        severity: "error",
        source: "semantic",
        message: `Invalid C identifier "${p.name}". Use letters/digits/underscores and avoid C keywords.`
      });
    }
    if (seenNames.has(p.name)) {
      diags.push({
        line: 1,
        severity: "error",
        source: "semantic",
        message: `Duplicate parameter name "${p.name}" across inputs/outputs.`
      });
    }
    seenNames.add(p.name);
    if (p.type === "custom" && !isValidCTypeExpr(p.customType || "")) {
      diags.push({
        line: 1,
        severity: "error",
        source: "semantic",
        message: `Invalid custom C type "${p.customType || ""}" on port "${p.name}". Example: Filter_1_state_t, UART_Regs *, or MyPacket_t.`
      });
    }
  }
  const rawLines = (code || "").replace(/\r\n/g, "\n").split("\n");
  const cleanLines = [];
  const stack = [];
  const matchOpen = { ")": "(", "}": "{", "]": "[" };
  const expectClose = { "(": ")", "{": "}", "[": "]" };
  let inBlock = false;
  let blockStartLine = 1;
  for (let li = 0; li < rawLines.length; li++) {
    const lineNum = li + 1;
    const line = rawLines[li];
    let stripped = "";
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      const next = line[i + 1];
      if (inBlock) {
        if (ch === "*" && next === "/") {
          inBlock = false;
          i++;
          stripped += "  ";
        } else {
          stripped += " ";
        }
        continue;
      }
      if (ch === "/" && next === "/") {
        break;
      }
      if (ch === "/" && next === "*") {
        inBlock = true;
        blockStartLine = lineNum;
        i++;
        stripped += "  ";
        continue;
      }
      if (ch === '"' || ch === "'") {
        const quote = ch;
        let closed = false;
        let j = i + 1;
        while (j < line.length) {
          if (line[j] === "\\") {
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
            severity: "error",
            source: "syntax",
            message: quote === '"' ? "Unterminated string literal." : "Unterminated character literal."
          });
        }
        stripped += quote + " " + quote;
        i = j - 1;
        continue;
      }
      stripped += ch;
      if (ch === "(" || ch === "{" || ch === "[") {
        stack.push({ ch, line: lineNum, col: i + 1 });
      } else if (ch === ")" || ch === "}" || ch === "]") {
        const top = stack.pop();
        if (!top) {
          diags.push({
            line: lineNum,
            column: i + 1,
            severity: "error",
            source: "syntax",
            message: `Unmatched closing "${ch}".`
          });
        } else if (top.ch !== matchOpen[ch]) {
          diags.push({
            line: lineNum,
            column: i + 1,
            severity: "error",
            source: "syntax",
            message: `Mismatched bracket: expected "${expectClose[top.ch]}" (opened on line ${top.line}), found "${ch}".`
          });
        }
      }
    }
    cleanLines.push(stripped);
  }
  if (inBlock) {
    diags.push({
      line: blockStartLine,
      severity: "error",
      source: "syntax",
      message: 'Unterminated block comment (missing "*/").'
    });
  }
  for (const unclosed of stack) {
    diags.push({
      line: unclosed.line,
      column: unclosed.col,
      severity: "error",
      source: "syntax",
      message: `Unclosed "${unclosed.ch}" (missing "${expectClose[unclosed.ch]}").`
    });
  }
  let parenDepth = 0;
  for (let li = 0; li < cleanLines.length; li++) {
    const lineNum = li + 1;
    const raw = rawLines[li];
    const clean = cleanLines[li].trim();
    const prevParenDepth = parenDepth;
    for (const ch of clean) {
      if (ch === "(") parenDepth++;
      else if (ch === ")" && parenDepth > 0) parenDepth--;
    }
    if (!clean) continue;
    if (raw.trimStart().startsWith("#")) continue;
    if (/\belseif\b/.test(clean)) {
      diags.push({
        line: lineNum,
        severity: "error",
        source: "syntax",
        message: 'Invalid keyword "elseif". In C/C++, use "else if".'
      });
    }
    if (/\breturn\s+(?!;)[^;]+;/.test(clean)) {
      const hint = outputs[0]?.name ? outputs[0].arrayLen && outputs[0].arrayLen > 1 ? `write to ${outputs[0].name}[i]` : `assign *${outputs[0].name} = ...;` : 'use "return;" without a value';
      diags.push({
        line: lineNum,
        severity: "error",
        source: "semantic",
        message: `Function block has void return type; ${hint} instead of returning a value.`
      });
    }
    if (prevParenDepth === 0 && parenDepth === 0) {
      const nextClean = (cleanLines.slice(li + 1).find((l) => l.trim().length > 0) || "").trim();
      const endsOk = /[;{},:\\]$/.test(clean);
      const isControlHeader = /^(?:else\s+)?(?:if|for|while|switch)\s*\(.*\)$/.test(clean) || /^else$/.test(clean) || /^do$/.test(clean) || /^case\b.*:$/.test(clean) || /^default\s*:$/.test(clean);
      const continued = nextClean.startsWith("{") || nextClean.startsWith(".") || nextClean.startsWith("->") || nextClean.startsWith("?") || nextClean.startsWith(":") || /^(?:[+\-*/%&|^]|&&|\|\|)/.test(nextClean) || /[+\-*/%&|^=<>?:,(]$/.test(clean);
      if (!endsOk && !isControlHeader && !continued) {
        diags.push({
          line: lineNum,
          severity: "warning",
          source: "syntax",
          message: 'Possible missing semicolon ";" at end of statement.'
        });
      }
    }
  }
  const corpus = cleanLines.join("\n");
  for (const out of outputs) {
    if (!out.name || !isValidCIdent(out.name)) continue;
    const esc = escapeRegExp(out.name);
    const outInfo = resolveCustomPortCType(out);
    const isArrayOrBuf = Boolean(out.arrayLen && out.arrayLen > 1 || outInfo.isString);
    const written = isArrayOrBuf ? new RegExp(`\\b${esc}\\s*\\[`).test(corpus) || new RegExp(`\\b(memcpy|memset|strcpy|strncpy|snprintf)\\s*\\(\\s*${esc}\\b`).test(corpus) || new RegExp(`\\(\\s*void\\s*\\)\\s*${esc}\\b`).test(corpus) : new RegExp(`\\*\\s*${esc}\\s*([+\\-*/%&|^]?=)`).test(corpus) || new RegExp(`\\b${esc}\\s*->`).test(corpus) || new RegExp(`\\(\\s*\\*\\s*${esc}\\s*\\)\\s*\\.`).test(corpus) || new RegExp(`\\(\\s*void\\s*\\)\\s*${esc}\\b`).test(corpus) || new RegExp(`\\b${esc}\\b`).test(corpus);
    if (!written) {
      diags.push({
        line: 1,
        severity: "warning",
        source: "semantic",
        message: outInfo.isString ? `Output string buffer "${out.name}[${outInfo.bufLen}]" is never written in the function body.` : out.arrayLen && out.arrayLen > 1 ? `Output array "${out.name}[${out.arrayLen}]" is never written in the function body.` : `Output "*${out.name}" is never assigned in the function body.`
      });
    } else if (!isArrayOrBuf && !outInfo.isCustom && !new RegExp(`\\*\\s*${esc}\\s*([+\\-*/%&|^]?=)`).test(corpus) && !new RegExp(`\\(\\s*void\\s*\\)\\s*${esc}\\b`).test(corpus) && new RegExp(`\\b${esc}\\s*=`).test(corpus)) {
      diags.push({
        line: 1,
        severity: "warning",
        source: "semantic",
        message: `Assigning "${out.name} = ..." overwrites the pointer address. Did you mean "*${out.name} = ..."?`
      });
    }
  }
  for (const inp of inputs) {
    if (!inp.name || !isValidCIdent(inp.name)) continue;
    const esc = escapeRegExp(inp.name);
    if (!new RegExp(`\\b${esc}\\b`).test(corpus)) {
      diags.push({
        line: 1,
        severity: "info",
        source: "semantic",
        message: `Input "${inp.name}" is unused (reference it or add "(void)${inp.name};").`
      });
    }
  }
  return diags;
}

// shared/catalog.ts
var GRID_SIZE = 16;
function snapToGrid(value) {
  return Math.round(value / GRID_SIZE) * GRID_SIZE;
}
var MCU_INFO = {
  partNumber: "MSPM0G3507SRHB",
  boardName: "WeAct Studio MSPM0G3507SRHB",
  core: "Arm Cortex-M0+",
  maxFreqMhz: 80,
  flashBytes: 131072,
  // 128 KB
  sramBytes: 32768,
  // 32 KB
  package: "VQFN-32 (RHB)"
};
var LEFT_X = 30.92;
var RIGHT_X = 69.08;
var ROW_YS = [
  7.83,
  12.61,
  17.5,
  22.28,
  27.17,
  31.96,
  36.74,
  41.63,
  46.41,
  51.2,
  56.09,
  60.87,
  65.76,
  70.54,
  75.43,
  80.22,
  85,
  89.89
];
var WEACT_BOARD_PINS = [
  // Left header (18 physical pads, top to bottom)
  { pinName: "GND_L1", silkLabel: "G", side: "left", index: 0, isGpio: false, functions: ["GND"], imgX: LEFT_X, imgY: ROW_YS[0] },
  { pinName: "GND_L2", silkLabel: "G", side: "left", index: 1, isGpio: false, functions: ["GND"], imgX: LEFT_X, imgY: ROW_YS[1] },
  { pinName: "5V_1", silkLabel: "5V", side: "left", index: 2, isGpio: false, functions: ["5V VBUS"], imgX: LEFT_X, imgY: ROW_YS[2] },
  { pinName: "5V_2", silkLabel: "5V", side: "left", index: 3, isGpio: false, functions: ["5V VBUS"], imgX: LEFT_X, imgY: ROW_YS[3] },
  { pinName: "PA13", silkLabel: "A13", side: "left", index: 4, isGpio: true, functions: ["GPIO", "UART3_RX", "TIMG0_C1", "CANFD0_RX"], imgX: LEFT_X, imgY: ROW_YS[4] },
  { pinName: "PA14", silkLabel: "A14", side: "left", index: 5, isGpio: true, functions: ["GPIO", "UART0_CTS", "TIMG0_C0", "CLKOUT", "ADC0_CH12"], imgX: LEFT_X, imgY: ROW_YS[5] },
  { pinName: "PA15", silkLabel: "A15", side: "left", index: 6, isGpio: true, functions: ["GPIO", "I2C1_SCL", "TIMA1_C0", "DAC0_OUT", "OPA1_IN0+", "ADC1_CH0"], imgX: LEFT_X, imgY: ROW_YS[6] },
  { pinName: "PA16", silkLabel: "A16", side: "left", index: 7, isGpio: true, functions: ["GPIO", "I2C1_SDA", "TIMA1_C1", "OPA1_OUT", "ADC1_CH1"], imgX: LEFT_X, imgY: ROW_YS[7] },
  { pinName: "PA17", silkLabel: "A17", side: "left", index: 8, isGpio: true, functions: ["GPIO", "UART1_TX", "TIMA0_C3", "SPI1_SCLK", "ADC1_CH2"], imgX: LEFT_X, imgY: ROW_YS[8] },
  { pinName: "PA18", silkLabel: "A18", side: "left", index: 9, isGpio: true, functions: ["GPIO", "BSL_INVOKE", "UART1_RX", "SPI1_PICO", "TIMA1_C0", "ADC1_CH3"], imgX: LEFT_X, imgY: ROW_YS[9] },
  { pinName: "PA21", silkLabel: "A21", side: "left", index: 10, isGpio: true, functions: ["GPIO", "UART2_TX", "TIMG7_C0", "SPI1_POCI", "ADC1_CH7"], imgX: LEFT_X, imgY: ROW_YS[10] },
  { pinName: "PA22", silkLabel: "A22", side: "left", index: 11, isGpio: true, functions: ["GPIO", "UART2_RX", "TIMG7_C1", "OPA0_OUT", "ADC0_CH7"], imgX: LEFT_X, imgY: ROW_YS[11] },
  { pinName: "PA23", silkLabel: "A23", side: "left", index: 12, isGpio: true, functions: ["GPIO", "VREF+", "TIMG0_C0", "COMP0_IN0+", "ADC0_CH5"], imgX: LEFT_X, imgY: ROW_YS[12] },
  { pinName: "PA24", silkLabel: "A24", side: "left", index: 13, isGpio: true, functions: ["GPIO", "OPA0_IN0+", "TIMG6_C0", "ADC0_CH3"], imgX: LEFT_X, imgY: ROW_YS[13] },
  { pinName: "PA25", silkLabel: "A25", side: "left", index: 14, isGpio: true, functions: ["GPIO", "ADC0_CH2", "OPA0_IN0-", "TIMG0_C1", "COMP0_IN1-"], imgX: LEFT_X, imgY: ROW_YS[14] },
  { pinName: "PA26", silkLabel: "A26", side: "left", index: 15, isGpio: true, functions: ["GPIO", "ADC0_CH1", "TIMG6_C1", "CANFD0_TX", "UART3_TX"], imgX: LEFT_X, imgY: ROW_YS[15] },
  { pinName: "PA27", silkLabel: "A27", side: "left", index: 16, isGpio: true, functions: ["GPIO", "ADC0_CH0", "TIMG7_C0", "CANFD0_RX", "UART3_RX"], imgX: LEFT_X, imgY: ROW_YS[16] },
  { pinName: "GND_L3", silkLabel: "G", side: "left", index: 17, isGpio: false, functions: ["GND"], imgX: LEFT_X, imgY: ROW_YS[17] },
  // Right header (18 physical pads, top to bottom)
  { pinName: "GND_R1", silkLabel: "G", side: "right", index: 0, isGpio: false, functions: ["GND"], imgX: RIGHT_X, imgY: ROW_YS[0] },
  { pinName: "GND_R2", silkLabel: "G", side: "right", index: 1, isGpio: false, functions: ["GND"], imgX: RIGHT_X, imgY: ROW_YS[1] },
  { pinName: "3V3_1", silkLabel: "3V3", side: "right", index: 2, isGpio: false, functions: ["3.3V OUT"], imgX: RIGHT_X, imgY: ROW_YS[2] },
  { pinName: "3V3_2", silkLabel: "3V3", side: "right", index: 3, isGpio: false, functions: ["3.3V OUT"], imgX: RIGHT_X, imgY: ROW_YS[3] },
  { pinName: "PA12", silkLabel: "A12", side: "right", index: 4, isGpio: true, functions: ["GPIO", "TIMG0_C0", "SPI0_SCLK", "UART3_TX", "CANFD0_TX"], imgX: RIGHT_X, imgY: ROW_YS[4] },
  { pinName: "PA11", silkLabel: "A11", side: "right", index: 5, isGpio: true, functions: ["GPIO", "UART0_RX", "I2C0_SCL", "SPI0_SCLK", "TIMA0_C2"], imgX: RIGHT_X, imgY: ROW_YS[5] },
  { pinName: "PA10", silkLabel: "A10", side: "right", index: 6, isGpio: true, functions: ["GPIO", "UART0_TX", "I2C0_SDA", "SPI0_POCI", "TIMG0_C1", "TIMA1_C1"], imgX: RIGHT_X, imgY: ROW_YS[6] },
  { pinName: "PA9", silkLabel: "A9", side: "right", index: 7, isGpio: true, functions: ["GPIO", "UART1_RX", "SPI0_PICO", "TIMA0_C1", "I2C0_SDA"], imgX: RIGHT_X, imgY: ROW_YS[7] },
  { pinName: "PA8", silkLabel: "A8", side: "right", index: 8, isGpio: true, functions: ["GPIO", "UART1_TX", "SPI0_CS0", "TIMA0_C0", "I2C0_SCL"], imgX: RIGHT_X, imgY: ROW_YS[8] },
  { pinName: "PA7", silkLabel: "A7", side: "right", index: 9, isGpio: true, functions: ["GPIO", "TIMG8_C1", "COMP0_OUT", "SPI0_CS1", "CLKOUT"], imgX: RIGHT_X, imgY: ROW_YS[9] },
  { pinName: "PA6", silkLabel: "A6", side: "right", index: 10, isGpio: true, functions: ["GPIO", "TIMG8_C0", "SPI0_SCLK", "HFXT_OUT"], imgX: RIGHT_X, imgY: ROW_YS[10] },
  { pinName: "PA5", silkLabel: "A5", side: "right", index: 11, isGpio: true, functions: ["GPIO", "SPI0_PICO", "TIMG6_C1", "HFXT_IN"], imgX: RIGHT_X, imgY: ROW_YS[11] },
  { pinName: "PA4", silkLabel: "A4", side: "right", index: 12, isGpio: true, functions: ["GPIO", "SPI0_POCI", "TIMG6_C0", "TIMA0_C3N"], imgX: RIGHT_X, imgY: ROW_YS[12] },
  { pinName: "PA3", silkLabel: "A3", side: "right", index: 13, isGpio: true, functions: ["GPIO", "TIMA0_C2N", "LFXT_IN"], imgX: RIGHT_X, imgY: ROW_YS[13] },
  { pinName: "NRST", silkLabel: "NR", side: "right", index: 14, isGpio: false, functions: ["NRST"], imgX: RIGHT_X, imgY: ROW_YS[14] },
  { pinName: "PA1", silkLabel: "A1", side: "right", index: 15, isGpio: true, functions: ["GPIO", "I2C0_SCL", "TIMA0_C0N", "UART0_RX"], imgX: RIGHT_X, imgY: ROW_YS[15] },
  { pinName: "PA0", silkLabel: "A0", side: "right", index: 16, isGpio: true, functions: ["GPIO", "I2C0_SDA", "TIMA0_C0", "UART0_TX"], imgX: RIGHT_X, imgY: ROW_YS[16] },
  { pinName: "GND_R3", silkLabel: "G", side: "right", index: 17, isGpio: false, functions: ["GND"], imgX: RIGHT_X, imgY: ROW_YS[17] },
  // Bottom 4-pin SWD header (left to right)
  { pinName: "SWD_3V3", silkLabel: "3V3", side: "swd", index: 0, isGpio: false, functions: ["3.3V SWD"], imgX: 40.45, imgY: 75.8 },
  { pinName: "PA19", silkLabel: "DIO", side: "swd", index: 1, isGpio: true, functions: ["SWDIO", "GPIO", "OPA1_IN0-"], imgX: 46.82, imgY: 75.8 },
  { pinName: "PA20", silkLabel: "CLK", side: "swd", index: 2, isGpio: true, functions: ["SWCLK", "GPIO"], imgX: 53.04, imgY: 75.8 },
  { pinName: "SWD_GND", silkLabel: "G", side: "swd", index: 3, isGpio: false, functions: ["GND"], imgX: 59.26, imgY: 75.8 }
];
var GPIO_PIN_OPTIONS = WEACT_BOARD_PINS.filter((p) => p.isGpio).map((p) => ({
  value: p.pinName,
  label: `${p.pinName} (${p.functions.slice(0, 3).join(", ")})`
}));
var COMPONENT_CATALOG = [
  // ---------------- Pins & Ports ----------------
  {
    type: "pin_analog_in",
    name: "Analog Input Pin",
    shortName: "Analog In",
    category: "pins",
    description: "High-impedance analog GPIO pad mapped to ADC0/ADC1, OPA, or COMP channels.",
    width: 112,
    height: 32,
    theme: "minimal_pin",
    symbol: "pin_analog",
    ports: [{ id: "out", label: "sig", direction: "out", domain: "analog", side: "right", yOffset: 16 }],
    defaultParams: { pin: "PA24", signal: "OPA0_IN0+", comment: "Sensor Input" },
    paramSchema: [
      { key: "pin", label: "Package Pin", type: "pin" },
      { key: "signal", label: "Signal Function", type: "text" },
      { key: "comment", label: "Pin Label", type: "text" }
    ],
    peripheralPrefix: "GPIO_ANALOG"
  },
  {
    type: "pin_digital_in",
    name: "Digital Input Pin",
    shortName: "Digital In",
    category: "pins",
    description: "Digital input pad with optional pull-up/pull-down resistor and edge interrupt.",
    width: 112,
    height: 32,
    theme: "minimal_pin",
    symbol: "pin_in",
    ports: [{ id: "out", label: "in", direction: "out", domain: "digital", side: "right", yOffset: 16 }],
    defaultParams: { pin: "PA18", signal: "GPIO_IN", pull: "PULL_UP", interrupt: "NONE", comment: "User Button" },
    paramSchema: [
      { key: "pin", label: "Package Pin", type: "pin" },
      { key: "signal", label: "Signal Function", type: "text" },
      {
        key: "pull",
        label: "Resistor",
        type: "select",
        options: [
          { value: "NONE", label: "None (High-Z)" },
          { value: "PULL_UP", label: "Pull-Up" },
          { value: "PULL_DOWN", label: "Pull-Down" }
        ]
      },
      {
        key: "interrupt",
        label: "Edge Interrupt",
        type: "select",
        options: [
          { value: "NONE", label: "Disabled" },
          { value: "RISE", label: "Rising Edge" },
          { value: "FALL", label: "Falling Edge" },
          { value: "RISE_FALL", label: "Both Edges" }
        ]
      },
      { key: "comment", label: "Pin Label", type: "text" }
    ],
    peripheralPrefix: "GPIO_IN"
  },
  {
    type: "pin_digital_out",
    name: "Digital Output Pin",
    shortName: "Digital Out",
    category: "pins",
    description: "Push-pull digital output pad for LEDs, relays, and logic control.",
    width: 112,
    height: 32,
    theme: "minimal_pin",
    symbol: "pin_out",
    ports: [{ id: "in", label: "out", direction: "in", domain: "digital", side: "left", yOffset: 16 }],
    defaultParams: { pin: "PA0", signal: "GPIO_OUT", initialState: "LOW", driveStrength: "LOW", comment: "Status LED" },
    paramSchema: [
      { key: "pin", label: "Package Pin", type: "pin" },
      { key: "signal", label: "Signal Function", type: "text" },
      {
        key: "initialState",
        label: "Initial State",
        type: "select",
        options: [
          { value: "LOW", label: "Low (0V)" },
          { value: "HIGH", label: "High (3.3V)" }
        ]
      },
      {
        key: "driveStrength",
        label: "Drive Strength",
        type: "select",
        options: [
          { value: "LOW", label: "Standard" },
          { value: "HIGH", label: "High Drive" }
        ]
      },
      { key: "comment", label: "Pin Label", type: "text" }
    ],
    peripheralPrefix: "GPIO_OUT"
  },
  {
    type: "pin_pwm_out",
    name: "PWM Output Pin",
    shortName: "PWM Out",
    category: "pins",
    description: "Timer-driven PWM output pad mapped to TIMA/TIMG capture/compare channels.",
    width: 112,
    height: 32,
    theme: "minimal_pin",
    symbol: "pin_pwm",
    ports: [{ id: "in", label: "pwm", direction: "in", domain: "digital", side: "left", yOffset: 16 }],
    defaultParams: { pin: "PA8", signal: "TIMA0_C0", comment: "LED Red" },
    paramSchema: [
      { key: "pin", label: "Package Pin", type: "pin" },
      { key: "signal", label: "Signal Function", type: "text" },
      { key: "comment", label: "Pin Label", type: "text" }
    ],
    peripheralPrefix: "GPIO_PWM"
  },
  {
    type: "pin_uart",
    name: "UART Pin (TX/RX)",
    shortName: "UART Pin",
    category: "pins",
    description: "Hardware UART TX/RX signal pad routed via IOMUX.",
    width: 112,
    height: 32,
    theme: "minimal_pin",
    symbol: "pin_comm",
    ports: [{ id: "in", label: "sig", direction: "in", domain: "comm", side: "left", yOffset: 16 }],
    defaultParams: { pin: "PA10", signal: "UART0_TX", comment: "Serial Debug" },
    paramSchema: [
      { key: "pin", label: "Package Pin", type: "pin" },
      { key: "signal", label: "Signal Function", type: "text" },
      { key: "comment", label: "Pin Label", type: "text" }
    ],
    peripheralPrefix: "GPIO_UART"
  },
  {
    type: "pin_i2c",
    name: "I2C Pin (SCL/SDA)",
    shortName: "I2C Pin",
    category: "pins",
    description: "Open-drain I2C SCL or SDA signal pad routed via IOMUX (requires pull-up).",
    width: 112,
    height: 32,
    theme: "minimal_pin",
    symbol: "pin_comm",
    ports: [{ id: "in", label: "bus", direction: "in", domain: "comm", side: "left", yOffset: 16 }],
    defaultParams: { pin: "PA11", signal: "I2C0_SCL", comment: "I2C0 SCL" },
    paramSchema: [
      { key: "pin", label: "Package Pin", type: "pin" },
      { key: "signal", label: "Signal Function", type: "text" },
      { key: "comment", label: "Pin Label", type: "text" }
    ],
    peripheralPrefix: "GPIO_I2C"
  },
  {
    type: "pin_spi",
    name: "SPI Pin (SCLK/PICO/POCI/CS)",
    shortName: "SPI Pin",
    category: "pins",
    description: "High-speed SPI signal pad routed via IOMUX.",
    width: 112,
    height: 32,
    theme: "minimal_pin",
    symbol: "pin_comm",
    ports: [{ id: "in", label: "bus", direction: "in", domain: "comm", side: "left", yOffset: 16 }],
    defaultParams: { pin: "PA8", signal: "SPI0_CS0", comment: "SPI0 CS0" },
    paramSchema: [
      { key: "pin", label: "Package Pin", type: "pin" },
      { key: "signal", label: "Signal Function", type: "text" },
      { key: "comment", label: "Pin Label", type: "text" }
    ],
    peripheralPrefix: "GPIO_SPI"
  },
  {
    type: "pin_uart_rx",
    name: "UART RX Pin",
    shortName: "UART RX",
    category: "pins",
    description: "Hardware UART RX input pad routed via IOMUX to a UART peripheral rx port.",
    width: 112,
    height: 32,
    theme: "minimal_pin",
    symbol: "pin_comm",
    ports: [{ id: "out", label: "rx", direction: "out", domain: "comm", side: "right", yOffset: 16 }],
    defaultParams: { pin: "PA11", signal: "UART0_RX", comment: "Serial RX" },
    paramSchema: [
      { key: "pin", label: "Package Pin", type: "pin" },
      { key: "signal", label: "Signal Function", type: "text" },
      { key: "comment", label: "Pin Label", type: "text" }
    ],
    peripheralPrefix: "GPIO_UART"
  },
  {
    type: "pin_mcan_tx",
    name: "CAN-FD TX Pin",
    shortName: "CAN TX",
    category: "pins",
    description: "CANFD0 transmit output pad (PA12 or PA26) routed via IOMUX.",
    width: 112,
    height: 32,
    theme: "minimal_pin",
    symbol: "pin_comm",
    ports: [{ id: "in", label: "tx", direction: "in", domain: "comm", side: "left", yOffset: 16 }],
    defaultParams: { pin: "PA26", signal: "CANFD0_TX", comment: "CAN TX" },
    paramSchema: [
      { key: "pin", label: "Package Pin", type: "pin" },
      { key: "signal", label: "Signal Function", type: "text" },
      { key: "comment", label: "Pin Label", type: "text" }
    ],
    peripheralPrefix: "GPIO_MCAN"
  },
  {
    type: "pin_mcan_rx",
    name: "CAN-FD RX Pin",
    shortName: "CAN RX",
    category: "pins",
    description: "CANFD0 receive input pad (PA13 or PA27) routed via IOMUX.",
    width: 112,
    height: 32,
    theme: "minimal_pin",
    symbol: "pin_comm",
    ports: [{ id: "out", label: "rx", direction: "out", domain: "comm", side: "right", yOffset: 16 }],
    defaultParams: { pin: "PA27", signal: "CANFD0_RX", comment: "CAN RX" },
    paramSchema: [
      { key: "pin", label: "Package Pin", type: "pin" },
      { key: "signal", label: "Signal Function", type: "text" },
      { key: "comment", label: "Pin Label", type: "text" }
    ],
    peripheralPrefix: "GPIO_MCAN"
  },
  // ---------------- Analog ----------------
  {
    type: "adc12",
    name: "ADC12 (12-bit SAR)",
    shortName: "ADC12",
    category: "analog",
    description: "12-bit, up to 4 MSPS Successive Approximation ADC with hardware averaging.",
    width: 144,
    height: 128,
    theme: "yellow",
    symbol: "adc",
    ports: [
      { id: "v_in_pos", label: "v_in+", direction: "in", domain: "analog", side: "left", yOffset: 48 },
      { id: "v_in_neg", label: "v_in-", direction: "in", domain: "analog", side: "left", yOffset: 80 },
      { id: "vref", label: "vref", direction: "in", domain: "power", side: "left", yOffset: 112 },
      { id: "data", label: "data", direction: "out", domain: "digital", side: "right", yOffset: 48 },
      { id: "eoc", label: "eoc", direction: "out", domain: "isr", side: "right", yOffset: 80 },
      { id: "soc", label: "soc", direction: "in", domain: "clock", side: "right", yOffset: 112 }
    ],
    defaultParams: {
      instance: "ADC0",
      channel: 2,
      resolution: "12-bit",
      vrefSource: "VREF_INTERNAL",
      sampleTimeNs: 500,
      averaging: "1",
      enableIrq: true
    },
    paramSchema: [
      { key: "instance", label: "Peripheral Instance", type: "select", options: [{ value: "ADC0", label: "ADC0" }, { value: "ADC1", label: "ADC1" }] },
      { key: "channel", label: "Channel (0-12)", type: "number", min: 0, max: 12 },
      { key: "resolution", label: "Resolution", type: "select", options: [{ value: "12-bit", label: "12-bit" }, { value: "10-bit", label: "10-bit" }, { value: "8-bit", label: "8-bit" }] },
      { key: "vrefSource", label: "Reference Source", type: "select", options: [{ value: "VREF_INTERNAL", label: "Internal VREF" }, { value: "VDDA", label: "VDDA (3.3V)" }, { value: "VREF_EXT", label: "External Pin (PA23)" }] },
      { key: "sampleTimeNs", label: "Sample & Hold (SCOMP0)", type: "number", unit: "ns", min: 250, max: 255750 },
      { key: "averaging", label: "HW Averaging", type: "select", options: [{ value: "1", label: "1x (Off)" }, { value: "4", label: "4x" }, { value: "16", label: "16x" }, { value: "64", label: "64x" }] },
      { key: "enableIrq", label: "Enable MEM0 IRQ", type: "boolean" }
    ],
    peripheralPrefix: "ADC"
  },
  {
    type: "opa",
    name: "Internal OPA/PGA",
    shortName: "OPA",
    category: "analog",
    description: "Zero-drift operational amplifier / programmable gain amplifier (1x to 32x).",
    width: 144,
    height: 112,
    theme: "yellow",
    symbol: "opa",
    ports: [
      { id: "in_pos", label: "+", direction: "in", domain: "analog", side: "left", yOffset: 48 },
      { id: "in_neg", label: "-", direction: "in", domain: "analog", side: "left", yOffset: 80 },
      { id: "out", label: "out", direction: "out", domain: "analog", side: "right", yOffset: 64 }
    ],
    defaultParams: { instance: "OPA0", mode: "PGA", gain: "4", railToRail: true, gbwp: "HIGH" },
    paramSchema: [
      { key: "instance", label: "Peripheral Instance", type: "select", options: [{ value: "OPA0", label: "OPA0" }, { value: "OPA1", label: "OPA1" }] },
      { key: "mode", label: "Topology", type: "select", options: [{ value: "PGA", label: "Non-Inverting PGA" }, { value: "BUFFER", label: "Unity Buffer" }, { value: "GENERAL", label: "General Purpose" }] },
      { key: "gain", label: "PGA Gain", type: "select", options: [{ value: "1", label: "1x" }, { value: "2", label: "2x" }, { value: "4", label: "4x" }, { value: "8", label: "8x" }, { value: "16", label: "16x" }, { value: "32", label: "32x" }] },
      { key: "railToRail", label: "Rail-to-Rail Input", type: "boolean" },
      { key: "gbwp", label: "Bandwidth (GBW)", type: "select", options: [{ value: "HIGH", label: "High (6 MHz)" }, { value: "LOW", label: "Low Power (1 MHz)" }] }
    ],
    peripheralPrefix: "OPA"
  },
  {
    type: "dac12",
    name: "DAC12",
    shortName: "DAC12",
    category: "analog",
    description: "12-bit buffered voltage output DAC (fixed output pin PA15).",
    width: 144,
    height: 96,
    theme: "yellow",
    symbol: "dac",
    ports: [
      { id: "data", label: "data", direction: "in", domain: "digital", side: "left", yOffset: 48 },
      { id: "vref", label: "vref", direction: "in", domain: "power", side: "left", yOffset: 80 },
      { id: "out", label: "v_out", direction: "out", domain: "analog", side: "right", yOffset: 64 }
    ],
    defaultParams: { instance: "DAC0", sampleRateKsps: 100, outputBuffer: true },
    paramSchema: [
      { key: "instance", label: "Instance", type: "select", options: [{ value: "DAC0", label: "DAC0 (PA15)" }] },
      {
        key: "sampleRateKsps",
        label: "Sample Rate",
        type: "select",
        options: [
          { value: "1", label: "1 kSPS" },
          { value: "16", label: "16 kSPS" },
          { value: "100", label: "100 kSPS" },
          { value: "500", label: "500 kSPS" },
          { value: "1000", label: "1 MSPS" }
        ]
      },
      { key: "outputBuffer", label: "Output Amplifier", type: "boolean" }
    ],
    peripheralPrefix: "DAC"
  },
  {
    type: "comp",
    name: "Analog Comparator",
    shortName: "COMP",
    category: "analog",
    description: "High-speed analog comparator with hysteresis and digital interrupt output.",
    width: 144,
    height: 96,
    theme: "yellow",
    symbol: "comp",
    ports: [
      { id: "in_pos", label: "+", direction: "in", domain: "analog", side: "left", yOffset: 48 },
      { id: "in_neg", label: "-", direction: "in", domain: "analog", side: "left", yOffset: 80 },
      { id: "out", label: "out", direction: "out", domain: "digital", side: "right", yOffset: 48 },
      { id: "isr", label: "isr", direction: "out", domain: "isr", side: "right", yOffset: 80 }
    ],
    defaultParams: { instance: "COMP0", hysteresis: "20mV", speedMode: "FAST" },
    paramSchema: [
      { key: "instance", label: "Instance", type: "select", options: [{ value: "COMP0", label: "COMP0" }, { value: "COMP1", label: "COMP1" }, { value: "COMP2", label: "COMP2" }] },
      { key: "hysteresis", label: "Hysteresis", type: "select", options: [{ value: "NONE", label: "0 mV" }, { value: "10mV", label: "10 mV" }, { value: "20mV", label: "20 mV" }, { value: "30mV", label: "30 mV" }] },
      { key: "speedMode", label: "Power/Speed Mode", type: "select", options: [{ value: "FAST", label: "Fast Mode" }, { value: "ULP", label: "Ultra-Low Power" }] }
    ],
    peripheralPrefix: "COMP"
  },
  {
    type: "vref",
    name: "Vref Reference",
    shortName: "Vref",
    category: "analog",
    description: "Internal precision voltage reference (1.4V or 2.5V) or external PA23 input.",
    width: 80,
    height: 32,
    theme: "minimal_vref",
    symbol: "vref",
    ports: [{ id: "out", label: "vref", direction: "out", domain: "power", side: "right", yOffset: 16 }],
    defaultParams: { voltage: "1.4V" },
    paramSchema: [
      { key: "voltage", label: "Reference Voltage", type: "select", options: [{ value: "1.4V", label: "1.4V Internal" }, { value: "2.5V", label: "2.5V Internal" }, { value: "EXT", label: "External (PA23)" }] }
    ],
    peripheralPrefix: "VREF"
  },
  {
    type: "vss_gnd",
    name: "Vss / GND",
    shortName: "Vss",
    category: "analog",
    description: "Analog/digital ground reference node (0V).",
    width: 64,
    height: 32,
    theme: "minimal_gnd",
    symbol: "gnd",
    ports: [{ id: "gnd", label: "gnd", direction: "out", domain: "power", side: "top", yOffset: 0, xOffset: 32 }],
    defaultParams: { netName: "VSS" },
    paramSchema: [{ key: "netName", label: "Ground Net", type: "text" }]
  },
  // ---------------- Clock & Timers ----------------
  {
    type: "sysclock",
    name: "System Clock",
    shortName: "Clock",
    category: "clock_timers",
    description: "SYSOSC (32 MHz) / SYSPLL (up to 80 MHz MCLK, ULPCLK/BUSCLK = MCLK/2).",
    width: 128,
    height: 96,
    theme: "blue",
    symbol: "clock",
    ports: [{ id: "clk", label: "clk", direction: "out", domain: "clock", side: "right", yOffset: 64 }],
    defaultParams: { source: "SYSPLL", mclkMhz: 80 },
    paramSchema: [
      { key: "source", label: "Clock Source", type: "select", options: [{ value: "SYSPLL", label: "SYSPLL (80 MHz)" }, { value: "SYSOSC", label: "SYSOSC (32 MHz)" }, { value: "HFXT", label: "External HFXT" }] },
      { key: "mclkMhz", label: "MCLK Freq", type: "number", unit: "MHz", min: 4, max: 80 }
    ],
    peripheralPrefix: "SYSCTL"
  },
  {
    type: "timer_g",
    name: "Timer G0/G6/G7/G8",
    shortName: "TIMG",
    category: "clock_timers",
    description: "16-bit general purpose timer for periodic interrupts (clocked from BUSCLK or LFCLK).",
    width: 144,
    height: 96,
    theme: "blue",
    symbol: "timer",
    ports: [
      { id: "clk", label: "clk", direction: "in", domain: "clock", side: "left", yOffset: 64 },
      { id: "tc", label: "tc", direction: "out", domain: "clock", side: "right", yOffset: 48 },
      { id: "isr", label: "isr", direction: "out", domain: "isr", side: "right", yOffset: 80 }
    ],
    defaultParams: { instance: "TIMG0", periodMs: 100, clockSrc: "BUSCLK", autoReload: true },
    paramSchema: [
      { key: "instance", label: "Timer Instance", type: "select", options: [{ value: "TIMG0", label: "TIMG0 (16-bit)" }, { value: "TIMG6", label: "TIMG6 (16-bit)" }, { value: "TIMG7", label: "TIMG7 (16-bit)" }, { value: "TIMG8", label: "TIMG8 (16-bit)" }] },
      { key: "clockSrc", label: "Timer Clock", type: "select", options: [{ value: "BUSCLK", label: "BUSCLK (ULPCLK)" }, { value: "LFCLK", label: "LFCLK (32.768 kHz)" }] },
      { key: "periodMs", label: "Period", type: "number", unit: "ms", min: 1, max: 2e3 },
      { key: "autoReload", label: "Periodic Reload", type: "boolean" }
    ],
    peripheralPrefix: "TIMER"
  },
  {
    type: "pwm_timer",
    name: "Timer A / G (PWM)",
    shortName: "PWM",
    category: "clock_timers",
    description: "Hardware PWM generator with real capture/compare output action configuration.",
    width: 144,
    height: 112,
    theme: "green",
    symbol: "pwm",
    ports: [
      { id: "clk", label: "clk", direction: "in", domain: "clock", side: "left", yOffset: 48 },
      { id: "en", label: "en", direction: "in", domain: "digital", side: "left", yOffset: 80 },
      { id: "pwm0", label: "pwm0", direction: "out", domain: "digital", side: "right", yOffset: 48 },
      { id: "pwm1", label: "pwm1", direction: "out", domain: "digital", side: "right", yOffset: 64 },
      { id: "isr", label: "isr", direction: "out", domain: "isr", side: "right", yOffset: 80 }
    ],
    defaultParams: { instance: "TIMA0", freqHz: 1e4, dutyPct: 50, alignMode: "EDGE", ccChannel: "CC0" },
    paramSchema: [
      { key: "instance", label: "Timer Instance", type: "select", options: [{ value: "TIMA0", label: "TIMA0 (4ch)" }, { value: "TIMA1", label: "TIMA1 (2ch)" }, { value: "TIMG0", label: "TIMG0 (2ch)" }] },
      { key: "freqHz", label: "Carrier Frequency", type: "number", unit: "Hz", min: 100, max: 1e6 },
      { key: "dutyPct", label: "Duty Cycle", type: "number", unit: "%", min: 0, max: 100 },
      { key: "alignMode", label: "Alignment", type: "select", options: [{ value: "EDGE", label: "Edge-Aligned" }, { value: "CENTER", label: "Center-Aligned" }] },
      { key: "ccChannel", label: "Primary Output CC", type: "select", options: [{ value: "CC0", label: "CC0 (Channel 0)" }, { value: "CC1", label: "CC1 (Channel 1)" }] }
    ],
    peripheralPrefix: "PWM"
  },
  {
    type: "systick",
    name: "SysTick",
    shortName: "SysTick",
    category: "clock_timers",
    description: "24-bit Arm Cortex-M0+ system tick timer for periodic task scheduling.",
    width: 128,
    height: 80,
    theme: "blue",
    symbol: "systick",
    ports: [{ id: "tick", label: "tick", direction: "out", domain: "isr", side: "right", yOffset: 48 }],
    defaultParams: { tickMs: 1, enableIrq: true },
    paramSchema: [
      { key: "tickMs", label: "Tick Interval", type: "number", unit: "ms", min: 1, max: 200 },
      { key: "enableIrq", label: "Enable IRQ", type: "boolean" }
    ]
  },
  {
    type: "dma",
    name: "DMA Controller",
    shortName: "DMA",
    category: "clock_timers",
    description: "7-channel DMA engine for zero-CPU peripheral-to-SRAM transfers.",
    width: 128,
    height: 96,
    theme: "blue",
    symbol: "dma",
    ports: [
      { id: "drq", label: "drq", direction: "in", domain: "clock", side: "left", yOffset: 64 },
      { id: "done", label: "done", direction: "out", domain: "isr", side: "right", yOffset: 64 }
    ],
    defaultParams: { channel: "DMA_CH0", triggerSource: "ADC0", transferSize: 64, mode: "REPEAT_SINGLE" },
    paramSchema: [
      { key: "channel", label: "Channel", type: "select", options: [{ value: "DMA_CH0", label: "CH0" }, { value: "DMA_CH1", label: "CH1" }, { value: "DMA_CH2", label: "CH2" }] },
      { key: "triggerSource", label: "Trigger Source", type: "select", options: [{ value: "ADC0", label: "ADC0 Result" }, { value: "ADC1", label: "ADC1 Result" }, { value: "UART0_TX", label: "UART0 TX" }, { value: "UART0_RX", label: "UART0 RX" }, { value: "SPI0_TX", label: "SPI0 TX" }, { value: "SOFTWARE", label: "Software Trigger" }] },
      { key: "transferSize", label: "Buffer Length", type: "number", min: 1, max: 4096 },
      { key: "mode", label: "Transfer Mode", type: "select", options: [{ value: "SINGLE", label: "Single" }, { value: "REPEAT_SINGLE", label: "Repeat Single" }, { value: "BLOCK", label: "Single Block" }] }
    ]
  },
  {
    type: "rtc",
    name: "RTC",
    shortName: "RTC",
    category: "clock_timers",
    description: "Real-Time Clock calendar peripheral clocked from 32.768 kHz LFCLK.",
    width: 128,
    height: 80,
    theme: "blue",
    symbol: "rtc",
    ports: [{ id: "alarm", label: "alarm", direction: "out", domain: "isr", side: "right", yOffset: 48 }],
    defaultParams: { format: "BINARY", alarmSeconds: 60 },
    paramSchema: [
      { key: "format", label: "Calendar Format", type: "select", options: [{ value: "BINARY", label: "Binary" }, { value: "BCD", label: "BCD" }] },
      { key: "alarmSeconds", label: "Alarm Second (0-59)", type: "number", unit: "s", min: 0, max: 59 }
    ]
  },
  // ---------------- Digital Logic ----------------
  {
    type: "logic_and",
    name: "AND Gate",
    shortName: "AND",
    category: "digital_logic",
    description: "Logical conjunction emitted as a dedicated C helper function.",
    width: 112,
    height: 80,
    theme: "green",
    symbol: "and",
    ports: [
      { id: "a", label: "a", direction: "in", domain: "digital", side: "left", yOffset: 48 },
      { id: "b", label: "b", direction: "in", domain: "digital", side: "left", yOffset: 64 },
      { id: "out", label: "y", direction: "out", domain: "digital", side: "right", yOffset: 48 }
    ],
    defaultParams: { width: "1-bit" },
    paramSchema: [{ key: "width", label: "Data Width", type: "select", options: [{ value: "1-bit", label: "1-bit (bool)" }, { value: "32-bit", label: "32-bit (bitwise)" }] }]
  },
  {
    type: "logic_or",
    name: "OR Gate",
    shortName: "OR",
    category: "digital_logic",
    description: "Logical disjunction emitted as a dedicated C helper function.",
    width: 112,
    height: 80,
    theme: "green",
    symbol: "or",
    ports: [
      { id: "a", label: "a", direction: "in", domain: "digital", side: "left", yOffset: 48 },
      { id: "b", label: "b", direction: "in", domain: "digital", side: "left", yOffset: 64 },
      { id: "out", label: "y", direction: "out", domain: "digital", side: "right", yOffset: 48 }
    ],
    defaultParams: { width: "1-bit" },
    paramSchema: [{ key: "width", label: "Data Width", type: "select", options: [{ value: "1-bit", label: "1-bit (bool)" }, { value: "32-bit", label: "32-bit (bitwise)" }] }]
  },
  {
    type: "logic_not",
    name: "NOT Gate",
    shortName: "NOT",
    category: "digital_logic",
    description: "Logical inverter emitted as a dedicated C helper function.",
    width: 112,
    height: 80,
    theme: "green",
    symbol: "not",
    ports: [
      { id: "in", label: "a", direction: "in", domain: "digital", side: "left", yOffset: 48 },
      { id: "out", label: "y", direction: "out", domain: "digital", side: "right", yOffset: 48 }
    ],
    defaultParams: {},
    paramSchema: []
  },
  {
    type: "compare",
    name: "Compare (<, >, ==)",
    shortName: "Compare",
    category: "digital_logic",
    description: "Digital threshold comparator generating branch logic and optional ISR event.",
    width: 128,
    height: 96,
    theme: "blue",
    symbol: "compare",
    ports: [
      { id: "in", label: "in", direction: "in", domain: "digital", side: "left", yOffset: 64 },
      { id: "out", label: "out", direction: "out", domain: "digital", side: "right", yOffset: 48 },
      { id: "isr", label: "isr", direction: "out", domain: "isr", side: "right", yOffset: 80 }
    ],
    defaultParams: { operator: ">", threshold: 2048, hysteresis: 0 },
    paramSchema: [
      { key: "operator", label: "Operator", type: "select", options: [{ value: ">", label: "Greater than (>)" }, { value: "<", label: "Less than (<)" }, { value: "==", label: "Equal (==)" }, { value: ">=", label: "Greater or Equal (>=)" }, { value: "<=", label: "Less or Equal (<=)" }] },
      { key: "threshold", label: "Threshold Value", type: "number", min: -32768, max: 65535 },
      { key: "hysteresis", label: "Hysteresis", type: "number", min: 0, max: 1024 }
    ]
  },
  {
    type: "ctrl_reg",
    name: "Control Register",
    shortName: "CtrlReg",
    category: "digital_logic",
    description: "Software-writable global register driving downstream digital logic.",
    width: 128,
    height: 80,
    theme: "green",
    symbol: "ctrl_reg",
    ports: [{ id: "out", label: "q", direction: "out", domain: "digital", side: "right", yOffset: 48 }],
    defaultParams: { bits: 8, initValue: "0x00" },
    paramSchema: [
      { key: "bits", label: "Width (bits)", type: "number", min: 1, max: 32 },
      { key: "initValue", label: "Reset Value (hex/dec)", type: "text" }
    ]
  },
  {
    type: "stat_reg",
    name: "Status Register",
    shortName: "StatReg",
    category: "digital_logic",
    description: "Software-readable volatile register capturing digital signals.",
    width: 128,
    height: 80,
    theme: "green",
    symbol: "stat_reg",
    ports: [{ id: "in", label: "d", direction: "in", domain: "digital", side: "left", yOffset: 48 }],
    defaultParams: { bits: 8 },
    paramSchema: [{ key: "bits", label: "Width (bits)", type: "number", min: 1, max: 32 }]
  },
  // ---------------- Filter & DSP ----------------
  {
    type: "filter_lp",
    name: "Low-Pass FIR/Biquad",
    shortName: "LowPass",
    category: "filter_dsp",
    description: "Deterministic fixed-point Q15 low-pass FIR / Biquad software filter block.",
    width: 144,
    height: 112,
    theme: "green",
    symbol: "filter",
    ports: [
      { id: "in", label: "in", direction: "in", domain: "digital", side: "left", yOffset: 48 },
      { id: "clk", label: "clk", direction: "in", domain: "clock", side: "left", yOffset: 96 },
      { id: "out", label: "out", direction: "out", domain: "digital", side: "right", yOffset: 64 },
      { id: "isr", label: "isr", direction: "out", domain: "isr", side: "right", yOffset: 96 }
    ],
    defaultParams: { topology: "BIQUAD_IIR", cutoffHz: 500, sampleRateHz: 1e4, alphaQ15: 4096 },
    paramSchema: [
      { key: "topology", label: "Filter Topology", type: "select", options: [{ value: "BIQUAD_IIR", label: "Biquad IIR (Q15)" }, { value: "MOVING_AVG", label: "Moving Average (8-tap)" }, { value: "EMA_Q15", label: "1st-Order EMA (Q15)" }] },
      { key: "cutoffHz", label: "Cutoff Freq", type: "number", unit: "Hz", min: 1, max: 5e4 },
      { key: "sampleRateHz", label: "Sample Rate", type: "number", unit: "Hz", min: 10, max: 5e5 },
      { key: "alphaQ15", label: "Alpha Gain (Q15)", type: "number", min: 1, max: 32767 }
    ]
  },
  {
    type: "mathacl",
    name: "MATHACL Accelerator",
    shortName: "MATHACL",
    category: "filter_dsp",
    description: "Hardware MATHACL coprocessor for Sin/Cos, Sqrt, Div, and Atan2 operations.",
    width: 144,
    height: 96,
    theme: "blue",
    symbol: "mathacl",
    ports: [
      { id: "op1", label: "op1", direction: "in", domain: "digital", side: "left", yOffset: 48 },
      { id: "op2", label: "op2", direction: "in", domain: "digital", side: "left", yOffset: 80 },
      { id: "res", label: "res", direction: "out", domain: "digital", side: "right", yOffset: 64 }
    ],
    defaultParams: { operation: "SQRT", format: "IQ15" },
    paramSchema: [
      { key: "operation", label: "Operation", type: "select", options: [{ value: "SQRT", label: "Square Root" }, { value: "SINCOS", label: "Sin / Cos" }, { value: "DIV", label: "Divide" }, { value: "ATAN2", label: "Atan2" }] },
      { key: "format", label: "Fixed-Point Format", type: "select", options: [{ value: "IQ15", label: "Q15" }, { value: "IQ24", label: "Q24" }] }
    ]
  },
  {
    type: "pid",
    name: "PID Controller",
    shortName: "PID",
    category: "filter_dsp",
    description: "Discrete-time PID controller with output clamping.",
    width: 144,
    height: 96,
    theme: "green",
    symbol: "pid",
    ports: [
      { id: "sp", label: "sp", direction: "in", domain: "digital", side: "left", yOffset: 48 },
      { id: "fb", label: "fb", direction: "in", domain: "digital", side: "left", yOffset: 80 },
      { id: "out", label: "u", direction: "out", domain: "digital", side: "right", yOffset: 64 }
    ],
    defaultParams: { kp: 1.2, ki: 0.05, kd: 0.01, outMax: 1e3 },
    paramSchema: [
      { key: "kp", label: "Kp", type: "number" },
      { key: "ki", label: "Ki", type: "number" },
      { key: "kd", label: "Kd", type: "number" },
      { key: "outMax", label: "Output Clamp", type: "number", min: 1, max: 65535 }
    ]
  },
  // ---------------- Communication ----------------
  {
    type: "uart",
    name: "UART (TX/RX)",
    shortName: "UART",
    category: "communication",
    description: "Asynchronous serial peripheral clocked from BUSCLK (ULPCLK).",
    width: 144,
    height: 96,
    theme: "blue",
    symbol: "uart",
    ports: [
      { id: "clk", label: "clk", direction: "in", domain: "clock", side: "left", yOffset: 48 },
      { id: "data", label: "data", direction: "in", domain: "digital", side: "left", yOffset: 64 },
      { id: "rx", label: "rx", direction: "in", domain: "comm", side: "left", yOffset: 80 },
      { id: "tx", label: "tx", direction: "out", domain: "comm", side: "right", yOffset: 48 },
      { id: "isr", label: "isr", direction: "out", domain: "isr", side: "right", yOffset: 80 }
    ],
    defaultParams: { instance: "UART0", baudRate: "115200", dataBits: "8", parity: "NONE", stopBits: "1", txIntervalMs: 500 },
    paramSchema: [
      { key: "instance", label: "Peripheral Instance", type: "select", options: [{ value: "UART0", label: "UART0" }, { value: "UART1", label: "UART1" }, { value: "UART2", label: "UART2" }, { value: "UART3", label: "UART3" }] },
      { key: "baudRate", label: "Baud Rate", type: "select", options: [{ value: "9600", label: "9600 bps" }, { value: "57600", label: "57600 bps" }, { value: "115200", label: "115200 bps" }, { value: "230400", label: "230400 bps" }, { value: "921600", label: "921600 bps" }] },
      { key: "dataBits", label: "Data Bits", type: "select", options: [{ value: "8", label: "8 bits" }, { value: "7", label: "7 bits" }] },
      { key: "parity", label: "Parity", type: "select", options: [{ value: "NONE", label: "None" }, { value: "EVEN", label: "Even" }, { value: "ODD", label: "Odd" }] },
      { key: "stopBits", label: "Stop Bits", type: "select", options: [{ value: "1", label: "1 stop bit" }, { value: "2", label: "2 stop bits" }] },
      { key: "txIntervalMs", label: "Stream Interval", type: "number", unit: "ms", min: 0, max: 1e4 }
    ],
    peripheralPrefix: "UART"
  },
  {
    type: "i2c",
    name: "I2C Controller/Target",
    shortName: "I2C",
    category: "communication",
    description: "I2C serial bus engine supporting Standard (100 kHz), Fast (400 kHz), and Fast+ (1 MHz).",
    width: 128,
    height: 80,
    theme: "blue",
    symbol: "i2c",
    ports: [
      { id: "clk", label: "clk", direction: "in", domain: "clock", side: "left", yOffset: 48 },
      { id: "bus", label: "bus", direction: "out", domain: "comm", side: "right", yOffset: 48 }
    ],
    defaultParams: { instance: "I2C0", role: "CONTROLLER", busSpeedKhz: "400" },
    paramSchema: [
      { key: "instance", label: "Instance", type: "select", options: [{ value: "I2C0", label: "I2C0" }, { value: "I2C1", label: "I2C1" }] },
      { key: "role", label: "Role", type: "select", options: [{ value: "CONTROLLER", label: "Controller" }, { value: "TARGET", label: "Target" }] },
      { key: "busSpeedKhz", label: "Bus Speed", type: "select", options: [{ value: "100", label: "100 kHz" }, { value: "400", label: "400 kHz" }, { value: "1000", label: "1 MHz" }] }
    ],
    peripheralPrefix: "I2C"
  },
  {
    type: "spi",
    name: "SPI Controller/Peripheral",
    shortName: "SPI",
    category: "communication",
    description: "Full-duplex synchronous serial interface clocked from BUSCLK.",
    width: 128,
    height: 80,
    theme: "blue",
    symbol: "spi",
    ports: [
      { id: "clk", label: "clk", direction: "in", domain: "clock", side: "left", yOffset: 48 },
      { id: "bus", label: "bus", direction: "out", domain: "comm", side: "right", yOffset: 48 }
    ],
    defaultParams: { instance: "SPI0", mode: "CONTROLLER", bitRateMhz: 4, frameFormat: "MOTO4_POL0_PHA0" },
    paramSchema: [
      { key: "instance", label: "Instance", type: "select", options: [{ value: "SPI0", label: "SPI0" }, { value: "SPI1", label: "SPI1" }] },
      { key: "mode", label: "Role", type: "select", options: [{ value: "CONTROLLER", label: "Controller" }, { value: "PERIPHERAL", label: "Peripheral" }] },
      { key: "bitRateMhz", label: "Bit Rate", type: "number", unit: "MHz", min: 1, max: 20 },
      { key: "frameFormat", label: "Frame Format", type: "select", options: [{ value: "MOTO4_POL0_PHA0", label: "Mode 0 (POL0/PHA0)" }, { value: "MOTO4_POL0_PHA1", label: "Mode 1 (POL0/PHA1)" }, { value: "MOTO4_POL1_PHA0", label: "Mode 2 (POL1/PHA0)" }, { value: "MOTO4_POL1_PHA1", label: "Mode 3 (POL1/PHA1)" }] }
    ],
    peripheralPrefix: "SPI"
  },
  {
    type: "mcan",
    name: "CAN-FD (CANFD0)",
    shortName: "CANFD0",
    category: "communication",
    description: "BOSCH M_CAN compliant CAN 2.0B / CAN-FD controller (TX: PA12/PA26, RX: PA13/PA27).",
    width: 128,
    height: 96,
    theme: "blue",
    symbol: "mcan",
    ports: [
      { id: "clk", label: "clk", direction: "in", domain: "clock", side: "left", yOffset: 48 },
      { id: "rx", label: "rx", direction: "in", domain: "comm", side: "left", yOffset: 80 },
      { id: "tx", label: "tx", direction: "out", domain: "comm", side: "right", yOffset: 48 },
      { id: "isr", label: "isr", direction: "out", domain: "isr", side: "right", yOffset: 80 }
    ],
    defaultParams: { instance: "CANFD0", nominalKbps: 500, dataKbps: 2e3 },
    paramSchema: [
      { key: "instance", label: "Peripheral Instance", type: "select", options: [{ value: "CANFD0", label: "CANFD0" }] },
      { key: "nominalKbps", label: "Nominal Bitrate", type: "number", unit: "kbps", min: 125, max: 1e3 },
      { key: "dataKbps", label: "Data Bitrate", type: "number", unit: "kbps", min: 500, max: 5e3 }
    ],
    peripheralPrefix: "MCAN"
  },
  // ---------------- Code & Control ----------------
  {
    type: "isr_event",
    name: "Hardware Interrupt",
    shortName: "ISR",
    category: "code_control",
    description: "Hardware event interrupt hook generating deterministic handler body.",
    width: 144,
    height: 32,
    theme: "minimal_isr",
    symbol: "isr",
    ports: [{ id: "in", label: "isr", direction: "in", domain: "isr", side: "left", yOffset: 16 }],
    defaultParams: { handlerCode: "/* Triggered when threshold is crossed */" },
    paramSchema: [{ key: "handlerCode", label: "ISR Body C Code", type: "code" }]
  },
  {
    type: "rtos_task",
    name: "Periodic Task / Event",
    shortName: "Task",
    category: "code_control",
    description: "Non-blocking periodic main-loop task scheduled via SysTick millisecond counter.",
    width: 144,
    height: 80,
    theme: "purple",
    symbol: "rtos_task",
    ports: [
      { id: "trig", label: "trig", direction: "in", domain: "isr", side: "left", yOffset: 48 },
      { id: "out", label: "exec", direction: "out", domain: "digital", side: "right", yOffset: 48 }
    ],
    defaultParams: { periodMs: 10, taskCode: "/* Periodic task body */" },
    paramSchema: [
      { key: "periodMs", label: "Period", type: "number", unit: "ms", min: 1, max: 1e4 },
      { key: "taskCode", label: "C Body", type: "code" }
    ]
  },
  {
    type: "delay",
    name: "Delay Block",
    shortName: "Delay",
    category: "code_control",
    description: "Non-blocking SysTick-elapsed check or blocking delay_cycles() helper.",
    width: 128,
    height: 80,
    theme: "purple",
    symbol: "delay",
    ports: [
      { id: "in", label: "en", direction: "in", domain: "digital", side: "left", yOffset: 48 },
      { id: "out", label: "done", direction: "out", domain: "digital", side: "right", yOffset: 48 }
    ],
    defaultParams: { delayMs: 50, mode: "NON_BLOCKING" },
    paramSchema: [
      { key: "delayMs", label: "Duration", type: "number", unit: "ms", min: 1, max: 6e4 },
      { key: "mode", label: "Mode", type: "select", options: [{ value: "NON_BLOCKING", label: "Non-blocking (SysTick)" }, { value: "BLOCKING", label: "Blocking delay_cycles()" }] }
    ]
  },
  {
    type: "custom_c",
    name: "Custom C Code Block",
    shortName: "Custom C",
    category: "code_control",
    description: "Typed C/C++ function block with configurable inputs, outputs (scalar or array), live syntax checks, and 1:1 codegen.",
    width: 160,
    height: 96,
    theme: "purple",
    symbol: "custom_c",
    ports: [
      { id: "in", label: "in", direction: "in", domain: "digital", side: "left", yOffset: 64 },
      { id: "out", label: "out", direction: "out", domain: "digital", side: "right", yOffset: 64 }
    ],
    defaultParams: {
      code: "*out = in;",
      inputsJson: JSON.stringify([{ id: "in", name: "in", type: "uint32_t" }]),
      outputsJson: JSON.stringify([{ id: "out", name: "out", type: "uint32_t" }])
    },
    paramSchema: [{ key: "code", label: "C/C++ Implementation", type: "code" }]
  },
  {
    type: "exec_region",
    name: "While Loop / Execution Region",
    shortName: "Loop / Region",
    category: "code_control",
    description: "Visual frame for while(1) Main Loop, Init (setup), Periodic SysTick, ISR, or callable Sub-Loop (for N / while / do-while).",
    width: 464,
    height: 192,
    theme: "blue",
    symbol: "exec_region",
    ports: [],
    defaultParams: {
      regionKind: "main_loop",
      periodMs: 1e3,
      loopMode: "count",
      loopCount: 10,
      loopCond: "true",
      maxIterations: 1e3,
      width: 464,
      height: 192
    },
    paramSchema: [
      {
        key: "regionKind",
        label: "Execution Context",
        type: "select",
        options: [
          { value: "main_loop", label: "Main Loop \u2014 while (1) [unique]" },
          { value: "init", label: "Init / Setup \u2014 once before while (1) [unique]" },
          { value: "periodic", label: "Periodic \u2014 SysTick Timer (every N ms)" },
          { value: "sub_loop", label: "Sub-Loop \u2014 Callable (for / while / do-while)" },
          { value: "isr", label: "ISR \u2014 Interrupt Context" }
        ]
      },
      { key: "periodMs", label: "Period", type: "number", unit: "ms", min: 1, max: 6e4 },
      {
        key: "loopMode",
        label: "Sub-Loop Mode",
        type: "select",
        options: [
          { value: "count", label: "Repeat N Times \u2014 for (i < N)" },
          { value: "while", label: "Conditional \u2014 while (cond)" },
          { value: "do_while", label: "Post-Check \u2014 do { } while (cond)" }
        ]
      },
      { key: "loopCount", label: "Repeat Count (N)", type: "number", min: 1, max: 1e6 },
      { key: "loopCond", label: "While Condition (C expr)", type: "text" },
      { key: "maxIterations", label: "Safety Max Iterations (0 = off)", type: "number", min: 0, max: 1e6 },
      { key: "width", label: "Frame Width", type: "number", unit: "px", min: 192, max: 1600 },
      { key: "height", label: "Frame Height", type: "number", unit: "px", min: 128, max: 1200 }
    ]
  },
  {
    type: "call_region",
    name: "Call Sub-Loop / Function",
    shortName: "Call Loop",
    category: "code_control",
    description: "Calls a callable Sub-Loop frame (for / while / do-while) from Init, Main Loop, Periodic, or another Sub-Loop (nested loop).",
    width: 144,
    height: 64,
    theme: "purple",
    symbol: "call_region",
    ports: [],
    defaultParams: {
      targetRegion: ""
    },
    paramSchema: [
      { key: "targetRegion", label: "Target Sub-Loop", type: "text" }
    ]
  }
];
function getComponentDef(type) {
  return COMPONENT_CATALOG.find((c) => c.type === type);
}
function getNodeGeometry(node) {
  const def = getComponentDef(node.type);
  if (!def) return { width: 144, height: 80, ports: [] };
  if (node.type === "exec_region") {
    const w = snapToGrid(Math.max(192, Math.min(1600, Number(node.params.width ?? def.width) || def.width)));
    const h = snapToGrid(Math.max(128, Math.min(1200, Number(node.params.height ?? def.height) || def.height)));
    return { width: w, height: h, ports: [] };
  }
  if (node.type !== "custom_c") {
    return { width: def.width, height: def.height, ports: def.ports };
  }
  const { inputs, outputs } = parseCustomCPorts(node.params);
  const startY = 64;
  const rowCount = Math.max(inputs.length, outputs.length, 1);
  const height = snapToGrid(Math.max(96, startY + (rowCount - 1) * GRID_SIZE + 32));
  const maxInLen = inputs.reduce((m, p) => Math.max(m, (p.name || p.id).length), 0);
  const maxOutLen = outputs.reduce((m, p) => Math.max(m, (p.name || p.id).length), 0);
  const rawW = Math.max(160, (maxInLen + maxOutLen) * 6.5 + 48);
  const width = Math.max(160, Math.ceil(rawW / GRID_SIZE) * GRID_SIZE);
  const ports = [];
  inputs.forEach((inp, idx) => {
    const shortType = getTypeShortLabel(inp.type, inp.arrayLen, inp.customType);
    ports.push({
      id: inp.id,
      label: `${inp.name || inp.id} (${shortType})`,
      direction: "in",
      domain: "digital",
      side: "left",
      yOffset: startY + idx * GRID_SIZE
    });
  });
  outputs.forEach((out, idx) => {
    const shortType = getTypeShortLabel(out.type, out.arrayLen, out.customType);
    ports.push({
      id: out.id,
      label: `${out.name || out.id} (${shortType})`,
      direction: "out",
      domain: "digital",
      side: "right",
      yOffset: startY + idx * GRID_SIZE
    });
  });
  return { width, height, ports };
}
function getNodeExecutionRegion(graph, node) {
  if (node.type === "exec_region") return void 0;
  const geom = getNodeGeometry(node);
  const cx = node.x + geom.width / 2;
  const cy = node.y + geom.height / 2;
  let best;
  let bestArea = Infinity;
  for (const r of graph.nodes) {
    if (r.type !== "exec_region") continue;
    const rg = getNodeGeometry(r);
    if (cx >= r.x && cx <= r.x + rg.width && cy >= r.y && cy <= r.y + rg.height) {
      const area = rg.width * rg.height;
      if (area < bestArea) {
        bestArea = area;
        best = r;
      }
    }
  }
  return best;
}
function createBlankSchematic() {
  return {
    viewport: { x: 24, y: 18, zoom: 1 },
    nodes: [
      {
        id: "reg_main",
        type: "exec_region",
        label: "Main_Loop",
        x: 48,
        y: 48,
        params: {
          regionKind: "main_loop",
          periodMs: 1e3,
          loopMode: "count",
          loopCount: 10,
          loopCond: "true",
          maxIterations: 1e3,
          width: 576,
          height: 224
        }
      }
    ],
    edges: []
  };
}
function createStarterSchematic() {
  return {
    viewport: { x: 16, y: 16, zoom: 1 },
    nodes: [
      {
        id: "pin_sensor_in",
        type: "pin_analog_in",
        label: "Pin_Sensor_In",
        subtitle: "[PA24 / OPA0_IN0+]",
        x: 32,
        y: 112,
        pin: "PA24",
        peripheral: "OPA0",
        signal: "OPA0_IN0+",
        direction: "INPUT",
        params: { pin: "PA24", signal: "OPA0_IN0+", comment: "Sensor Input" }
      },
      {
        id: "opamp_1",
        type: "opa",
        label: "Opamp_1",
        x: 192,
        y: 80,
        peripheral: "OPA0",
        params: { instance: "OPA0", mode: "PGA", gain: "4", railToRail: true, gbwp: "HIGH" }
      },
      {
        id: "vref_1",
        type: "vref",
        label: "Vref 1.4V",
        x: 208,
        y: 224,
        params: { voltage: "1.4V" }
      },
      {
        id: "vss_1",
        type: "vss_gnd",
        label: "Vss_1",
        x: 304,
        y: 272,
        params: { netName: "VSS" }
      },
      {
        id: "adc_1",
        type: "adc12",
        label: "ADC_1",
        x: 400,
        y: 80,
        peripheral: "ADC0",
        params: {
          instance: "ADC0",
          channel: 2,
          resolution: "12-bit",
          vrefSource: "VREF_INTERNAL",
          sampleTimeNs: 500,
          averaging: "1",
          enableIrq: true
        }
      },
      {
        id: "clock_1",
        type: "sysclock",
        label: "Clock_1",
        x: 192,
        y: 352,
        peripheral: "SYSCTL",
        params: { source: "SYSPLL", mclkMhz: 80 }
      },
      {
        id: "filter_1",
        type: "filter_lp",
        label: "Filter_1",
        x: 400,
        y: 256,
        params: { topology: "BIQUAD_IIR", cutoffHz: 500, sampleRateHz: 1e4, alphaQ15: 4096 }
      },
      {
        id: "compare_1",
        type: "compare",
        label: "Compare_1",
        x: 608,
        y: 256,
        params: { operator: ">", threshold: 2048, hysteresis: 0 }
      },
      {
        id: "isr_threshold",
        type: "isr_event",
        label: "ISR_Threshold_Done",
        x: 784,
        y: 320,
        params: { handlerCode: "DL_UART_Main_transmitData(UART_TX_1_INST, '!');" }
      },
      {
        id: "pwm_1",
        type: "pwm_timer",
        label: "PWM_1",
        x: 400,
        y: 416,
        peripheral: "TIMA0",
        params: { instance: "TIMA0", freqHz: 1e4, dutyPct: 50, alignMode: "EDGE", ccChannel: "CC0" }
      },
      {
        id: "pin_led_red",
        type: "pin_pwm_out",
        label: "Pin_LED_RED",
        subtitle: "[PA8 / TIMA0_C0]",
        x: 608,
        y: 448,
        pin: "PA8",
        peripheral: "TIMA0",
        signal: "TIMA0_C0",
        direction: "OUTPUT",
        params: { pin: "PA8", signal: "TIMA0_C0", comment: "LED Red" }
      },
      {
        id: "uart_tx_1",
        type: "uart",
        label: "UART_TX_1",
        x: 400,
        y: 560,
        peripheral: "UART0",
        params: { instance: "UART0", baudRate: "115200", dataBits: "8", parity: "NONE", stopBits: "1" }
      },
      {
        id: "pin_uart_tx",
        type: "pin_uart",
        label: "Pin_UART_TX",
        subtitle: "[PA10 / UART0_TX]",
        x: 608,
        y: 592,
        pin: "PA10",
        peripheral: "UART0",
        signal: "UART0_TX",
        direction: "OUTPUT",
        params: { pin: "PA10", signal: "UART0_TX", comment: "Serial Debug" }
      }
    ],
    edges: [
      { id: "e_pin_opa", sourceNodeId: "pin_sensor_in", sourcePortId: "out", targetNodeId: "opamp_1", targetPortId: "in_pos", domain: "analog" },
      { id: "e_opa_adc", sourceNodeId: "opamp_1", sourcePortId: "out", targetNodeId: "adc_1", targetPortId: "v_in_pos", domain: "analog" },
      { id: "e_vss_adc_neg", sourceNodeId: "vss_1", sourcePortId: "gnd", targetNodeId: "adc_1", targetPortId: "v_in_neg", domain: "power" },
      { id: "e_vref_adc", sourceNodeId: "vref_1", sourcePortId: "out", targetNodeId: "adc_1", targetPortId: "vref", domain: "power" },
      { id: "e_adc_filter", sourceNodeId: "adc_1", sourcePortId: "data", targetNodeId: "filter_1", targetPortId: "in", domain: "digital" },
      { id: "e_clk_filter", sourceNodeId: "clock_1", sourcePortId: "clk", targetNodeId: "filter_1", targetPortId: "clk", domain: "clock" },
      { id: "e_clk_pwm", sourceNodeId: "clock_1", sourcePortId: "clk", targetNodeId: "pwm_1", targetPortId: "clk", domain: "clock" },
      { id: "e_clk_uart", sourceNodeId: "clock_1", sourcePortId: "clk", targetNodeId: "uart_tx_1", targetPortId: "clk", domain: "clock" },
      { id: "e_filter_compare", sourceNodeId: "filter_1", sourcePortId: "out", targetNodeId: "compare_1", targetPortId: "in", domain: "digital" },
      { id: "e_compare_isr", sourceNodeId: "compare_1", sourcePortId: "isr", targetNodeId: "isr_threshold", targetPortId: "in", domain: "isr" },
      { id: "e_pwm_led", sourceNodeId: "pwm_1", sourcePortId: "pwm0", targetNodeId: "pin_led_red", targetPortId: "in", domain: "digital" },
      { id: "e_uart_pin", sourceNodeId: "uart_tx_1", sourcePortId: "tx", targetNodeId: "pin_uart_tx", targetPortId: "in", domain: "comm" }
    ]
  };
}

// shared/pinmux.ts
var g = (pincm, signal, pfSuffix, kind) => ({
  signal,
  pfMacro: pfSuffix === "UNCONNECTED" ? `${pincm}_PF_UNCONNECTED` : `${pincm}_PF_${pfSuffix}`,
  kind
});
var a = (pincm, signal) => ({
  signal,
  pfMacro: `${pincm}_PF_UNCONNECTED`,
  kind: "analog"
});
var MSPM0G3507_PINMUX = {
  PA0: {
    pin: "PA0",
    pincm: "IOMUX_PINCM1",
    dioNum: 0,
    exposedOnWeAct: true,
    signals: [
      g("IOMUX_PINCM1", "GPIO_OUT", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM1", "GPIO_IN", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM1", "I2C0_SDA", "I2C0_SDA", "i2c"),
      g("IOMUX_PINCM1", "TIMA0_C0", "TIMA0_CCP0", "pwm"),
      g("IOMUX_PINCM1", "UART0_TX", "UART0_TX", "uart_tx")
    ]
  },
  PA1: {
    pin: "PA1",
    pincm: "IOMUX_PINCM2",
    dioNum: 1,
    exposedOnWeAct: true,
    signals: [
      g("IOMUX_PINCM2", "GPIO_OUT", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM2", "GPIO_IN", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM2", "I2C0_SCL", "I2C0_SCL", "i2c"),
      g("IOMUX_PINCM2", "TIMA0_C0N", "TIMA0_CCP0_CMPL", "pwm"),
      g("IOMUX_PINCM2", "UART0_RX", "UART0_RX", "uart_rx")
    ]
  },
  PA3: {
    pin: "PA3",
    pincm: "IOMUX_PINCM8",
    dioNum: 3,
    exposedOnWeAct: true,
    signals: [
      g("IOMUX_PINCM8", "GPIO_OUT", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM8", "GPIO_IN", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM8", "TIMA0_C2N", "TIMA0_CCP2_CMPL", "pwm"),
      g("IOMUX_PINCM8", "LFXT_IN", "UNCONNECTED", "analog")
    ]
  },
  PA4: {
    pin: "PA4",
    pincm: "IOMUX_PINCM9",
    dioNum: 4,
    exposedOnWeAct: true,
    signals: [
      g("IOMUX_PINCM9", "GPIO_OUT", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM9", "GPIO_IN", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM9", "TIMG6_C0", "TIMG6_CCP0", "pwm"),
      g("IOMUX_PINCM9", "SPI0_POCI", "SPI0_POCI", "spi"),
      g("IOMUX_PINCM9", "TIMA0_C3N", "TIMA0_CCP3_CMPL", "pwm")
    ]
  },
  PA5: {
    pin: "PA5",
    pincm: "IOMUX_PINCM10",
    dioNum: 5,
    exposedOnWeAct: true,
    signals: [
      g("IOMUX_PINCM10", "GPIO_OUT", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM10", "GPIO_IN", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM10", "TIMG6_C1", "TIMG6_CCP1", "pwm"),
      g("IOMUX_PINCM10", "SPI0_PICO", "SPI0_PICO", "spi"),
      g("IOMUX_PINCM10", "HFXT_IN", "UNCONNECTED", "analog")
    ]
  },
  PA6: {
    pin: "PA6",
    pincm: "IOMUX_PINCM11",
    dioNum: 6,
    exposedOnWeAct: true,
    signals: [
      g("IOMUX_PINCM11", "GPIO_OUT", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM11", "GPIO_IN", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM11", "TIMG8_C0", "TIMG8_CCP0", "pwm"),
      g("IOMUX_PINCM11", "SPI0_SCLK", "SPI0_SCLK", "spi"),
      g("IOMUX_PINCM11", "HFXT_OUT", "UNCONNECTED", "analog")
    ]
  },
  PA7: {
    pin: "PA7",
    pincm: "IOMUX_PINCM14",
    dioNum: 7,
    exposedOnWeAct: true,
    signals: [
      g("IOMUX_PINCM14", "GPIO_OUT", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM14", "GPIO_IN", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM14", "TIMG8_C1", "TIMG8_CCP1", "pwm"),
      g("IOMUX_PINCM14", "COMP0_OUT", "COMP0_OUT", "gpio"),
      g("IOMUX_PINCM14", "SPI0_CS1", "SPI0_CS1_POCI1", "spi"),
      g("IOMUX_PINCM14", "CLKOUT", "SYSCTL_CLK_OUT", "clk")
    ]
  },
  PA8: {
    pin: "PA8",
    pincm: "IOMUX_PINCM19",
    dioNum: 8,
    exposedOnWeAct: true,
    signals: [
      g("IOMUX_PINCM19", "GPIO_OUT", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM19", "GPIO_IN", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM19", "UART1_TX", "UART1_TX", "uart_tx"),
      g("IOMUX_PINCM19", "SPI0_CS0", "SPI0_CS0", "spi"),
      g("IOMUX_PINCM19", "TIMA0_C0", "TIMA0_CCP0", "pwm"),
      g("IOMUX_PINCM19", "I2C0_SCL", "I2C0_SCL", "i2c")
    ]
  },
  PA9: {
    pin: "PA9",
    pincm: "IOMUX_PINCM20",
    dioNum: 9,
    exposedOnWeAct: true,
    signals: [
      g("IOMUX_PINCM20", "GPIO_OUT", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM20", "GPIO_IN", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM20", "UART1_RX", "UART1_RX", "uart_rx"),
      g("IOMUX_PINCM20", "SPI0_PICO", "SPI0_PICO", "spi"),
      g("IOMUX_PINCM20", "TIMA0_C1", "TIMA0_CCP1", "pwm"),
      g("IOMUX_PINCM20", "I2C0_SDA", "I2C0_SDA", "i2c")
    ]
  },
  PA10: {
    pin: "PA10",
    pincm: "IOMUX_PINCM21",
    dioNum: 10,
    exposedOnWeAct: true,
    signals: [
      g("IOMUX_PINCM21", "GPIO_OUT", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM21", "GPIO_IN", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM21", "UART0_TX", "UART0_TX", "uart_tx"),
      g("IOMUX_PINCM21", "SPI0_POCI", "SPI0_POCI", "spi"),
      g("IOMUX_PINCM21", "I2C0_SDA", "I2C0_SDA", "i2c"),
      g("IOMUX_PINCM21", "TIMG0_C1", "TIMG0_CCP1", "pwm"),
      g("IOMUX_PINCM21", "TIMA1_C1", "TIMA1_CCP1", "pwm")
    ]
  },
  PA11: {
    pin: "PA11",
    pincm: "IOMUX_PINCM22",
    dioNum: 11,
    exposedOnWeAct: true,
    signals: [
      g("IOMUX_PINCM22", "GPIO_OUT", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM22", "GPIO_IN", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM22", "UART0_RX", "UART0_RX", "uart_rx"),
      g("IOMUX_PINCM22", "SPI0_SCLK", "SPI0_SCLK", "spi"),
      g("IOMUX_PINCM22", "I2C0_SCL", "I2C0_SCL", "i2c"),
      g("IOMUX_PINCM22", "TIMA0_C2", "TIMA0_CCP2", "pwm")
    ]
  },
  PA12: {
    pin: "PA12",
    pincm: "IOMUX_PINCM34",
    dioNum: 12,
    exposedOnWeAct: true,
    signals: [
      g("IOMUX_PINCM34", "GPIO_OUT", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM34", "GPIO_IN", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM34", "TIMG0_C0", "TIMG0_CCP0", "pwm"),
      g("IOMUX_PINCM34", "SPI0_SCLK", "SPI0_SCLK", "spi"),
      g("IOMUX_PINCM34", "UART3_TX", "UART3_TX", "uart_tx"),
      g("IOMUX_PINCM34", "CANFD0_TX", "CANFD0_CANTX", "mcan_tx")
    ]
  },
  PA13: {
    pin: "PA13",
    pincm: "IOMUX_PINCM35",
    dioNum: 13,
    exposedOnWeAct: true,
    signals: [
      g("IOMUX_PINCM35", "GPIO_OUT", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM35", "GPIO_IN", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM35", "TIMG0_C1", "TIMG0_CCP1", "pwm"),
      g("IOMUX_PINCM35", "UART3_RX", "UART3_RX", "uart_rx"),
      g("IOMUX_PINCM35", "CANFD0_RX", "CANFD0_CANRX", "mcan_rx")
    ]
  },
  PA14: {
    pin: "PA14",
    pincm: "IOMUX_PINCM36",
    dioNum: 14,
    exposedOnWeAct: true,
    signals: [
      g("IOMUX_PINCM36", "GPIO_OUT", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM36", "GPIO_IN", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM36", "TIMG0_C0", "TIMG0_CCP0", "pwm"),
      g("IOMUX_PINCM36", "CLKOUT", "SYSCTL_CLK_OUT", "clk"),
      g("IOMUX_PINCM36", "UART0_CTS", "UART0_CTS", "uart_ctrl"),
      a("IOMUX_PINCM36", "ADC0_CH12")
    ]
  },
  PA15: {
    pin: "PA15",
    pincm: "IOMUX_PINCM37",
    dioNum: 15,
    exposedOnWeAct: true,
    signals: [
      g("IOMUX_PINCM37", "GPIO_OUT", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM37", "GPIO_IN", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM37", "I2C1_SCL", "I2C1_SCL", "i2c"),
      g("IOMUX_PINCM37", "TIMA1_C0", "TIMA1_CCP0", "pwm"),
      a("IOMUX_PINCM37", "ADC1_CH0"),
      a("IOMUX_PINCM37", "DAC0_OUT"),
      a("IOMUX_PINCM37", "OPA1_IN0+")
    ]
  },
  PA16: {
    pin: "PA16",
    pincm: "IOMUX_PINCM38",
    dioNum: 16,
    exposedOnWeAct: true,
    signals: [
      g("IOMUX_PINCM38", "GPIO_OUT", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM38", "GPIO_IN", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM38", "I2C1_SDA", "I2C1_SDA", "i2c"),
      g("IOMUX_PINCM38", "TIMA1_C1", "TIMA1_CCP1", "pwm"),
      a("IOMUX_PINCM38", "ADC1_CH1"),
      a("IOMUX_PINCM38", "OPA1_OUT")
    ]
  },
  PA17: {
    pin: "PA17",
    pincm: "IOMUX_PINCM39",
    dioNum: 17,
    exposedOnWeAct: true,
    signals: [
      g("IOMUX_PINCM39", "GPIO_OUT", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM39", "GPIO_IN", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM39", "UART1_TX", "UART1_TX", "uart_tx"),
      g("IOMUX_PINCM39", "SPI1_SCLK", "SPI1_SCLK", "spi"),
      g("IOMUX_PINCM39", "TIMA0_C3", "TIMA0_CCP3", "pwm"),
      a("IOMUX_PINCM39", "ADC1_CH2")
    ]
  },
  PA18: {
    pin: "PA18",
    pincm: "IOMUX_PINCM40",
    dioNum: 18,
    exposedOnWeAct: true,
    signals: [
      g("IOMUX_PINCM40", "GPIO_OUT", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM40", "GPIO_IN", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM40", "UART1_RX", "UART1_RX", "uart_rx"),
      g("IOMUX_PINCM40", "SPI1_PICO", "SPI1_PICO", "spi"),
      g("IOMUX_PINCM40", "TIMA1_C0", "TIMA1_CCP0", "pwm"),
      a("IOMUX_PINCM40", "ADC1_CH3")
    ]
  },
  PA19: {
    pin: "PA19",
    pincm: "IOMUX_PINCM41",
    dioNum: 19,
    exposedOnWeAct: true,
    signals: [
      g("IOMUX_PINCM41", "SWDIO", "DEBUGSS_SWDIO", "swd"),
      g("IOMUX_PINCM41", "GPIO_OUT", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM41", "GPIO_IN", "UNCONNECTED", "gpio"),
      a("IOMUX_PINCM41", "OPA1_IN0-")
    ]
  },
  PA20: {
    pin: "PA20",
    pincm: "IOMUX_PINCM42",
    dioNum: 20,
    exposedOnWeAct: true,
    signals: [
      g("IOMUX_PINCM42", "SWCLK", "DEBUGSS_SWCLK", "swd"),
      g("IOMUX_PINCM42", "GPIO_OUT", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM42", "GPIO_IN", "UNCONNECTED", "gpio")
    ]
  },
  PA21: {
    pin: "PA21",
    pincm: "IOMUX_PINCM46",
    dioNum: 21,
    exposedOnWeAct: true,
    signals: [
      g("IOMUX_PINCM46", "GPIO_OUT", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM46", "GPIO_IN", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM46", "UART2_TX", "UART2_TX", "uart_tx"),
      g("IOMUX_PINCM46", "TIMG7_C0", "TIMG7_CCP0", "pwm"),
      g("IOMUX_PINCM46", "SPI1_POCI", "SPI1_POCI", "spi"),
      a("IOMUX_PINCM46", "ADC1_CH7")
    ]
  },
  PA22: {
    pin: "PA22",
    pincm: "IOMUX_PINCM47",
    dioNum: 22,
    exposedOnWeAct: true,
    signals: [
      g("IOMUX_PINCM47", "GPIO_OUT", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM47", "GPIO_IN", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM47", "UART2_RX", "UART2_RX", "uart_rx"),
      g("IOMUX_PINCM47", "TIMG7_C1", "TIMG7_CCP1", "pwm"),
      a("IOMUX_PINCM47", "OPA0_OUT"),
      a("IOMUX_PINCM47", "ADC0_CH7")
    ]
  },
  PA23: {
    pin: "PA23",
    pincm: "IOMUX_PINCM53",
    dioNum: 23,
    exposedOnWeAct: true,
    signals: [
      g("IOMUX_PINCM53", "GPIO_OUT", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM53", "GPIO_IN", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM53", "TIMG0_C0", "TIMG0_CCP0", "pwm"),
      a("IOMUX_PINCM53", "VREF+"),
      a("IOMUX_PINCM53", "ADC0_CH5"),
      a("IOMUX_PINCM53", "COMP0_IN0+")
    ]
  },
  PA24: {
    pin: "PA24",
    pincm: "IOMUX_PINCM54",
    dioNum: 24,
    exposedOnWeAct: true,
    signals: [
      g("IOMUX_PINCM54", "GPIO_OUT", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM54", "GPIO_IN", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM54", "TIMG6_C0", "TIMG6_CCP0", "pwm"),
      a("IOMUX_PINCM54", "OPA0_IN0+"),
      a("IOMUX_PINCM54", "ADC0_CH3")
    ]
  },
  PA25: {
    pin: "PA25",
    pincm: "IOMUX_PINCM55",
    dioNum: 25,
    exposedOnWeAct: true,
    signals: [
      g("IOMUX_PINCM55", "GPIO_OUT", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM55", "GPIO_IN", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM55", "TIMG0_C1", "TIMG0_CCP1", "pwm"),
      a("IOMUX_PINCM55", "ADC0_CH2"),
      a("IOMUX_PINCM55", "OPA0_IN0-"),
      a("IOMUX_PINCM55", "COMP0_IN1-")
    ]
  },
  PA26: {
    pin: "PA26",
    pincm: "IOMUX_PINCM59",
    dioNum: 26,
    exposedOnWeAct: true,
    signals: [
      g("IOMUX_PINCM59", "GPIO_OUT", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM59", "GPIO_IN", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM59", "CANFD0_TX", "CANFD0_CANTX", "mcan_tx"),
      g("IOMUX_PINCM59", "UART3_TX", "UART3_TX", "uart_tx"),
      g("IOMUX_PINCM59", "TIMG6_C1", "TIMG6_CCP1", "pwm"),
      a("IOMUX_PINCM59", "ADC0_CH1")
    ]
  },
  PA27: {
    pin: "PA27",
    pincm: "IOMUX_PINCM60",
    dioNum: 27,
    exposedOnWeAct: true,
    signals: [
      g("IOMUX_PINCM60", "GPIO_OUT", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM60", "GPIO_IN", "UNCONNECTED", "gpio"),
      g("IOMUX_PINCM60", "CANFD0_RX", "CANFD0_CANRX", "mcan_rx"),
      g("IOMUX_PINCM60", "UART3_RX", "UART3_RX", "uart_rx"),
      g("IOMUX_PINCM60", "TIMG7_C0", "TIMG7_CCP0", "pwm"),
      a("IOMUX_PINCM60", "ADC0_CH0")
    ]
  }
};
function getPinMuxInfo(pin) {
  return MSPM0G3507_PINMUX[pin.trim().toUpperCase()];
}
function resolvePinSignalMacro(pin, signal) {
  const info = getPinMuxInfo(pin);
  if (!info) return void 0;
  const sigUpper = signal.trim().toUpperCase();
  return info.signals.find((s) => s.signal.toUpperCase() === sigUpper);
}

// shared/drc.ts
var SINGLE_INSTANCE_PREFIXES = /* @__PURE__ */ new Set([
  "adc12",
  "opa",
  "dac12",
  "comp",
  "timer_g",
  "pwm_timer",
  "uart",
  "i2c",
  "spi",
  "mcan",
  "dma",
  "sysclock",
  "systick",
  "rtc"
]);
function isDomainCompatible(srcNode, srcPort, dstNode, dstPort) {
  const s = srcPort.domain;
  const d = dstPort.domain;
  if (s === d) return { ok: true };
  if (srcNode.type === "vss_gnd" && d === "analog" && (dstPort.id === "v_in_neg" || dstPort.id === "in_neg")) {
    return { ok: true };
  }
  const msg = `Domain mismatch: cannot connect ${s.toUpperCase()} (${srcNode.label}.${srcPort.label}) to ${d.toUpperCase()} (${dstNode.label}.${dstPort.label}).`;
  return { ok: false, reason: msg };
}
function checkSignalSemantics(srcNode, srcPort, dstNode, dstPort) {
  const sType = srcNode.type;
  const dType = dstNode.type;
  const sId = srcPort.id;
  const dId = dstPort.id;
  if (sType === "vref") {
    if (!((dType === "adc12" || dType === "dac12") && dId === "vref")) {
      return {
        ok: false,
        code: "DRC_VREF_TARGET",
        reason: `Vref output (${srcNode.label}) may only drive ADC12.vref or DAC12.vref, not ${dstNode.label}.${dstPort.label}.`
      };
    }
    return { ok: true };
  }
  if (sType === "vss_gnd") {
    const validNeg = dType === "adc12" && dId === "v_in_neg" || dType === "opa" && dId === "in_neg" || dType === "comp" && dId === "in_neg";
    if (!validNeg) {
      return {
        ok: false,
        code: "DRC_GND_TARGET",
        reason: `Ground node (${srcNode.label}) may only connect to analog negative reference inputs (ADC v_in-, OPA -, COMP -), not ${dstNode.label}.${dstPort.label}.`
      };
    }
    return { ok: true };
  }
  if (srcPort.domain === "comm" || dstPort.domain === "comm") {
    const allowedComm = sType === "uart" && sId === "tx" && dType === "pin_uart" && dId === "in" || sType === "pin_uart_rx" && sId === "out" && dType === "uart" && dId === "rx" || sType === "i2c" && sId === "bus" && dType === "pin_i2c" && dId === "in" || sType === "spi" && sId === "bus" && dType === "pin_spi" && dId === "in" || sType === "mcan" && sId === "tx" && dType === "pin_mcan_tx" && dId === "in" || sType === "pin_mcan_rx" && sId === "out" && dType === "mcan" && dId === "rx";
    if (!allowedComm) {
      return {
        ok: false,
        code: "DRC_PROTOCOL_MISMATCH",
        reason: `Protocol mismatch: cannot connect ${srcNode.label}.${srcPort.label} (${sType}) to ${dstNode.label}.${dstPort.label} (${dType}). Match UART\u2194UART, I2C\u2194I2C, SPI\u2194SPI, and CAN-FD\u2194CAN-FD pins.`
      };
    }
    return { ok: true };
  }
  if (srcPort.domain === "clock") {
    if (sType === "sysclock" && sId === "clk") {
      const validClkTargets = /* @__PURE__ */ new Set([
        "timer_g:clk",
        "pwm_timer:clk",
        "uart:clk",
        "i2c:clk",
        "spi:clk",
        "mcan:clk",
        "filter_lp:clk"
      ]);
      if (!validClkTargets.has(`${dType}:${dId}`)) {
        return {
          ok: false,
          code: "DRC_CLOCK_TARGET",
          reason: `System clock (${srcNode.label}.clk) may only drive peripheral 'clk' inputs (not event triggers like ${dstNode.label}.${dstPort.label}).`
        };
      }
      return { ok: true };
    }
    if (sType === "timer_g" && sId === "tc") {
      const validTrigTargets = /* @__PURE__ */ new Set(["adc12:soc", "dma:drq"]);
      if (!validTrigTargets.has(`${dType}:${dId}`)) {
        return {
          ok: false,
          code: "DRC_TRIGGER_TARGET",
          reason: `Timer terminal-count pulse (${srcNode.label}.tc) may only trigger event inputs (ADC.soc or DMA.drq), not ${dstNode.label}.${dstPort.label}.`
        };
      }
      return { ok: true };
    }
  }
  if (srcPort.domain === "isr") {
    const validIsrTarget = dType === "isr_event" && dId === "in" || dType === "rtos_task" && dId === "trig";
    if (!validIsrTarget) {
      return {
        ok: false,
        code: "DRC_ISR_TARGET",
        reason: `Interrupt/Event signal (${srcNode.label}.${srcPort.label}) may only drive ISR Handler or Periodic Task trigger ports.`
      };
    }
    return { ok: true };
  }
  if (srcPort.domain === "analog") {
    const validAnalogSrc = sType === "pin_analog_in" && sId === "out" || sType === "opa" && sId === "out" || sType === "dac12" && sId === "out";
    const validAnalogDst = dType === "adc12" && (dId === "v_in_pos" || dId === "v_in_neg") || dType === "opa" && (dId === "in_pos" || dId === "in_neg") || dType === "comp" && (dId === "in_pos" || dId === "in_neg");
    if (!validAnalogSrc || !validAnalogDst) {
      return {
        ok: false,
        code: "DRC_ANALOG_TARGET",
        reason: `Invalid analog route: ${srcNode.label}.${srcPort.label} cannot drive ${dstNode.label}.${dstPort.label}.`
      };
    }
    return { ok: true };
  }
  if (srcPort.domain === "digital") {
    const isPwmOut = sType === "pwm_timer" && (sId === "pwm0" || sId === "pwm1");
    const isPwmPin = dType === "pin_pwm_out" && dId === "in";
    if (isPwmOut && !isPwmPin) {
      return {
        ok: false,
        code: "DRC_PWM_TARGET",
        reason: `Hardware PWM output (${srcNode.label}.${srcPort.label}) may only connect to a PWM Output Pin (IOMUX timer CCP pad), not ${dstNode.label}.${dstPort.label}.`
      };
    }
    if (isPwmPin && !isPwmOut) {
      return {
        ok: false,
        code: "DRC_PWM_SOURCE",
        reason: `PWM Output Pin (${dstNode.label}) requires a Timer PWM output (pwm0/pwm1), not ${srcNode.label}.${srcPort.label}.`
      };
    }
    const multiBitSources = /* @__PURE__ */ new Set(["adc12", "filter_lp", "mathacl", "pid"]);
    const oneBitSources = /* @__PURE__ */ new Set([
      "pin_digital_in",
      "logic_and",
      "logic_or",
      "logic_not",
      "compare",
      "comp",
      "ctrl_reg",
      "rtos_task",
      "delay",
      "custom_c"
    ]);
    if (dType === "pin_digital_out" && multiBitSources.has(sType)) {
      return {
        ok: false,
        code: "DRC_WIDTH_MISMATCH",
        reason: `Bus width mismatch: ${srcNode.label}.${srcPort.label} is a multi-bit data bus and cannot directly drive 1-bit Digital Output Pin ${dstNode.label}. Route through a Compare block first.`
      };
    }
    if (dType === "filter_lp" && dId === "in") {
      const validDspSrc = /* @__PURE__ */ new Set(["adc12", "filter_lp", "mathacl", "pid", "ctrl_reg", "custom_c"]);
      if (!validDspSrc.has(sType)) {
        return {
          ok: false,
          code: "DRC_DSP_SOURCE",
          reason: `DSP Filter input (${dstNode.label}.in) expects numeric sample data (ADC, Filter, MATHACL, PID, or CtrlReg), not 1-bit ${srcNode.label}.${srcPort.label}.`
        };
      }
    }
    if (dType === "pid" && (dId === "sp" || dId === "fb")) {
      const validPidSrc = /* @__PURE__ */ new Set(["adc12", "filter_lp", "mathacl", "pid", "ctrl_reg", "custom_c"]);
      if (!validPidSrc.has(sType)) {
        return {
          ok: false,
          code: "DRC_PID_SOURCE",
          reason: `PID input (${dstNode.label}.${dstPort.label}) expects numeric data (ADC, Filter, MATHACL, or CtrlReg), not ${srcNode.label}.${srcPort.label}.`
        };
      }
    }
    if ((dType === "logic_and" || dType === "logic_or" || dType === "logic_not") && !oneBitSources.has(sType)) {
      return {
        ok: false,
        code: "DRC_LOGIC_SOURCE",
        reason: `Logic gate (${dstNode.label}) expects a digital bit/register input (Button, Gate, Compare, COMP, CtrlReg), not ${srcNode.label}.${srcPort.label}.`
      };
    }
    if (dType === "dac12" && dId === "data") {
      const validDacSrc = /* @__PURE__ */ new Set(["adc12", "filter_lp", "mathacl", "pid", "ctrl_reg", "rtos_task", "custom_c"]);
      if (!validDacSrc.has(sType)) {
        return {
          ok: false,
          code: "DRC_DAC_SOURCE",
          reason: `DAC12 data input (${dstNode.label}.data) expects numeric sample data or waveform task, not ${srcNode.label}.${srcPort.label}.`
        };
      }
    }
    if (dType === "delay" && dId === "in" && multiBitSources.has(sType)) {
      return {
        ok: false,
        code: "DRC_DELAY_SOURCE",
        reason: `Delay enable input (${dstNode.label}.en) expects a 1-bit enable/task signal, not multi-bit ${srcNode.label}.${srcPort.label}.`
      };
    }
  }
  return { ok: true };
}
function checkWireCompatibility(graph, aNode, aPort, bNode, bPort, ignoreEdgeId) {
  if (aNode.id === bNode.id) {
    return {
      allowed: false,
      severity: "error",
      code: "DRC_SELF_LOOP",
      message: `Cannot wire ${aNode.label}.${aPort.label} back to the same block (${bNode.label}.${bPort.label}).`
    };
  }
  if (aPort.direction === bPort.direction) {
    return {
      allowed: false,
      severity: "error",
      code: "DRC_DIR_MISMATCH",
      message: aPort.direction === "out" ? `Output contention: cannot connect two OUTPUT ports (${aNode.label}.${aPort.label} \u2194 ${bNode.label}.${bPort.label}).` : `Invalid wire: cannot connect two INPUT ports (${aNode.label}.${aPort.label} \u2194 ${bNode.label}.${bPort.label}).`
    };
  }
  const srcNode = aPort.direction === "out" ? aNode : bNode;
  const srcPort = aPort.direction === "out" ? aPort : bPort;
  const dstNode = aPort.direction === "in" ? aNode : bNode;
  const dstPort = aPort.direction === "in" ? aPort : bPort;
  const duplicate = graph.edges.some(
    (e) => e.id !== ignoreEdgeId && e.sourceNodeId === srcNode.id && e.sourcePortId === srcPort.id && e.targetNodeId === dstNode.id && e.targetPortId === dstPort.id
  );
  if (duplicate) {
    return {
      allowed: false,
      severity: "warning",
      code: "DRC_DUPLICATE_WIRE",
      message: `Connection ${srcNode.label}.${srcPort.label} \u2192 ${dstNode.label}.${dstPort.label} already exists.`
    };
  }
  const dom = isDomainCompatible(srcNode, srcPort, dstNode, dstPort);
  if (!dom.ok) {
    return {
      allowed: false,
      severity: "error",
      code: "DRC_DOMAIN_MISMATCH",
      message: dom.reason || "Incompatible signal domains."
    };
  }
  const existingDrivers = graph.edges.filter(
    (e) => e.id !== ignoreEdgeId && e.targetNodeId === dstNode.id && e.targetPortId === dstPort.id
  );
  if (existingDrivers.length > 0) {
    return {
      allowed: false,
      severity: "error",
      code: "DRC_MULTI_DRIVER",
      message: `Multi-driver conflict on input ${dstNode.label}.${dstPort.label}: already driven by another wire.`
    };
  }
  const sem = checkSignalSemantics(srcNode, srcPort, dstNode, dstPort);
  if (!sem.ok) {
    return {
      allowed: false,
      severity: "error",
      code: sem.code || "DRC_SIGNAL_MISMATCH",
      message: sem.reason || "Incompatible signal connection."
    };
  }
  return {
    allowed: true,
    severity: dom.warning ? "warning" : "ok",
    code: "DRC_OK",
    message: dom.warning || `Compatible (${srcPort.domain.toUpperCase()}): ${srcNode.label}.${srcPort.label} \u2192 ${dstNode.label}.${dstPort.label}`,
    canonicalDirection: {
      sourceNodeId: srcNode.id,
      sourcePortId: srcPort.id,
      targetNodeId: dstNode.id,
      targetPortId: dstPort.id,
      domain: srcPort.domain
    }
  };
}
function runSchematicDRC(graph) {
  const errors = [];
  const warnings = [];
  const errorEdgeIds = /* @__PURE__ */ new Set();
  const warningEdgeIds = /* @__PURE__ */ new Set();
  const errorNodeIds = /* @__PURE__ */ new Set();
  const warningNodeIds = /* @__PURE__ */ new Set();
  const conflictPins = /* @__PURE__ */ new Set();
  const nodeMap = new Map(graph.nodes.map((n) => [n.id, n]));
  const hasSysTick = graph.nodes.some((n) => n.type === "systick");
  const mainClock = graph.nodes.find((n) => n.type === "sysclock");
  const mclkMhz = Number(mainClock?.params.mclkMhz ?? 80);
  const busClkMhz = mclkMhz > 32 && mainClock?.params.source !== "SYSOSC" ? mclkMhz / 2 : Math.min(32, mclkMhz);
  const pushErr = (code, message, opts) => {
    const entry = {
      id: `drc-${code}-${errors.length + 1}`,
      severity: "error",
      source: opts?.source || "drc",
      code,
      message,
      ...opts
    };
    errors.push(entry);
    if (opts?.edgeId) errorEdgeIds.add(opts.edgeId);
    if (opts?.nodeId) errorNodeIds.add(opts.nodeId);
    if (opts?.pin) conflictPins.add(opts.pin.toUpperCase());
  };
  const pushWarn = (code, message, opts) => {
    const entry = {
      id: `drc-${code}-${warnings.length + 1}`,
      severity: "warning",
      source: opts?.source || "drc",
      code,
      message,
      ...opts
    };
    warnings.push(entry);
    if (opts?.edgeId) warningEdgeIds.add(opts.edgeId);
    if (opts?.nodeId) warningNodeIds.add(opts.nodeId);
  };
  const driversByTarget = /* @__PURE__ */ new Map();
  for (const edge of graph.edges) {
    const srcNode = nodeMap.get(edge.sourceNodeId);
    const dstNode = nodeMap.get(edge.targetNodeId);
    if (!srcNode || !dstNode) {
      pushErr("DRC_DANGLING_WIRE", `Dangling wire ${edge.id}: endpoint block no longer exists.`, { edgeId: edge.id });
      continue;
    }
    const srcPort = getNodeGeometry(srcNode).ports.find((p) => p.id === edge.sourcePortId);
    const dstPort = getNodeGeometry(dstNode).ports.find((p) => p.id === edge.targetPortId);
    if (!srcPort || !dstPort) {
      pushErr(
        "DRC_MISSING_PORT",
        `Wire ${srcNode.label}.${edge.sourcePortId} \u2192 ${dstNode.label}.${edge.targetPortId} references an invalid port.`,
        { edgeId: edge.id, nodeId: srcNode.id }
      );
      continue;
    }
    const compat = checkWireCompatibility(graph, srcNode, srcPort, dstNode, dstPort, edge.id);
    if (!compat.allowed) {
      pushErr(compat.code, compat.message, { edgeId: edge.id, nodeId: dstNode.id });
    } else if (edge.sourceNodeId !== compat.canonicalDirection?.sourceNodeId) {
      pushErr("DRC_REVERSED_WIRE", `Reversed wire direction on ${srcNode.label}.${srcPort.label} \u2192 ${dstNode.label}.${dstPort.label}.`, {
        edgeId: edge.id
      });
    }
    const targetKey = `${dstNode.id}:${dstPort.id}`;
    const list = driversByTarget.get(targetKey) ?? [];
    list.push(edge.id);
    driversByTarget.set(targetKey, list);
  }
  for (const [key, edgeIds] of driversByTarget.entries()) {
    if (edgeIds.length > 1) {
      const [nid, pid] = key.split(":");
      const node = nodeMap.get(nid);
      for (const eid of edgeIds) {
        pushErr("DRC_MULTI_DRIVER", `Multiple drivers connected to input ${node?.label || nid}.${pid}.`, {
          edgeId: eid,
          nodeId: nid
        });
      }
    }
  }
  const pinOwners = /* @__PURE__ */ new Map();
  const instanceOwners = /* @__PURE__ */ new Map();
  const cIdentOwners = /* @__PURE__ */ new Map();
  for (const node of graph.nodes) {
    const ident = node.label.replace(/[^a-zA-Z0-9_]/g, "_").replace(/^(\d)/, "_$1").toUpperCase();
    const identList = cIdentOwners.get(ident) ?? [];
    identList.push(node);
    cIdentOwners.set(ident, identList);
    if (SINGLE_INSTANCE_PREFIXES.has(node.type)) {
      const instKey = node.type === "sysclock" || node.type === "systick" || node.type === "rtc" ? node.type.toUpperCase() : node.type === "dma" ? String(node.params.channel || "DMA_CH0").toUpperCase() : String(node.params.instance || "").toUpperCase();
      if (instKey) {
        const list = instanceOwners.get(instKey) ?? [];
        list.push(node);
        instanceOwners.set(instKey, list);
      }
    }
    if (node.type.startsWith("pin_")) {
      const pin = String(node.pin || node.params.pin || "").trim().toUpperCase();
      const sig = String(node.signal || node.params.signal || "").trim().toUpperCase();
      if (!pin) {
        pushErr("DRC_MISSING_PIN", `Pin block ${node.label} has no physical MSPM0G3507 pin assigned.`, {
          nodeId: node.id,
          source: "pin_planner"
        });
      } else {
        const owners = pinOwners.get(pin) ?? [];
        owners.push(node);
        pinOwners.set(pin, owners);
        const mux = getPinMuxInfo(pin);
        if (!mux) {
          pushErr("DRC_INVALID_PIN", `Pin '${pin}' on ${node.label} is not a valid exposed GPIO pad on WeAct Studio MSPM0G3507SRHB.`, {
            nodeId: node.id,
            pin,
            source: "pin_planner"
          });
        } else if (sig) {
          const entry = resolvePinSignalMacro(pin, sig);
          if (!entry) {
            pushErr(
              "DRC_INVALID_PINMUX",
              `Pinmux error: ${pin} does NOT support signal '${sig}' on MSPM0G3507SRHB (${node.label}). Valid: ${mux.signals.map((s) => s.signal).join(", ")}.`,
              { nodeId: node.id, pin, source: "pin_planner" }
            );
          } else {
            if (node.type === "pin_analog_in" && entry.kind !== "analog") {
              pushErr("DRC_SIGNAL_TYPE", `${node.label} is Analog Input Pin, but '${sig}' is ${entry.kind.toUpperCase()}.`, {
                nodeId: node.id,
                pin,
                source: "pin_planner"
              });
            } else if (node.type === "pin_pwm_out" && entry.kind !== "pwm") {
              pushErr("DRC_SIGNAL_TYPE", `${node.label} is PWM Output Pin, but '${sig}' is not a timer CCP output.`, {
                nodeId: node.id,
                pin,
                source: "pin_planner"
              });
            } else if (node.type === "pin_uart" && !entry.kind.startsWith("uart")) {
              pushErr("DRC_SIGNAL_TYPE", `${node.label} is UART Pin, but '${sig}' is not a UART function.`, {
                nodeId: node.id,
                pin,
                source: "pin_planner"
              });
            } else if (node.type === "pin_uart_rx" && entry.kind !== "uart_rx") {
              pushErr("DRC_SIGNAL_TYPE", `${node.label} is UART RX Pin, but '${sig}' is not a UART RX function.`, {
                nodeId: node.id,
                pin,
                source: "pin_planner"
              });
            } else if (node.type === "pin_i2c" && entry.kind !== "i2c") {
              pushErr("DRC_SIGNAL_TYPE", `${node.label} is I2C Pin, but '${sig}' is not an I2C function.`, {
                nodeId: node.id,
                pin,
                source: "pin_planner"
              });
            } else if (node.type === "pin_spi" && entry.kind !== "spi") {
              pushErr("DRC_SIGNAL_TYPE", `${node.label} is SPI Pin, but '${sig}' is not an SPI function.`, {
                nodeId: node.id,
                pin,
                source: "pin_planner"
              });
            } else if (node.type === "pin_mcan_tx" && entry.kind !== "mcan_tx") {
              pushErr("DRC_SIGNAL_TYPE", `${node.label} is CAN-FD TX Pin, but '${sig}' is not CANFD0_TX.`, {
                nodeId: node.id,
                pin,
                source: "pin_planner"
              });
            } else if (node.type === "pin_mcan_rx" && entry.kind !== "mcan_rx") {
              pushErr("DRC_SIGNAL_TYPE", `${node.label} is CAN-FD RX Pin, but '${sig}' is not CANFD0_RX.`, {
                nodeId: node.id,
                pin,
                source: "pin_planner"
              });
            }
          }
        }
        if ((pin === "PA19" || pin === "PA20") && sig !== "SWDIO" && sig !== "SWCLK") {
          pushWarn("DRC_SWD_PIN", `${node.label} uses ${pin}, which shares the WeAct SWD debug header. Reprogramming may require BSL recovery.`, {
            nodeId: node.id,
            pin,
            source: "pin_planner"
          });
        }
      }
    }
    if (node.type === "opa") {
      if (node.params.mode === "PGA" && String(node.params.gain) === "1") {
        pushWarn("DRC_OPA_GAIN1", `${node.label}: PGA mode with 1x gain uses Unity Buffer topology (NSEL=OUTPUT, MSEL=OPEN). Consider setting Topology to Unity Buffer.`, {
          nodeId: node.id
        });
      }
    } else if (node.type === "adc12") {
      const ch = Number(node.params.channel ?? 0);
      if (!Number.isInteger(ch) || ch < 0 || ch > 12) {
        pushErr("DRC_ADC_CHAN", `${node.label}: ADC channel ${ch} out of valid range (0\u201312).`, { nodeId: node.id });
      }
      if (node.params.vrefSource === "VREF_INTERNAL" && !graph.nodes.some((n) => n.type === "vref")) {
        pushWarn("DRC_ADC_VREF", `${node.label} selects Internal VREF, but no Vref block is placed on the schematic (default 1.4V VREF will not be initialized).`, {
          nodeId: node.id
        });
      }
    } else if (node.type === "pwm_timer") {
      const duty = Number(node.params.dutyPct ?? 50);
      const freq = Number(node.params.freqHz ?? 1e4);
      if (duty < 0 || duty > 100) {
        pushErr("DRC_PWM_DUTY", `${node.label}: Duty cycle ${duty}% must be between 0% and 100%.`, { nodeId: node.id });
      }
      const periodCounts = busClkMhz * 1e6 / Math.max(1, freq);
      if (periodCounts < 2) {
        pushErr("DRC_PWM_FREQ", `${node.label}: Carrier ${freq} Hz exceeds BUSCLK (${busClkMhz} MHz) timer limit.`, { nodeId: node.id });
      } else if (periodCounts > 65535) {
        pushWarn("DRC_PWM_PRESCALE", `${node.label}: ${freq} Hz requires prescaler division on 16-bit timer at ${busClkMhz} MHz BUSCLK.`, { nodeId: node.id });
      }
    } else if (node.type === "timer_g") {
      const periodMs = Number(node.params.periodMs ?? 100);
      if (periodMs <= 0) {
        pushErr("DRC_TIMER_PERIOD", `${node.label}: Period must be > 0 ms.`, { nodeId: node.id });
      }
    } else if (node.type === "spi") {
      const mhz = Number(node.params.bitRateMhz ?? 4);
      if (mhz > busClkMhz / 2) {
        pushWarn("DRC_SPI_SPEED", `${node.label}: SPI ${mhz} MHz exceeds max BUSCLK/2 (${(busClkMhz / 2).toFixed(1)} MHz).`, { nodeId: node.id });
      }
    } else if (node.type === "rtos_task" && !hasSysTick) {
      pushWarn("DRC_TASK_NO_SYSTICK", `${node.label} requires a SysTick block on the schematic to drive g_systick_ms.`, {
        nodeId: node.id
      });
    } else if (node.type === "ctrl_reg") {
      const val = String(node.params.initValue ?? "0").trim();
      if (!/^(0x[0-9a-fA-F]+|\d+)$/.test(val)) {
        pushErr("DRC_INVALID_LITERAL", `${node.label}: Reset value '${val}' must be a valid decimal or hex literal (e.g. 0x00).`, { nodeId: node.id });
      }
    } else if (node.type === "pin_pwm_out") {
      const incoming = graph.edges.filter((e) => e.targetNodeId === node.id);
      for (const edge of incoming) {
        const src = nodeMap.get(edge.sourceNodeId);
        if (src?.type === "pwm_timer") {
          const pwmInst = String(src.params.instance || "TIMA0").toUpperCase();
          const pinSig = String(node.signal || node.params.signal || "").toUpperCase();
          if (pinSig && !pinSig.startsWith(pwmInst)) {
            pushErr(
              "DRC_PWM_INSTANCE_MISMATCH",
              `Peripheral mismatch: ${src.label} uses ${pwmInst}, but ${node.label} is mapped to ${pinSig}.`,
              { edgeId: edge.id, nodeId: node.id, pin: String(node.pin || node.params.pin || "") }
            );
          } else if (pinSig) {
            const expectedCc = edge.sourcePortId === "pwm1" ? "_C1" : src.params.ccChannel === "CC1" ? "_C1" : "_C0";
            if (!pinSig.endsWith(expectedCc)) {
              pushErr(
                "DRC_PWM_CHANNEL_MISMATCH",
                `PWM channel mismatch: ${src.label}.${edge.sourcePortId} expects *${expectedCc}, but ${node.label} is mapped to ${pinSig}.`,
                { edgeId: edge.id, nodeId: node.id, pin: String(node.pin || node.params.pin || "") }
              );
            }
          }
        }
      }
    } else if (node.type === "pin_uart") {
      const incoming = graph.edges.filter((e) => e.targetNodeId === node.id);
      for (const edge of incoming) {
        const src = nodeMap.get(edge.sourceNodeId);
        if (src?.type === "uart") {
          const uartInst = String(src.params.instance || "UART0").toUpperCase();
          const pinSig = String(node.signal || node.params.signal || "").toUpperCase();
          if (pinSig && !pinSig.startsWith(uartInst)) {
            pushErr(
              "DRC_UART_INSTANCE_MISMATCH",
              `Peripheral mismatch: ${src.label} uses ${uartInst}, but ${node.label} is mapped to ${pinSig}.`,
              { edgeId: edge.id, nodeId: node.id, pin: String(node.pin || node.params.pin || "") }
            );
          } else if (pinSig && !pinSig.endsWith("_TX") && !pinSig.endsWith("_RTS")) {
            pushErr(
              "DRC_UART_DIR_MISMATCH",
              `Direction mismatch: ${src.label}.tx cannot drive ${pinSig} on ${node.label}. Select a UART TX pin.`,
              { edgeId: edge.id, nodeId: node.id, pin: String(node.pin || node.params.pin || "") }
            );
          }
        }
      }
    } else if (node.type === "pin_uart_rx") {
      const outgoing = graph.edges.filter((e) => e.sourceNodeId === node.id);
      for (const edge of outgoing) {
        const dst = nodeMap.get(edge.targetNodeId);
        if (dst?.type === "uart") {
          const uartInst = String(dst.params.instance || "UART0").toUpperCase();
          const pinSig = String(node.signal || node.params.signal || "").toUpperCase();
          if (pinSig && !pinSig.startsWith(uartInst)) {
            pushErr(
              "DRC_UART_INSTANCE_MISMATCH",
              `Peripheral mismatch: ${dst.label} uses ${uartInst}, but ${node.label} is mapped to ${pinSig}.`,
              { edgeId: edge.id, nodeId: node.id, pin: String(node.pin || node.params.pin || "") }
            );
          }
        }
      }
    } else if (node.type === "pin_i2c") {
      const incoming = graph.edges.filter((e) => e.targetNodeId === node.id);
      for (const edge of incoming) {
        const src = nodeMap.get(edge.sourceNodeId);
        if (src?.type === "i2c") {
          const inst = String(src.params.instance || "I2C0").toUpperCase();
          const pinSig = String(node.signal || node.params.signal || "").toUpperCase();
          if (pinSig && !pinSig.startsWith(inst)) {
            pushErr(
              "DRC_I2C_INSTANCE_MISMATCH",
              `Peripheral mismatch: ${src.label} uses ${inst}, but ${node.label} is mapped to ${pinSig}.`,
              { edgeId: edge.id, nodeId: node.id, pin: String(node.pin || node.params.pin || "") }
            );
          }
        }
      }
    } else if (node.type === "pin_spi") {
      const incoming = graph.edges.filter((e) => e.targetNodeId === node.id);
      for (const edge of incoming) {
        const src = nodeMap.get(edge.sourceNodeId);
        if (src?.type === "spi") {
          const inst = String(src.params.instance || "SPI0").toUpperCase();
          const pinSig = String(node.signal || node.params.signal || "").toUpperCase();
          if (pinSig && !pinSig.startsWith(inst)) {
            pushErr(
              "DRC_SPI_INSTANCE_MISMATCH",
              `Peripheral mismatch: ${src.label} uses ${inst}, but ${node.label} is mapped to ${pinSig}.`,
              { edgeId: edge.id, nodeId: node.id, pin: String(node.pin || node.params.pin || "") }
            );
          }
        }
      }
    } else if (node.type === "pin_mcan_tx") {
      const pinSig = String(node.signal || node.params.signal || "").toUpperCase();
      if (pinSig && pinSig !== "CANFD0_TX") {
        pushErr("DRC_MCAN_SIGNAL_MISMATCH", `${node.label} must be mapped to CANFD0_TX, not ${pinSig}.`, {
          nodeId: node.id,
          pin: String(node.pin || node.params.pin || "")
        });
      }
    } else if (node.type === "pin_mcan_rx") {
      const pinSig = String(node.signal || node.params.signal || "").toUpperCase();
      if (pinSig && pinSig !== "CANFD0_RX") {
        pushErr("DRC_MCAN_SIGNAL_MISMATCH", `${node.label} must be mapped to CANFD0_RX, not ${pinSig}.`, {
          nodeId: node.id,
          pin: String(node.pin || node.params.pin || "")
        });
      }
    } else if (node.type === "pin_analog_in") {
      const pinSig = String(node.signal || node.params.signal || "").toUpperCase();
      const outgoing = graph.edges.filter((e) => e.sourceNodeId === node.id);
      for (const edge of outgoing) {
        const dst = nodeMap.get(edge.targetNodeId);
        if (dst && (dst.type === "adc12" || dst.type === "opa" || dst.type === "comp")) {
          const inst = String(dst.params.instance || "").toUpperCase();
          const sigPrefix = pinSig.split("_")[0];
          if (inst && sigPrefix && (dst.type === "adc12" && sigPrefix.startsWith("ADC") || dst.type === "opa" && sigPrefix.startsWith("OPA") || dst.type === "comp" && sigPrefix.startsWith("COMP")) && sigPrefix !== inst) {
            pushErr(
              "DRC_ANALOG_INSTANCE_MISMATCH",
              `Peripheral mismatch: ${node.label} uses ${pinSig}, but connected block ${dst.label} is configured as ${inst}.`,
              { edgeId: edge.id, nodeId: node.id, pin: String(node.pin || node.params.pin || "") }
            );
          }
        }
      }
    }
    const hasInput = (portId) => graph.edges.some((e) => e.targetNodeId === node.id && e.targetPortId === portId);
    if (node.type === "adc12" && !hasInput("v_in_pos")) {
      pushWarn("DRC_FLOATING_INPUT", `${node.label}.v_in+ is unconnected.`, { nodeId: node.id });
    }
    if (node.type === "opa" && !hasInput("in_pos")) {
      pushWarn("DRC_FLOATING_INPUT", `${node.label}.+ is unconnected.`, { nodeId: node.id });
    }
    if (node.type === "filter_lp" && !hasInput("in")) {
      pushWarn("DRC_FLOATING_INPUT", `${node.label}.in is unconnected.`, { nodeId: node.id });
    }
    if (node.type === "compare" && !hasInput("in")) {
      pushWarn("DRC_FLOATING_INPUT", `${node.label}.in is unconnected.`, { nodeId: node.id });
    }
    if (node.type === "pid" && (!hasInput("sp") || !hasInput("fb"))) {
      pushWarn("DRC_FLOATING_INPUT", `${node.label} has unconnected setpoint/feedback input.`, { nodeId: node.id });
    }
    if ((node.type === "pin_digital_out" || node.type === "pin_pwm_out") && !hasInput("in")) {
      pushWarn("DRC_FLOATING_PIN", `Output pin ${node.label} has no driving block connected.`, {
        nodeId: node.id,
        pin: String(node.pin || node.params.pin || "")
      });
    }
  }
  for (const [pin, nodes] of pinOwners.entries()) {
    if (nodes.length > 1) {
      for (const n of nodes) {
        errorNodeIds.add(n.id);
      }
      pushErr(
        "DRC_PIN_CONFLICT",
        `Pin conflict on ${pin}: assigned to ${nodes.map((n) => `${n.label} (${n.signal || n.params.signal || "GPIO"})`).join(" and ")}.`,
        { pin, source: "pin_planner", nodeId: nodes[0].id }
      );
    }
  }
  for (const [inst, nodes] of instanceOwners.entries()) {
    if (nodes.length > 1) {
      for (const n of nodes) errorNodeIds.add(n.id);
      pushErr(
        "DRC_INSTANCE_CONFLICT",
        `Hardware instance conflict on ${inst}: used by ${nodes.map((n) => n.label).join(" and ")}.`,
        { nodeId: nodes[0].id }
      );
    }
  }
  for (const [ident, nodes] of cIdentOwners.entries()) {
    if (nodes.length > 1) {
      for (const n of nodes) errorNodeIds.add(n.id);
      pushErr(
        "DRC_SYMBOL_DUPLICATE",
        `Duplicate C identifier '${ident}': rename one of ${nodes.map((n) => n.label).join(", ")}.`,
        { nodeId: nodes[0].id }
      );
    }
  }
  const execRegions = graph.nodes.filter((n) => n.type === "exec_region");
  const mainLoops = execRegions.filter((r) => String(r.params.regionKind || "main_loop") === "main_loop");
  const initRegions = execRegions.filter((r) => String(r.params.regionKind || "main_loop") === "init");
  const regionById = new Map(execRegions.map((r) => [r.id, r]));
  if (mainLoops.length > 1) {
    for (const r of mainLoops) errorNodeIds.add(r.id);
    pushErr(
      "DRC_MULTI_MAIN_LOOP",
      `Only one Main Loop (while 1) region is allowed. Found ${mainLoops.length}: ${mainLoops.map((r) => r.label).join(", ")}.`,
      { nodeId: mainLoops[0].id }
    );
  }
  if (initRegions.length > 1) {
    for (const r of initRegions) errorNodeIds.add(r.id);
    pushErr(
      "DRC_MULTI_INIT_REGION",
      `Only one Init / Setup region is allowed. Found ${initRegions.length}: ${initRegions.map((r) => r.label).join(", ")}.`,
      { nodeId: initRegions[0].id }
    );
  }
  for (const r of execRegions) {
    const kind = String(r.params.regionKind || "main_loop");
    if (kind === "sub_loop") {
      const mode = String(r.params.loopMode || "count");
      if (mode === "count") {
        const count = Number(r.params.loopCount ?? 1);
        if (!Number.isInteger(count) || count < 1) {
          pushErr("DRC_LOOP_COUNT", `Sub-Loop ${r.label}: Repeat Count (N) must be an integer >= 1.`, { nodeId: r.id });
        }
      } else {
        const cond = String(r.params.loopCond || "").trim();
        if (!cond) {
          pushErr("DRC_LOOP_COND", `Sub-Loop ${r.label}: While Condition cannot be empty.`, { nodeId: r.id });
        }
        const maxIter = Number(r.params.maxIterations ?? 0);
        if (maxIter === 0) {
          pushWarn(
            "DRC_LOOP_UNBOUNDED",
            `Sub-Loop ${r.label}: Safety Max Iterations is 0 (unlimited). Ensure the condition eventually becomes false.`,
            { nodeId: r.id }
          );
        }
      }
    }
  }
  const callNodes = graph.nodes.filter((n) => n.type === "call_region");
  const subLoopEdges = /* @__PURE__ */ new Map();
  for (const call of callNodes) {
    const targetId = String(call.params.targetRegion || "").trim();
    if (!targetId) {
      pushErr("DRC_CALL_TARGET_MISSING", `${call.label}: Select a target Sub-Loop region to call.`, { nodeId: call.id });
      continue;
    }
    const target = regionById.get(targetId);
    if (!target) {
      pushErr("DRC_CALL_TARGET_MISSING", `${call.label}: Target Sub-Loop '${targetId}' no longer exists.`, { nodeId: call.id });
      continue;
    }
    if (String(target.params.regionKind || "main_loop") !== "sub_loop") {
      pushErr(
        "DRC_CALL_INVALID_TARGET",
        `${call.label}: Target '${target.label}' must be a Sub-Loop region (not ${String(target.params.regionKind || "main_loop")}).`,
        { nodeId: call.id }
      );
      continue;
    }
    const enclosing = getNodeExecutionRegion(graph, call);
    if (enclosing && String(enclosing.params.regionKind || "main_loop") === "sub_loop") {
      const list = subLoopEdges.get(enclosing.id) ?? [];
      list.push(target.id);
      subLoopEdges.set(enclosing.id, list);
    }
  }
  const visitState = /* @__PURE__ */ new Map();
  const dfsCycle = (id, stack) => {
    visitState.set(id, 1);
    const nexts = subLoopEdges.get(id) ?? [];
    for (const nxt of nexts) {
      const st = visitState.get(nxt) ?? 0;
      if (st === 1) {
        const cycleIds = stack.slice(stack.indexOf(nxt)).concat(nxt);
        const cycleLabels = cycleIds.map((cid) => regionById.get(cid)?.label || cid).join(" \u2192 ");
        for (const cid of cycleIds) errorNodeIds.add(cid);
        pushErr("DRC_CALL_CYCLE", `Recursive Sub-Loop call cycle detected: ${cycleLabels}.`, { nodeId: nxt });
      } else if (st === 0) {
        dfsCycle(nxt, [...stack, nxt]);
      }
    }
    visitState.set(id, 2);
  };
  for (const r of execRegions) {
    if (String(r.params.regionKind || "main_loop") === "sub_loop" && (visitState.get(r.id) ?? 0) === 0) {
      dfsCycle(r.id, [r.id]);
    }
  }
  for (const node of graph.nodes) {
    if (node.type === "custom_c") {
      const { inputs, outputs } = parseCustomCPorts(node.params);
      const hasExplicitIo = typeof node.params.inputsJson === "string" || typeof node.params.outputsJson === "string";
      const diags = checkCSyntax(String(node.params.code || ""), inputs, outputs);
      for (const d of diags) {
        if (d.severity === "error") {
          errorNodeIds.add(node.id);
          pushErr("DRC_CUSTOM_C_SYNTAX", `${node.label} (line ${d.line}): ${d.message}`, {
            nodeId: node.id,
            line: d.line,
            source: "compiler"
          });
        } else if (d.severity === "warning" && hasExplicitIo) {
          warningNodeIds.add(node.id);
          pushWarn("DRC_CUSTOM_C_WARN", `${node.label} (line ${d.line}): ${d.message}`, {
            nodeId: node.id,
            line: d.line,
            source: "compiler"
          });
        }
      }
    } else if (node.type === "rtos_task" || node.type === "isr_event") {
      const bodyKey = node.type === "rtos_task" ? "taskCode" : "handlerCode";
      const code = String(node.params[bodyKey] || "");
      if (!code.trim()) continue;
      const diags = checkCSyntax(code, [], []);
      for (const d of diags) {
        if (d.severity === "error") {
          errorNodeIds.add(node.id);
          pushErr(
            node.type === "rtos_task" ? "DRC_TASK_C_SYNTAX" : "DRC_ISR_C_SYNTAX",
            `${node.label} (line ${d.line}): ${d.message}`,
            {
              nodeId: node.id,
              line: d.line,
              source: "compiler"
            }
          );
        }
      }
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
    conflictPins
  };
}

// shared/generator.ts
function sanitizeCIdent(name) {
  const cleaned = name.replace(/[^a-zA-Z0-9_]/g, "_").replace(/^(\d)/, "_$1");
  return cleaned.length > 0 ? cleaned : "BLOCK";
}
function sanitizeCLiteral(raw) {
  const s = raw.trim();
  if (/^(0x[0-9a-fA-F]+|\d+)$/.test(s)) return s;
  return "0U";
}
function pinToIomuxDefine(pin) {
  return getPinMuxInfo(pin)?.pincm || "IOMUX_PINCM1";
}
function pinToDlPin(pin) {
  const info = getPinMuxInfo(pin);
  return info ? `DL_GPIO_PIN_${info.dioNum}` : "DL_GPIO_PIN_0";
}
function pinToSignalPf(pin, signal) {
  const resolved = resolvePinSignalMacro(pin, signal);
  if (resolved) return resolved.pfMacro;
  const info = getPinMuxInfo(pin);
  return `${info?.pincm || "IOMUX_PINCM1"}_PF_UNCONNECTED`;
}
function extractPinAssignments(projectId, graph) {
  const assignments = [];
  for (const node of graph.nodes) {
    const pin = typeof node.pin === "string" && node.pin.trim() ? node.pin.trim().toUpperCase() : typeof node.params.pin === "string" && node.params.pin.trim() ? node.params.pin.trim().toUpperCase() : "";
    if (!pin) continue;
    const signal = typeof node.signal === "string" && node.signal.trim() ? node.signal.trim() : typeof node.params.signal === "string" && node.params.signal.trim() ? node.params.signal.trim() : "GPIO";
    const peripheral = node.peripheral || (signal.includes("_") ? signal.split("_")[0] : "GPIO");
    const def = getComponentDef(node.type);
    const direction = node.direction || (node.type.includes("in") ? "INPUT" : node.type.includes("out") || node.type.includes("uart") ? "OUTPUT" : "BIDIR");
    const label = typeof node.params.comment === "string" && node.params.comment.trim() ? node.params.comment.trim() : def?.shortName || node.label;
    assignments.push({
      projectId,
      pinName: pin,
      peripheral,
      signal,
      direction,
      label,
      isLocked: true
    });
  }
  return assignments.sort((a2, b) => a2.pinName.localeCompare(b.pinName));
}
function getConnectedTargets(graph, sourceNodeId, sourcePortId) {
  const nodeMap = new Map(graph.nodes.map((n) => [n.id, n]));
  return graph.edges.filter((e) => e.sourceNodeId === sourceNodeId && (!sourcePortId || e.sourcePortId === sourcePortId)).map((e) => nodeMap.get(e.targetNodeId)).filter((n) => Boolean(n));
}
function getConnectedSources(graph, targetNodeId, targetPortId) {
  const nodeMap = new Map(graph.nodes.map((n) => [n.id, n]));
  return graph.edges.filter((e) => e.targetNodeId === targetNodeId && (!targetPortId || e.targetPortId === targetPortId)).map((e) => nodeMap.get(e.sourceNodeId)).filter((n) => Boolean(n));
}
function computeSyspllConfig(targetMhz) {
  const clamped = Math.min(80, Math.max(40, Math.round(targetMhz)));
  if (clamped >= 76) return { qdiv: 9, vcoMhz: 160, actualMhz: 80 };
  if (clamped >= 60) return { qdiv: 7, vcoMhz: 128, actualMhz: 64 };
  if (clamped >= 44) return { qdiv: 5, vcoMhz: 96, actualMhz: 48 };
  return { qdiv: 4, vcoMhz: 80, actualMhz: 40 };
}
function computeTimerDivider(clockHz, periodMs) {
  const divs = [1, 2, 3, 4, 5, 6, 7, 8];
  for (const d of divs) {
    const baseHz = clockHz / d;
    const totalTicks = baseHz / 1e3 * periodMs;
    const prescale = Math.max(1, Math.ceil(totalTicks / 65535));
    if (prescale <= 256) {
      const loadVal = Math.min(65535, Math.max(1, Math.round(totalTicks / prescale) - 1));
      return { divRatioEnum: `DL_TIMER_CLOCK_DIVIDE_${d}`, prescale: prescale - 1, loadVal };
    }
  }
  return { divRatioEnum: "DL_TIMER_CLOCK_DIVIDE_8", prescale: 255, loadVal: 65535 };
}
function mapDacSampleRate(ksps) {
  const n = Number(ksps);
  if (n >= 1e3) return "DL_DAC12_SAMPLES_PER_SECOND_1M";
  if (n >= 500) return "DL_DAC12_SAMPLES_PER_SECOND_500K";
  if (n >= 200) return "DL_DAC12_SAMPLES_PER_SECOND_200K";
  if (n >= 100) return "DL_DAC12_SAMPLES_PER_SECOND_100K";
  if (n >= 16) return "DL_DAC12_SAMPLES_PER_SECOND_16K";
  if (n >= 8) return "DL_DAC12_SAMPLES_PER_SECOND_8K";
  if (n >= 4) return "DL_DAC12_SAMPLES_PER_SECOND_4K";
  if (n >= 2) return "DL_DAC12_SAMPLES_PER_SECOND_2K";
  return "DL_DAC12_SAMPLES_PER_SECOND_1K";
}
function mapDmaTrigger(src) {
  switch (src) {
    case "ADC1":
      return { enumName: "DMA_ADC1_EVT_GEN_BD_TRIG", triggerType: "DL_DMA_TRIGGER_TYPE_EXTERNAL" };
    case "UART0_TX":
      return { enumName: "DMA_UART0_TX_TRIG", triggerType: "DL_DMA_TRIGGER_TYPE_EXTERNAL" };
    case "UART0_RX":
      return { enumName: "DMA_UART0_RX_TRIG", triggerType: "DL_DMA_TRIGGER_TYPE_EXTERNAL" };
    case "SPI0_TX":
      return { enumName: "DMA_SPI0_TX_TRIG", triggerType: "DL_DMA_TRIGGER_TYPE_EXTERNAL" };
    case "SOFTWARE":
      return { enumName: "DMA_SW_TRIG", triggerType: "DL_DMA_TRIGGER_TYPE_INTERNAL" };
    default:
      return { enumName: "DMA_ADC0_EVT_GEN_BD_TRIG", triggerType: "DL_DMA_TRIGGER_TYPE_EXTERNAL" };
  }
}
function generateProjectCode(projectName, graph) {
  const drc = runSchematicDRC(graph);
  const clockNodes = graph.nodes.filter((n) => n.type === "sysclock");
  const vrefNodes = graph.nodes.filter((n) => n.type === "vref");
  const opaNodes = graph.nodes.filter((n) => n.type === "opa");
  const adcNodes = graph.nodes.filter((n) => n.type === "adc12");
  const dacNodes = graph.nodes.filter((n) => n.type === "dac12");
  const compNodes = graph.nodes.filter((n) => n.type === "comp");
  const timerNodes = graph.nodes.filter((n) => n.type === "timer_g");
  const pwmNodes = graph.nodes.filter((n) => n.type === "pwm_timer");
  const systickNodes = graph.nodes.filter((n) => n.type === "systick");
  const dmaNodes = graph.nodes.filter((n) => n.type === "dma");
  const rtcNodes = graph.nodes.filter((n) => n.type === "rtc");
  const logicNodes = graph.nodes.filter((n) => n.type === "logic_and" || n.type === "logic_or" || n.type === "logic_not");
  const ctrlRegNodes = graph.nodes.filter((n) => n.type === "ctrl_reg");
  const statRegNodes = graph.nodes.filter((n) => n.type === "stat_reg");
  const filterNodes = graph.nodes.filter((n) => n.type === "filter_lp");
  const mathaclNodes = graph.nodes.filter((n) => n.type === "mathacl");
  const pidNodes = graph.nodes.filter((n) => n.type === "pid");
  const compareNodes = graph.nodes.filter((n) => n.type === "compare");
  const uartNodes = graph.nodes.filter((n) => n.type === "uart");
  const i2cNodes = graph.nodes.filter((n) => n.type === "i2c");
  const spiNodes = graph.nodes.filter((n) => n.type === "spi");
  const mcanNodes = graph.nodes.filter((n) => n.type === "mcan");
  const isrNodes = graph.nodes.filter((n) => n.type === "isr_event");
  const taskNodes = graph.nodes.filter((n) => n.type === "rtos_task");
  const delayNodes = graph.nodes.filter((n) => n.type === "delay");
  const customCNodes = graph.nodes.filter((n) => n.type === "custom_c");
  const execRegions = graph.nodes.filter((n) => n.type === "exec_region");
  const periodicRegions = execRegions.filter((n) => n.params.regionKind === "periodic");
  const needsAdcUartTick = uartNodes.length > 0 && adcNodes.some((adc) => {
    if (getConnectedSources(graph, adc.id, "soc").some((s) => s.type === "timer_g")) return false;
    const dataTargets = getConnectedTargets(graph, adc.id, "data");
    return dataTargets.some((t) => t.type === "uart") || dataTargets.filter((t) => t.type === "filter_lp").some((f) => getConnectedTargets(graph, f.id, "out").some((u) => u.type === "uart"));
  });
  const needsSysTick = systickNodes.length > 0 || taskNodes.length > 0 || periodicRegions.length > 0 || needsAdcUartTick || delayNodes.some((d) => d.params.mode !== "BLOCKING");
  const autoSysTick = systickNodes.length === 0 && (periodicRegions.length > 0 || needsAdcUartTick);
  const pinNodes = graph.nodes.filter((n) => n.type.startsWith("pin_"));
  const assignments = extractPinAssignments("local", graph);
  const mainClock = clockNodes[0];
  const requestedMhz = Number(mainClock?.params.mclkMhz ?? 80);
  const usePll = requestedMhz > 32 && mainClock?.params.source !== "SYSOSC";
  const pll = computeSyspllConfig(requestedMhz);
  const mclkMhz = usePll ? pll.actualMhz : Math.min(32, Math.max(4, requestedMhz));
  const mclkHz = mclkMhz * 1e6;
  const busClkHz = usePll ? Math.floor(mclkHz / 2) : mclkHz;
  const gpioIrqPins = pinNodes.filter(
    (n) => n.type === "pin_digital_in" && String(n.params.interrupt || "NONE") !== "NONE"
  );
  const hLines = [
    `/*`,
    ` * Generated deterministically (1:1) by MSP Low Code Studio`,
    ` * Project: ${projectName}`,
    ` * Target:  WeAct Studio MSPM0G3507SRHB (MCLK ${mclkMhz} MHz | BUSCLK ${busClkHz / 1e6} MHz)`,
    ` * SDK:     TI MSPM0 SDK DriverLib (CCS 21.0.0 / tiarmclang)`,
    ` * DRC:     ${drc.errors.length} error(s), ${drc.warnings.length} warning(s)`,
    ` */`,
    `#ifndef ti_msp_dl_config_h`,
    `#define ti_msp_dl_config_h`,
    ``
  ];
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
  for (const node of pinNodes) {
    const id = sanitizeCIdent(node.label).toUpperCase();
    const pin = String(node.pin || node.params.pin || "PA0").toUpperCase();
    const sig = String(node.signal || node.params.signal || "GPIO_OUT");
    hLines.push(`/* Pin: ${node.label} -> ${pin} (${sig}) */`);
    hLines.push(`#define ${id}_PORT                     (GPIOA)`);
    hLines.push(`#define ${id}_PIN                      (${pinToDlPin(pin)})`);
    hLines.push(`#define ${id}_IOMUX                    (${pinToIomuxDefine(pin)})`);
    hLines.push(`#define ${id}_IOMUX_FUNC               (${pinToSignalPf(pin, sig)})`);
    hLines.push(``);
  }
  for (const node of adcNodes) {
    const id = sanitizeCIdent(node.label).toUpperCase();
    const inst = String(node.params.instance || "ADC0");
    const ch = Math.max(0, Math.min(12, Number(node.params.channel ?? 0)));
    hLines.push(`#define ${id}_INST                     (${inst})`);
    hLines.push(`#define ${id}_INST_IRQHandler          (${inst}_IRQHandler)`);
    hLines.push(`#define ${id}_INST_INT_IRQN            (${inst}_INT_IRQn)`);
    hLines.push(`#define ${id}_ADCMEM_CH0               (DL_ADC12_MEM_IDX_0)`);
    hLines.push(`#define ${id}_INPUT_CHAN               (DL_ADC12_INPUT_CHAN_${ch})`);
    hLines.push(``);
  }
  for (const node of opaNodes) {
    hLines.push(`#define ${sanitizeCIdent(node.label).toUpperCase()}_INST                     (${String(node.params.instance || "OPA0")})`);
  }
  for (const node of dacNodes) {
    hLines.push(`#define ${sanitizeCIdent(node.label).toUpperCase()}_INST                     (${String(node.params.instance || "DAC0")})`);
  }
  for (const node of compNodes) {
    const id = sanitizeCIdent(node.label).toUpperCase();
    const inst = String(node.params.instance || "COMP0");
    hLines.push(`#define ${id}_INST                     (${inst})`);
    hLines.push(`#define ${id}_INST_INT_IRQN            (${inst}_INT_IRQn)`);
  }
  if (opaNodes.length || dacNodes.length || compNodes.length) hLines.push(``);
  for (const node of timerNodes) {
    const id = sanitizeCIdent(node.label).toUpperCase();
    const inst = String(node.params.instance || "TIMG0");
    const periodMs = Math.max(1, Number(node.params.periodMs ?? 100));
    const useLf = node.params.clockSrc === "LFCLK";
    const clkHz = useLf ? 32768 : busClkHz;
    const div = computeTimerDivider(clkHz, periodMs);
    hLines.push(`#define ${id}_INST                     (${inst})`);
    hLines.push(`#define ${id}_INST_INT_IRQN            (${inst}_INT_IRQn)`);
    hLines.push(`#define ${id}_LOAD_VALUE               (${div.loadVal}U)`);
    hLines.push(``);
  }
  for (const node of pwmNodes) {
    const id = sanitizeCIdent(node.label).toUpperCase();
    const inst = String(node.params.instance || "TIMA0");
    const freqHz = Math.max(100, Number(node.params.freqHz ?? 1e4));
    const alignCenter = node.params.alignMode === "CENTER";
    const periodRaw = alignCenter ? Math.round(busClkHz / (2 * freqHz)) : Math.round(busClkHz / freqHz);
    const periodCounts = Math.max(1, Math.min(65535, periodRaw - 1));
    const dutyPct = Math.min(100, Math.max(0, Number(node.params.dutyPct ?? 50)));
    const ccVal = Math.round(periodCounts * dutyPct / 100);
    hLines.push(`#define ${id}_INST                     (${inst})`);
    hLines.push(`#define ${id}_PERIOD_COUNTS            (${periodCounts}U)`);
    hLines.push(`#define ${id}_DEFAULT_CC               (${ccVal}U)`);
    hLines.push(``);
  }
  for (const node of systickNodes) {
    const id = sanitizeCIdent(node.label).toUpperCase();
    const tickMs = Math.max(1, Number(node.params.tickMs ?? 1));
    const reload = Math.min(16777215, Math.max(1, Math.round(mclkHz / 1e3 * tickMs)));
    hLines.push(`#define ${id}_PERIOD_CYCLES            (${reload}U)`);
    hLines.push(``);
  }
  if (autoSysTick) {
    const reload = Math.min(16777215, Math.max(1, Math.round(mclkHz / 1e3)));
    hLines.push(`#define SYSTICK_AUTO_PERIOD_CYCLES       (${reload}U)`);
    hLines.push(``);
  }
  for (const node of dmaNodes) {
    const id = sanitizeCIdent(node.label).toUpperCase();
    const ch = String(node.params.channel || "DMA_CH0").replace("DMA_CH", "");
    hLines.push(`#define ${id}_CHAN_ID                  (${ch}U)`);
    hLines.push(`#define ${id}_TRANSFER_LEN             (${Math.max(1, Number(node.params.transferSize ?? 64))}U)`);
    hLines.push(``);
  }
  for (const node of rtcNodes) {
    const id = sanitizeCIdent(node.label).toUpperCase();
    hLines.push(`#define ${id}_ALARM_SECONDS            (${Math.max(0, Math.min(59, Number(node.params.alarmSeconds ?? 30)))}U)`);
    hLines.push(``);
  }
  for (const node of uartNodes) {
    const id = sanitizeCIdent(node.label).toUpperCase();
    const inst = String(node.params.instance || "UART0");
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
    const inst = String(node.params.instance || "I2C0");
    const khz = Math.max(10, Number(node.params.busSpeedKhz ?? 400));
    const tpr = Math.max(1, Math.round(busClkHz / (20 * khz * 1e3)) - 1);
    hLines.push(`#define ${id}_INST                     (${inst})`);
    hLines.push(`#define ${id}_TIMER_PERIOD             (${tpr}U)`);
    hLines.push(``);
  }
  for (const node of spiNodes) {
    const id = sanitizeCIdent(node.label).toUpperCase();
    const inst = String(node.params.instance || "SPI0");
    const mhz = Math.max(1, Number(node.params.bitRateMhz ?? 4));
    const scr = Math.max(0, Math.round(busClkHz / (2 * mhz * 1e6)) - 1);
    hLines.push(`#define ${id}_INST                     (${inst})`);
    hLines.push(`#define ${id}_BITRATE_SCR              (${scr}U)`);
    hLines.push(``);
  }
  for (const node of mcanNodes) {
    const id = sanitizeCIdent(node.label).toUpperCase();
    const inst = String(node.params.instance || "CANFD0");
    hLines.push(`#define ${id}_INST                     (${inst})`);
    hLines.push(`#define ${id}_NOMINAL_KBPS             (${Number(node.params.nominalKbps ?? 500)}U)`);
    hLines.push(`#define ${id}_DATA_KBPS                (${Number(node.params.dataKbps ?? 2e3)}U)`);
    hLines.push(``);
  }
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
  for (const node of filterNodes) {
    const id = sanitizeCIdent(node.label);
    const topo = String(node.params.topology || "BIQUAD_IIR");
    if (topo === "MOVING_AVG") {
      hLines.push(`typedef struct { int32_t buf[8]; uint8_t idx; int32_t sum; } ${id}_state_t;`);
    } else if (topo === "BIQUAD_IIR") {
      hLines.push(`typedef struct { int32_t z1; int32_t z2; int32_t b0; int32_t b1; int32_t b2; int32_t a1; int32_t a2; } ${id}_state_t;`);
    } else {
      hLines.push(`typedef struct { int32_t state; int32_t alpha_q15; } ${id}_state_t;`);
    }
    hLines.push(`extern ${id}_state_t g_${id};`);
    hLines.push(`int32_t ${id}_apply(${id}_state_t *ctx, int32_t sample);`);
    hLines.push(``);
  }
  for (const node of pidNodes) {
    const id = sanitizeCIdent(node.label);
    hLines.push(`typedef struct { float kp; float ki; float kd; float integral; float prev_err; float out_max; } ${id}_state_t;`);
    hLines.push(`extern ${id}_state_t g_${id};`);
    hLines.push(`float ${id}_step(${id}_state_t *ctx, float setpoint, float feedback, float dt_s);`);
    hLines.push(``);
  }
  for (const node of mathaclNodes) {
    const id = sanitizeCIdent(node.label);
    hLines.push(`uint32_t ${id}_compute(uint32_t op1, uint32_t op2);`);
  }
  if (mathaclNodes.length > 0) hLines.push(``);
  for (const node of logicNodes) {
    const id = sanitizeCIdent(node.label);
    const is32 = node.params.width === "32-bit";
    if (node.type === "logic_not") {
      hLines.push(`${is32 ? "uint32_t" : "bool"} ${id}_eval(${is32 ? "uint32_t a" : "bool a"});`);
    } else {
      hLines.push(`${is32 ? "uint32_t" : "bool"} ${id}_eval(${is32 ? "uint32_t a, uint32_t b" : "bool a, bool b"});`);
    }
  }
  if (logicNodes.length > 0) hLines.push(``);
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
    hLines.push(node.params.mode === "BLOCKING" ? `void ${id}_wait(void);` : `bool ${id}_elapsed(void);`);
  }
  if (taskNodes.length || periodicRegions.length || delayNodes.length) hLines.push(``);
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
  const cLines = [`#include "ti_msp_dl_config.h"`, ``];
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
  for (const r of ctrlRegNodes) {
    const id = sanitizeCIdent(r.label);
    const val = sanitizeCLiteral(String(r.params.initValue ?? "0x00"));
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
  if (pinNodes.length > 0) {
    cLines.push(`void SYSCFG_DL_GPIO_init(void) {`);
    cLines.push(`    DL_GPIO_reset(GPIOA);`);
    cLines.push(`    DL_GPIO_enablePower(GPIOA);`);
    cLines.push(`    delay_cycles(POWER_STARTUP_DELAY);`);
    for (const node of pinNodes) {
      const id = sanitizeCIdent(node.label).toUpperCase();
      if (node.type === "pin_analog_in") {
        cLines.push(`    DL_GPIO_initPeripheralAnalogFunction(${id}_IOMUX);`);
      } else if (node.type === "pin_digital_in") {
        const pull = String(node.params.pull || "NONE");
        const res = pull === "PULL_UP" ? "DL_GPIO_RESISTOR_PULL_UP" : pull === "PULL_DOWN" ? "DL_GPIO_RESISTOR_PULL_DOWN" : "DL_GPIO_RESISTOR_NONE";
        cLines.push(`    DL_GPIO_initDigitalInputFeatures(${id}_IOMUX, DL_GPIO_INVERSION_DISABLE, ${res}, DL_GPIO_HYSTERESIS_DISABLE, DL_GPIO_WAKEUP_DISABLE);`);
        const irqMode = String(node.params.interrupt || "NONE");
        if (irqMode !== "NONE") {
          const pin = String(node.pin || node.params.pin || "PA0").toUpperCase();
          const dioNum = getPinMuxInfo(pin)?.dioNum ?? 0;
          const polEnum = irqMode === "RISE" ? `DL_GPIO_PIN_${dioNum}_EDGE_RISE` : irqMode === "FALL" ? `DL_GPIO_PIN_${dioNum}_EDGE_FALL` : `DL_GPIO_PIN_${dioNum}_EDGE_RISE_FALL`;
          const fn = dioNum < 16 ? "DL_GPIO_setLowerPinsPolarity" : "DL_GPIO_setUpperPinsPolarity";
          cLines.push(`    ${fn}(${id}_PORT, ${polEnum});`);
          cLines.push(`    DL_GPIO_clearInterruptStatus(${id}_PORT, ${id}_PIN);`);
          cLines.push(`    DL_GPIO_enableInterrupt(${id}_PORT, ${id}_PIN);`);
        }
      } else if (node.type === "pin_digital_out") {
        const drv = node.params.driveStrength === "HIGH" ? "DL_GPIO_DRIVE_STRENGTH_HIGH" : "DL_GPIO_DRIVE_STRENGTH_LOW";
        cLines.push(`    DL_GPIO_initDigitalOutputFeatures(${id}_IOMUX, DL_GPIO_INVERSION_DISABLE, DL_GPIO_RESISTOR_NONE, ${drv}, DL_GPIO_HIZ_DISABLE);`);
        cLines.push(
          String(node.params.initialState) === "HIGH" ? `    DL_GPIO_setPins(${id}_PORT, ${id}_PIN);` : `    DL_GPIO_clearPins(${id}_PORT, ${id}_PIN);`
        );
        cLines.push(`    DL_GPIO_enableOutput(${id}_PORT, ${id}_PIN);`);
      } else if (node.type === "pin_pwm_out") {
        cLines.push(`    DL_GPIO_initPeripheralOutputFunction(${id}_IOMUX, ${id}_IOMUX_FUNC);`);
        cLines.push(`    DL_GPIO_enableOutput(${id}_PORT, ${id}_PIN);`);
      } else if (node.type === "pin_uart") {
        const sig = String(node.signal || node.params.signal || "").toUpperCase();
        if (sig.includes("RX") || sig.includes("CTS")) {
          cLines.push(`    DL_GPIO_initPeripheralInputFunction(${id}_IOMUX, ${id}_IOMUX_FUNC);`);
        } else {
          cLines.push(`    DL_GPIO_initPeripheralOutputFunction(${id}_IOMUX, ${id}_IOMUX_FUNC);`);
        }
      } else if (node.type === "pin_uart_rx" || node.type === "pin_mcan_rx") {
        cLines.push(`    DL_GPIO_initPeripheralInputFunction(${id}_IOMUX, ${id}_IOMUX_FUNC);`);
      } else if (node.type === "pin_mcan_tx") {
        cLines.push(`    DL_GPIO_initPeripheralOutputFunction(${id}_IOMUX, ${id}_IOMUX_FUNC);`);
        cLines.push(`    DL_GPIO_enableOutput(${id}_PORT, ${id}_PIN);`);
      } else if (node.type === "pin_i2c") {
        cLines.push(`    DL_GPIO_initPeripheralInputFunctionFeatures(${id}_IOMUX, ${id}_IOMUX_FUNC, DL_GPIO_INVERSION_DISABLE, DL_GPIO_RESISTOR_PULL_UP, DL_GPIO_HYSTERESIS_DISABLE, DL_GPIO_WAKEUP_DISABLE);`);
        cLines.push(`    DL_GPIO_enableHiZ(${id}_IOMUX);`);
      } else if (node.type === "pin_spi") {
        const sig = String(node.signal || node.params.signal || "").toUpperCase();
        const spiSrc = getConnectedSources(graph, node.id, "in")[0];
        const isPeripheral = spiSrc?.params.mode === "PERIPHERAL";
        const isInputPin = isPeripheral ? !sig.includes("POCI") : sig.includes("POCI");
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
  if (vrefNodes.length > 0) {
    const v = String(vrefNodes[0].params.voltage || "1.4V");
    const isExt = v === "EXT";
    const vrefEnum = v === "2.5V" ? "DL_VREF_BUFCONFIG_OUTPUT_2_5V" : "DL_VREF_BUFCONFIG_OUTPUT_1_4V";
    cLines.push(`void SYSCFG_DL_VREF_init(void) {`);
    cLines.push(`    static const DL_VREF_ClockConfig clkCfg = {`);
    cLines.push(`        .clockSel    = DL_VREF_CLOCK_BUSCLK,`);
    cLines.push(`        .divideRatio = DL_VREF_CLOCK_DIVIDE_1,`);
    cLines.push(`    };`);
    cLines.push(`    static const DL_VREF_Config refCfg = {`);
    cLines.push(`        .vrefEnable     = ${isExt ? "DL_VREF_ENABLE_DISABLE" : "DL_VREF_ENABLE_ENABLE"},`);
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
  if (opaNodes.length > 0) {
    cLines.push(`void SYSCFG_DL_OPA_init(void) {`);
    for (const node of opaNodes) {
      const id = sanitizeCIdent(node.label).toUpperCase();
      const mode = String(node.params.mode || "PGA");
      const g2 = Math.max(1, Number(node.params.gain || 4));
      let nsel = "DL_OPA_NSEL_RTAP";
      let msel = "DL_OPA_MSEL_GND";
      let gainEnum = `DL_OPA_GAIN_N${g2 - 1}_P${g2}`;
      if (mode === "BUFFER" || mode === "PGA" && g2 === 1) {
        nsel = "DL_OPA_NSEL_OUTPUT";
        msel = "DL_OPA_MSEL_OPEN";
        gainEnum = "DL_OPA_GAIN_N0_P1";
      } else if (mode === "GENERAL") {
        nsel = "DL_OPA_NSEL_IN0_NEG";
        msel = "DL_OPA_MSEL_OPEN";
        gainEnum = "DL_OPA_GAIN_N0_P1";
      }
      const gbw = node.params.gbwp === "LOW" ? "DL_OPA_GBW_LOW" : "DL_OPA_GBW_HIGH";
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
  if (adcNodes.length > 0) {
    cLines.push(`void SYSCFG_DL_ADC12_init(void) {`);
    for (const node of adcNodes) {
      const id = sanitizeCIdent(node.label).toUpperCase();
      const res = String(node.params.resolution || "12-bit");
      const resEnum = res === "8-bit" ? "DL_ADC12_SAMP_CONV_RES_8_BIT" : res === "10-bit" ? "DL_ADC12_SAMP_CONV_RES_10_BIT" : "DL_ADC12_SAMP_CONV_RES_12_BIT";
      const vrefConnected = getConnectedSources(graph, node.id, "vref").length > 0;
      const vrefSrc = String(node.params.vrefSource || "VREF_INTERNAL");
      const vrefSel = vrefSrc === "VREF_EXT" ? "DL_ADC12_REFERENCE_VOLTAGE_EXTREF" : vrefConnected || vrefSrc === "VREF_INTERNAL" ? "DL_ADC12_REFERENCE_VOLTAGE_INTREF" : "DL_ADC12_REFERENCE_VOLTAGE_VDDA";
      const socSources = getConnectedSources(graph, node.id, "soc");
      const isHwTriggered = socSources.some((s) => s.type === "timer_g");
      const trigSrcEnum = isHwTriggered ? "DL_ADC12_TRIG_SRC_EVENT" : "DL_ADC12_TRIG_SRC_SOFTWARE";
      const repeatModeEnum = isHwTriggered ? "DL_ADC12_REPEAT_MODE_ENABLED" : "DL_ADC12_REPEAT_MODE_ENABLED";
      const avg = Number(node.params.averaging || 1);
      const avgEnum = avg > 1 ? "DL_ADC12_AVERAGING_MODE_ENABLED" : "DL_ADC12_AVERAGING_MODE_DISABLED";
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
  if (dacNodes.length > 0) {
    cLines.push(`void SYSCFG_DL_DAC12_init(void) {`);
    for (const node of dacNodes) {
      const id = sanitizeCIdent(node.label).toUpperCase();
      const hasVref = getConnectedSources(graph, node.id, "vref").length > 0;
      const srEnum = mapDacSampleRate(node.params.sampleRateKsps);
      cLines.push(`    static const DL_DAC12_Config cfg_${id} = {`);
      cLines.push(`        .outputEnable              = DL_DAC12_OUTPUT_ENABLED,`);
      cLines.push(`        .resolution                = DL_DAC12_RESOLUTION_12BIT,`);
      cLines.push(`        .representation            = DL_DAC12_REPRESENTATION_BINARY,`);
      cLines.push(`        .voltageReferenceSource    = ${hasVref ? "DL_DAC12_VREF_SOURCE_VEREFP_VEREFN" : "DL_DAC12_VREF_SOURCE_VDDA_VSSA"},`);
      cLines.push(`        .amplifierSetting          = ${node.params.outputBuffer !== false ? "DL_DAC12_AMP_ON" : "DL_DAC12_AMP_OFF_0V"},`);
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
  if (compNodes.length > 0) {
    cLines.push(`void SYSCFG_DL_COMP_init(void) {`);
    for (const node of compNodes) {
      const id = sanitizeCIdent(node.label).toUpperCase();
      const hyst = String(node.params.hysteresis || "20mV");
      const hystEnum = hyst === "NONE" ? "DL_COMP_HYSTERESIS_NONE" : hyst === "10mV" ? "DL_COMP_HYSTERESIS_10" : hyst === "30mV" ? "DL_COMP_HYSTERESIS_30" : "DL_COMP_HYSTERESIS_20";
      const speedEnum = node.params.speedMode === "ULP" ? "DL_COMP_MODE_ULP" : "DL_COMP_MODE_FAST";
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
      if (getConnectedTargets(graph, node.id, "isr").some((n) => n.type === "isr_event")) {
        cLines.push(`    DL_COMP_clearInterruptStatus(${id}_INST, DL_COMP_INTERRUPT_OUTPUT_EDGE);`);
        cLines.push(`    DL_COMP_enableInterrupt(${id}_INST, DL_COMP_INTERRUPT_OUTPUT_EDGE);`);
        cLines.push(`    NVIC_EnableIRQ(${id}_INST_INT_IRQN);`);
      }
      cLines.push(`    DL_COMP_enable(${id}_INST);`);
    }
    cLines.push(`}`, ``);
  }
  if (timerNodes.length > 0 || pwmNodes.length > 0) {
    cLines.push(`void SYSCFG_DL_Timer_init(void) {`);
    for (const node of timerNodes) {
      const id = sanitizeCIdent(node.label).toUpperCase();
      const periodMs = Math.max(1, Number(node.params.periodMs ?? 100));
      const useLf = node.params.clockSrc === "LFCLK";
      const div = computeTimerDivider(useLf ? 32768 : busClkHz, periodMs);
      cLines.push(`    static const DL_TimerG_ClockConfig clk_${id} = {`);
      cLines.push(`        .clockSel    = ${useLf ? "DL_TIMER_CLOCK_LFCLK" : "DL_TIMER_CLOCK_BUSCLK"},`);
      cLines.push(`        .divideRatio = ${div.divRatioEnum},`);
      cLines.push(`        .prescale    = ${div.prescale}U,`);
      cLines.push(`    };`);
      cLines.push(`    static const DL_TimerG_TimerConfig cfg_${id} = {`);
      cLines.push(`        .period     = ${id}_LOAD_VALUE,`);
      cLines.push(`        .timerMode  = ${node.params.autoReload !== false ? "DL_TIMER_TIMER_MODE_PERIODIC" : "DL_TIMER_TIMER_MODE_ONE_SHOT"},`);
      cLines.push(`        .startTimer = DL_TIMER_START,`);
      cLines.push(`    };`);
      cLines.push(`    DL_TimerG_reset(${id}_INST);`);
      cLines.push(`    DL_TimerG_enablePower(${id}_INST);`);
      cLines.push(`    delay_cycles(POWER_STARTUP_DELAY);`);
      cLines.push(`    DL_TimerG_setClockConfig(${id}_INST, (DL_TimerG_ClockConfig *) &clk_${id});`);
      cLines.push(`    DL_TimerG_initTimerMode(${id}_INST, (DL_TimerG_TimerConfig *) &cfg_${id});`);
      const tcTargets = getConnectedTargets(graph, node.id, "tc");
      if (tcTargets.some((t) => t.type === "adc12" || t.type === "dma")) {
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
      const inst = String(node.params.instance || "TIMA0").toUpperCase();
      const isTimG = inst.startsWith("TIMG");
      const api = isTimG ? "DL_TimerG" : "DL_TimerA";
      const ccEnum = node.params.ccChannel === "CC1" ? "DL_TIMER_CC_1_INDEX" : "DL_TIMER_CC_0_INDEX";
      const outMode = node.params.ccChannel === "CC1" ? "DL_TIMER_CC_OCTL_INIT_VAL_LOW" : "DL_TIMER_CC_OCTL_INIT_VAL_LOW";
      const alignEnum = node.params.alignMode === "CENTER" ? "DL_TIMER_PWM_MODE_CENTER_ALIGN" : "DL_TIMER_PWM_MODE_EDGE_ALIGN";
      cLines.push(`    static const ${api}_ClockConfig clk_${id} = {`);
      cLines.push(`        .clockSel    = DL_TIMER_CLOCK_BUSCLK,`);
      cLines.push(`        .divideRatio = DL_TIMER_CLOCK_DIVIDE_1,`);
      cLines.push(`        .prescale    = 0U,`);
      cLines.push(`    };`);
      cLines.push(`    static const ${api}_PWMConfig cfg_${id} = {`);
      cLines.push(`        .pwmMode           = ${alignEnum},`);
      cLines.push(`        .period            = ${id}_PERIOD_COUNTS,`);
      if (!isTimG) {
        cLines.push(`        .isTimerWithFourCC = ${inst === "TIMA0" ? "true" : "false"},`);
      }
      cLines.push(`        .startTimer        = DL_TIMER_START,`);
      cLines.push(`    };`);
      cLines.push(`    ${api}_reset(${id}_INST);`);
      cLines.push(`    ${api}_enablePower(${id}_INST);`);
      cLines.push(`    delay_cycles(POWER_STARTUP_DELAY);`);
      cLines.push(`    ${api}_setClockConfig(${id}_INST, (${api}_ClockConfig *) &clk_${id});`);
      cLines.push(`    ${api}_initPWMMode(${id}_INST, (${api}_PWMConfig *) &cfg_${id});`);
      cLines.push(`    ${api}_setCaptureCompareOutCtl(${id}_INST, ${outMode}, DL_TIMER_CC_OCTL_INV_OUT_DISABLED, DL_TIMER_CC_OCTL_SRC_FUNCVAL, ${ccEnum});`);
      cLines.push(`    ${api}_setCaptCompUpdateMethod(${id}_INST, DL_TIMER_CC_UPDATE_METHOD_IMMEDIATE, ${ccEnum});`);
      cLines.push(`    ${api}_setCaptureCompareValue(${id}_INST, ${id}_DEFAULT_CC, ${ccEnum});`);
      const hasPwm1 = getConnectedTargets(graph, node.id, "pwm1").length > 0;
      if (hasPwm1 && ccEnum !== "DL_TIMER_CC_1_INDEX") {
        cLines.push(`    ${api}_setCaptureCompareOutCtl(${id}_INST, DL_TIMER_CC_OCTL_INIT_VAL_LOW, DL_TIMER_CC_OCTL_INV_OUT_DISABLED, DL_TIMER_CC_OCTL_SRC_FUNCVAL, DL_TIMER_CC_1_INDEX);`);
        cLines.push(`    ${api}_setCaptCompUpdateMethod(${id}_INST, DL_TIMER_CC_UPDATE_METHOD_IMMEDIATE, DL_TIMER_CC_1_INDEX);`);
        cLines.push(`    ${api}_setCaptureCompareValue(${id}_INST, ${id}_DEFAULT_CC, DL_TIMER_CC_1_INDEX);`);
      }
      if (getConnectedTargets(graph, node.id, "isr").some((n) => n.type === "isr_event")) {
        const irqFlag = isTimG ? "DL_TIMERG_INTERRUPT_ZERO_EVENT" : "DL_TIMERA_INTERRUPT_ZERO_EVENT";
        cLines.push(`    ${api}_enableInterrupt(${id}_INST, ${irqFlag});`);
        cLines.push(`    NVIC_EnableIRQ(${inst}_INT_IRQn);`);
      }
      cLines.push(`    ${api}_enableClock(${id}_INST);`);
      cLines.push(`    ${api}_startCounter(${id}_INST);`);
    }
    cLines.push(`}`, ``);
  }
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
        const p = Math.max(1, Number(reg.params.periodMs ?? 1e3));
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
      const p = Math.max(1, Number(reg.params.periodMs ?? 1e3));
      cLines.push(`    if ((g_systick_ms % ${p}U) == 0U) {`);
      cLines.push(`        g_${rid}_due = true;`);
      cLines.push(`    }`);
    }
    cLines.push(`}`, ``);
  }
  if (dmaNodes.length > 0) {
    cLines.push(`void SYSCFG_DL_DMA_init(void) {`);
    for (const node of dmaNodes) {
      const id = sanitizeCIdent(node.label).toUpperCase();
      const mode = String(node.params.mode || "REPEAT_SINGLE");
      const modeEnum = mode === "SINGLE" ? "DL_DMA_SINGLE_TRANSFER_MODE" : mode === "BLOCK" ? "DL_DMA_SINGLE_BLOCK_TRANSFER_MODE" : "DL_DMA_FULL_CH_REPEAT_SINGLE_TRANSFER_MODE";
      const trig = mapDmaTrigger(String(node.params.triggerSource || "ADC0"));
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
      if (getConnectedTargets(graph, node.id, "done").some((n) => n.type === "isr_event")) {
        cLines.push(`    DL_DMA_enableInterrupt(DMA, DL_DMA_INTERRUPT_CHANNEL0 << ${id}_CHAN_ID);`);
        cLines.push(`    NVIC_EnableIRQ(DMA_INT_IRQn);`);
      }
      cLines.push(`    DL_DMA_enableChannel(DMA, ${id}_CHAN_ID);`);
    }
    cLines.push(`}`, ``);
  }
  if (rtcNodes.length > 0) {
    const node = rtcNodes[0];
    const id = sanitizeCIdent(node.label).toUpperCase();
    const isBcd = node.params.format === "BCD";
    cLines.push(`void SYSCFG_DL_RTC_init(void) {`);
    cLines.push(`    static const DL_RTC_Calendar initCal = {`);
    cLines.push(`        .seconds    = 0x00,`);
    cLines.push(`        .minutes    = 0x00,`);
    cLines.push(`        .hours      = 0x00,`);
    cLines.push(`        .dayOfWeek  = 0x01,`);
    cLines.push(`        .dayOfMonth = 0x01,`);
    cLines.push(`        .month      = 0x01,`);
    cLines.push(`        .year       = ${isBcd ? "0x2026" : "2026"},`);
    cLines.push(`    };`);
    cLines.push(`    DL_RTC_enablePower(RTC);`);
    cLines.push(`    delay_cycles(POWER_STARTUP_DELAY);`);
    cLines.push(`    DL_RTC_setClockDivider(RTC, DL_RTC_CLOCK_DIVIDE_1);`);
    cLines.push(`    DL_RTC_initCalendar(RTC, (DL_RTC_Calendar *) &initCal, ${isBcd ? "DL_RTC_FORMAT_BCD" : "DL_RTC_FORMAT_BINARY"});`);
    cLines.push(`    DL_RTC_enableInterrupt(RTC, DL_RTC_INTERRUPT_CALENDAR_ALARM1);`);
    cLines.push(`    DL_RTC_enableClockControl(RTC);`);
    cLines.push(`    NVIC_EnableIRQ(RTC_INT_IRQn);`);
    cLines.push(`    (void)${id}_ALARM_SECONDS;`);
    cLines.push(`}`, ``);
  }
  if (mathaclNodes.length > 0) {
    cLines.push(`void SYSCFG_DL_MATHACL_init(void) {`);
    cLines.push(`    DL_MathACL_reset(MATHACL);`);
    cLines.push(`    DL_MathACL_enablePower(MATHACL);`);
    cLines.push(`    delay_cycles(POWER_STARTUP_DELAY);`);
    cLines.push(`}`, ``);
    for (const node of mathaclNodes) {
      const id = sanitizeCIdent(node.label);
      const op = String(node.params.operation || "SQRT");
      const qType = node.params.format === "IQ24" ? "DL_MATHACL_Q_TYPE_Q24" : "DL_MATHACL_Q_TYPE_Q15";
      const opEnum = op === "SINCOS" ? "DL_MATHACL_OP_TYPE_SINCOS" : op === "DIV" ? "DL_MATHACL_OP_TYPE_DIV" : op === "ATAN2" ? "DL_MATHACL_OP_TYPE_ATAN2" : "DL_MATHACL_OP_TYPE_SQRT";
      cLines.push(`uint32_t ${id}_compute(uint32_t op1, uint32_t op2) {`);
      cLines.push(`    static const DL_MathACL_operationConfig cfg = {`);
      cLines.push(`        .opType      = ${opEnum},`);
      cLines.push(`        .opSign      = DL_MATHACL_OPSIGN_UNSIGNED,`);
      cLines.push(`        .iterations  = 31,`);
      cLines.push(`        .scaleFactor = 0,`);
      cLines.push(`        .qType       = ${qType},`);
      cLines.push(`    };`);
      if (op === "DIV") {
        cLines.push(`    DL_MathACL_startDivOperation(MATHACL, &cfg, op1, op2);`);
      } else if (op === "SINCOS") {
        cLines.push(`    (void)op2;`);
        cLines.push(`    DL_MathACL_startSinCosOperation(MATHACL, &cfg, op1);`);
      } else if (op === "ATAN2") {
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
  if (uartNodes.length > 0) {
    cLines.push(`void SYSCFG_DL_UART_init(void) {`);
    for (const node of uartNodes) {
      const id = sanitizeCIdent(node.label).toUpperCase();
      const parity = String(node.params.parity || "NONE");
      const parityEnum = parity === "EVEN" ? "DL_UART_MAIN_PARITY_EVEN" : parity === "ODD" ? "DL_UART_MAIN_PARITY_ODD" : "DL_UART_MAIN_PARITY_NONE";
      const wordEnum = String(node.params.dataBits || "8") === "7" ? "DL_UART_MAIN_WORD_LENGTH_7_BITS" : "DL_UART_MAIN_WORD_LENGTH_8_BITS";
      const stopEnum = String(node.params.stopBits || "1") === "2" ? "DL_UART_MAIN_STOP_BITS_TWO" : "DL_UART_MAIN_STOP_BITS_ONE";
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
      if (getConnectedTargets(graph, node.id, "isr").some((n) => n.type === "isr_event")) {
        cLines.push(`    DL_UART_Main_clearInterruptStatus(${id}_INST, DL_UART_MAIN_INTERRUPT_RX);`);
        cLines.push(`    DL_UART_Main_enableInterrupt(${id}_INST, DL_UART_MAIN_INTERRUPT_RX);`);
        cLines.push(`    NVIC_EnableIRQ(${id}_INST_INT_IRQN);`);
      }
      cLines.push(`    DL_UART_Main_enableFIFOs(${id}_INST);`);
      cLines.push(`    DL_UART_Main_enable(${id}_INST);`);
    }
    cLines.push(`}`, ``);
  }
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
      if (String(node.params.role || "CONTROLLER") === "TARGET") {
        cLines.push(`    DL_I2C_enableTarget(${id}_INST);`);
      } else {
        cLines.push(`    DL_I2C_resetControllerTransfer(${id}_INST);`);
        cLines.push(`    DL_I2C_setTimerPeriod(${id}_INST, ${id}_TIMER_PERIOD);`);
        cLines.push(`    DL_I2C_enableController(${id}_INST);`);
      }
    }
    cLines.push(`}`, ``);
  }
  if (spiNodes.length > 0) {
    cLines.push(`void SYSCFG_DL_SPI_init(void) {`);
    for (const node of spiNodes) {
      const id = sanitizeCIdent(node.label).toUpperCase();
      const fmt = String(node.params.frameFormat || "MOTO4_POL0_PHA0");
      const modeEnum = node.params.mode === "PERIPHERAL" ? "DL_SPI_MODE_PERIPHERAL" : "DL_SPI_MODE_CONTROLLER";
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
      if (modeEnum === "DL_SPI_MODE_CONTROLLER") {
        cLines.push(`    DL_SPI_setBitRateSerialClockDivider(${id}_INST, ${id}_BITRATE_SCR);`);
      }
      cLines.push(`    DL_SPI_enable(${id}_INST);`);
    }
    cLines.push(`}`, ``);
  }
  if (mcanNodes.length > 0) {
    cLines.push(`void SYSCFG_DL_MCAN_init(void) {`);
    for (const node of mcanNodes) {
      const id = sanitizeCIdent(node.label).toUpperCase();
      const nomKbps = Math.max(125, Number(node.params.nominalKbps ?? 500));
      const dataKbps = Math.max(500, Number(node.params.dataKbps ?? 2e3));
      const nomPresc = Math.max(0, Math.round(4e4 / (nomKbps * 20)) - 1);
      const dataPresc = Math.max(0, Math.round(4e4 / (dataKbps * 10)) - 1);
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
  for (const node of logicNodes) {
    const id = sanitizeCIdent(node.label);
    const is32 = node.params.width === "32-bit";
    if (node.type === "logic_not") {
      cLines.push(`${is32 ? "uint32_t" : "bool"} ${id}_eval(${is32 ? "uint32_t a" : "bool a"}) {`);
      cLines.push(`    return ${is32 ? "~a" : "!a"};`);
      cLines.push(`}`, ``);
    } else if (node.type === "logic_and") {
      cLines.push(`${is32 ? "uint32_t" : "bool"} ${id}_eval(${is32 ? "uint32_t a, uint32_t b" : "bool a, bool b"}) {`);
      cLines.push(`    return ${is32 ? "(a & b)" : "(a && b)"};`);
      cLines.push(`}`, ``);
    } else {
      cLines.push(`${is32 ? "uint32_t" : "bool"} ${id}_eval(${is32 ? "uint32_t a, uint32_t b" : "bool a, bool b"}) {`);
      cLines.push(`    return ${is32 ? "(a | b)" : "(a || b)"};`);
      cLines.push(`}`, ``);
    }
  }
  for (const node of filterNodes) {
    const id = sanitizeCIdent(node.label);
    const topo = String(node.params.topology || "BIQUAD_IIR");
    const alpha = Math.max(1, Math.min(32767, Number(node.params.alphaQ15 ?? 4096)));
    if (topo === "MOVING_AVG") {
      cLines.push(`${id}_state_t g_${id} = { .buf = {0}, .idx = 0, .sum = 0 };`);
      cLines.push(`int32_t ${id}_apply(${id}_state_t *ctx, int32_t sample) {`);
      cLines.push(`    ctx->sum -= ctx->buf[ctx->idx];`);
      cLines.push(`    ctx->buf[ctx->idx] = sample;`);
      cLines.push(`    ctx->sum += sample;`);
      cLines.push(`    ctx->idx = (uint8_t)((ctx->idx + 1U) & 7U);`);
      cLines.push(`    return ctx->sum >> 3;`);
      cLines.push(`}`, ``);
    } else if (topo === "BIQUAD_IIR") {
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
  for (const node of pidNodes) {
    const id = sanitizeCIdent(node.label);
    const kp = Number(node.params.kp ?? 1.2);
    const ki = Number(node.params.ki ?? 0.05);
    const kd = Number(node.params.kd ?? 0.01);
    const max = Number(node.params.outMax ?? 1e3);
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
  for (const t of taskNodes) {
    const id = sanitizeCIdent(t.label);
    cLines.push(`void ${id}_run(void) {`);
    cLines.push(`    ${String(t.params.taskCode || "/* Periodic task body */").trim()}`);
    cLines.push(`}`, ``);
  }
  for (const d of delayNodes) {
    const id = sanitizeCIdent(d.label);
    const ms = Math.max(1, Number(d.params.delayMs ?? 50));
    if (d.params.mode === "BLOCKING") {
      const cycles = Math.round(mclkHz / 1e3 * ms);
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
  const anyAdcUsesUart = uartNodes.length > 0 && adcNodes.some((adc) => {
    const dataTargets = getConnectedTargets(graph, adc.id, "data");
    const flts = dataTargets.filter((n) => n.type === "filter_lp");
    const cmps = [
      ...dataTargets.filter((n) => n.type === "compare"),
      ...flts.flatMap((f) => getConnectedTargets(graph, f.id, "out").filter((n) => n.type === "compare"))
    ];
    return dataTargets.some((t) => t.type === "uart") || flts.some((f) => getConnectedTargets(graph, f.id, "out").some((t) => t.type === "uart")) || cmps.length > 0;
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
  for (const adc of adcNodes) {
    const adcId = sanitizeCIdent(adc.label).toUpperCase();
    const inst = String(adc.params.instance || "ADC0");
    const adcRes = String(adc.params.resolution || "12-bit");
    const adcMaxCnt = adcRes === "8-bit" ? 255 : adcRes === "10-bit" ? 1023 : 4095;
    const adcVrefNodes = getConnectedSources(graph, adc.id, "vref");
    const adcVrefMv = adcVrefNodes.some((v) => v.params.voltage === "2.5V") ? 2500 : adcVrefNodes.some((v) => v.params.voltage === "1.4V") || adc.params.vrefSource === "VREF_INTERNAL" ? 1400 : 3300;
    const adcIsHwTriggered = getConnectedSources(graph, adc.id, "soc").some((s) => s.type === "timer_g");
    const dataTargets = getConnectedTargets(graph, adc.id, "data");
    const connectedFilters = dataTargets.filter((n) => n.type === "filter_lp");
    const connectedCompares = [
      ...dataTargets.filter((n) => n.type === "compare"),
      ...connectedFilters.flatMap((f) => getConnectedTargets(graph, f.id, "out").filter((n) => n.type === "compare"))
    ];
    const emitCompareBlock = (cmp, varExpr) => {
      const op = String(cmp.params.operator || ">");
      const thresh = Number(cmp.params.threshold ?? 2048);
      const connectedIsrs = getConnectedTargets(graph, cmp.id, "isr").filter((n) => n.type === "isr_event");
      const cmpOutPins = getConnectedTargets(graph, cmp.id, "out").filter((n) => n.type === "pin_digital_out");
      const cmpOutRegs = getConnectedTargets(graph, cmp.id, "out").filter((n) => n.type === "stat_reg");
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
          const code = String(isr.params.handlerCode || "").trim();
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
    const emitDataSinks = (targets, varExpr) => {
      for (const tgt of targets) {
        if (tgt.type === "dac12") {
          const dId = sanitizeCIdent(tgt.label).toUpperCase();
          cLines.push(`            DL_DAC12_output12(${dId}_INST, (uint32_t)(${varExpr} & 0x0FFF));`);
        } else if (tgt.type === "stat_reg") {
          cLines.push(`            g_${sanitizeCIdent(tgt.label)} = (uint32_t)${varExpr};`);
        } else if (tgt.type === "uart") {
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
        } else if (tgt.type === "pwm_timer" && !taskNodes.some((t) => String(t.params.taskCode || "").includes(sanitizeCIdent(tgt.label).toUpperCase()))) {
          const pId = sanitizeCIdent(tgt.label).toUpperCase();
          const pApi = String(tgt.params.instance || "TIMA0").toUpperCase().startsWith("TIMG") ? "DL_TimerG" : "DL_TimerA";
          const ccEnum = tgt.params.ccChannel === "CC1" ? "DL_TIMER_CC_1_INDEX" : "DL_TIMER_CC_0_INDEX";
          cLines.push(`            DL_Timer${pApi.endsWith("G") ? "G" : "A"}_setCaptureCompareValue(${pId}_INST, ((uint32_t)${varExpr} * ${pId}_PERIOD_COUNTS) / 4095U, ${ccEnum});`);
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
      const fltTargets = getConnectedTargets(graph, f.id, "out");
      cLines.push(`            int32_t filtered = ${fId}_apply(&g_${fId}, (int32_t)raw_val);`);
      emitDataSinks(fltTargets, "filtered");
      if (connectedCompares.length > 0) {
        emitCompareBlock(connectedCompares[0], "filtered");
      }
    } else if (connectedCompares.length > 0) {
      emitCompareBlock(connectedCompares[0], "raw_val");
    } else {
      emitDataSinks(dataTargets, "raw_val");
      if (dataTargets.every((t) => !["dac12", "stat_reg", "uart", "pwm_timer"].includes(t.type))) {
        cLines.push(`            (void)raw_val;`);
      }
    }
    const eocIsrs = getConnectedTargets(graph, adc.id, "eoc").filter((n) => n.type === "isr_event");
    for (const isr of eocIsrs) {
      const code = String(isr.params.handlerCode || "").trim();
      cLines.push(`            /* ${isr.label} */`);
      if (code) cLines.push(`            ${code}`);
    }
    cLines.push(`            break;`);
    cLines.push(`        }`);
    cLines.push(`        default: break;`);
    cLines.push(`    }`);
    cLines.push(`}`, ``);
  }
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
  for (const tg of timerNodes) {
    const inst = String(tg.params.instance || "TIMG0");
    const id = sanitizeCIdent(tg.label).toUpperCase();
    const isrs = getConnectedTargets(graph, tg.id, "isr").filter((n) => n.type === "isr_event");
    cLines.push(`void ${inst}_IRQHandler(void) {`);
    cLines.push(`    if (DL_TimerG_getPendingInterrupt(${id}_INST) == DL_TIMER_IIDX_ZERO) {`);
    if (isrs.length > 0) {
      for (const isr of isrs) {
        cLines.push(`        /* ${isr.label} */`);
        for (const line of String(isr.params.handlerCode || "__NOP();").trim().split("\n")) {
          cLines.push(`        ${line}`);
        }
      }
    } else {
      cLines.push(`        __NOP();`);
    }
    cLines.push(`    }`);
    cLines.push(`}`, ``);
  }
  for (const pw of pwmNodes) {
    const isrs = getConnectedTargets(graph, pw.id, "isr").filter((n) => n.type === "isr_event");
    if (isrs.length === 0) continue;
    const inst = String(pw.params.instance || "TIMA0").toUpperCase();
    const api = inst.startsWith("TIMG") ? "DL_TimerG" : "DL_TimerA";
    const id = sanitizeCIdent(pw.label).toUpperCase();
    cLines.push(`void ${inst}_IRQHandler(void) {`);
    cLines.push(`    if (${api}_getPendingInterrupt(${id}_INST) == DL_TIMER_IIDX_ZERO) {`);
    for (const isr of isrs) {
      cLines.push(`        /* ${isr.label} */`);
      for (const line of String(isr.params.handlerCode || "__NOP();").trim().split("\n")) {
        cLines.push(`        ${line}`);
      }
    }
    cLines.push(`    }`);
    cLines.push(`}`, ``);
  }
  for (const cp of compNodes) {
    const isrs = getConnectedTargets(graph, cp.id, "isr").filter((n) => n.type === "isr_event");
    if (isrs.length === 0) continue;
    const inst = String(cp.params.instance || "COMP0").toUpperCase();
    const id = sanitizeCIdent(cp.label).toUpperCase();
    cLines.push(`void ${inst}_IRQHandler(void) {`);
    cLines.push(`    switch (DL_COMP_getPendingInterrupt(${id}_INST)) {`);
    cLines.push(`        case DL_COMP_IIDX_OUTPUT_EDGE:`);
    for (const isr of isrs) {
      cLines.push(`            /* ${isr.label} */`);
      for (const line of String(isr.params.handlerCode || "__NOP();").trim().split("\n")) {
        cLines.push(`            ${line}`);
      }
    }
    cLines.push(`            break;`);
    cLines.push(`        default: break;`);
    cLines.push(`    }`);
    cLines.push(`}`, ``);
  }
  for (const u of uartNodes) {
    const isrs = getConnectedTargets(graph, u.id, "isr").filter((n) => n.type === "isr_event");
    if (isrs.length === 0) continue;
    const inst = String(u.params.instance || "UART0").toUpperCase();
    const id = sanitizeCIdent(u.label).toUpperCase();
    cLines.push(`void ${inst}_IRQHandler(void) {`);
    cLines.push(`    switch (DL_UART_Main_getPendingInterrupt(${id}_INST)) {`);
    cLines.push(`        case DL_UART_MAIN_IIDX_RX: {`);
    for (const isr of isrs) {
      cLines.push(`            /* ${isr.label} */`);
      for (const line of String(isr.params.handlerCode || "__NOP();").trim().split("\n")) {
        cLines.push(`            ${line}`);
      }
    }
    cLines.push(`            break;`);
    cLines.push(`        }`);
    cLines.push(`        default: break;`);
    cLines.push(`    }`);
    cLines.push(`}`, ``);
  }
  const dmaWithIsr = dmaNodes.filter(
    (d) => getConnectedTargets(graph, d.id, "done").some((n) => n.type === "isr_event")
  );
  if (dmaWithIsr.length > 0) {
    cLines.push(`void DMA_IRQHandler(void) {`);
    cLines.push(`    switch (DL_DMA_getPendingInterrupt(DMA)) {`);
    for (const d of dmaWithIsr) {
      const ch = String(d.params.channel || "DMA_CH0").replace("DMA_CH", "");
      const isrs = getConnectedTargets(graph, d.id, "done").filter((n) => n.type === "isr_event");
      cLines.push(`        case DL_DMA_IIDX_CH${ch}:`);
      for (const isr of isrs) {
        cLines.push(`            /* ${isr.label} */`);
        for (const line of String(isr.params.handlerCode || "__NOP();").trim().split("\n")) {
          cLines.push(`            ${line}`);
        }
      }
      cLines.push(`            break;`);
    }
    cLines.push(`        default: break;`);
    cLines.push(`    }`);
    cLines.push(`}`, ``);
  }
  if (rtcNodes.length > 0) {
    const rtcIsrs = getConnectedTargets(graph, rtcNodes[0].id, "alarm").filter((n) => n.type === "isr_event");
    if (rtcIsrs.length > 0) {
      cLines.push(`void RTC_IRQHandler(void) {`);
      cLines.push(`    switch (DL_RTC_getPendingInterrupt(RTC)) {`);
      cLines.push(`        case DL_RTC_IIDX_ALARM1:`);
      for (const isr of rtcIsrs) {
        cLines.push(`            /* ${isr.label} */`);
        for (const line of String(isr.params.handlerCode || "__NOP();").trim().split("\n")) {
          cLines.push(`            ${line}`);
        }
      }
      cLines.push(`            break;`);
      cLines.push(`        default: break;`);
      cLines.push(`    }`);
      cLines.push(`}`, ``);
    }
  }
  for (const mc of mcanNodes) {
    const isrs = getConnectedTargets(graph, mc.id, "isr").filter((n) => n.type === "isr_event");
    if (isrs.length === 0) continue;
    const id = sanitizeCIdent(mc.label).toUpperCase();
    cLines.push(`void CANFD0_IRQHandler(void) {`);
    cLines.push(`    uint32_t status = DL_MCAN_getIntrStatus(${id}_INST);`);
    cLines.push(`    DL_MCAN_clearIntrStatus(${id}_INST, status, DL_MCAN_INTR_SRC_RX_FIFO0_NEW_MSG);`);
    for (const isr of isrs) {
      cLines.push(`    /* ${isr.label} */`);
      for (const line of String(isr.params.handlerCode || "__NOP();").trim().split("\n")) {
        cLines.push(`    ${line}`);
      }
    }
    cLines.push(`}`, ``);
  }
  const routedTypes = /* @__PURE__ */ new Set(["compare", "adc12", "timer_g", "pwm_timer", "comp", "uart", "dma", "rtc", "mcan"]);
  for (const isr of isrNodes) {
    const incoming = getConnectedSources(graph, isr.id, "in");
    if (incoming.some((n) => routedTypes.has(n.type))) continue;
    const fn = sanitizeCIdent(isr.label);
    cLines.push(`void ${fn}_Handler(void) {`);
    cLines.push(`    ${String(isr.params.handlerCode || "__NOP();").trim()}`);
    cLines.push(`}`, ``);
  }
  const buildBoolExpr = (node, visited = /* @__PURE__ */ new Set()) => {
    if (visited.has(node.id)) return null;
    visited.add(node.id);
    if (node.type === "pin_digital_in") {
      const pid = sanitizeCIdent(node.label).toUpperCase();
      return `(DL_GPIO_readPins(${pid}_PORT, ${pid}_PIN) != 0U)`;
    }
    if (node.type === "ctrl_reg") {
      return `(g_${sanitizeCIdent(node.label)} != 0U)`;
    }
    if (node.type === "comp") {
      const cid = sanitizeCIdent(node.label).toUpperCase();
      return `DL_COMP_getComparatorOutput(${cid}_INST)`;
    }
    if (node.type === "logic_not") {
      const src = getConnectedSources(graph, node.id, "in")[0];
      const inner = src ? buildBoolExpr(src, visited) : null;
      return inner ? `${sanitizeCIdent(node.label)}_eval(${inner})` : null;
    }
    if (node.type === "logic_and" || node.type === "logic_or") {
      const aSrc = getConnectedSources(graph, node.id, "a")[0];
      const bSrc = getConnectedSources(graph, node.id, "b")[0];
      const aExpr = aSrc ? buildBoolExpr(aSrc, new Set(visited)) : "false";
      const bExpr = bSrc ? buildBoolExpr(bSrc, new Set(visited)) : "false";
      return `${sanitizeCIdent(node.label)}_eval(${aExpr || "false"}, ${bExpr || "false"})`;
    }
    return null;
  };
  const userCodeCorpus = [
    ...customCNodes.map((n) => String(n.params.code || "")),
    ...isrNodes.map((n) => String(n.params.handlerCode || "")),
    ...taskNodes.map((n) => String(n.params.taskCode || ""))
  ].join("\n");
  const wireLoopLines = [];
  for (const outPin of pinNodes.filter((n) => n.type === "pin_digital_out")) {
    const pid = sanitizeCIdent(outPin.label).toUpperCase();
    if (userCodeCorpus.includes(`${pid}_PIN`)) continue;
    const src = getConnectedSources(graph, outPin.id, "in")[0];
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
    const src = getConnectedSources(graph, sreg.id, "in")[0];
    if (!src) continue;
    const expr = buildBoolExpr(src);
    if (expr) {
      wireLoopLines.push(`        /* Wire: ${src.label} -> ${sreg.label} */`);
      wireLoopLines.push(`        g_${sid} = (${expr}) ? 1U : 0U;`);
    }
  }
  const subLoopRegions = execRegions.filter((r) => String(r.params.regionKind || "main_loop") === "sub_loop");
  const execRegionById = new Map(execRegions.map((r) => [r.id, r]));
  const callNodes = graph.nodes.filter((n) => n.type === "call_region");
  const customCFuncDecls = [];
  const customCOutputExprs = /* @__PURE__ */ new Map();
  for (const custom of customCNodes) {
    const fnId = sanitizeCFuncName(custom.label);
    const { inputs, outputs } = parseCustomCPorts(custom.params);
    const sig = buildCustomCFunctionSignature(custom.label, inputs, outputs);
    const body = String(custom.params.code || "").replace(/\r\n/g, "\n");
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
    for (const line of body.split("\n")) {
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
  const emitCustomCCall = (custom, indent, outLines) => {
    const fnId = sanitizeCFuncName(custom.label);
    const { inputs, outputs } = parseCustomCPorts(custom.params);
    const body = String(custom.params.code || "").replace(/\r\n/g, "\n");
    const innerIndent = `${indent}    `;
    const { canvasTypes } = extractAvailableInterfaceTypes(graph, custom);
    const findDefaultCanvasExpr = (customType) => {
      if (!customType) return void 0;
      const norm = customType.replace(/\s+/g, "");
      return canvasTypes.find((t) => (t.customType || "").replace(/\s+/g, "") === norm)?.defaultExpr;
    };
    outLines.push(`${indent}/* Function Block Call: ${custom.label} */`);
    outLines.push(`${indent}{`);
    const callArgs = [];
    for (const inp of inputs) {
      const inVar = `${fnId}_in_${sanitizeCFuncName(inp.name)}`;
      const srcEdge = graph.edges.find((e) => e.targetNodeId === custom.id && e.targetPortId === inp.id);
      const srcNode = srcEdge ? graph.nodes.find((n) => n.id === srcEdge.sourceNodeId) : void 0;
      const inpInfo = resolveCustomPortCType(inp);
      const prevCustomExpr = srcNode && srcEdge ? customCOutputExprs.get(`${srcNode.id}:${srcEdge.sourcePortId}`) : void 0;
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
          const initExpr = prevCustomExpr || "NULL";
          outLines.push(`${innerIndent}const void *${inVar} = ${initExpr};`);
        }
        callArgs.push(inVar);
      } else if (inpInfo.isCustom) {
        if (inp.arrayLen && inp.arrayLen > 1) {
          outLines.push(`${innerIndent}${inpInfo.baseType} ${inVar}[${inpInfo.bufLen}] = {0};`);
          callArgs.push(inVar);
        } else if (inpInfo.isPointer) {
          const initExpr = prevCustomExpr || findDefaultCanvasExpr(inp.customType) || "NULL";
          outLines.push(`${innerIndent}${inpInfo.baseType} ${inVar} = ${initExpr};`);
          callArgs.push(inVar);
        } else {
          const initExpr = prevCustomExpr ? `&${prevCustomExpr}` : findDefaultCanvasExpr(inp.customType) || "NULL";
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
          } else if (srcNode.type === "ctrl_reg" || srcNode.type === "stat_reg") {
            initExpr = `(${inpInfo.baseType})g_${sanitizeCIdent(srcNode.label)}`;
          } else if (srcNode.type === "pin_digital_in") {
            const pid = sanitizeCIdent(srcNode.label).toUpperCase();
            initExpr = `(${inpInfo.baseType})(DL_GPIO_readPins(${pid}_PORT, ${pid}_PIN) != 0U)`;
          } else if (srcNode.type === "adc12") {
            initExpr = `(${inpInfo.baseType})g_${sanitizeCIdent(srcNode.label)}_raw`;
          } else if (srcNode.type === "filter_lp") {
            const fid = sanitizeCIdent(srcNode.label);
            const topo = String(srcNode.params.topology || "BIQUAD_IIR");
            const expr = topo === "MOVING_AVG" ? `(g_${fid}.sum >> 3)` : topo === "BIQUAD_IIR" ? `g_${fid}.z1` : `g_${fid}.state`;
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
    outLines.push(`${innerIndent}${fnId}_fn(${callArgs.join(", ")});`);
    outLines.push(`${innerIndent}g_${fnId}_runs++;`);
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
        if (dst.type === "uart" && de.targetPortId === "data") {
          const uId = sanitizeCIdent(dst.label).toUpperCase();
          if (body.includes(`${uId}_INST`) && body.includes("DL_UART_")) continue;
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
            const castExpr = out.type === "uint8_t" || out.type === "char" ? `(uint8_t)${outVar}` : `(uint8_t)((uint32_t)${outVar} & 0xFFU)`;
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
        } else if (dst.type === "dac12" && de.targetPortId === "data" && !outInfo.isString && !outInfo.isVoidPtr && !outInfo.isCustom && !isArray) {
          const dId = sanitizeCIdent(dst.label).toUpperCase();
          if (body.includes(`${dId}_INST`) && body.includes("DL_DAC12_")) continue;
          outLines.push(`${innerIndent}/* Wire sink: ${custom.label}.${out.name} -> ${dst.label}.data */`);
          outLines.push(`${innerIndent}DL_DAC12_output12(${dId}_INST, (uint32_t)(${outVar} & 0x0FFFU));`);
          propagated = true;
        } else if (dst.type === "pwm_timer" && de.targetPortId === "en" && !outInfo.isString && !outInfo.isVoidPtr && !outInfo.isCustom && !isArray) {
          const pId = sanitizeCIdent(dst.label).toUpperCase();
          if (body.includes(`${pId}_INST`) && body.includes("setCaptureCompareValue")) continue;
          const pApi = String(dst.params.instance || "TIMA0").toUpperCase().startsWith("TIMG") ? "DL_TimerG" : "DL_TimerA";
          const ccEnum = dst.params.ccChannel === "CC1" ? "DL_TIMER_CC_1_INDEX" : "DL_TIMER_CC_0_INDEX";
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
        } else if (dst.type === "stat_reg" && !outInfo.isString && !outInfo.isVoidPtr && !outInfo.isCustom && !isArray) {
          const sid = sanitizeCIdent(dst.label);
          if (!body.includes(`g_${sid}`)) {
            outLines.push(`${innerIndent}g_${sid} = (uint32_t)(${outVar});`);
            propagated = true;
          }
        } else if (dst.type === "pin_digital_out" && !outInfo.isString && !outInfo.isVoidPtr && !outInfo.isCustom && !isArray) {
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
  const emitRegionCall = (callNode, indent, outLines) => {
    const targetId = String(callNode.params.targetRegion || "").trim();
    const target = execRegionById.get(targetId);
    if (!target || String(target.params.regionKind || "main_loop") !== "sub_loop") {
      outLines.push(`${indent}/* ${callNode.label}: invalid or missing target Sub-Loop */`);
      return;
    }
    const targetFn = sanitizeCIdent(target.label);
    outLines.push(`${indent}/* Call Sub-Loop: ${callNode.label} -> ${target.label} */`);
    outLines.push(`${indent}${targetFn}_run();`);
  };
  const regionItems = /* @__PURE__ */ new Map();
  for (const node of [...customCNodes, ...callNodes]) {
    const region = getNodeExecutionRegion(graph, node) ?? null;
    const key = region ? region.id : "__global__";
    let entry = regionItems.get(key);
    if (!entry) {
      entry = { region, nodes: [] };
      regionItems.set(key, entry);
    }
    entry.nodes.push(node);
  }
  for (const entry of regionItems.values()) {
    entry.nodes.sort((a2, b) => a2.y !== b.y ? a2.y - b.y : a2.x - b.x);
  }
  const subLoopFuncDecls = [];
  if (subLoopRegions.length > 0) {
    subLoopFuncDecls.push(`/* Callable Sub-Loop forward declarations */`);
    for (const reg of subLoopRegions) {
      subLoopFuncDecls.push(`static void ${sanitizeCIdent(reg.label)}_run(void);`);
    }
    subLoopFuncDecls.push(``);
  }
  for (const reg of subLoopRegions) {
    const rid = sanitizeCIdent(reg.label);
    const mode = String(reg.params.loopMode || "count");
    const items = regionItems.get(reg.id)?.nodes ?? [];
    const bodyIndent = "        ";
    const bodyLines = [];
    for (const item of items) {
      if (item.type === "custom_c") emitCustomCCall(item, bodyIndent, bodyLines);
      else if (item.type === "call_region") emitRegionCall(item, bodyIndent, bodyLines);
    }
    if (bodyLines.length === 0) {
      bodyLines.push(`${bodyIndent}__NOP();`);
    }
    subLoopFuncDecls.push(`/* Callable Sub-Loop Region: ${reg.label} (${mode}) */`);
    subLoopFuncDecls.push(`static void ${rid}_run(void) {`);
    if (mode === "while") {
      const cond = String(reg.params.loopCond || "true").trim() || "true";
      const maxIter = Math.max(0, Math.round(Number(reg.params.maxIterations ?? 1e3)));
      if (maxIter > 0) {
        subLoopFuncDecls.push(`    uint32_t _guard = 0U;`);
        subLoopFuncDecls.push(`    while ((${cond}) && (_guard < ${maxIter}U)) {`);
        subLoopFuncDecls.push(`        _guard++;`);
      } else {
        subLoopFuncDecls.push(`    while (${cond}) {`);
      }
      subLoopFuncDecls.push(...bodyLines);
      subLoopFuncDecls.push(`    }`);
    } else if (mode === "do_while") {
      const cond = String(reg.params.loopCond || "false").trim() || "false";
      const maxIter = Math.max(0, Math.round(Number(reg.params.maxIterations ?? 1e3)));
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
  const initRegionLines = [];
  const mainLoopCallLines = [];
  for (const { region, nodes } of regionItems.values()) {
    if (region && String(region.params.regionKind || "main_loop") === "sub_loop") continue;
    const kind = region ? String(region.params.regionKind || "main_loop") : "main_loop";
    if (kind === "init" && region) {
      initRegionLines.push(`    /* Execution Region: ${region.label} (Init \u2014 runs once) */`);
      for (const item of nodes) {
        if (item.type === "custom_c") emitCustomCCall(item, "    ", initRegionLines);
        else if (item.type === "call_region") emitRegionCall(item, "    ", initRegionLines);
      }
    } else if (kind === "periodic" && region) {
      const rid = sanitizeCIdent(region.label);
      const periodMs = Math.max(1, Number(region.params.periodMs ?? 1e3));
      mainLoopCallLines.push(`        /* Execution Region: ${region.label} (Periodic every ${periodMs} ms) */`);
      mainLoopCallLines.push(`        if (g_${rid}_due) {`);
      mainLoopCallLines.push(`            g_${rid}_due = false;`);
      for (const item of nodes) {
        if (item.type === "custom_c") emitCustomCCall(item, "            ", mainLoopCallLines);
        else if (item.type === "call_region") emitRegionCall(item, "            ", mainLoopCallLines);
      }
      mainLoopCallLines.push(`        }`);
    } else if (kind === "isr" && region) {
      mainLoopCallLines.push(`        /* Execution Region: ${region.label} (ISR context \u2014 avoid blocking calls) */`);
      for (const item of nodes) {
        if (item.type === "custom_c") emitCustomCCall(item, "        ", mainLoopCallLines);
        else if (item.type === "call_region") emitRegionCall(item, "        ", mainLoopCallLines);
      }
    } else {
      if (region) {
        mainLoopCallLines.push(`        /* Execution Region: ${region.label} (while 1) */`);
      }
      for (const item of nodes) {
        if (item.type === "custom_c") emitCustomCCall(item, "        ", mainLoopCallLines);
        else if (item.type === "call_region") emitRegionCall(item, "        ", mainLoopCallLines);
      }
    }
  }
  const mainLines = [
    `#include "ti_msp_dl_config.h"`,
    ``,
    ...customCFuncDecls,
    ...subLoopFuncDecls,
    `int main(void) {`,
    `    SYSCFG_DL_init();`
  ];
  const swStartAdcs = adcNodes.filter(
    (adc) => !getConnectedSources(graph, adc.id, "soc").some((s) => s.type === "timer_g")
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
  const sysLines = [
    `/**`,
    ` * TI SysConfig script generated 1:1 from MSP Low Code Studio`,
    ` * Project: ${projectName}`,
    ` * Target:  MSPM0G3507SRHB (VQFN-32)`,
    ` * DRC:     ${drc.errors.length} error(s), ${drc.warnings.length} warning(s)`,
    ` */`,
    `const SYSCTL = scripting.addModule("/ti/driverlib/SYSCTL");`,
    `SYSCTL.forceDefaultClkConfig = true;`,
    ...usePll ? [
      `SYSCTL.waitState = "2";`,
      `SYSCTL.SYSPLL_Pdiv = 2;`,
      `SYSCTL.SYSPLL_Qdiv = ${pll.qdiv + 1};`,
      `SYSCTL.SYSPLL_CLK0En = true;`,
      `SYSCTL.HSCLKSource = "SYSPLLCLK0";`,
      `SYSCTL.MCLKSource = "HSCLK";`
    ] : [`SYSCTL.MCLKSource = "SYSOSC";`],
    ``
  ];
  const syscfgGpioPins = pinNodes.filter(
    (p) => p.type === "pin_digital_in" || p.type === "pin_digital_out"
  );
  if (syscfgGpioPins.length > 0) {
    sysLines.push(`const GPIO = scripting.addModule("/ti/driverlib/GPIO", {}, false);`);
    syscfgGpioPins.forEach((p, idx) => {
      const pName = sanitizeCIdent(p.label);
      const pin = String(p.pin || p.params.pin || "PA0").toUpperCase();
      const dioNum = getPinMuxInfo(pin)?.dioNum ?? 0;
      const isInputPin = p.type === "pin_digital_in";
      sysLines.push(`const GPIO${idx + 1} = GPIO.addInstance();`);
      sysLines.push(`GPIO${idx + 1}.$name = "${pName}";`);
      sysLines.push(`GPIO${idx + 1}.associatedPins.create(1);`);
      sysLines.push(`GPIO${idx + 1}.associatedPins[0].$name = "${pName}_PIN";`);
      sysLines.push(`GPIO${idx + 1}.associatedPins[0].assignedPort = "PORTA";`);
      sysLines.push(`GPIO${idx + 1}.associatedPins[0].assignedPin = "${dioNum}";`);
      sysLines.push(`GPIO${idx + 1}.associatedPins[0].direction = "${isInputPin ? "INPUT" : "OUTPUT"}";`);
      if (p.type === "pin_digital_in" && p.params.pull && p.params.pull !== "NONE") {
        sysLines.push(`GPIO${idx + 1}.associatedPins[0].internalResistor = "${p.params.pull}";`);
      }
      if (p.type === "pin_digital_out" && p.params.initialState === "HIGH") {
        sysLines.push(`GPIO${idx + 1}.associatedPins[0].initialValue = "SET";`);
      }
    });
    sysLines.push(``);
  }
  for (const a2 of vrefNodes) {
    sysLines.push(`const VREF = scripting.addModule("/ti/driverlib/VREF");`);
    sysLines.push(
      `VREF.basicIntVolt = "${a2.params.voltage === "2.5V" ? "DL_VREF_BUFCONFIG_OUTPUT_2_5V" : "DL_VREF_BUFCONFIG_OUTPUT_1_4V"}";`
    );
  }
  for (const a2 of adcNodes) {
    const id = sanitizeCIdent(a2.label);
    sysLines.push(`const ${id} = scripting.addModule("/ti/driverlib/ADC12").addInstance();`);
    sysLines.push(`${id}.$name = "${id}";`);
    sysLines.push(`${id}.peripheral.$assign = "${a2.params.instance || "ADC0"}";`);
    sysLines.push(`${id}.adcMem0chansel = "DL_ADC12_INPUT_CHAN_${Number(a2.params.channel ?? 0)}";`);
  }
  for (const a2 of opaNodes) {
    const id = sanitizeCIdent(a2.label);
    sysLines.push(`const ${id} = scripting.addModule("/ti/driverlib/OPA").addInstance();`);
    sysLines.push(`${id}.$name = "${id}";`);
    sysLines.push(`${id}.peripheral.$assign = "${a2.params.instance || "OPA0"}";`);
    sysLines.push(`${id}.cfg0Gain = "${String(a2.params.gain || "4")}";`);
  }
  for (const a2 of dacNodes) {
    const id = sanitizeCIdent(a2.label);
    sysLines.push(`const ${id} = scripting.addModule("/ti/driverlib/DAC12").addInstance();`);
    sysLines.push(`${id}.$name = "${id}";`);
  }
  for (const a2 of compNodes) {
    const id = sanitizeCIdent(a2.label);
    sysLines.push(`const ${id} = scripting.addModule("/ti/driverlib/COMP").addInstance();`);
    sysLines.push(`${id}.$name = "${id}";`);
    sysLines.push(`${id}.peripheral.$assign = "${a2.params.instance || "COMP0"}";`);
  }
  for (const a2 of timerNodes) {
    const id = sanitizeCIdent(a2.label);
    sysLines.push(`const ${id} = scripting.addModule("/ti/driverlib/TIMER").addInstance();`);
    sysLines.push(`${id}.$name = "${id}";`);
    sysLines.push(`${id}.peripheral.$assign = "${a2.params.instance || "TIMG0"}";`);
    sysLines.push(`${id}.timerPeriod = "${Number(a2.params.periodMs ?? 100)} ms";`);
  }
  for (const a2 of pwmNodes) {
    const id = sanitizeCIdent(a2.label);
    sysLines.push(`const ${id} = scripting.addModule("/ti/driverlib/PWM").addInstance();`);
    sysLines.push(`${id}.$name = "${id}";`);
    sysLines.push(`${id}.peripheral.$assign = "${a2.params.instance || "TIMA0"}";`);
  }
  for (const a2 of uartNodes) {
    const id = sanitizeCIdent(a2.label);
    sysLines.push(`const ${id} = scripting.addModule("/ti/driverlib/UART").addInstance();`);
    sysLines.push(`${id}.$name = "${id}";`);
    sysLines.push(`${id}.peripheral.$assign = "${a2.params.instance || "UART0"}";`);
    sysLines.push(`${id}.targetBaudRate = ${Number(a2.params.baudRate || 115200)};`);
  }
  for (const a2 of i2cNodes) {
    const id = sanitizeCIdent(a2.label);
    sysLines.push(`const ${id} = scripting.addModule("/ti/driverlib/I2C").addInstance();`);
    sysLines.push(`${id}.$name = "${id}";`);
    sysLines.push(`${id}.peripheral.$assign = "${a2.params.instance || "I2C0"}";`);
    sysLines.push(`${id}.basicControllerStandardBusSpeed = ${Number(a2.params.busSpeedKhz || 400) * 1e3};`);
  }
  for (const a2 of spiNodes) {
    const id = sanitizeCIdent(a2.label);
    sysLines.push(`const ${id} = scripting.addModule("/ti/driverlib/SPI").addInstance();`);
    sysLines.push(`${id}.$name = "${id}";`);
    sysLines.push(`${id}.peripheral.$assign = "${a2.params.instance || "SPI0"}";`);
    sysLines.push(`${id}.targetBitRate = ${Number(a2.params.bitRateMhz || 4) * 1e6};`);
  }
  for (const a2 of mcanNodes) {
    const id = sanitizeCIdent(a2.label);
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
    configH: hLines.join("\n") + "\n",
    configC: cLines.join("\n") + "\n",
    mainC: mainLines.join("\n") + "\n",
    syscfg: sysLines.join("\n") + "\n"
  };
}

// server/db/index.ts
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { eq } from "drizzle-orm";
import fs2 from "node:fs";
import path2 from "node:path";

// server/db/schema.ts
var schema_exports = {};
__export(schema_exports, {
  pinAssignments: () => pinAssignments,
  projects: () => projects,
  schematics: () => schematics,
  settings: () => settings
});
import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
var settings = sqliteTable("settings", {
  id: integer("id").primaryKey(),
  ccsPath: text("ccs_path").notNull().default(""),
  sdkPath: text("sdk_path").notNull().default(""),
  sysconfigPath: text("sysconfig_path").notNull().default(""),
  workspaceDir: text("workspace_dir").notNull(),
  defaultProbe: text("default_probe").notNull().default("jlink"),
  swdClockKhz: integer("swd_clock_khz").notNull().default(4e3),
  jlinkPath: text("jlink_path").notNull().default(""),
  openocdPath: text("openocd_path").notNull().default(""),
  dslitePath: text("dslite_path").notNull().default(""),
  bslCliPath: text("bsl_cli_path").notNull().default(""),
  uartPort: text("uart_port").notNull().default(""),
  uartBaud: integer("uart_baud").notNull().default(115200),
  updatedAt: text("updated_at").notNull()
});
var projects = sqliteTable("projects", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  targetMcu: text("target_mcu").notNull().default("MSPM0G3507SRHB"),
  workspacePath: text("workspace_path").notNull(),
  lastOpenedAt: text("last_opened_at").notNull(),
  createdAt: text("created_at").notNull()
});
var schematics = sqliteTable("schematics", {
  projectId: text("project_id").primaryKey().references(() => projects.id, { onDelete: "cascade" }),
  graphJson: text("graph_json").notNull(),
  updatedAt: text("updated_at").notNull()
});
var pinAssignments = sqliteTable("pin_assignments", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  projectId: text("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  pinName: text("pin_name").notNull(),
  peripheral: text("peripheral").notNull(),
  signal: text("signal").notNull(),
  direction: text("direction").notNull(),
  label: text("label").notNull(),
  isLocked: integer("is_locked", { mode: "boolean" }).notNull().default(true)
});

// server/workspace.ts
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
var DEFAULT_WORKSPACE_FOLDER_NAME = "MSP Low-Code Studio Workspace";
function isPathInsideDir(targetPath, parentDir) {
  const norm = (p) => process.platform === "win32" ? path.resolve(p).toLowerCase() : path.resolve(p);
  const resolvedTarget = norm(targetPath);
  const resolvedParent = norm(parentDir);
  return resolvedTarget === resolvedParent || resolvedTarget.startsWith(resolvedParent + path.sep);
}
function getDefaultWorkspaceDir(appDir2 = process.cwd()) {
  const envOverride = process.env.MLC_WORKSPACE_DIR?.trim();
  if (envOverride && !isPathInsideDir(envOverride, appDir2)) {
    return path.resolve(envOverride);
  }
  const homeCandidate = path.join(os.homedir(), DEFAULT_WORKSPACE_FOLDER_NAME);
  if (!isPathInsideDir(homeCandidate, appDir2)) {
    return path.resolve(homeCandidate);
  }
  return path.resolve(path.dirname(path.resolve(appDir2)), DEFAULT_WORKSPACE_FOLDER_NAME);
}
function assertWorkspaceOutsideApp(candidateDir, appDir2 = process.cwd()) {
  const resolved = path.resolve(candidateDir);
  if (isPathInsideDir(resolved, appDir2)) {
    throw new Error(
      `Project workspace directory must be outside the application folder (${path.resolve(appDir2)}). Choose a folder such as ${getDefaultWorkspaceDir(appDir2)}.`
    );
  }
  return resolved;
}
function sanitizeSlug(input) {
  const base = input.toLowerCase().replace(/\.mlc$/i, "").replace(/[^a-z0-9_-]+/g, "_").replace(/^_+|_+$/g, "");
  return base || "mspm0_project";
}
function resolveSafeSubpath(baseDir, childName) {
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(resolvedBase, childName);
  if (resolvedTarget !== resolvedBase && !resolvedTarget.startsWith(resolvedBase + path.sep)) {
    throw new Error("Resolved path escapes configured workspace directory.");
  }
  return resolvedTarget;
}
function ensureDir(dirPath) {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
}
function writeProjectFilesToDisk(projectDir, schematic, generated) {
  ensureDir(projectDir);
  ensureDir(path.join(projectDir, "build"));
  fs.writeFileSync(path.join(projectDir, "schematic.mlc.json"), JSON.stringify(schematic, null, 2), "utf8");
  fs.writeFileSync(path.join(projectDir, "project.syscfg"), generated.syscfg, "utf8");
  fs.writeFileSync(path.join(projectDir, "ti_msp_dl_config.h"), generated.configH, "utf8");
  fs.writeFileSync(path.join(projectDir, "ti_msp_dl_config.c"), generated.configC, "utf8");
  fs.writeFileSync(path.join(projectDir, "main.c"), generated.mainC, "utf8");
}
function removeProjectFolderSafe(workspaceDir, projectDir) {
  const resolvedBase = path.resolve(workspaceDir);
  const resolvedTarget = path.resolve(projectDir);
  if (resolvedTarget.startsWith(resolvedBase + path.sep) && fs.existsSync(resolvedTarget)) {
    fs.rmSync(resolvedTarget, { recursive: true, force: true });
  }
}

// server/db/index.ts
var appDir = path2.resolve(process.cwd());
var dataDir = path2.join(appDir, "data");
var defaultWorkspaceDir = getDefaultWorkspaceDir(appDir);
ensureDir(dataDir);
ensureDir(defaultWorkspaceDir);
var dbFile = path2.join(dataDir, "msp_low_code_studio.db");
var sqlite = new Database(dbFile);
sqlite.pragma("journal_mode = WAL");
sqlite.pragma("foreign_keys = ON");
var db = drizzle(sqlite, { schema: schema_exports });
function initDatabase() {
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS settings (
      id INTEGER PRIMARY KEY,
      ccs_path TEXT NOT NULL DEFAULT '',
      sdk_path TEXT NOT NULL DEFAULT '',
      sysconfig_path TEXT NOT NULL DEFAULT '',
      workspace_dir TEXT NOT NULL,
      default_probe TEXT NOT NULL DEFAULT 'jlink',
      swd_clock_khz INTEGER NOT NULL DEFAULT 4000,
      jlink_path TEXT NOT NULL DEFAULT '',
      openocd_path TEXT NOT NULL DEFAULT '',
      dslite_path TEXT NOT NULL DEFAULT '',
      bsl_cli_path TEXT NOT NULL DEFAULT '',
      uart_port TEXT NOT NULL DEFAULT '',
      uart_baud INTEGER NOT NULL DEFAULT 115200,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS projects (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      slug TEXT NOT NULL UNIQUE,
      target_mcu TEXT NOT NULL DEFAULT 'MSPM0G3507SRHB',
      workspace_path TEXT NOT NULL,
      last_opened_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS schematics (
      project_id TEXT PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,
      graph_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS pin_assignments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      pin_name TEXT NOT NULL,
      peripheral TEXT NOT NULL,
      signal TEXT NOT NULL,
      direction TEXT NOT NULL,
      label TEXT NOT NULL,
      is_locked INTEGER NOT NULL DEFAULT 1
    );
  `);
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const existingSettings = db.select().from(settings).where(eq(settings.id, 1)).get();
  if (!existingSettings) {
    db.insert(settings).values({
      id: 1,
      ccsPath: "",
      sdkPath: "",
      sysconfigPath: "",
      workspaceDir: defaultWorkspaceDir,
      defaultProbe: "jlink",
      swdClockKhz: 4e3,
      jlinkPath: "",
      openocdPath: "",
      dslitePath: "",
      bslCliPath: "",
      uartPort: "",
      uartBaud: 115200,
      updatedAt: now
    }).run();
  } else if (isPathInsideDir(existingSettings.workspaceDir, appDir)) {
    db.update(settings).set({ workspaceDir: defaultWorkspaceDir, updatedAt: now }).where(eq(settings.id, 1)).run();
  }
  const activeSettings = db.select().from(settings).where(eq(settings.id, 1)).get();
  const targetWorkspaceRoot = activeSettings && !isPathInsideDir(activeSettings.workspaceDir, appDir) ? activeSettings.workspaceDir : defaultWorkspaceDir;
  ensureDir(targetWorkspaceRoot);
  const existingProjects = db.select().from(projects).all();
  for (const proj of existingProjects) {
    if (isPathInsideDir(proj.workspacePath, appDir)) {
      const nextProjectDir = resolveSafeSubpath(targetWorkspaceRoot, proj.slug);
      ensureDir(nextProjectDir);
      if (fs2.existsSync(proj.workspacePath) && path2.resolve(proj.workspacePath) !== path2.resolve(nextProjectDir)) {
        fs2.cpSync(proj.workspacePath, nextProjectDir, { recursive: true, force: false });
      }
      db.update(projects).set({ workspacePath: nextProjectDir }).where(eq(projects.id, proj.id)).run();
    }
  }
  if (existingProjects.length === 0) {
    const starterId = "mspm0g3507_industrial_io";
    const starterSlug = "mspm0g3507_industrial_io";
    const starterName = "mspm0g3507_industrial_io.mlc";
    const projectDir = resolveSafeSubpath(defaultWorkspaceDir, starterSlug);
    const starterGraph = createStarterSchematic();
    const generated = generateProjectCode(starterName, starterGraph);
    const pins = extractPinAssignments(starterId, starterGraph);
    db.insert(projects).values({
      id: starterId,
      name: starterName,
      slug: starterSlug,
      targetMcu: MCU_INFO.partNumber,
      workspacePath: projectDir,
      lastOpenedAt: now,
      createdAt: now
    }).run();
    db.insert(schematics).values({
      projectId: starterId,
      graphJson: JSON.stringify(starterGraph),
      updatedAt: now
    }).run();
    for (const p of pins) {
      db.insert(pinAssignments).values({
        projectId: starterId,
        pinName: p.pinName,
        peripheral: p.peripheral,
        signal: p.signal,
        direction: p.direction,
        label: p.label,
        isLocked: p.isLocked
      }).run();
    }
    writeProjectFilesToDisk(projectDir, starterGraph, generated);
  }
}

// server/toolchain.ts
import { spawn } from "node:child_process";
import fs3 from "node:fs";
import os2 from "node:os";
import path3 from "node:path";
function makeLog(channel, stream, text2, projectId) {
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    timestamp: (/* @__PURE__ */ new Date()).toISOString(),
    channel,
    stream,
    text: text2,
    projectId
  };
}
function findExecutableInPath(names) {
  const pathEnv = process.env.PATH || "";
  const dirs = pathEnv.split(path3.delimiter).filter(Boolean);
  for (const dir of dirs) {
    for (const name of names) {
      const candidate = path3.join(dir, name);
      if (fs3.existsSync(candidate) && fs3.statSync(candidate).isFile()) {
        return candidate;
      }
    }
  }
  return "";
}
function firstExisting(candidates) {
  for (const c of candidates) {
    if (c && fs3.existsSync(c)) return c;
  }
  return "";
}
function listMatchingSubdirs(parent, prefix) {
  if (!parent || !fs3.existsSync(parent)) return [];
  try {
    return fs3.readdirSync(parent, { withFileTypes: true }).filter((d) => d.isDirectory() && d.name.toLowerCase().startsWith(prefix.toLowerCase())).map((d) => path3.join(parent, d.name)).sort().reverse();
  } catch {
    return [];
  }
}
function findFileUnder(root, fileName, maxDepth = 4) {
  if (!root || !fs3.existsSync(root)) return "";
  const targetLower = fileName.toLowerCase();
  const skipDirs = /* @__PURE__ */ new Set([
    "node_modules",
    ".git",
    "doc",
    "docs",
    "examples",
    "source",
    "tirex4",
    "eclipse",
    "theia",
    "install_info",
    "install_logs",
    "uninstallers"
  ]);
  const matches = [];
  const walk = (dir, depth) => {
    if (depth > maxDepth) return;
    let entries;
    try {
      entries = fs3.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const fullPath = path3.join(dir, entry.name);
      if (entry.isFile() && entry.name.toLowerCase() === targetLower) {
        matches.push(fullPath);
      } else if (entry.isDirectory() && depth < maxDepth) {
        if (!skipDirs.has(entry.name.toLowerCase())) {
          walk(fullPath, depth + 1);
        }
      }
    }
  };
  walk(root, 0);
  return matches.sort().reverse()[0] || "";
}
function detectToolchain() {
  const platform = os2.platform();
  const isWin = platform === "win32";
  const exe = isWin ? ".exe" : "";
  const home = os2.homedir();
  const tiRoots = isWin ? ["C:\\ti", path3.join(home, "ti")] : [path3.join(home, "ti"), "/opt/ti", "/Applications/ti"];
  const ccsCandidates = [];
  const sdkCandidates = [];
  const syscfgCandidates = [];
  const openocdSubdirs = [];
  for (const root of tiRoots) {
    for (const d of listMatchingSubdirs(root, "ccs21")) ccsCandidates.push(d);
    for (const d of listMatchingSubdirs(root, "ccs")) {
      if (!ccsCandidates.includes(d)) ccsCandidates.push(d);
    }
    for (const d of listMatchingSubdirs(root, "mspm0_sdk")) sdkCandidates.push(d);
    for (const d of listMatchingSubdirs(root, "sysconfig")) {
      syscfgCandidates.push(path3.join(d, isWin ? "sysconfig_cli.bat" : "sysconfig_cli.sh"));
    }
    if (fs3.existsSync(root)) {
      try {
        const dirs = fs3.readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory() && d.name.toLowerCase().includes("openocd")).map((d) => path3.join(root, d.name)).sort().reverse();
        openocdSubdirs.push(...dirs);
      } catch {
      }
    }
  }
  const ccsPath = firstExisting(ccsCandidates);
  const tiarmclangCandidates = [];
  for (const ccs of ccsCandidates) {
    const compilerParents = [
      path3.join(ccs, "ccs", "tools", "compiler"),
      path3.join(ccs, "tools", "compiler")
    ];
    for (const parent of compilerParents) {
      for (const d of listMatchingSubdirs(parent, "ti-cgt-armllvm")) {
        tiarmclangCandidates.push(path3.join(d, "bin", `tiarmclang${exe}`));
      }
    }
  }
  const tiarmclangPath = firstExisting(tiarmclangCandidates);
  const syscfgCliName = isWin ? "sysconfig_cli.bat" : "sysconfig_cli.sh";
  const ccsSyscfgCandidates = [];
  for (const ccs of ccsCandidates) {
    for (const utilsDir of [path3.join(ccs, "ccs", "utils"), path3.join(ccs, "utils")]) {
      for (const sd of listMatchingSubdirs(utilsDir, "sysconfig")) {
        ccsSyscfgCandidates.push(path3.join(sd, syscfgCliName));
      }
    }
  }
  const sysconfigPath = firstExisting([...ccsSyscfgCandidates, ...syscfgCandidates]);
  const sdkPath = firstExisting(sdkCandidates);
  const jlinkCandidates = [];
  if (isWin) {
    for (const seggerRoot of ["C:\\Program Files\\SEGGER", "C:\\Program Files (x86)\\SEGGER"]) {
      for (const d of listMatchingSubdirs(seggerRoot, "JLink")) {
        jlinkCandidates.push(path3.join(d, "JLink.exe"));
      }
    }
  } else {
    for (const d of listMatchingSubdirs("/opt/SEGGER", "JLink")) {
      jlinkCandidates.push(path3.join(d, "JLinkExe"));
    }
    jlinkCandidates.push("/usr/bin/JLinkExe", "/usr/local/bin/JLinkExe");
  }
  const jlinkPath = findExecutableInPath(isWin ? ["JLink.exe"] : ["JLinkExe"]) || firstExisting(jlinkCandidates);
  const openocdExe = `openocd${exe}`;
  const openocdCandidates = [];
  for (const ccs of ccsCandidates) {
    for (const sub of [
      path3.join(ccs, "ccs", "tools"),
      path3.join(ccs, "ccs", "ccs_base"),
      path3.join(ccs, "ccs", "utils"),
      path3.join(ccs, "tools"),
      path3.join(ccs, "ccs_base")
    ]) {
      const hit = findFileUnder(sub, openocdExe, 4);
      if (hit) openocdCandidates.push(hit);
    }
  }
  for (const d of openocdSubdirs) {
    openocdCandidates.push(path3.join(d, "bin", openocdExe));
    openocdCandidates.push(path3.join(d, openocdExe));
    const hit = findFileUnder(d, openocdExe, 3);
    if (hit) openocdCandidates.push(hit);
  }
  let openocdPath = firstExisting(openocdCandidates);
  if (!openocdPath) {
    for (const root of tiRoots) {
      const hit = findFileUnder(root, openocdExe, 4);
      if (hit) {
        openocdPath = hit;
        break;
      }
    }
  }
  const dslitePath = firstExisting(
    ccsCandidates.flatMap((ccs) => [
      path3.join(ccs, "ccs", "ccs_base", "DebugServer", "bin", isWin ? "DSLite.exe" : "DSLite"),
      path3.join(ccs, "ccs_base", "DebugServer", "bin", isWin ? "DSLite.exe" : "DSLite")
    ])
  );
  const bslCliPath = firstExisting(
    sdkCandidates.map((sdk) => path3.join(sdk, "tools", "bsl", "BSL_GUI_exe", "MSPM0_BSL_GUI.exe"))
  ) || findExecutableInPath([`MSPM0_BSL_GUI${exe}`, "mspm0-bsl", "bsl-scripter"]);
  return {
    platform,
    ccsPath,
    tiarmclangPath,
    sysconfigPath,
    sdkPath,
    jlinkPath,
    openocdPath,
    dslitePath,
    bslCliPath,
    detected: {
      ccs: Boolean(ccsPath),
      tiarmclang: Boolean(tiarmclangPath),
      sysconfig: Boolean(sysconfigPath),
      sdk: Boolean(sdkPath),
      jlink: Boolean(jlinkPath),
      openocd: Boolean(openocdPath),
      dslite: Boolean(dslitePath),
      bslCli: Boolean(bslCliPath)
    }
  };
}
function resolveOpenOcdScriptsDir(binary) {
  if (!binary) {
    return { scriptsDir: "", targetCfg: "target/ti_mspm0.cfg", targetCfgFound: false };
  }
  const binDir = path3.dirname(binary);
  const parent = path3.dirname(binDir);
  const candidates = [
    path3.join(parent, "share", "openocd", "scripts"),
    path3.join(parent, "openocd", "scripts"),
    path3.join(parent, "scripts"),
    path3.join(binDir, "scripts"),
    "/usr/share/openocd/scripts",
    "/usr/local/share/openocd/scripts"
  ];
  let scriptsDir = "";
  for (const dir of candidates) {
    if (fs3.existsSync(path3.join(dir, "interface"))) {
      scriptsDir = dir;
      break;
    }
  }
  if (!scriptsDir) {
    return { scriptsDir: "", targetCfg: "target/ti_mspm0.cfg", targetCfgFound: false };
  }
  for (const cfg of ["target/ti_mspm0.cfg", "target/ti_mspm0l.cfg"]) {
    if (fs3.existsSync(path3.join(scriptsDir, cfg))) {
      return { scriptsDir, targetCfg: cfg, targetCfgFound: true };
    }
  }
  return { scriptsDir, targetCfg: "target/ti_mspm0.cfg", targetCfgFound: false };
}
function resolveTiarmclangFromSettings(settings2) {
  const isWin = os2.platform() === "win32";
  const exe = isWin ? ".exe" : "";
  if (settings2.ccsPath) {
    const directCompilerDir = path3.join(settings2.ccsPath, "ccs", "tools", "compiler");
    const clangDirs = listMatchingSubdirs(directCompilerDir, "ti-cgt-armllvm");
    for (const d of clangDirs) {
      const bin = path3.join(d, "bin", `tiarmclang${exe}`);
      if (fs3.existsSync(bin)) return bin;
    }
    const direct = path3.join(settings2.ccsPath, "bin", `tiarmclang${exe}`);
    if (fs3.existsSync(direct)) return direct;
  }
  return detectToolchain().tiarmclangPath;
}
function resolveSysconfigFromSettings(settings2) {
  if (settings2.sysconfigPath && fs3.existsSync(settings2.sysconfigPath)) {
    return settings2.sysconfigPath;
  }
  return detectToolchain().sysconfigPath;
}
function quoteCmdArg(arg) {
  const safe = String(arg).replace(/"/g, '""');
  return `"${safe}"`;
}
function detectFlashOutputError(probe, output) {
  const patterns = probe === "jlink" ? [
    /error occurred:\s*.+/i,
    /could not connect to the target device/i,
    /cannot connect to target/i,
    /no emulators connected/i,
    /failed to open/i,
    /could not read cpuid/i,
    /downloading failed|verification failed|programming failed/i,
    /target voltage too low|vtarget\s*=\s*0\.0/i,
    /unknown device|unsupported device/i
  ] : probe === "openocd" || probe === "cmsis_dap" || probe === "stlink" ? [
    /\*\*\s*(?:Programming|Verify)\s+Failed\s*\*\*/i,
    /unable to open|no device found|can't find .*\.cfg|libusb_open\(\) failed/i,
    /\bError:\s*.+/i
  ] : probe === "xds110" ? [/\bError:\s*.+/i, /failed to connect|target is held in reset/i] : [/\berror\b/i];
  const lines = output.split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    if (patterns.some((re) => re.test(trimmed))) return trimmed;
  }
  return null;
}
async function runProcess(command, args, cwd, projectId, emit) {
  emit(makeLog("terminal", "command", `$ ${command} ${args.join(" ")}`, projectId));
  const isWinBatch = os2.platform() === "win32" && /\.(bat|cmd)$/i.test(command);
  const spawnCmd = isWinBatch ? process.env.COMSPEC || "cmd.exe" : command;
  const spawnArgs = isWinBatch ? ["/d", "/s", "/c", `"${[command, ...args].map(quoteCmdArg).join(" ")}"`] : args;
  return new Promise((resolve) => {
    let stdout = "";
    let stderr = "";
    let settled = false;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      resolve(result);
    };
    let child;
    try {
      child = spawn(spawnCmd, spawnArgs, {
        cwd,
        shell: false,
        windowsHide: true,
        windowsVerbatimArguments: isWinBatch
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      emit(makeLog("terminal", "error", message, projectId));
      finish({ code: -1, stdout: "", stderr: message });
      return;
    }
    child.stdout.on("data", (chunk) => {
      const text2 = chunk.toString("utf8");
      stdout += text2;
      for (const line of text2.split(/\r?\n/)) {
        if (line.trim()) emit(makeLog("terminal", "stdout", line, projectId));
      }
    });
    child.stderr.on("data", (chunk) => {
      const text2 = chunk.toString("utf8");
      stderr += text2;
      for (const line of text2.split(/\r?\n/)) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        const isWarn = /\bwarning\s*:/i.test(trimmed) && !/\berror\s*:/i.test(trimmed);
        emit(makeLog("terminal", isWarn ? "warning" : "stderr", line, projectId));
      }
    });
    child.on("error", (err) => {
      stderr += err.message;
      emit(makeLog("terminal", "error", `Process launch error: ${err.message}`, projectId));
      finish({ code: -1, stdout, stderr });
    });
    child.on("close", (code) => {
      finish({ code: code ?? -1, stdout, stderr });
    });
  });
}
function parseCompilerProblems(output) {
  const problems = [];
  const lines = output.split(/\r?\n/);
  lines.forEach((line, idx) => {
    const m = /^(.+?):(\d+):(\d+):\s+(error|warning|fatal error):\s+(.+)$/i.exec(line.trim());
    if (m) {
      problems.push({
        id: `cmp-${idx}`,
        severity: m[4].toLowerCase().includes("warning") ? "warning" : "error",
        source: "compiler",
        file: path3.basename(m[1]),
        line: Number(m[2]),
        column: Number(m[3]),
        message: m[5]
      });
    } else if (/^error:/i.test(line.trim()) || /conflict/i.test(line.trim())) {
      problems.push({
        id: `gen-${idx}`,
        severity: "error",
        source: "sysconfig",
        message: line.trim()
      });
    }
  });
  return problems;
}
function parseMemoryMap(mapPath) {
  if (!fs3.existsSync(mapPath)) return { flash: null, sram: null };
  try {
    const text2 = fs3.readFileSync(mapPath, "utf8");
    const flashMatch = /FLASH\s+[0-9a-fA-F]+\s+[0-9a-fA-F]+\s+([0-9a-fA-F]+)/.exec(text2);
    const sramMatch = /SRAM\s+[0-9a-fA-F]+\s+[0-9a-fA-F]+\s+([0-9a-fA-F]+)/.exec(text2);
    return {
      flash: flashMatch ? parseInt(flashMatch[1], 16) : null,
      sram: sramMatch ? parseInt(sramMatch[1], 16) : null
    };
  } catch {
    return { flash: null, sram: null };
  }
}
async function runSysConfigValidation(settings2, projectId, projectDir, emit) {
  const syscfgPath = path3.join(projectDir, "project.syscfg");
  const cli = resolveSysconfigFromSettings(settings2);
  if (!cli) {
    const msg = "TI SysConfig CLI (sysconfig_cli) was not detected on this host machine. Configure the SysConfig path in Settings to run real hardware constraint solving.";
    emit(makeLog("output", "stderr", msg, projectId));
    return {
      success: false,
      invokedCli: false,
      conflicts: [],
      warnings: [
        {
          id: "syscfg-missing",
          severity: "warning",
          source: "sysconfig",
          message: msg,
          file: "project.syscfg"
        }
      ],
      rawOutput: msg,
      missingTool: "sysconfig_cli"
    };
  }
  const syscfgDevice = MCU_INFO.partNumber.replace(/SRHB$/i, "");
  const args = ["-d", syscfgDevice, "--compiler", "ticlang", "-o", path3.join(projectDir, "build"), syscfgPath];
  if (settings2.sdkPath && fs3.existsSync(settings2.sdkPath)) {
    const productJson = path3.join(settings2.sdkPath, ".metadata", "product.json");
    if (fs3.existsSync(productJson)) {
      args.unshift("-s", productJson);
    }
  }
  const res = await runProcess(cli, args, projectDir, projectId, emit);
  const combined = `${res.stdout}
${res.stderr}`.trim();
  const parsed = parseCompilerProblems(combined);
  const conflicts = parsed.filter((p) => p.severity === "error");
  const warnings = parsed.filter((p) => p.severity === "warning");
  if (res.code !== 0 && conflicts.length === 0) {
    conflicts.push({
      id: "syscfg-exec-failed",
      severity: "error",
      source: "sysconfig",
      file: "project.syscfg",
      message: combined || `SysConfig CLI exited with code ${res.code}.`
    });
  }
  return {
    success: res.code === 0 && conflicts.length === 0,
    invokedCli: true,
    conflicts,
    warnings,
    rawOutput: combined
  };
}
function formatDuration(ms) {
  if (ms < 1e3) return `${ms} ms`;
  return `${(ms / 1e3).toFixed(2)} s`;
}
async function runCcsBuild(settings2, projectId, projectDir, emit) {
  const buildStart = Date.now();
  const step1Start = Date.now();
  emit(makeLog("output", "info", `[1/4] Checking CCS 21.0.0 toolchain & MSPM0 SDK for ${MCU_INFO.partNumber}...`, projectId));
  const clang = resolveTiarmclangFromSettings(settings2);
  const buildDir = path3.join(projectDir, "build");
  fs3.mkdirSync(buildDir, { recursive: true });
  if (!clang) {
    const msg = "Code Composer Studio 21.0.0 compiler (tiarmclang) was not found on this host machine. Set your local CCS 21.0.0 and MSPM0 SDK paths in Settings.";
    emit(makeLog("output", "error", `[1/4] Toolchain check failed (${formatDuration(Date.now() - step1Start)}): ${msg}`, projectId));
    return {
      success: false,
      metrics: {
        status: "TOOLCHAIN_MISSING",
        flashUsedBytes: null,
        flashTotalBytes: MCU_INFO.flashBytes,
        sramUsedBytes: null,
        sramTotalBytes: MCU_INFO.sramBytes,
        errors: 1,
        warnings: 0,
        lastBuildAt: (/* @__PURE__ */ new Date()).toISOString(),
        elfPath: null,
        hexPath: null
      },
      problems: [
        {
          id: "missing-tiarmclang",
          severity: "error",
          source: "compiler",
          message: msg
        }
      ],
      rawOutput: msg,
      missingTool: "tiarmclang"
    };
  }
  const syscfgCli = resolveSysconfigFromSettings(settings2);
  const elfPath = path3.join(buildDir, "firmware.out");
  const hexPath = path3.join(buildDir, "firmware.hex");
  const mapPath = path3.join(buildDir, "firmware.map");
  const args = [
    "-mcpu=cortex-m0plus",
    "-march=thumbv6m",
    "-mfloat-abi=soft",
    "-mthumb",
    "-D__MSPM0G3507__",
    "-O2",
    "-Wall",
    "-I",
    projectDir
  ];
  const extraSources = [];
  const extraLibs = [];
  let startupCandidate = "";
  let driverlibCandidate = "";
  let linkerCandidate = "";
  if (settings2.sdkPath && fs3.existsSync(settings2.sdkPath)) {
    const sdkSrc = path3.join(settings2.sdkPath, "source");
    const cmsisInc = path3.join(sdkSrc, "third_party", "CMSIS", "Core", "Include");
    if (fs3.existsSync(sdkSrc)) args.push("-I", sdkSrc);
    if (fs3.existsSync(cmsisInc)) args.push("-I", cmsisInc);
    startupCandidate = firstExisting([
      path3.join(sdkSrc, "ti", "devices", "msp", "m0p", "startup_system_files", "ticlang", "startup_mspm0g3507_ticlang.c"),
      path3.join(sdkSrc, "ti", "devices", "msp", "m0p", "startup_system_files", "ticlang", "startup_mspm0g350x_ticlang.c")
    ]);
    if (startupCandidate) extraSources.push(startupCandidate);
    driverlibCandidate = firstExisting([
      path3.join(sdkSrc, "ti", "driverlib", "lib", "ticlang", "m0p", "mspm0g1x0x_g3x0x", "driverlib.a"),
      path3.join(sdkSrc, "ti", "driverlib", "lib", "ticlang", "m0p", "mspm0g350x", "driverlib.a")
    ]);
    if (driverlibCandidate) extraLibs.push(driverlibCandidate);
    linkerCandidate = firstExisting([
      path3.join(sdkSrc, "ti", "devices", "msp", "m0p", "linker_files", "ticlang", "mspm0g3507.cmd")
    ]);
    if (linkerCandidate) extraLibs.push(linkerCandidate);
  }
  args.push(
    path3.join(projectDir, "main.c"),
    path3.join(projectDir, "ti_msp_dl_config.c"),
    ...extraSources,
    ...extraLibs,
    `-Wl,-m${mapPath}`,
    "-o",
    elfPath
  );
  emit(makeLog("output", "stdout", `  compiler : ${clang}`, projectId));
  emit(makeLog("output", "stdout", `  startup  : ${startupCandidate ? path3.basename(startupCandidate) : "none"}`, projectId));
  emit(makeLog("output", "stdout", `  driverlib: ${driverlibCandidate ? path3.basename(driverlibCandidate) : "none"}`, projectId));
  emit(makeLog("output", "stdout", `  linker   : ${linkerCandidate ? path3.basename(linkerCandidate) : "none"}`, projectId));
  emit(makeLog("output", "stdout", `  sysconfig: ${syscfgCli || "not configured"}`, projectId));
  emit(makeLog("output", "success", `[1/4] Toolchain & SDK ready (${formatDuration(Date.now() - step1Start)}).`, projectId));
  const step2Start = Date.now();
  const syscfgProblems = [];
  if (syscfgCli) {
    emit(makeLog("output", "info", "[2/4] Running TI SysConfig pin & peripheral validation...", projectId));
    const syscfgRes = await runSysConfigValidation(settings2, projectId, projectDir, emit);
    syscfgProblems.push(...syscfgRes.conflicts, ...syscfgRes.warnings);
    const syscfgStream = !syscfgRes.success ? "error" : syscfgRes.warnings.length > 0 ? "warning" : "success";
    emit(
      makeLog(
        "output",
        syscfgStream,
        `[2/4] SysConfig validation finished (${formatDuration(Date.now() - step2Start)}) \u2014 ${syscfgRes.conflicts.length} errors, ${syscfgRes.warnings.length} warnings.`,
        projectId
      )
    );
  } else {
    emit(makeLog("output", "warning", "[2/4] Skipped SysConfig validation (sysconfig_cli not configured).", projectId));
  }
  const step3Start = Date.now();
  emit(makeLog("output", "info", `[3/4] Compiling & linking firmware for ${MCU_INFO.partNumber} (tiarmclang)...`, projectId));
  const res = await runProcess(clang, args, projectDir, projectId, emit);
  const combined = `${res.stdout}
${res.stderr}`.trim();
  const compileProblems = parseCompilerProblems(combined);
  const compileErrors = compileProblems.filter((p) => p.severity === "error").length || (res.code === 0 ? 0 : 1);
  const compileWarnings = compileProblems.filter((p) => p.severity === "warning").length;
  const compileSuccess = res.code === 0;
  emit(
    makeLog(
      "output",
      compileSuccess ? compileWarnings > 0 ? "warning" : "success" : "error",
      `[3/4] Compile & link ${compileSuccess ? "finished" : "failed"} (${formatDuration(Date.now() - step3Start)}, exit=${res.code}) \u2014 ${compileErrors} errors, ${compileWarnings} warnings.`,
      projectId
    )
  );
  const syscfgErrors = syscfgProblems.filter((p) => p.severity === "error").length;
  const syscfgWarnings = syscfgProblems.filter((p) => p.severity === "warning").length;
  const problems = [...syscfgProblems, ...compileProblems];
  const errors = syscfgErrors + compileErrors;
  const warnings = syscfgWarnings + compileWarnings;
  const success = compileSuccess;
  const step4Start = Date.now();
  let producedHex = null;
  const mem = parseMemoryMap(mapPath);
  if (success) {
    const objcopy = path3.join(path3.dirname(clang), os2.platform() === "win32" ? "tiarmobjcopy.exe" : "tiarmobjcopy");
    if (fs3.existsSync(objcopy)) {
      emit(makeLog("output", "info", "[4/4] Generating Intel HEX image (tiarmobjcopy)...", projectId));
      const hexRes = await runProcess(objcopy, ["-O", "ihex", elfPath, hexPath], projectDir, projectId, emit);
      if (hexRes.code === 0 && fs3.existsSync(hexPath)) {
        producedHex = hexPath;
        const hexSize = fs3.statSync(hexPath).size;
        emit(
          makeLog(
            "output",
            "success",
            `[4/4] HEX generated: ${path3.basename(hexPath)} (${hexSize.toLocaleString()} bytes, ${formatDuration(Date.now() - step4Start)}).`,
            projectId
          )
        );
      } else {
        emit(
          makeLog(
            "output",
            "error",
            `[4/4] HEX generation failed (exit=${hexRes.code}, ${formatDuration(Date.now() - step4Start)}).`,
            projectId
          )
        );
      }
    } else {
      emit(makeLog("output", "warning", "[4/4] Skipped HEX generation (tiarmobjcopy not found).", projectId));
    }
    if (mem.flash !== null || mem.sram !== null) {
      const flashStr = mem.flash !== null ? `${mem.flash.toLocaleString()} / ${MCU_INFO.flashBytes.toLocaleString()} B` : "\u2014";
      const sramStr = mem.sram !== null ? `${mem.sram.toLocaleString()} / ${MCU_INFO.sramBytes.toLocaleString()} B` : "\u2014";
      emit(makeLog("output", "info", `  memory   : Flash ${flashStr} | SRAM ${sramStr}`, projectId));
    }
  } else {
    emit(makeLog("output", "warning", "[4/4] Skipped HEX generation due to compile/link failure.", projectId));
  }
  const totalDur = formatDuration(Date.now() - buildStart);
  const summaryStream = !compileSuccess ? "error" : errors > 0 || warnings > 0 ? "warning" : "success";
  const summaryMsg = !compileSuccess ? `Build failed with exit code ${res.code} (${errors} errors, ${warnings} warnings) in ${totalDur}` : syscfgErrors > 0 ? `Build compiled with ${syscfgErrors} SysConfig error(s) (${errors} errors, ${warnings} warnings) in ${totalDur}` : `Build succeeded (${errors} errors, ${warnings} warnings) in ${totalDur}`;
  emit(makeLog("output", summaryStream, summaryMsg, projectId));
  return {
    success,
    metrics: {
      status: success ? "SUCCESS" : "FAILED",
      flashUsedBytes: mem.flash,
      flashTotalBytes: MCU_INFO.flashBytes,
      sramUsedBytes: mem.sram,
      sramTotalBytes: MCU_INFO.sramBytes,
      errors,
      warnings,
      lastBuildAt: (/* @__PURE__ */ new Date()).toISOString(),
      elfPath: success ? elfPath : null,
      hexPath: producedHex
    },
    problems,
    rawOutput: combined
  };
}
async function runProbeFlash(settings2, projectId, projectDir, emit) {
  const flashStart = Date.now();
  const probe = settings2.defaultProbe;
  const detected = detectToolchain();
  const firmwarePath = path3.join(projectDir, "build", "firmware.out");
  emit(makeLog("output", "info", `[1/2] Preparing probe (${probe}) & checking firmware binary...`, projectId));
  let binary = "";
  let args = [];
  if (probe === "jlink") {
    binary = settings2.jlinkPath || detected.jlinkPath;
    if (!binary) {
      const msg = "SEGGER JLinkExe not found. Configure J-Link path in Settings or install SEGGER J-Link Software.";
      emit(makeLog("output", "error", `[1/2] Failed: ${msg}`, projectId));
      return { success: false, probe, command: "JLinkExe", rawOutput: msg, missingTool: "JLinkExe" };
    }
    const swdKhz = Math.min(12e3, Math.max(100, Math.round(Number(settings2.swdClockKhz) || 4e3)));
    const scriptPath = path3.join(projectDir, "build", "flash.jlink");
    fs3.writeFileSync(
      scriptPath,
      `ExitOnError 1
connect
loadfile "${firmwarePath}"
r
g
qc
`,
      "utf8"
    );
    args = [
      "-Device",
      "MSPM0G3507",
      "-If",
      "SWD",
      "-Speed",
      String(swdKhz),
      "-ExitOnError",
      "1",
      "-CommandFile",
      scriptPath
    ];
  } else if (probe === "openocd" || probe === "cmsis_dap" || probe === "stlink") {
    binary = settings2.openocdPath || detected.openocdPath;
    if (!binary) {
      const msg = "OpenOCD executable not found. Configure OpenOCD path in Settings.";
      emit(makeLog("output", "error", `[1/2] Failed: ${msg}`, projectId));
      return { success: false, probe, command: "openocd", rawOutput: msg, missingTool: "openocd" };
    }
    const ifaceCfg = probe === "stlink" ? "interface/stlink.cfg" : "interface/cmsis-dap.cfg";
    const ocdScripts = resolveOpenOcdScriptsDir(binary);
    args = [
      ...ocdScripts.scriptsDir ? ["-s", ocdScripts.scriptsDir] : [],
      "-f",
      ifaceCfg,
      "-f",
      ocdScripts.targetCfg,
      "-c",
      `adapter speed ${Math.min(12e3, Math.max(100, Number(settings2.swdClockKhz) || 4e3))}`,
      "-c",
      `program "${firmwarePath}" verify reset exit`
    ];
  } else if (probe === "xds110") {
    binary = settings2.dslitePath || detected.dslitePath;
    if (!binary) {
      const msg = "TI DSLite (XDS110) executable not found. Configure CCS 21.0.0 path in Settings.";
      emit(makeLog("output", "error", `[1/2] Failed: ${msg}`, projectId));
      return { success: false, probe, command: "DSLite", rawOutput: msg, missingTool: "DSLite" };
    }
    args = ["load", "-f", firmwarePath];
  } else {
    binary = settings2.bslCliPath || detected.bslCliPath;
    if (!binary) {
      const msg = "UART BSL CLI tool not found. Configure BSL CLI path in Settings.";
      emit(makeLog("output", "error", `[1/2] Failed: ${msg}`, projectId));
      return { success: false, probe, command: "uart_bsl", rawOutput: msg, missingTool: "uart_bsl" };
    }
    args = ["--port", settings2.uartPort || "COM3", "--file", firmwarePath];
  }
  if (!fs3.existsSync(firmwarePath)) {
    const msg = `No compiled firmware found at ${firmwarePath}. Run Build first with CCS 21.0.0.`;
    emit(makeLog("output", "error", `[1/2] Failed: ${msg}`, projectId));
    return { success: false, probe, command: binary, rawOutput: msg };
  }
  const fwSize = fs3.statSync(firmwarePath).size;
  emit(makeLog("output", "stdout", `  probe    : ${binary}`, projectId));
  emit(makeLog("output", "stdout", `  firmware : ${path3.basename(firmwarePath)} (${fwSize.toLocaleString()} bytes)`, projectId));
  emit(makeLog("output", "success", `[1/2] Probe & firmware ready (${formatDuration(Date.now() - flashStart)}).`, projectId));
  const step2Start = Date.now();
  const swdKhzDisplay = Math.min(12e3, Math.max(100, Math.round(Number(settings2.swdClockKhz) || 4e3)));
  emit(makeLog("output", "info", `[2/2] Flashing target ${MCU_INFO.partNumber} via ${probe} (${swdKhzDisplay} kHz)...`, projectId));
  let res = await runProcess(binary, args, projectDir, projectId, emit);
  let combined = `${res.stdout}
${res.stderr}`.trim();
  let outputError = detectFlashOutputError(probe, combined);
  let flashOk = res.code === 0 && !outputError;
  let usedArgs = args;
  if (!flashOk && probe === "jlink" && /could not connect|cannot connect|cpuid|ahb rom|could not find core/i.test(combined)) {
    const retrySpeed = Math.min(swdKhzDisplay, 100);
    const retryScriptPath = path3.join(projectDir, "build", "flash_retry.jlink");
    fs3.writeFileSync(
      retryScriptPath,
      `ExitOnError 1
rsettype 0
loadfile "${firmwarePath}"
r
g
qc
`,
      "utf8"
    );
    usedArgs = [
      "-Device",
      "MSPM0G3507",
      "-If",
      "SWD",
      "-Speed",
      String(retrySpeed),
      "-ExitOnError",
      "1",
      "-CommandFile",
      retryScriptPath
    ];
    emit(
      makeLog(
        "output",
        "warning",
        `[2/2] SWD attach failed at ${swdKhzDisplay} kHz \u2014 retrying with rsettype 0 (NORMAL) at ${retrySpeed} kHz...`,
        projectId
      )
    );
    res = await runProcess(binary, usedArgs, projectDir, projectId, emit);
    combined = `${res.stdout}
${res.stderr}`.trim();
    outputError = detectFlashOutputError(probe, combined);
    flashOk = res.code === 0 && !outputError;
  }
  const failDetail = outputError ? ` \u2014 ${outputError}` : "";
  emit(
    makeLog(
      "output",
      flashOk ? "success" : "error",
      flashOk ? `[2/2] Flash succeeded via ${probe} (${formatDuration(Date.now() - step2Start)}).` : `[2/2] Flash failed via ${probe} (exit=${res.code}, ${formatDuration(Date.now() - step2Start)})${failDetail}`,
      projectId
    )
  );
  if (!flashOk && probe === "jlink" && /could not connect|cannot connect|cpuid|ahb rom|vtarget|sector is locked/i.test(combined)) {
    emit(
      makeLog(
        "output",
        "warning",
        "Hint: Check SWDIO/SWCLK/nRST/GND & 3.3V power, set SWD Clock to 100 kHz, or power-cycle / hold BSL (PA18) while resetting. Do NOT run bare `erase` in J-Link (0x41C00000 is protected NONMAIN); use `loadfile` directly or `erase 0x00000000 0x0001FFFF`.",
        projectId
      )
    );
  }
  return {
    success: flashOk,
    probe,
    command: `${binary} ${usedArgs.join(" ")}`,
    rawOutput: combined
  };
}
async function checkCSyntaxWithCompiler(settings2, payload) {
  const isWin = os2.platform() === "win32";
  const tiarmclang = resolveTiarmclangFromSettings(settings2);
  const compiler = tiarmclang || findExecutableInPath(isWin ? ["clang.exe", "gcc.exe"] : ["clang", "gcc"]);
  if (!compiler) {
    return { ok: true, compiler: null, diagnostics: [] };
  }
  const { source, bodyStartLine } = buildCustomCFullSource(
    payload.label,
    payload.inputs,
    payload.outputs,
    payload.code,
    {
      signatureOverride: payload.signatureOverride,
      scopeStubs: payload.scopeStubs
    }
  );
  const tmpDir = fs3.mkdtempSync(path3.join(os2.tmpdir(), "mlc-ccheck-"));
  const tmpFile = path3.join(tmpDir, "block.c");
  try {
    fs3.writeFileSync(tmpFile, source, "utf8");
    const args = ["-fsyntax-only", "-x", "c", "-std=c99", "-Wall", "-Wextra"];
    if (compiler === tiarmclang) {
      args.unshift("-mcpu=cortex-m0plus", "-march=thumbv6m", "-mthumb");
    }
    args.push(tmpFile);
    const output = await new Promise((resolve) => {
      let stderr = "";
      let child;
      try {
        child = spawn(compiler, args, { shell: false, windowsHide: true });
      } catch (err) {
        resolve({ code: -1, stderr: err instanceof Error ? err.message : String(err) });
        return;
      }
      child.stderr.on("data", (chunk) => {
        stderr += chunk.toString("utf8");
      });
      child.on("error", (err) => {
        resolve({ code: -1, stderr: err.message });
      });
      child.on("close", (code) => {
        resolve({ code: code ?? -1, stderr });
      });
    });
    const diagnostics = [];
    const diagRegex = /^.+?:(\d+):(?:(\d+):)?\s*(fatal error|error|warning|note):\s*(.+)$/;
    for (const rawLine of output.stderr.split(/\r?\n/)) {
      const m = rawLine.trim().match(diagRegex);
      if (!m) continue;
      const absLine = Number(m[1]);
      const col = m[2] ? Number(m[2]) : void 0;
      const sevRaw = m[3];
      const msg = m[4].trim();
      const bodyLinesCount = Math.max(1, payload.code.replace(/\r\n/g, "\n").split("\n").length);
      const relLine = Math.max(1, Math.min(bodyLinesCount, absLine - bodyStartLine + 1));
      diagnostics.push({
        line: relLine,
        column: col ? Math.max(1, col - 4) : void 0,
        severity: sevRaw.includes("error") ? "error" : sevRaw === "warning" ? "warning" : "info",
        message: msg,
        source: "compiler"
      });
    }
    return {
      ok: output.code === 0 && !diagnostics.some((d) => d.severity === "error"),
      compiler: path3.basename(compiler),
      diagnostics
    };
  } finally {
    try {
      fs3.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
    }
  }
}

// server/debugger.ts
import { spawn as spawn2 } from "node:child_process";
import fs4 from "node:fs";
import os3 from "node:os";
import path4 from "node:path";

// shared/debugMap.ts
function sanitizeCIdent2(name) {
  const cleaned = name.replace(/[^a-zA-Z0-9_]/g, "_").replace(/^(\d)/, "_$1");
  return cleaned.length > 0 ? cleaned : "BLOCK";
}
function formatHex32(val) {
  return `0x${(val >>> 0).toString(16).toUpperCase().padStart(8, "0")}`;
}
var CORTEX_DEBUG_ADDR = {
  DHCSR: 3758157296,
  DEMCR: 3758157308,
  SYSTICK_CSR: 3758153744,
  SYSTICK_RVR: 3758153748,
  SYSTICK_CVR: 3758153752,
  ICSR: 3758157060
};
var MSPM0_PERIPH_BASE = {
  GPIOA: 1074397184,
  GPIOB: 1074405376,
  SYSCTL: 1074458624,
  VREF: 1073938432,
  ADC0: 1073741824,
  ADC1: 1073750016,
  DAC0: 1073840128,
  OPA0: 1073872896,
  OPA1: 1073881088,
  COMP0: 1073774592,
  COMP1: 1073782784,
  COMP2: 1073790976,
  TIMA0: 1082523648,
  TIMA1: 1082531840,
  TIMG0: 1074282496,
  TIMG6: 1074290688,
  TIMG7: 1074298880,
  TIMG8: 1074331648,
  TIMG12: 1082589184,
  UART0: 1074823168,
  UART1: 1074790400,
  UART2: 1074798592,
  UART3: 1078984704,
  I2C0: 1074724864,
  I2C1: 1074733056,
  SPI0: 1078362112,
  SPI1: 1078370304,
  RTC: 1074348032,
  DMA: 1078108160,
  MATHACL: 1078001664,
  CANFD0: 1079001088
};
function getGpioBase(pinName) {
  const upper = pinName.toUpperCase();
  const info = getPinMuxInfo(upper);
  const dioNum = info?.dioNum ?? (Number(upper.replace(/^P[AB]/, "")) || 0);
  const isB = upper.startsWith("PB");
  return {
    base: isB ? MSPM0_PERIPH_BASE.GPIOB : MSPM0_PERIPH_BASE.GPIOA,
    dioNum,
    port: isB ? "GPIOB" : "GPIOA"
  };
}
function getInstanceBase(node, fallback) {
  const raw = String(node.params.instance || node.peripheral || fallback).toUpperCase();
  const base = MSPM0_PERIPH_BASE[raw] ?? MSPM0_PERIPH_BASE[fallback] ?? 1073741824;
  return { inst: raw in MSPM0_PERIPH_BASE ? raw : fallback, base };
}
function resolveSymAddr(symbolMap, name) {
  if (!name) return void 0;
  return symbolMap.get(name);
}
function buildDebugTargetMap(graph, symbols = []) {
  const symbolMap = new Map(symbols.map((s) => [s.name, s.address]));
  const nodeMap = new Map(graph.nodes.map((n) => [n.id, n]));
  return graph.nodes.map((node) => {
    const def = getComponentDef(node.type);
    const id = sanitizeCIdent2(node.label);
    const probes = [];
    let breakpointSymbol;
    switch (node.type) {
      case "pin_digital_in":
      case "pin_digital_out":
      case "pin_pwm_out":
      case "pin_uart":
      case "pin_uart_rx":
      case "pin_i2c":
      case "pin_spi":
      case "pin_mcan_tx":
      case "pin_mcan_rx": {
        const pinName = String(node.pin || node.params.pin || "PA0").toUpperCase();
        const { base, dioNum, port } = getGpioBase(pinName);
        const mask = 1 << dioNum >>> 0;
        const isOut = node.type === "pin_digital_out" || node.type === "pin_pwm_out" || node.type === "pin_mcan_tx" || node.type === "pin_uart";
        const regOffset = isOut ? 4736 : 4992;
        probes.push({
          key: "pin_state",
          label: `${pinName} ${isOut ? "DOUT" : "DIN"}`,
          source: "mmio",
          peripheral: port,
          registerName: isOut ? "DOUT31_0" : "DIN31_0",
          address: base + regOffset >>> 0,
          bitShift: dioNum,
          bitMask: mask,
          format: "bool",
          writable: node.type === "pin_digital_out"
        });
        break;
      }
      case "pin_analog_in": {
        const pinName = String(node.pin || node.params.pin || "PA25").toUpperCase();
        const { base, dioNum, port } = getGpioBase(pinName);
        probes.push({
          key: "pin_din",
          label: `${pinName} Analog`,
          source: "mmio",
          peripheral: port,
          registerName: "DIN31_0",
          address: base + 4992 >>> 0,
          bitShift: dioNum,
          bitMask: 1 << dioNum >>> 0,
          format: "volt"
        });
        const adcEdge = graph.edges.find(
          (e) => e.sourceNodeId === node.id && nodeMap.get(e.targetNodeId)?.type === "adc12"
        );
        if (adcEdge) {
          const adcNode = nodeMap.get(adcEdge.targetNodeId);
          const { inst, base: adcBase } = getInstanceBase(adcNode, "ADC0");
          probes.push({
            key: "adc_res",
            label: `${inst} MEMRES0`,
            source: "mmio",
            peripheral: inst,
            registerName: "MEMRES[0]",
            address: adcBase + 4736 >>> 0,
            bitMask: 4095,
            format: "volt",
            unit: "V"
          });
        }
        break;
      }
      case "adc12": {
        const { inst, base } = getInstanceBase(node, "ADC0");
        probes.push(
          {
            key: "memres0",
            label: "MEMRES[0]",
            source: "mmio",
            peripheral: inst,
            registerName: "MEMRES[0]",
            address: base + 4736 >>> 0,
            bitMask: 4095,
            format: "dec",
            unit: "cnt"
          },
          {
            key: "status",
            label: "STATUS",
            source: "mmio",
            peripheral: inst,
            registerName: "STATUS",
            address: base + 4480 >>> 0,
            format: "hex"
          }
        );
        breakpointSymbol = `${inst}_IRQHandler`;
        break;
      }
      case "opa": {
        const { inst, base } = getInstanceBase(node, "OPA0");
        probes.push(
          {
            key: "ctl",
            label: "CTL",
            source: "mmio",
            peripheral: inst,
            registerName: "CTL",
            address: base + 4352 >>> 0,
            bitMask: 1,
            format: "bool"
          },
          {
            key: "cfg",
            label: "CFG",
            source: "mmio",
            peripheral: inst,
            registerName: "CFG",
            address: base + 4360 >>> 0,
            format: "hex"
          }
        );
        break;
      }
      case "dac12": {
        const { inst, base } = getInstanceBase(node, "DAC0");
        probes.push(
          {
            key: "data0",
            label: "DATA0",
            source: "mmio",
            peripheral: inst,
            registerName: "DATA0",
            address: base + 4608 >>> 0,
            bitMask: 4095,
            format: "dec",
            unit: "cnt",
            writable: true
          },
          {
            key: "stat",
            label: "STAT",
            source: "mmio",
            peripheral: inst,
            registerName: "STAT",
            address: base + 4360 >>> 0,
            format: "hex"
          }
        );
        break;
      }
      case "comp": {
        const { inst, base } = getInstanceBase(node, "COMP0");
        probes.push({
          key: "stat",
          label: "OUT",
          source: "mmio",
          peripheral: inst,
          registerName: "STAT",
          address: base + 4360 >>> 0,
          bitMask: 1,
          format: "bool"
        });
        breakpointSymbol = `${inst}_IRQHandler`;
        break;
      }
      case "vref": {
        const base = MSPM0_PERIPH_BASE.VREF;
        probes.push(
          {
            key: "ctl0",
            label: "CTL0",
            source: "mmio",
            peripheral: "VREF",
            registerName: "CTL0",
            address: base + 4352 >>> 0,
            format: "hex"
          },
          {
            key: "ctl1",
            label: "READY",
            source: "mmio",
            peripheral: "VREF",
            registerName: "CTL1",
            address: base + 4356 >>> 0,
            bitMask: 1,
            format: "bool"
          }
        );
        break;
      }
      case "vss_gnd": {
        probes.push({
          key: "gnd",
          label: "VSS Ref",
          source: "derived",
          format: "volt",
          unit: "V"
        });
        break;
      }
      case "sysclock": {
        const base = MSPM0_PERIPH_BASE.SYSCTL;
        probes.push(
          {
            key: "mclkcfg",
            label: "MCLKCFG",
            source: "mmio",
            peripheral: "SYSCTL",
            registerName: "MCLKCFG",
            address: base + 4356 >>> 0,
            format: "hex"
          },
          {
            key: "hsclkcfg",
            label: "HSCLKCFG",
            source: "mmio",
            peripheral: "SYSCTL",
            registerName: "HSCLKCFG",
            address: base + 4364 >>> 0,
            format: "hex"
          },
          {
            key: "clkstatus",
            label: "CLKSTATUS",
            source: "mmio",
            peripheral: "SYSCTL",
            registerName: "CLKSTATUS",
            address: base + 4612 >>> 0,
            format: "hex"
          }
        );
        break;
      }
      case "timer_g": {
        const { inst, base } = getInstanceBase(node, "TIMG0");
        probes.push(
          {
            key: "ctr",
            label: "CTR",
            source: "mmio",
            peripheral: inst,
            registerName: "CTR",
            address: base + 6160 >>> 0,
            bitMask: 65535,
            format: "dec"
          },
          {
            key: "load",
            label: "LOAD",
            source: "mmio",
            peripheral: inst,
            registerName: "LOAD",
            address: base + 6148 >>> 0,
            bitMask: 65535,
            format: "dec"
          }
        );
        breakpointSymbol = `${inst}_IRQHandler`;
        break;
      }
      case "pwm_timer": {
        const { inst, base } = getInstanceBase(node, "TIMA0");
        const ccOff = node.params.ccChannel === "CC1" ? 6196 : 6192;
        probes.push(
          {
            key: "cc",
            label: String(node.params.ccChannel || "CC0"),
            source: "mmio",
            peripheral: inst,
            registerName: node.params.ccChannel === "CC1" ? "CC_01[1]" : "CC_01[0]",
            address: base + ccOff >>> 0,
            format: "pct",
            unit: "%",
            writable: true
          },
          {
            key: "load",
            label: "LOAD",
            source: "mmio",
            peripheral: inst,
            registerName: "LOAD",
            address: base + 6148 >>> 0,
            format: "dec"
          },
          {
            key: "ctr",
            label: "CTR",
            source: "mmio",
            peripheral: inst,
            registerName: "CTR",
            address: base + 6160 >>> 0,
            format: "dec"
          }
        );
        breakpointSymbol = `${inst}_IRQHandler`;
        break;
      }
      case "systick": {
        probes.push(
          {
            key: "ms",
            label: "g_systick_ms",
            source: "symbol",
            symbol: "g_systick_ms",
            address: resolveSymAddr(symbolMap, "g_systick_ms"),
            format: "ms",
            unit: "ms"
          },
          {
            key: "cvr",
            label: "SYSTICK.CVR",
            source: "mmio",
            peripheral: "SYSTICK",
            registerName: "CVR",
            address: CORTEX_DEBUG_ADDR.SYSTICK_CVR,
            bitMask: 16777215,
            format: "dec"
          }
        );
        breakpointSymbol = "SysTick_Handler";
        break;
      }
      case "dma": {
        const base = MSPM0_PERIPH_BASE.DMA;
        const ch = Math.max(0, Math.min(6, Number(String(node.params.channel || "DMA_CH0").replace("DMA_CH", "")) || 0));
        probes.push(
          {
            key: "sz",
            label: `CH${ch} SZ`,
            source: "mmio",
            peripheral: "DMA",
            registerName: `DMASZ${ch}`,
            address: base + 4376 + ch * 16 >>> 0,
            bitMask: 65535,
            format: "dec"
          },
          {
            key: "ctl",
            label: `CH${ch} CTL`,
            source: "mmio",
            peripheral: "DMA",
            registerName: `DMACTL${ch}`,
            address: base + 4368 + ch * 16 >>> 0,
            format: "hex"
          }
        );
        breakpointSymbol = "DMA_IRQHandler";
        break;
      }
      case "rtc": {
        const base = MSPM0_PERIPH_BASE.RTC;
        probes.push(
          {
            key: "sec",
            label: "SEC",
            source: "mmio",
            peripheral: "RTC",
            registerName: "SEC",
            address: base + 4384 >>> 0,
            bitMask: 127,
            format: "dec",
            unit: "s"
          },
          {
            key: "min",
            label: "MIN",
            source: "mmio",
            peripheral: "RTC",
            registerName: "MIN",
            address: base + 4388 >>> 0,
            bitMask: 127,
            format: "dec",
            unit: "m"
          },
          {
            key: "stat",
            label: "STAT",
            source: "mmio",
            peripheral: "RTC",
            registerName: "STAT",
            address: base + 4368 >>> 0,
            format: "hex"
          }
        );
        breakpointSymbol = "RTC_IRQHandler";
        break;
      }
      case "ctrl_reg":
      case "stat_reg": {
        const sym = `g_${id}`;
        probes.push({
          key: "reg",
          label: sym,
          source: "symbol",
          symbol: sym,
          address: resolveSymAddr(symbolMap, sym),
          format: Number(node.params.bits || 8) === 1 ? "bool" : "hex",
          writable: node.type === "ctrl_reg"
        });
        break;
      }
      case "filter_lp": {
        const topo = String(node.params.topology || "BIQUAD_IIR");
        const symBase = `g_${id}`;
        const field = topo === "MOVING_AVG" ? "sum" : topo === "BIQUAD_IIR" ? "z1" : "state";
        const offset = topo === "MOVING_AVG" ? 36 : 0;
        const baseAddr = resolveSymAddr(symbolMap, symBase);
        probes.push({
          key: "state",
          label: `${symBase}.${field}`,
          source: "symbol",
          symbol: symBase,
          address: baseAddr !== void 0 ? baseAddr + offset >>> 0 : void 0,
          format: "dec"
        });
        breakpointSymbol = `${id}_apply`;
        break;
      }
      case "mathacl": {
        const base = MSPM0_PERIPH_BASE.MATHACL;
        probes.push(
          {
            key: "res1",
            label: "RES1",
            source: "mmio",
            peripheral: "MATHACL",
            registerName: "RES1",
            address: base + 4384 >>> 0,
            format: "hex"
          },
          {
            key: "status",
            label: "STATUS",
            source: "mmio",
            peripheral: "MATHACL",
            registerName: "STATUS",
            address: base + 4356 >>> 0,
            format: "hex"
          }
        );
        breakpointSymbol = `${id}_compute`;
        break;
      }
      case "pid": {
        const symBase = `g_${id}`;
        const baseAddr = resolveSymAddr(symbolMap, symBase);
        probes.push(
          {
            key: "integral",
            label: `${symBase}.integral`,
            source: "symbol",
            symbol: symBase,
            address: baseAddr !== void 0 ? baseAddr + 12 >>> 0 : void 0,
            format: "float"
          },
          {
            key: "prev_err",
            label: `${symBase}.prev_err`,
            source: "symbol",
            symbol: symBase,
            address: baseAddr !== void 0 ? baseAddr + 16 >>> 0 : void 0,
            format: "float"
          }
        );
        breakpointSymbol = `${id}_step`;
        break;
      }
      case "logic_and":
      case "logic_or":
      case "logic_not":
      case "compare": {
        probes.push({
          key: "eval",
          label: node.type === "compare" ? `${node.params.operator || ">"} ${node.params.threshold ?? 2048}` : "Output",
          source: "derived",
          format: "bool"
        });
        if (node.type !== "compare") {
          breakpointSymbol = `${id}_eval`;
        }
        break;
      }
      case "uart": {
        const { inst, base } = getInstanceBase(node, "UART0");
        const txCountSym = `g_${id.toUpperCase()}_tx_count`;
        probes.push(
          {
            key: "tx_count",
            label: "TX bytes",
            source: "symbol",
            symbol: txCountSym,
            address: resolveSymAddr(symbolMap, txCountSym),
            format: "dec",
            unit: "B"
          },
          {
            key: "stat",
            label: "STAT",
            source: "mmio",
            peripheral: inst,
            registerName: "STAT",
            address: base + 4360 >>> 0,
            format: "hex"
          },
          {
            key: "ctl0",
            label: "CTL0",
            source: "mmio",
            peripheral: inst,
            registerName: "CTL0",
            address: base + 4352 >>> 0,
            format: "hex"
          },
          {
            key: "txdata",
            label: "TXDATA",
            source: "mmio",
            peripheral: inst,
            registerName: "TXDATA",
            address: base + 4384 >>> 0,
            bitMask: 255,
            format: "hex"
          },
          {
            key: "rxdata",
            label: "RXDATA",
            source: "mmio",
            peripheral: inst,
            registerName: "RXDATA",
            address: base + 4388 >>> 0,
            bitMask: 255,
            format: "hex"
          }
        );
        breakpointSymbol = `${inst}_IRQHandler`;
        break;
      }
      case "i2c": {
        const { inst, base } = getInstanceBase(node, "I2C0");
        probes.push(
          {
            key: "msr",
            label: "MSR",
            source: "mmio",
            peripheral: inst,
            registerName: "MSR",
            address: base + 4616 >>> 0,
            format: "hex"
          },
          {
            key: "mdr",
            label: "MDR",
            source: "mmio",
            peripheral: inst,
            registerName: "MDR",
            address: base + 4620 >>> 0,
            bitMask: 255,
            format: "hex"
          }
        );
        break;
      }
      case "spi": {
        const { inst, base } = getInstanceBase(node, "SPI0");
        probes.push(
          {
            key: "stat",
            label: "STAT",
            source: "mmio",
            peripheral: inst,
            registerName: "STAT",
            address: base + 4372 >>> 0,
            format: "hex"
          },
          {
            key: "rxdata",
            label: "RXDATA",
            source: "mmio",
            peripheral: inst,
            registerName: "RXDATA",
            address: base + 4400 >>> 0,
            bitMask: 65535,
            format: "hex"
          }
        );
        break;
      }
      case "mcan": {
        const base = MSPM0_PERIPH_BASE.CANFD0;
        probes.push(
          {
            key: "cccr",
            label: "CCCR",
            source: "mmio",
            peripheral: "CANFD0",
            registerName: "CCCR",
            address: base + 4120 >>> 0,
            format: "hex"
          },
          {
            key: "psr",
            label: "PSR",
            source: "mmio",
            peripheral: "CANFD0",
            registerName: "PSR",
            address: base + 4164 >>> 0,
            format: "hex"
          }
        );
        breakpointSymbol = "CANFD0_IRQHandler";
        break;
      }
      case "isr_event": {
        const srcEdge = graph.edges.find((e) => e.targetNodeId === node.id);
        const srcNode = srcEdge ? nodeMap.get(srcEdge.sourceNodeId) : void 0;
        if (srcNode?.type === "timer_g" || srcNode?.type === "pwm_timer" || srcNode?.type === "comp" || srcNode?.type === "uart" || srcNode?.type === "adc12") {
          const inst = String(srcNode.params.instance || srcNode.peripheral || "").toUpperCase();
          if (inst) breakpointSymbol = `${inst}_IRQHandler`;
        } else if (srcNode?.type === "dma") {
          breakpointSymbol = "DMA_IRQHandler";
        } else if (srcNode?.type === "rtc") {
          breakpointSymbol = "RTC_IRQHandler";
        } else if (srcNode?.type === "mcan") {
          breakpointSymbol = "CANFD0_IRQHandler";
        } else {
          breakpointSymbol = `${id}_Handler`;
        }
        probes.push({
          key: "irq",
          label: breakpointSymbol || "IRQ",
          source: "derived",
          format: "bool"
        });
        break;
      }
      case "rtos_task": {
        const dueSym = `g_${id}_due`;
        probes.push(
          {
            key: "due",
            label: dueSym,
            source: "symbol",
            symbol: dueSym,
            address: resolveSymAddr(symbolMap, dueSym),
            format: "bool",
            writable: true
          },
          {
            key: "tick",
            label: "g_systick_ms",
            source: "symbol",
            symbol: "g_systick_ms",
            address: resolveSymAddr(symbolMap, "g_systick_ms"),
            format: "ms",
            unit: "ms"
          }
        );
        breakpointSymbol = `${id}_run`;
        break;
      }
      case "delay": {
        probes.push({
          key: "tick",
          label: "g_systick_ms",
          source: "symbol",
          symbol: "g_systick_ms",
          address: resolveSymAddr(symbolMap, "g_systick_ms"),
          format: "ms",
          unit: "ms"
        });
        breakpointSymbol = node.params.mode === "BLOCKING" ? `${id}_wait` : `${id}_elapsed`;
        break;
      }
      case "custom_c": {
        const fnId = sanitizeCFuncName(node.label);
        breakpointSymbol = `${fnId}_fn`;
        const { outputs } = parseCustomCPorts(node.params);
        const runsSym = `g_${fnId}_runs`;
        const runsAddr = resolveSymAddr(symbolMap, runsSym);
        for (const out of outputs) {
          if (String(out.type).toLowerCase() === "string" || String(out.type).toLowerCase() === "char*") {
            const outName = sanitizeCFuncName(out.name);
            const bufSym = `g_${fnId}_${outName}`;
            const bufAddr = resolveSymAddr(symbolMap, bufSym);
            if (bufAddr !== void 0) {
              probes.push({
                key: `out_${outName}`,
                label: `${out.name}[0..3]`,
                source: "symbol",
                symbol: bufSym,
                address: bufAddr,
                format: "ascii4"
              });
            }
          }
        }
        if (runsAddr !== void 0) {
          probes.push({
            key: "runs",
            label: "Runs",
            source: "symbol",
            symbol: runsSym,
            address: runsAddr,
            format: "dec",
            unit: "\xD7"
          });
        } else {
          probes.push({
            key: "fn_state",
            label: `${fnId}_fn`,
            source: "derived",
            format: "bool"
          });
        }
        break;
      }
      case "exec_region": {
        const kind = String(node.params.regionKind || "main_loop");
        if (kind === "periodic") {
          const dueSym = `g_${id}_due`;
          probes.push({
            key: "due",
            label: dueSym,
            source: "symbol",
            symbol: dueSym,
            address: resolveSymAddr(symbolMap, dueSym),
            format: "bool",
            writable: true
          });
        } else if (kind === "sub_loop") {
          breakpointSymbol = `${id}_run`;
          probes.push({
            key: "entry",
            label: `${id}_run`,
            source: "derived",
            format: "bool"
          });
        } else {
          probes.push({
            key: "active",
            label: kind === "init" ? "Init" : "main()",
            source: "derived",
            format: "bool"
          });
        }
        break;
      }
      case "call_region": {
        const targetId = String(node.params.targetRegion || "").trim();
        const target = targetId ? nodeMap.get(targetId) : void 0;
        if (target) {
          breakpointSymbol = `${sanitizeCIdent2(target.label)}_run`;
        }
        probes.push({
          key: "call",
          label: target ? `\u2192 ${target.label}()` : "Target",
          source: "derived",
          format: "bool"
        });
        break;
      }
      default: {
        probes.push({
          key: "state",
          label: "State",
          source: "derived",
          format: "hex"
        });
      }
    }
    return {
      nodeId: node.id,
      label: node.label,
      type: node.type,
      category: def?.category ?? "code_control",
      probes,
      breakpointSymbol,
      breakpointAddress: resolveSymAddr(symbolMap, breakpointSymbol)
    };
  });
}
function uint32ToFloat(u) {
  const buf = new ArrayBuffer(4);
  const view = new DataView(buf);
  view.setUint32(0, u >>> 0, true);
  return view.getFloat32(0, true);
}
function formatProbeValue(probe, raw, context) {
  const masked = probe.bitMask !== void 0 ? raw >>> 0 & probe.bitMask >>> 0 : raw >>> 0;
  const shifted = probe.bitShift ? masked >>> probe.bitShift : masked;
  switch (probe.format) {
    case "bool":
      return shifted !== 0 ? "HIGH" : "LOW";
    case "dec":
      return `${shifted | 0}${probe.unit ? ` ${probe.unit}` : ""}`;
    case "hex":
      return `0x${(shifted >>> 0).toString(16).toUpperCase()}`;
    case "ms":
      return `${shifted >>> 0} ms`;
    case "hz":
      return `${shifted >>> 0} Hz`;
    case "volt": {
      const refV = context?.vrefVolt ?? 3.3;
      const volts = Math.min(4095, shifted & 4095) / 4095 * refV;
      return `${volts.toFixed(2)} V`;
    }
    case "pct": {
      const load = context?.loadVal && context.loadVal > 0 ? context.loadVal : 0;
      if (load > 0) {
        const pct = Math.min(100, Math.round(shifted / load * 100));
        return `${pct}%`;
      }
      return `${shifted >>> 0}`;
    }
    case "float": {
      const f = uint32ToFloat(raw);
      return Number.isFinite(f) ? f.toFixed(2) : "NaN";
    }
    case "ascii4": {
      const u = raw >>> 0;
      let s = "";
      for (let i = 0; i < 4; i++) {
        const b = u >>> i * 8 & 255;
        if (b === 0) break;
        s += b >= 32 && b <= 126 ? String.fromCharCode(b) : ".";
      }
      return s.length > 0 ? `"${s}\u2026"` : '""';
    }
    default:
      return `0x${(shifted >>> 0).toString(16).toUpperCase()}`;
  }
}
function evaluateDebugSnapshot(graph, descriptors, rawReads, pc, connected) {
  const nodeMap = new Map(graph.nodes.map((n) => [n.id, n]));
  const nodeValues = {};
  const getAddrVal = (addr) => {
    if (addr === void 0) return null;
    const k = formatHex32(addr);
    return k in rawReads ? rawReads[k] : null;
  };
  const vrefNode = graph.nodes.find((n) => n.type === "vref");
  const vrefVolt = vrefNode?.params.voltage === "1.4V" ? 1.4 : vrefNode?.params.voltage === "2.5V" ? 2.5 : 3.3;
  for (const desc2 of descriptors) {
    const node = nodeMap.get(desc2.nodeId);
    if (!node) continue;
    const details = [];
    let primaryText = connected ? "\u2014" : "OFFLINE";
    let secondaryText;
    let rawValue = null;
    let active = false;
    let level = 0;
    let source = "unavailable";
    let pwmLoad;
    if (node.type === "pwm_timer") {
      const loadProbe = desc2.probes.find((p) => p.key === "load");
      const lv = getAddrVal(loadProbe?.address);
      if (lv !== null && lv > 0) pwmLoad = lv;
    }
    for (const p of desc2.probes) {
      const val = getAddrVal(p.address);
      const text2 = p.key === "gnd" && node.type === "vss_gnd" ? "0.00 V" : val !== null ? formatProbeValue(p, val, { loadVal: pwmLoad, vrefVolt }) : p.source === "derived" ? "\u2014" : "unmapped";
      details.push({
        key: p.key,
        label: p.label,
        text: text2,
        addressHex: p.address !== void 0 ? formatHex32(p.address) : void 0,
        symbol: p.symbol,
        writable: p.writable,
        rawValue: val
      });
      if (val !== null && source === "unavailable") {
        rawValue = val;
        primaryText = text2;
        source = "hardware";
        const masked = p.bitMask !== void 0 ? val >>> 0 & p.bitMask >>> 0 : val >>> 0;
        const shifted = p.bitShift ? masked >>> p.bitShift : masked;
        if (p.format === "bool") {
          active = shifted !== 0;
          level = active ? 1 : 0;
        } else if (p.format === "volt" || node.type === "adc12" || node.type === "dac12") {
          level = Math.min(1, (shifted & 4095) / 4095);
          active = level > 0.01;
          if (node.type === "adc12") {
            secondaryText = `${((shifted & 4095) / 4095 * vrefVolt).toFixed(2)}V`;
          }
        } else if (p.format === "pct" && pwmLoad) {
          level = Math.min(1, shifted / pwmLoad);
          active = level > 0.01;
        } else {
          active = shifted !== 0;
          level = active ? 0.75 : 0;
        }
      }
    }
    if (node.type === "vss_gnd" && connected) {
      primaryText = "0.00 V";
      source = "derived";
      rawValue = 0;
      active = false;
      level = 0;
    }
    if (node.type === "sysclock" && source === "hardware") {
      primaryText = `${Number(node.params.mclkMhz || 80)} MHz`;
      active = true;
      level = 1;
    }
    if (node.type === "vref" && source === "hardware") {
      primaryText = `${String(node.params.voltage || "1.4V")}`;
      active = true;
      level = 1;
    }
    const atBreakpoint = pc !== null && desc2.breakpointAddress !== void 0 && pc >= desc2.breakpointAddress && pc < desc2.breakpointAddress + 256;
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
      breakpointAddress: desc2.breakpointAddress,
      breakpointSymbol: desc2.breakpointSymbol
    };
  }
  const getInputVal = (nodeId, portId) => {
    const edge = graph.edges.find(
      (e) => e.targetNodeId === nodeId && (!portId || e.targetPortId === portId)
    );
    return edge ? nodeValues[edge.sourceNodeId] : void 0;
  };
  for (let pass = 0; pass < 4; pass++) {
    for (const node of graph.nodes) {
      if (node.type === "logic_not") {
        const src = getInputVal(node.id, "in");
        if (src && src.source !== "unavailable") {
          const out = !src.active;
          nodeValues[node.id] = {
            ...nodeValues[node.id],
            primaryText: out ? "HIGH" : "LOW",
            rawValue: out ? 1 : 0,
            active: out,
            level: out ? 1 : 0,
            source: "derived"
          };
        }
      } else if (node.type === "logic_and" || node.type === "logic_or") {
        const a2 = getInputVal(node.id, "a");
        const b = getInputVal(node.id, "b");
        if (a2 && b && (a2.source !== "unavailable" || b.source !== "unavailable")) {
          const out = node.type === "logic_and" ? a2.active && b.active : a2.active || b.active;
          nodeValues[node.id] = {
            ...nodeValues[node.id],
            primaryText: out ? "HIGH" : "LOW",
            rawValue: out ? 1 : 0,
            active: out,
            level: out ? 1 : 0,
            source: "derived"
          };
        }
      } else if (node.type === "compare") {
        const inp = getInputVal(node.id, "in");
        if (inp && inp.source !== "unavailable" && inp.rawValue !== null) {
          const threshold = Number(node.params.threshold ?? 2048);
          const op = String(node.params.operator || ">");
          const v = inp.rawValue & 4095;
          const out = op === ">" ? v > threshold : op === ">=" ? v >= threshold : op === "<" ? v < threshold : op === "<=" ? v <= threshold : v === threshold;
          nodeValues[node.id] = {
            ...nodeValues[node.id],
            primaryText: out ? "TRIP" : "OK",
            secondaryText: `${v}`,
            rawValue: out ? 1 : 0,
            active: out,
            level: out ? 1 : 0,
            source: "derived"
          };
        }
      }
    }
  }
  const regionStates = {};
  for (const node of graph.nodes) {
    if (node.type !== "exec_region") continue;
    const kind = String(node.params.regionKind || "main_loop");
    const nv = nodeValues[node.id];
    const active = connected && (nv?.active || kind === "main_loop");
    regionStates[node.id] = {
      nodeId: node.id,
      label: node.label,
      regionKind: kind,
      active,
      badgeText: !connected ? "" : kind === "periodic" ? nv?.active ? "DUE" : "WAIT" : kind === "sub_loop" ? nv?.active ? "EXEC" : "IDLE" : kind === "init" ? "BOOT" : kind === "isr" ? nv?.active ? "IRQ" : "ARMED" : "RUN"
    };
  }
  const edgeStates = {};
  for (const edge of graph.edges) {
    const srcVal = nodeValues[edge.sourceNodeId];
    edgeStates[edge.id] = {
      edgeId: edge.id,
      active: Boolean(connected && srcVal?.active),
      level: connected ? srcVal?.level ?? 0 : 0,
      label: connected && srcVal && srcVal.source !== "unavailable" ? srcVal.primaryText : ""
    };
  }
  return { nodeValues, edgeStates, regionStates };
}

// server/debugger.ts
var MAX_OUTPUT_BYTES = 256 * 1024;
var MAX_CONSECUTIVE_ERRORS = 3;
var DEFAULT_CMD_TIMEOUT_MS = 5500;
var sessions = /* @__PURE__ */ new Map();
var symbolCache = /* @__PURE__ */ new Map();
var activeChildren = /* @__PURE__ */ new Set();
var exitHookRegistered = false;
function ensureExitHook() {
  if (exitHookRegistered) return;
  exitHookRegistered = true;
  const cleanup = () => {
    for (const child of activeChildren) {
      try {
        child.kill("SIGKILL");
      } catch {
      }
    }
    activeChildren.clear();
  };
  process.once("exit", cleanup);
  process.once("SIGINT", cleanup);
  process.once("SIGTERM", cleanup);
}
function getOrCreateSession(projectId, probe) {
  let s = sessions.get(projectId);
  if (!s) {
    s = {
      projectId,
      connected: false,
      probe,
      cpuState: "DISCONNECTED",
      pc: null,
      lastSnapshot: null,
      breakpoints: /* @__PURE__ */ new Set(),
      consecutiveErrors: 0,
      pollInFlight: false,
      queue: Promise.resolve()
    };
    sessions.set(projectId, s);
  }
  return s;
}
function withProjectLock(session, fn) {
  const run = session.queue.then(fn, fn);
  session.queue = run.then(
    () => void 0,
    () => void 0
  );
  return run;
}
function clampSwdClockKhz(raw) {
  const n = Number(raw);
  if (!Number.isFinite(n)) return 4e3;
  return Math.min(12e3, Math.max(100, Math.round(n)));
}
function isSafeWritableAddress(addr) {
  if (!Number.isFinite(addr) || addr < 0) return false;
  const u = addr >>> 0;
  if ((u & 3) !== 0) return false;
  const inSram = u >= 536870912 && u <= 540016639;
  const inMmio = u >= 1073741824 && u <= 1090519039;
  return inSram || inMmio;
}
function makeDebugLog(stream, text2, projectId) {
  return {
    id: `dbg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: (/* @__PURE__ */ new Date()).toISOString(),
    channel: "output",
    stream,
    text: text2,
    projectId
  };
}
function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
function parseLinkerMapSymbols(mapPath) {
  if (!fs4.existsSync(mapPath)) return [];
  const results = [];
  const seen = /* @__PURE__ */ new Set();
  try {
    const content = fs4.readFileSync(mapPath, "utf8");
    const tiSymRegex = /^\s*([0-9a-fA-F]{8})\s+([A-Za-z_][A-Za-z0-9_]*)\s*$/gm;
    let m;
    while ((m = tiSymRegex.exec(content)) !== null) {
      const addr = parseInt(m[1], 16) >>> 0;
      const name = m[2];
      if (!seen.has(name) && addr < 1342177280) {
        seen.add(name);
        results.push({ name, address: addr, size: 4 });
      }
    }
  } catch {
  }
  return results;
}
async function runQuickCommand(binary, args, timeoutMs = DEFAULT_CMD_TIMEOUT_MS) {
  ensureExitHook();
  return new Promise((resolve) => {
    let stdout = "";
    let stderr = "";
    let settled = false;
    let child;
    let killTimer;
    try {
      child = spawn2(binary, args, { shell: false, windowsHide: true });
    } catch (err) {
      resolve({
        code: -1,
        stdout: "",
        stderr: err instanceof Error ? err.message : String(err),
        timedOut: false
      });
      return;
    }
    activeChildren.add(child);
    const finalize = (code, timedOut, extraErr) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (killTimer) clearTimeout(killTimer);
      activeChildren.delete(child);
      resolve({
        code,
        stdout,
        stderr: extraErr ? `${stderr}${stderr ? "\n" : ""}${extraErr}` : stderr,
        timedOut
      });
    };
    const timer = setTimeout(() => {
      try {
        child.kill("SIGTERM");
      } catch {
      }
      killTimer = setTimeout(() => {
        try {
          if (!child.killed) child.kill("SIGKILL");
        } catch {
        }
      }, 500);
      finalize(-2, true, `Probe command timed out after ${timeoutMs} ms.`);
    }, timeoutMs);
    child.stdout?.on("data", (chunk) => {
      if (stdout.length < MAX_OUTPUT_BYTES) {
        stdout += chunk.toString("utf8").slice(0, MAX_OUTPUT_BYTES - stdout.length);
      }
    });
    child.stderr?.on("data", (chunk) => {
      if (stderr.length < MAX_OUTPUT_BYTES) {
        stderr += chunk.toString("utf8").slice(0, MAX_OUTPUT_BYTES - stderr.length);
      }
    });
    child.on("error", (err) => finalize(-1, false, err.message));
    child.on("close", (code) => finalize(code ?? -1, false));
  });
}
function listCompilerSubdirs(parent) {
  if (!parent || !fs4.existsSync(parent)) return [];
  try {
    return fs4.readdirSync(parent, { withFileTypes: true }).filter((d) => d.isDirectory() && d.name.toLowerCase().startsWith("ti-cgt-armllvm")).map((d) => path4.join(parent, d.name)).sort().reverse();
  } catch {
    return [];
  }
}
function findNmBinary(settings2) {
  const isWin = os3.platform() === "win32";
  const exe = isWin ? ".exe" : "";
  const detected = detectToolchain();
  if (detected.tiarmclangPath) {
    const tiNm = path4.join(path4.dirname(detected.tiarmclangPath), `tiarmnm${exe}`);
    if (fs4.existsSync(tiNm)) return tiNm;
  }
  if (settings2.ccsPath) {
    const directCandidates = [
      path4.join(settings2.ccsPath, "bin", `tiarmnm${exe}`),
      ...listCompilerSubdirs(path4.join(settings2.ccsPath, "ccs", "tools", "compiler")).map(
        (d) => path4.join(d, "bin", `tiarmnm${exe}`)
      ),
      ...listCompilerSubdirs(path4.join(settings2.ccsPath, "tools", "compiler")).map(
        (d) => path4.join(d, "bin", `tiarmnm${exe}`)
      )
    ];
    for (const c of directCandidates) {
      if (fs4.existsSync(c)) return c;
    }
  }
  const pathEnv = process.env.PATH || "";
  const names = [`tiarmnm${exe}`, `arm-none-eabi-nm${exe}`, `llvm-nm${exe}`, `nm${exe}`];
  for (const name of names) {
    for (const dir of pathEnv.split(path4.delimiter).filter(Boolean)) {
      const candidate = path4.join(dir, name);
      if (fs4.existsSync(candidate)) return candidate;
    }
  }
  return "";
}
async function loadProjectSymbols(projectDir, settings2) {
  const elfPath = path4.join(projectDir, "build", "firmware.out");
  const mapPath = path4.join(projectDir, "build", "firmware.map");
  const elfExists = fs4.existsSync(elfPath);
  const mapExists = fs4.existsSync(mapPath);
  const elfMtimeMs = elfExists ? fs4.statSync(elfPath).mtimeMs : 0;
  const mapMtimeMs = mapExists ? fs4.statSync(mapPath).mtimeMs : 0;
  const cached = symbolCache.get(projectDir);
  if (cached && cached.elfExists === elfExists && cached.mapExists === mapExists && cached.elfMtimeMs === elfMtimeMs && cached.mapMtimeMs === mapMtimeMs) {
    return { elfExists, mapExists, symbols: cached.symbols };
  }
  const byName = /* @__PURE__ */ new Map();
  for (const s of parseLinkerMapSymbols(mapPath)) {
    byName.set(s.name, s);
  }
  if (elfExists) {
    const nmBin = findNmBinary(settings2);
    if (nmBin) {
      const res = await runQuickCommand(nmBin, ["-n", "-S", elfPath], 5e3);
      if (res.code === 0) {
        for (const line of res.stdout.split(/\r?\n/)) {
          const m = /^([0-9a-fA-F]{8})(?:\s+([0-9a-fA-F]+))?\s+([A-Za-z])\s+([A-Za-z_][A-Za-z0-9_]*)$/.exec(
            line.trim()
          );
          if (!m) continue;
          const addr = parseInt(m[1], 16) >>> 0;
          const size = m[2] ? parseInt(m[2], 16) : 4;
          const name = m[4];
          byName.set(name, { name, address: addr, size, section: m[3] });
        }
      }
    }
  }
  const symbols = Array.from(byName.values()).sort((a2, b) => a2.address - b.address);
  symbolCache.set(projectDir, { elfMtimeMs, mapMtimeMs, elfExists, mapExists, symbols });
  return { elfExists, mapExists, symbols };
}
function collectProbeAddresses(descriptors) {
  const set = /* @__PURE__ */ new Set();
  set.add(CORTEX_DEBUG_ADDR.DHCSR);
  for (const desc2 of descriptors) {
    for (const p of desc2.probes) {
      if (p.address !== void 0 && Number.isFinite(p.address)) {
        set.add(p.address >>> 0);
      }
    }
  }
  return Array.from(set).sort((a2, b) => a2 - b);
}
function resolveProbeBinary(settings2) {
  const probe = settings2.defaultProbe;
  const detected = detectToolchain();
  if (probe === "jlink") {
    const binary = settings2.jlinkPath || detected.jlinkPath;
    if (!binary || !fs4.existsSync(binary)) {
      return {
        probe,
        binary: "",
        missingTool: "JLinkExe",
        error: "SEGGER JLinkExe not found on this host. Install SEGGER J-Link Software or configure its path in Settings."
      };
    }
    return { probe, binary };
  }
  if (probe === "openocd" || probe === "cmsis_dap" || probe === "stlink") {
    const binary = settings2.openocdPath || detected.openocdPath;
    if (!binary || !fs4.existsSync(binary)) {
      return {
        probe,
        binary: "",
        missingTool: "openocd",
        error: "OpenOCD executable not found on this host. Install TI OpenOCD or configure openocdPath in Settings."
      };
    }
    return { probe, binary };
  }
  if (probe === "xds110") {
    const binary = settings2.dslitePath || detected.dslitePath;
    if (!binary || !fs4.existsSync(binary)) {
      return {
        probe,
        binary: "",
        missingTool: "DSLite",
        error: "TI DSLite (XDS110) not found. Configure CCS 21.0.0 path in Settings, or switch to J-Link / OpenOCD for live SWD reads."
      };
    }
    return {
      probe,
      binary,
      error: "Live SWD memory polling is supported via J-Link, OpenOCD, CMSIS-DAP, and ST-Link. XDS110 supports Build & Flash."
    };
  }
  return {
    probe,
    binary: "",
    error: "UART BSL is bootloader-only and does not support live JTAG/SWD debugging. Select J-Link, OpenOCD, CMSIS-DAP, or ST-Link in Settings."
  };
}
function buildDebugReadiness(projectDir, settings2, elfExists, mapExists) {
  const probeInfo = resolveProbeBinary(settings2);
  const probe = settings2.defaultProbe;
  const isOcd = probe === "openocd" || probe === "cmsis_dap" || probe === "stlink";
  const ocdScripts = isOcd ? resolveOpenOcdScriptsDir(probeInfo.binary) : { scriptsDir: "", targetCfg: "", targetCfgFound: true };
  const nmBinary = findNmBinary(settings2);
  const swdClockKhz = clampSwdClockKhz(settings2.swdClockKhz);
  const issues = [];
  const setupHints = [];
  if (!probeInfo.binary) {
    issues.push(probeInfo.error || `${probe} binary not found.`);
    if (probe === "jlink") {
      setupHints.push(
        os3.platform() === "win32" ? "Install SEGGER J-Link Software (default C:\\Program Files\\SEGGER\\JLink*) and click Rescan in Settings." : "Install SEGGER J-Link Software (default /opt/SEGGER/JLink*) or add JLinkExe to PATH."
      );
    } else if (isOcd) {
      setupHints.push(
        "Install OpenOCD with TI MSPM0 target support (e.g. under C:\\ti\\openocd or /opt/ti/openocd) and set its path in Settings."
      );
    } else if (probe === "uart_bsl") {
      setupHints.push("Change Default Probe to J-Link, OpenOCD, CMSIS-DAP, or ST-Link in Settings for SWD debugging.");
    }
  } else if (probeInfo.error) {
    issues.push(probeInfo.error);
  }
  if (isOcd && probeInfo.binary) {
    if (!ocdScripts.scriptsDir) {
      issues.push("OpenOCD scripts directory (containing interface/ and target/) was not found.");
      setupHints.push("Ensure OpenOCD ships with share/openocd/scripts alongside the executable.");
    } else if (!ocdScripts.targetCfgFound) {
      issues.push(`MSPM0 target config (${ocdScripts.targetCfg}) was not found inside ${ocdScripts.scriptsDir}.`);
      setupHints.push("Use a TI MSPM0-enabled OpenOCD build containing target/ti_mspm0.cfg.");
    }
  }
  if (!elfExists && !mapExists) {
    issues.push(`No built firmware symbols found in ${path4.join(projectDir, "build")}.`);
    setupHints.push("Run Build first so SRAM variables (g_*) and breakpoint function addresses resolve from firmware.map / firmware.out.");
  } else if (elfExists && !nmBinary) {
    issues.push("No nm symbol reader (tiarmnm / arm-none-eabi-nm) found; falling back to linker .map symbols only.");
  }
  const ready = Boolean(probeInfo.binary) && !probeInfo.error && (!isOcd || Boolean(ocdScripts.scriptsDir) && ocdScripts.targetCfgFound);
  return {
    ready,
    platform: os3.platform(),
    probe,
    probeBinary: probeInfo.binary,
    probeBinaryFound: Boolean(probeInfo.binary),
    scriptsDir: ocdScripts.scriptsDir,
    targetCfg: ocdScripts.targetCfg,
    targetCfgFound: ocdScripts.targetCfgFound,
    nmBinary,
    nmFound: Boolean(nmBinary),
    elfExists,
    mapExists,
    swdClockKhz,
    issues,
    setupHints
  };
}
function parseJLinkMemoryOutput(output) {
  const rawReads = {};
  const registers = {};
  let pc = null;
  for (const line of output.split(/\r?\n/)) {
    const trimmed = line.trim();
    const memMatch = /^([0-9a-fA-F]{8})\s*=\s*([0-9a-fA-F]{8})\b/.exec(trimmed);
    if (memMatch) {
      const addr = parseInt(memMatch[1], 16) >>> 0;
      const val = parseInt(memMatch[2], 16) >>> 0;
      rawReads[formatHex32(addr)] = val;
    }
    const pcMatch = /\bPC\s*=\s*([0-9a-fA-F]{8})\b/i.exec(line);
    if (pcMatch) {
      pc = parseInt(pcMatch[1], 16) >>> 0;
      registers.PC = pc;
    }
    const rMatch = /\b(SP|LR|R13|R14|XPSR)\s*=\s*([0-9a-fA-F]{8})\b/gi;
    let rm;
    while ((rm = rMatch.exec(line)) !== null) {
      registers[rm[1].toUpperCase()] = parseInt(rm[2], 16) >>> 0;
    }
  }
  return { rawReads, pc, registers };
}
function parseOpenOcdMemoryOutput(output) {
  const rawReads = {};
  const registers = {};
  let pc = null;
  for (const line of output.split(/\r?\n/)) {
    const trimmed = line.trim();
    const memMatch = /^(0x[0-9a-fA-F]+):\s*([0-9a-fA-F]{8})\b/.exec(trimmed);
    if (memMatch) {
      const addr = parseInt(memMatch[1], 16) >>> 0;
      const val = parseInt(memMatch[2], 16) >>> 0;
      rawReads[formatHex32(addr)] = val;
    }
    const pcMatch = /\bpc\s*\(\/32\):\s*(0x[0-9a-fA-F]+)/i.exec(line);
    if (pcMatch) {
      pc = parseInt(pcMatch[1], 16) >>> 0;
      registers.PC = pc;
    }
  }
  return { rawReads, pc, registers };
}
function isTransientProbeError(text2) {
  return /timed out|busy|temporary|reset failed|transfer error|swd wait|retrying|resource busy/i.test(
    text2
  );
}
async function executeProbeReadBatchOnce(settings2, binary, addresses, extraCommands) {
  const probe = settings2.defaultProbe;
  const swdKhz = clampSwdClockKhz(settings2.swdClockKhz);
  const includeRegs = extraCommands?.includeRegs ?? true;
  if (probe === "jlink") {
    const tmpDir = fs4.mkdtempSync(path4.join(os3.tmpdir(), "mlc-jdbg-"));
    const scriptPath = path4.join(tmpDir, "cmd.jlink");
    try {
      const lines = [
        "ExitOnError 1",
        ...extraCommands?.resetTypeNormal ? ["rsettype 0"] : ["connect"],
        ...extraCommands?.jlink || [],
        // Skip `regs` on live polls so J-Link does not force-halt a running Cortex-M0+ core
        ...includeRegs ? ["regs"] : [],
        ...addresses.map((a2) => `mem32 ${formatHex32(a2)}, 1`),
        "qc"
      ];
      fs4.writeFileSync(scriptPath, `${lines.join("\n")}
`, "utf8");
      const res2 = await runQuickCommand(
        binary,
        [
          "-Device",
          "MSPM0G3507",
          "-If",
          "SWD",
          "-Speed",
          String(extraCommands?.speedOverrideKhz ?? swdKhz),
          "-ExitOnError",
          "1",
          "-CommandFile",
          scriptPath
        ],
        DEFAULT_CMD_TIMEOUT_MS
      );
      const combined2 = `${res2.stdout}
${res2.stderr}`.trim();
      const parsed2 = parseJLinkMemoryOutput(combined2);
      const fatalMatch2 = /error occurred:|could not connect to the target device|cannot connect to target|no emulators connected|error while identifying|failed to open|could not read cpuid|could not read ahb rom|could not find core/i.test(
        combined2
      );
      const failed2 = res2.timedOut || res2.code !== 0 || fatalMatch2;
      const errLine2 = failed2 ? combined2.split(/\r?\n/).find((l) => /error|cannot|could not|no emulator|timed out|failed/i.test(l)) || `J-Link exited (${res2.code})` : void 0;
      return {
        ok: !failed2 && Object.keys(parsed2.rawReads).length > 0,
        ...parsed2,
        rawOutput: combined2,
        error: errLine2,
        transient: failed2 && (res2.timedOut || /cpuid|ahb rom|could not find core|could not connect/i.test(combined2) || isTransientProbeError(combined2))
      };
    } finally {
      try {
        fs4.rmSync(tmpDir, { recursive: true, force: true });
      } catch {
      }
    }
  }
  const ocdScripts = resolveOpenOcdScriptsDir(binary);
  if (ocdScripts.scriptsDir && !ocdScripts.targetCfgFound) {
    return {
      ok: false,
      rawReads: {},
      pc: null,
      registers: {},
      rawOutput: "",
      error: `MSPM0 target config (${ocdScripts.targetCfg}) missing in ${ocdScripts.scriptsDir}.`,
      transient: false
    };
  }
  const ifaceCfg = probe === "stlink" ? "interface/stlink.cfg" : "interface/cmsis-dap.cfg";
  const args = [
    ...ocdScripts.scriptsDir ? ["-s", ocdScripts.scriptsDir] : [],
    "-f",
    ifaceCfg,
    "-f",
    ocdScripts.targetCfg,
    "-c",
    `adapter speed ${swdKhz}`,
    "-c",
    "init",
    ...(extraCommands?.openocd || []).flatMap((cmd) => ["-c", cmd]),
    // Use catch so live memory polling still succeeds non-intrusively while MCU is running
    "-c",
    "catch { reg pc }",
    ...addresses.flatMap((a2) => ["-c", `catch { mdw ${formatHex32(a2)} }`]),
    "-c",
    "shutdown"
  ];
  const res = await runQuickCommand(binary, args, DEFAULT_CMD_TIMEOUT_MS);
  const combined = `${res.stdout}
${res.stderr}`.trim();
  const parsed = parseOpenOcdMemoryOutput(combined);
  const fatalMatch = /unable to open|no device found|can't find .*\.cfg|libusb_open\(\) failed/i.test(
    combined
  );
  const failed = res.timedOut || res.code !== 0 && Object.keys(parsed.rawReads).length === 0 || fatalMatch;
  const errLine = failed ? combined.split(/\r?\n/).find((l) => /error:|unable|no device|can't find|timed out|libusb/i.test(l)) || `OpenOCD exited (${res.code})` : void 0;
  return {
    ok: !failed && Object.keys(parsed.rawReads).length > 0,
    ...parsed,
    rawOutput: combined,
    error: errLine,
    transient: failed && (res.timedOut || isTransientProbeError(combined))
  };
}
async function executeProbeReadBatch(settings2, binary, addresses, extraCommands) {
  const first = await executeProbeReadBatchOnce(settings2, binary, addresses, extraCommands);
  if (first.ok || !first.transient) return first;
  await delay(180);
  const attachDrop = settings2.defaultProbe === "jlink" && /cpuid|ahb rom|could not find core|could not connect/i.test(first.rawOutput);
  return executeProbeReadBatchOnce(
    settings2,
    binary,
    addresses,
    attachDrop ? {
      ...extraCommands,
      resetTypeNormal: true,
      speedOverrideKhz: Math.min(clampSwdClockKhz(settings2.swdClockKhz), 100)
    } : extraCommands
  );
}
function buildBreakpointCommands(breakpoints, targetMap) {
  const jlink = [];
  const openocd = [];
  const descMap = new Map(targetMap.map((d) => [d.nodeId, d]));
  for (const nodeId of breakpoints) {
    const addr = descMap.get(nodeId)?.breakpointAddress;
    if (addr !== void 0 && Number.isFinite(addr)) {
      const hex = formatHex32(addr);
      jlink.push(`SetBP ${hex} A`);
      openocd.push(`catch { bp ${hex} 2 hw }`);
    }
  }
  return { jlink, openocd };
}
async function getDebugStatus(projectId, projectDir, graph, settings2) {
  const session = getOrCreateSession(projectId, settings2.defaultProbe);
  const { elfExists, mapExists, symbols } = await loadProjectSymbols(projectDir, settings2);
  const targetMap = buildDebugTargetMap(graph, symbols);
  const probeInfo = resolveProbeBinary(settings2);
  const readiness = buildDebugReadiness(projectDir, settings2, elfExists, mapExists);
  return {
    connected: session.connected,
    probe: settings2.defaultProbe,
    cpuState: session.cpuState,
    pc: session.pc,
    elfExists,
    mapExists,
    symbolCount: symbols.length,
    symbols: symbols.slice(0, 200),
    targetMap,
    lastSnapshot: session.lastSnapshot,
    activeBreakpoints: Array.from(session.breakpoints),
    consecutiveErrors: session.consecutiveErrors,
    readiness,
    error: session.lastError,
    missingTool: probeInfo.missingTool
  };
}
async function pollDebugSnapshot(projectId, projectDir, graph, settings2) {
  const session = getOrCreateSession(projectId, settings2.defaultProbe);
  session.probe = settings2.defaultProbe;
  if (session.pollInFlight && session.lastSnapshot) {
    const { symbols } = await loadProjectSymbols(projectDir, settings2);
    return {
      ok: session.connected,
      snapshot: session.lastSnapshot,
      targetMap: buildDebugTargetMap(graph, symbols),
      skipped: true
    };
  }
  session.pollInFlight = true;
  try {
    return await withProjectLock(session, async () => {
      const start = Date.now();
      const { symbols } = await loadProjectSymbols(projectDir, settings2);
      const targetMap = buildDebugTargetMap(graph, symbols);
      const probeInfo = resolveProbeBinary(settings2);
      if (!probeInfo.binary || probeInfo.error) {
        session.connected = false;
        session.cpuState = "DISCONNECTED";
        session.consecutiveErrors = 0;
        session.lastError = probeInfo.error;
        const emptyEval = evaluateDebugSnapshot(graph, targetMap, {}, null, false);
        const snapshot2 = {
          timestamp: (/* @__PURE__ */ new Date()).toISOString(),
          connected: false,
          probe: settings2.defaultProbe,
          cpuState: "DISCONNECTED",
          pc: null,
          registers: {},
          rawReads: {},
          latencyMs: Date.now() - start,
          ...emptyEval,
          error: probeInfo.error
        };
        session.lastSnapshot = snapshot2;
        return {
          ok: false,
          snapshot: snapshot2,
          targetMap,
          missingTool: probeInfo.missingTool,
          error: probeInfo.error
        };
      }
      const addresses = collectProbeAddresses(targetMap);
      const readRes = await executeProbeReadBatch(settings2, probeInfo.binary, addresses, {
        includeRegs: session.cpuState === "HALTED"
      });
      if (!readRes.ok) {
        session.consecutiveErrors += 1;
        session.lastError = readRes.error || "Target did not respond over SWD/JTAG.";
        if (session.connected && session.lastSnapshot && session.consecutiveErrors < MAX_CONSECUTIVE_ERRORS) {
          const staleSnap = {
            ...session.lastSnapshot,
            timestamp: (/* @__PURE__ */ new Date()).toISOString(),
            stale: true,
            latencyMs: Date.now() - start,
            error: `${session.lastError} (retry ${session.consecutiveErrors}/${MAX_CONSECUTIVE_ERRORS})`
          };
          session.lastSnapshot = staleSnap;
          return { ok: false, snapshot: staleSnap, targetMap, error: staleSnap.error };
        }
        session.connected = false;
        session.cpuState = "DISCONNECTED";
        const emptyEval = evaluateDebugSnapshot(graph, targetMap, {}, null, false);
        const snapshot2 = {
          timestamp: (/* @__PURE__ */ new Date()).toISOString(),
          connected: false,
          probe: settings2.defaultProbe,
          cpuState: "DISCONNECTED",
          pc: null,
          registers: {},
          rawReads: {},
          latencyMs: Date.now() - start,
          ...emptyEval,
          error: session.lastError
        };
        session.lastSnapshot = snapshot2;
        return { ok: false, snapshot: snapshot2, targetMap, error: session.lastError };
      }
      const dhcsr = readRes.rawReads[formatHex32(CORTEX_DEBUG_ADDR.DHCSR)];
      const cpuState = dhcsr !== void 0 ? (dhcsr & 1 << 17) !== 0 ? "HALTED" : "RUNNING" : "UNKNOWN";
      session.connected = true;
      session.cpuState = cpuState;
      session.pc = readRes.pc;
      session.consecutiveErrors = 0;
      session.lastError = void 0;
      const evaluated = evaluateDebugSnapshot(graph, targetMap, readRes.rawReads, readRes.pc, true);
      const snapshot = {
        timestamp: (/* @__PURE__ */ new Date()).toISOString(),
        connected: true,
        probe: settings2.defaultProbe,
        cpuState,
        pc: readRes.pc,
        registers: readRes.registers,
        rawReads: readRes.rawReads,
        stale: false,
        latencyMs: Date.now() - start,
        ...evaluated
      };
      session.lastSnapshot = snapshot;
      return { ok: true, snapshot, targetMap };
    });
  } finally {
    session.pollInFlight = false;
  }
}
async function connectDebugSession(projectId, projectDir, graph, settings2, emit) {
  const session = getOrCreateSession(projectId, settings2.defaultProbe);
  session.consecutiveErrors = 0;
  const { elfExists, mapExists, symbols } = await loadProjectSymbols(projectDir, settings2);
  const readiness = buildDebugReadiness(projectDir, settings2, elfExists, mapExists);
  const targetMap = buildDebugTargetMap(graph, symbols);
  emit(
    makeDebugLog(
      "info",
      `[Debug] Attaching via ${settings2.defaultProbe} (${readiness.swdClockKhz} kHz) \xB7 ${symbols.length} symbol(s) loaded...`,
      projectId
    )
  );
  const bpCmds = buildBreakpointCommands(session.breakpoints, targetMap);
  const probeInfo = resolveProbeBinary(settings2);
  if (probeInfo.binary && !probeInfo.error && (bpCmds.jlink.length > 0 || bpCmds.openocd.length > 0)) {
    await withProjectLock(session, async () => {
      await executeProbeReadBatch(settings2, probeInfo.binary, [CORTEX_DEBUG_ADDR.DHCSR], bpCmds);
    });
  }
  const res = await pollDebugSnapshot(projectId, projectDir, graph, settings2);
  if (res.ok) {
    emit(
      makeDebugLog(
        "success",
        `[Debug] Connected (${res.snapshot.cpuState}${res.snapshot.pc !== null ? ` @ ${formatHex32(res.snapshot.pc)}` : ""}) \xB7 ${Object.keys(res.snapshot.rawReads).length} register(s)/symbol(s) read in ${res.snapshot.latencyMs ?? 0} ms.`,
        projectId
      )
    );
  } else {
    emit(makeDebugLog("error", `[Debug] ${res.error || "Connection failed."}`, projectId));
  }
  return { ...res, symbolCount: symbols.length };
}
function disconnectDebugSession(projectId, emit) {
  const s = sessions.get(projectId);
  if (s) {
    s.connected = false;
    s.cpuState = "DISCONNECTED";
    s.pc = null;
    s.consecutiveErrors = 0;
    s.lastSnapshot = null;
    s.lastError = void 0;
  }
  emit(makeDebugLog("info", "[Debug] Session disconnected.", projectId));
}
async function toggleDebugBreakpoint(projectId, projectDir, graph, settings2, nodeId, emit) {
  const s = getOrCreateSession(projectId, settings2.defaultProbe);
  const adding = !s.breakpoints.has(nodeId);
  if (adding) s.breakpoints.add(nodeId);
  else s.breakpoints.delete(nodeId);
  const { symbols } = await loadProjectSymbols(projectDir, settings2);
  const targetMap = buildDebugTargetMap(graph, symbols);
  const desc2 = targetMap.find((d) => d.nodeId === nodeId);
  const addr = desc2?.breakpointAddress;
  if (!s.connected || addr === void 0) {
    const note = addr === void 0 ? "Breakpoint queued (build firmware so symbol address resolves)." : "Breakpoint queued for next SWD attach.";
    return { activeBreakpoints: Array.from(s.breakpoints), syncedToHardware: false, note };
  }
  const probeInfo = resolveProbeBinary(settings2);
  if (!probeInfo.binary || probeInfo.error) {
    return { activeBreakpoints: Array.from(s.breakpoints), syncedToHardware: false, note: probeInfo.error };
  }
  const hex = formatHex32(addr);
  const res = await withProjectLock(
    s,
    async () => executeProbeReadBatch(settings2, probeInfo.binary, [CORTEX_DEBUG_ADDR.DHCSR], {
      jlink: [adding ? `SetBP ${hex} A` : `ClrBP ${hex}`],
      openocd: [adding ? `catch { bp ${hex} 2 hw }` : `catch { rbp ${hex} }`]
    })
  );
  if (emit) {
    emit(
      makeDebugLog(
        res.ok ? "info" : "error",
        res.ok ? `[Debug] Hardware breakpoint ${adding ? "set" : "cleared"} at ${hex} (${desc2?.label || nodeId}).` : `[Debug] Breakpoint sync failed at ${hex}: ${res.error}`,
        projectId
      )
    );
  }
  return {
    activeBreakpoints: Array.from(s.breakpoints),
    syncedToHardware: res.ok,
    note: res.ok ? void 0 : res.error
  };
}
async function runDebugControl(projectId, projectDir, graph, settings2, req, emit) {
  const probeInfo = resolveProbeBinary(settings2);
  if (!probeInfo.binary || probeInfo.error) {
    return { ok: false, snapshot: null, error: probeInfo.error };
  }
  const session = getOrCreateSession(projectId, settings2.defaultProbe);
  return withProjectLock(session, async () => {
    const start = Date.now();
    const { symbols } = await loadProjectSymbols(projectDir, settings2);
    const symbolMap = new Map(symbols.map((s) => [s.name, s.address]));
    const targetMap = buildDebugTargetMap(graph, symbols);
    const addresses = collectProbeAddresses(targetMap);
    const jlinkCmds = [];
    const ocdCmds = [];
    if (req.action === "halt") {
      jlinkCmds.push("h");
      ocdCmds.push("halt");
    } else if (req.action === "resume") {
      jlinkCmds.push("g");
      ocdCmds.push("resume");
    } else if (req.action === "step") {
      jlinkCmds.push("s");
      ocdCmds.push("step");
    } else if (req.action === "reset") {
      jlinkCmds.push("r", "g");
      ocdCmds.push("reset run");
    } else if (req.action === "write_reg" || req.action === "write_sym") {
      const addr = req.action === "write_sym" && req.symbol ? symbolMap.get(req.symbol) : req.address;
      if (addr === void 0 || !Number.isFinite(addr)) {
        return { ok: false, snapshot: null, error: "Target address or symbol not resolved." };
      }
      if (!isSafeWritableAddress(addr)) {
        return {
          ok: false,
          snapshot: null,
          error: `Write blocked for safety: ${formatHex32(addr)} is outside 4-byte-aligned MSPM0G3507 SRAM/MMIO windows.`
        };
      }
      const val = (req.value ?? 0) >>> 0;
      const addrHex = formatHex32(addr);
      const valHex = formatHex32(val);
      jlinkCmds.push(`w4 ${addrHex}, ${valHex}`);
      ocdCmds.push(`catch { mww ${addrHex} ${valHex} }`);
    }
    const includeRegs = req.action === "halt" || req.action === "step";
    const readRes = await executeProbeReadBatch(settings2, probeInfo.binary, addresses, {
      jlink: jlinkCmds,
      openocd: ocdCmds,
      includeRegs
    });
    if (!readRes.ok) {
      session.consecutiveErrors += 1;
      session.lastError = readRes.error;
      emit(makeDebugLog("error", `[Debug] Control '${req.action}' failed: ${readRes.error}`, projectId));
      return { ok: false, snapshot: null, error: readRes.error };
    }
    const dhcsr = readRes.rawReads[formatHex32(CORTEX_DEBUG_ADDR.DHCSR)];
    const cpuState = dhcsr !== void 0 ? (dhcsr & 1 << 17) !== 0 ? "HALTED" : "RUNNING" : "UNKNOWN";
    session.connected = true;
    session.cpuState = cpuState;
    session.pc = readRes.pc;
    session.consecutiveErrors = 0;
    session.lastError = void 0;
    const evaluated = evaluateDebugSnapshot(graph, targetMap, readRes.rawReads, readRes.pc, true);
    const snapshot = {
      timestamp: (/* @__PURE__ */ new Date()).toISOString(),
      connected: true,
      probe: settings2.defaultProbe,
      cpuState,
      pc: readRes.pc,
      registers: readRes.registers,
      rawReads: readRes.rawReads,
      stale: false,
      latencyMs: Date.now() - start,
      ...evaluated
    };
    session.lastSnapshot = snapshot;
    emit(
      makeDebugLog(
        "info",
        `[Debug] ${req.action.toUpperCase()} completed (${cpuState}, ${snapshot.latencyMs} ms).`,
        projectId
      )
    );
    return { ok: true, snapshot };
  });
}

// server.ts
initDatabase();
var app = express();
app.use(express.json({ limit: "4mb" }));
var server = http.createServer(app);
var wss = new WebSocketServer({ server, path: "/ws/logs" });
var clients = /* @__PURE__ */ new Set();
wss.on("connection", (ws) => {
  clients.add(ws);
  const welcome = {
    id: `boot-${Date.now()}`,
    timestamp: (/* @__PURE__ */ new Date()).toISOString(),
    channel: "output",
    stream: "info",
    text: `MSP Low Code Studio backend connected (${MCU_INFO.boardName}).`
  };
  ws.send(JSON.stringify(welcome));
  ws.on("close", () => {
    clients.delete(ws);
  });
});
function broadcastLog(msg) {
  const payload = JSON.stringify(msg);
  for (const ws of clients) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(payload);
    }
  }
}
function getSettingsRow() {
  const row = db.select().from(settings).where(eq2(settings.id, 1)).get();
  if (!row) {
    throw new Error("Settings record missing in SQLite.");
  }
  return row;
}
var settingsUpdateSchema = z.object({
  ccsPath: z.string().max(500).optional(),
  sdkPath: z.string().max(500).optional(),
  sysconfigPath: z.string().max(500).optional(),
  workspaceDir: z.string().min(1).max(500).optional(),
  defaultProbe: z.enum(["jlink", "openocd", "cmsis_dap", "stlink", "xds110", "uart_bsl"]).optional(),
  swdClockKhz: z.number().int().min(100).max(16e3).optional(),
  jlinkPath: z.string().max(500).optional(),
  openocdPath: z.string().max(500).optional(),
  dslitePath: z.string().max(500).optional(),
  bslCliPath: z.string().max(500).optional(),
  uartPort: z.string().max(120).optional(),
  uartBaud: z.number().int().min(1200).max(3e6).optional()
});
var schematicUpdateSchema = z.object({
  nodes: z.array(
    z.object({
      id: z.string().min(1),
      type: z.string().min(1),
      label: z.string().min(1),
      subtitle: z.string().optional(),
      x: z.number(),
      y: z.number(),
      params: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])),
      pin: z.string().optional(),
      peripheral: z.string().optional(),
      signal: z.string().optional(),
      direction: z.enum(["INPUT", "OUTPUT", "BIDIR"]).optional()
    })
  ),
  edges: z.array(
    z.object({
      id: z.string().min(1),
      sourceNodeId: z.string().min(1),
      sourcePortId: z.string().min(1),
      targetNodeId: z.string().min(1),
      targetPortId: z.string().min(1),
      domain: z.enum(["analog", "digital", "clock", "power", "isr", "comm"]),
      label: z.string().optional(),
      waypoints: z.array(z.object({ x: z.number(), y: z.number() })).optional()
    })
  ),
  viewport: z.object({
    x: z.number(),
    y: z.number(),
    zoom: z.number().min(0.25).max(3)
  })
});
var createProjectSchema = z.object({
  name: z.string().min(1).max(100),
  empty: z.boolean().optional(),
  schematic: schematicUpdateSchema.optional()
});
app.get("/api/settings", (_req, res) => {
  try {
    res.json(getSettingsRow());
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : "Failed to load settings" });
  }
});
app.put("/api/settings", (req, res) => {
  const parsed = settingsUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid settings payload", details: parsed.error.flatten() });
    return;
  }
  try {
    const current = getSettingsRow();
    let nextWorkspace = current.workspaceDir;
    if (parsed.data.workspaceDir) {
      try {
        nextWorkspace = assertWorkspaceOutsideApp(parsed.data.workspaceDir);
      } catch (validationErr) {
        res.status(400).json({
          error: validationErr instanceof Error ? validationErr.message : "Workspace directory must be outside the app folder."
        });
        return;
      }
    }
    ensureDir(nextWorkspace);
    const now = (/* @__PURE__ */ new Date()).toISOString();
    db.update(settings).set({
      ccsPath: parsed.data.ccsPath ?? current.ccsPath,
      sdkPath: parsed.data.sdkPath ?? current.sdkPath,
      sysconfigPath: parsed.data.sysconfigPath ?? current.sysconfigPath,
      workspaceDir: nextWorkspace,
      defaultProbe: parsed.data.defaultProbe ?? current.defaultProbe,
      swdClockKhz: parsed.data.swdClockKhz ?? current.swdClockKhz,
      jlinkPath: parsed.data.jlinkPath ?? current.jlinkPath,
      openocdPath: parsed.data.openocdPath ?? current.openocdPath,
      dslitePath: parsed.data.dslitePath ?? current.dslitePath,
      bslCliPath: parsed.data.bslCliPath ?? current.bslCliPath,
      uartPort: parsed.data.uartPort ?? current.uartPort,
      uartBaud: parsed.data.uartBaud ?? current.uartBaud,
      updatedAt: now
    }).where(eq2(settings.id, 1)).run();
    res.json(getSettingsRow());
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : "Failed to save settings" });
  }
});
app.post("/api/settings/detect-toolchain", (_req, res) => {
  try {
    const detected = detectToolchain();
    broadcastLog({
      id: `det-${Date.now()}`,
      timestamp: (/* @__PURE__ */ new Date()).toISOString(),
      channel: "output",
      stream: "info",
      text: `Toolchain scan complete (${detected.platform}): CCS=${detected.detected.ccs ? "found" : "missing"}, tiarmclang=${detected.detected.tiarmclang ? "found" : "missing"}, sysconfig_cli=${detected.detected.sysconfig ? "found" : "missing"}, SDK=${detected.detected.sdk ? "found" : "missing"}, J-Link=${detected.detected.jlink ? "found" : "missing"}, OpenOCD=${detected.detected.openocd ? "found" : "missing"}.`
    });
    res.json(detected);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : "Toolchain scan failed" });
  }
});
app.get("/api/projects", (_req, res) => {
  try {
    const list = db.select().from(projects).orderBy(desc(projects.lastOpenedAt)).all();
    res.json(list);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : "Failed to list projects" });
  }
});
app.post("/api/projects", (req, res) => {
  const parsed = createProjectSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid project payload", details: parsed.error.flatten() });
    return;
  }
  try {
    const settings2 = getSettingsRow();
    const rawName = parsed.data.name.trim();
    const baseSlug = sanitizeSlug(rawName);
    let slug = baseSlug;
    let suffix = 1;
    while (db.select().from(projects).where(eq2(projects.slug, slug)).get()) {
      slug = `${baseSlug}_${suffix++}`;
    }
    const displayName = rawName.endsWith(".mlc") ? rawName : `${rawName}.mlc`;
    const projectDir = resolveSafeSubpath(settings2.workspaceDir, slug);
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const graph = parsed.data.schematic ? parsed.data.schematic : parsed.data.empty ? createBlankSchematic() : createStarterSchematic();
    const generated = generateProjectCode(displayName, graph);
    const pins = extractPinAssignments(slug, graph);
    db.insert(projects).values({
      id: slug,
      name: displayName,
      slug,
      targetMcu: MCU_INFO.partNumber,
      workspacePath: projectDir,
      lastOpenedAt: now,
      createdAt: now
    }).run();
    db.insert(schematics).values({
      projectId: slug,
      graphJson: JSON.stringify(graph),
      updatedAt: now
    }).run();
    for (const p of pins) {
      db.insert(pinAssignments).values({
        projectId: slug,
        pinName: p.pinName,
        peripheral: p.peripheral,
        signal: p.signal,
        direction: p.direction,
        label: p.label,
        isLocked: p.isLocked
      }).run();
    }
    writeProjectFilesToDisk(projectDir, graph, generated);
    res.status(201).json({
      id: slug,
      name: displayName,
      slug,
      targetMcu: MCU_INFO.partNumber,
      workspacePath: projectDir,
      lastOpenedAt: now,
      createdAt: now,
      updatedAt: now,
      schematic: graph,
      pinAssignments: pins,
      generatedFiles: generated
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : "Failed to create project" });
  }
});
app.get("/api/projects/:id", (req, res) => {
  try {
    const project = db.select().from(projects).where(eq2(projects.id, req.params.id)).get();
    if (!project) {
      res.status(404).json({ error: "Project not found" });
      return;
    }
    const now = (/* @__PURE__ */ new Date()).toISOString();
    db.update(projects).set({ lastOpenedAt: now }).where(eq2(projects.id, project.id)).run();
    const sch = db.select().from(schematics).where(eq2(schematics.projectId, project.id)).get();
    const graph = sch ? JSON.parse(sch.graphJson) : { nodes: [], edges: [], viewport: { x: 24, y: 18, zoom: 1 } };
    const pins = db.select().from(pinAssignments).where(eq2(pinAssignments.projectId, project.id)).all();
    const generatedFiles = generateProjectCode(project.name, graph);
    res.json({
      ...project,
      lastOpenedAt: now,
      schematic: graph,
      pinAssignments: pins,
      generatedFiles,
      updatedAt: sch?.updatedAt ?? project.createdAt
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : "Failed to load project" });
  }
});
app.delete("/api/projects/:id", (req, res) => {
  try {
    const project = db.select().from(projects).where(eq2(projects.id, req.params.id)).get();
    if (!project) {
      res.status(404).json({ error: "Project not found" });
      return;
    }
    const settings2 = getSettingsRow();
    removeProjectFolderSafe(settings2.workspaceDir, project.workspacePath);
    db.delete(projects).where(eq2(projects.id, project.id)).run();
    res.json({ deleted: true, id: project.id });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : "Failed to delete project" });
  }
});
app.put("/api/projects/:id/schematic", (req, res) => {
  const parsed = schematicUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid schematic payload", details: parsed.error.flatten() });
    return;
  }
  try {
    const project = db.select().from(projects).where(eq2(projects.id, req.params.id)).get();
    if (!project) {
      res.status(404).json({ error: "Project not found" });
      return;
    }
    const graph = parsed.data;
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const generated = generateProjectCode(project.name, graph);
    const pins = extractPinAssignments(project.id, graph);
    db.insert(schematics).values({ projectId: project.id, graphJson: JSON.stringify(graph), updatedAt: now }).onConflictDoUpdate({
      target: schematics.projectId,
      set: { graphJson: JSON.stringify(graph), updatedAt: now }
    }).run();
    db.delete(pinAssignments).where(eq2(pinAssignments.projectId, project.id)).run();
    for (const p of pins) {
      db.insert(pinAssignments).values({
        projectId: project.id,
        pinName: p.pinName,
        peripheral: p.peripheral,
        signal: p.signal,
        direction: p.direction,
        label: p.label,
        isLocked: p.isLocked
      }).run();
    }
    writeProjectFilesToDisk(project.workspacePath, graph, generated);
    res.json({
      updatedAt: now,
      pinAssignments: pins,
      generatedFiles: generated
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : "Failed to save schematic" });
  }
});
app.post("/api/projects/:id/validate-pins", async (req, res) => {
  try {
    const project = db.select().from(projects).where(eq2(projects.id, req.params.id)).get();
    if (!project) {
      res.status(404).json({ error: "Project not found" });
      return;
    }
    const settings2 = getSettingsRow();
    const result = await runSysConfigValidation(settings2, project.id, project.workspacePath, broadcastLog);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : "Pin validation error" });
  }
});
app.post("/api/projects/:id/build", async (req, res) => {
  try {
    const project = db.select().from(projects).where(eq2(projects.id, req.params.id)).get();
    if (!project) {
      res.status(404).json({ error: "Project not found" });
      return;
    }
    const sch = db.select().from(schematics).where(eq2(schematics.projectId, project.id)).get();
    if (sch) {
      const drcStart = Date.now();
      broadcastLog({
        id: `drc-start-${Date.now()}`,
        timestamp: (/* @__PURE__ */ new Date()).toISOString(),
        channel: "output",
        stream: "info",
        text: "[DRC] Running schematic design rule check...",
        projectId: project.id
      });
      const graph = JSON.parse(sch.graphJson);
      const drc = runSchematicDRC(graph);
      if (drc.errors.length > 0) {
        for (const err of drc.errors) {
          broadcastLog({
            id: `drc-${Date.now()}-${err.id}`,
            timestamp: (/* @__PURE__ */ new Date()).toISOString(),
            channel: "output",
            stream: "error",
            text: `[DRC ERROR] ${err.message}`,
            projectId: project.id
          });
        }
        res.json({
          success: false,
          metrics: {
            status: "FAILED",
            flashUsedBytes: null,
            flashTotalBytes: MCU_INFO.flashBytes,
            sramUsedBytes: null,
            sramTotalBytes: MCU_INFO.sramBytes,
            errors: drc.errors.length,
            warnings: drc.warnings.length,
            lastBuildAt: (/* @__PURE__ */ new Date()).toISOString(),
            elfPath: null,
            hexPath: null
          },
          problems: drc.problems,
          rawOutput: `Build aborted by DRC: ${drc.errors.length} error(s), ${drc.warnings.length} warning(s).`
        });
        return;
      }
      broadcastLog({
        id: `drc-done-${Date.now()}`,
        timestamp: (/* @__PURE__ */ new Date()).toISOString(),
        channel: "output",
        stream: drc.warnings.length > 0 ? "warning" : "success",
        text: `[DRC] Passed (${Date.now() - drcStart} ms) \u2014 0 errors, ${drc.warnings.length} warnings.`,
        projectId: project.id
      });
    }
    const settings2 = getSettingsRow();
    const result = await runCcsBuild(settings2, project.id, project.workspacePath, broadcastLog);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : "Build execution error" });
  }
});
var customCPortSchema = z.object({
  id: z.string().min(1).max(64),
  name: z.string().max(64),
  type: z.enum([
    "uint32_t",
    "int32_t",
    "uint16_t",
    "int16_t",
    "uint8_t",
    "int8_t",
    "float",
    "double",
    "bool",
    "char",
    "string",
    "void_ptr",
    "custom"
  ]),
  customType: z.string().max(100).optional(),
  arrayLen: z.number().int().min(2).max(256).optional(),
  refLabel: z.string().max(120).optional()
});
var checkCSyntaxSchema = z.object({
  label: z.string().min(1).max(120),
  inputs: z.array(customCPortSchema).max(8),
  outputs: z.array(customCPortSchema).max(8),
  code: z.string().max(64e3),
  signatureOverride: z.string().min(1).max(400).optional(),
  scopeStubs: z.array(z.string().max(300)).max(120).optional()
});
app.post("/api/check-c-syntax", async (req, res) => {
  const parsed = checkCSyntaxSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid C syntax check payload" });
    return;
  }
  try {
    const settings2 = getSettingsRow();
    const result = await checkCSyntaxWithCompiler(settings2, parsed.data);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : "Syntax check failed" });
  }
});
app.post("/api/projects/:id/flash", async (req, res) => {
  try {
    const project = db.select().from(projects).where(eq2(projects.id, req.params.id)).get();
    if (!project) {
      res.status(404).json({ error: "Project not found" });
      return;
    }
    const settings2 = getSettingsRow();
    const result = await runProbeFlash(settings2, project.id, project.workspacePath, broadcastLog);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : "Flash execution error" });
  }
});
var debugControlSchema = z.object({
  action: z.enum(["halt", "resume", "step", "reset", "write_reg", "write_sym"]),
  address: z.number().int().nonnegative().optional(),
  symbol: z.string().min(1).max(120).optional(),
  value: z.number().int().optional()
});
var debugBreakpointSchema = z.object({
  nodeId: z.string().min(1).max(120)
});
function loadProjectGraph(projectId) {
  const sch = db.select().from(schematics).where(eq2(schematics.projectId, projectId)).get();
  return sch ? JSON.parse(sch.graphJson) : { nodes: [], edges: [], viewport: { x: 24, y: 18, zoom: 1 } };
}
app.get("/api/projects/:id/debug/status", async (req, res) => {
  try {
    const project = db.select().from(projects).where(eq2(projects.id, req.params.id)).get();
    if (!project) {
      res.status(404).json({ error: "Project not found" });
      return;
    }
    const settings2 = getSettingsRow();
    const graph = loadProjectGraph(project.id);
    const status = await getDebugStatus(project.id, project.workspacePath, graph, settings2);
    res.json(status);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : "Failed to load debug status" });
  }
});
app.post("/api/projects/:id/debug/connect", async (req, res) => {
  try {
    const project = db.select().from(projects).where(eq2(projects.id, req.params.id)).get();
    if (!project) {
      res.status(404).json({ error: "Project not found" });
      return;
    }
    const settings2 = getSettingsRow();
    const graph = loadProjectGraph(project.id);
    const result = await connectDebugSession(project.id, project.workspacePath, graph, settings2, broadcastLog);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : "Debug connect error" });
  }
});
app.post("/api/projects/:id/debug/disconnect", (req, res) => {
  try {
    const project = db.select().from(projects).where(eq2(projects.id, req.params.id)).get();
    if (!project) {
      res.status(404).json({ error: "Project not found" });
      return;
    }
    disconnectDebugSession(project.id, broadcastLog);
    res.json({ disconnected: true });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : "Debug disconnect error" });
  }
});
app.post("/api/projects/:id/debug/poll", async (req, res) => {
  try {
    const project = db.select().from(projects).where(eq2(projects.id, req.params.id)).get();
    if (!project) {
      res.status(404).json({ error: "Project not found" });
      return;
    }
    const settings2 = getSettingsRow();
    const graph = loadProjectGraph(project.id);
    const result = await pollDebugSnapshot(project.id, project.workspacePath, graph, settings2);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : "Debug poll error" });
  }
});
app.post("/api/projects/:id/debug/control", async (req, res) => {
  const parsed = debugControlSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid debug control payload" });
    return;
  }
  try {
    const project = db.select().from(projects).where(eq2(projects.id, req.params.id)).get();
    if (!project) {
      res.status(404).json({ error: "Project not found" });
      return;
    }
    const settings2 = getSettingsRow();
    const graph = loadProjectGraph(project.id);
    const result = await runDebugControl(project.id, project.workspacePath, graph, settings2, parsed.data, broadcastLog);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : "Debug control error" });
  }
});
app.post("/api/projects/:id/debug/breakpoints", async (req, res) => {
  const parsed = debugBreakpointSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid breakpoint payload" });
    return;
  }
  try {
    const project = db.select().from(projects).where(eq2(projects.id, req.params.id)).get();
    if (!project) {
      res.status(404).json({ error: "Project not found" });
      return;
    }
    const settings2 = getSettingsRow();
    const graph = loadProjectGraph(project.id);
    const result = await toggleDebugBreakpoint(
      project.id,
      project.workspacePath,
      graph,
      settings2,
      parsed.data.nodeId,
      broadcastLog
    );
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : "Breakpoint toggle error" });
  }
});
function classifyFileKind(name, dir) {
  if (dir === "build") return "build";
  if (name.endsWith(".c")) return "source";
  if (name.endsWith(".h")) return "header";
  if (name.endsWith(".syscfg")) return "syscfg";
  if (name.endsWith(".mlc.json") || name.endsWith(".json")) return "schematic";
  return "other";
}
app.get("/api/projects/:id/files", (req, res) => {
  try {
    const project = db.select().from(projects).where(eq2(projects.id, req.params.id)).get();
    if (!project) {
      res.status(404).json({ error: "Project not found" });
      return;
    }
    const files = [];
    const scanDir = (dirAbs, relDir) => {
      if (!fs5.existsSync(dirAbs)) return;
      for (const entry of fs5.readdirSync(dirAbs, { withFileTypes: true })) {
        if (entry.isDirectory()) {
          if (relDir === "" && entry.name === "build") {
            scanDir(path5.join(dirAbs, entry.name), "build");
          }
          continue;
        }
        const stat = fs5.statSync(path5.join(dirAbs, entry.name));
        const relativePath = relDir ? `${relDir}/${entry.name}` : entry.name;
        files.push({
          name: entry.name,
          relativePath,
          sizeBytes: stat.size,
          kind: classifyFileKind(entry.name, relDir),
          directory: relDir
        });
      }
    };
    scanDir(project.workspacePath, "");
    res.json({ files });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : "Failed to list project files" });
  }
});
app.get("/api/projects/:id/file", (req, res) => {
  try {
    const rel = String(req.query.path || "");
    if (!rel || rel.includes("\0")) {
      res.status(400).json({ error: "Missing or invalid file path" });
      return;
    }
    const project = db.select().from(projects).where(eq2(projects.id, req.params.id)).get();
    if (!project) {
      res.status(404).json({ error: "Project not found" });
      return;
    }
    const target = resolveSafeSubpath(project.workspacePath, rel);
    if (!fs5.existsSync(target) || !fs5.statSync(target).isFile()) {
      res.status(404).json({ error: "File not found" });
      return;
    }
    const content = fs5.readFileSync(target, "utf8");
    res.json({ relativePath: rel, content });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : "Unable to read file" });
  }
});
app.get("/api/serial/ports", (_req, res) => {
  try {
    const ports = [];
    if (process.platform === "linux" || process.platform === "darwin") {
      const devDir = "/dev";
      if (fs5.existsSync(devDir)) {
        const pattern = process.platform === "darwin" ? /^cu\.(usb|SLAB|wch|usbmodem|usbserial)/i : /^(ttyACM|ttyUSB|ttyAMA)\d+$/;
        for (const name of fs5.readdirSync(devDir)) {
          if (pattern.test(name)) {
            const fullPath = path5.join(devDir, name);
            ports.push({ path: fullPath, label: fullPath });
          }
        }
      }
    }
    res.json({ ports, platform: process.platform });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : "Failed to list serial ports" });
  }
});
async function startServer() {
  const isProd = process.env.NODE_ENV === "production";
  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path5.resolve(process.cwd(), "dist");
    if (fs5.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get("*", (_req, res) => {
        res.sendFile(path5.join(distDir, "index.html"));
      });
    }
  }
  const port = Number(process.env.PORT || 3e3);
  server.listen(port, "0.0.0.0", () => {
    console.log(`MSP Low Code Studio server running on http://localhost:${port}`);
  });
}
startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
