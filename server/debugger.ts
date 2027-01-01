import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  buildDebugTargetMap,
  CORTEX_DEBUG_ADDR,
  evaluateDebugSnapshot,
  formatHex32,
} from '../shared/debugMap.ts';
import type {
  DebugControlRequest,
  DebugCpuState,
  DebugReadinessReport,
  DebugSnapshot,
  DebugStatusResponse,
  DebugSymbolEntry,
  LogMessage,
  ProbeType,
  SchematicGraph,
  SettingsRecord,
} from '../shared/types.ts';
import { detectToolchain, resolveOpenOcdScriptsDir, type LogEmitter } from './toolchain.ts';

const MAX_OUTPUT_BYTES = 256 * 1024;
const MAX_CONSECUTIVE_ERRORS = 3;
const DEFAULT_CMD_TIMEOUT_MS = 5500;

interface SymbolCacheEntry {
  elfMtimeMs: number;
  mapMtimeMs: number;
  elfExists: boolean;
  mapExists: boolean;
  symbols: DebugSymbolEntry[];
}

interface DebugSession {
  projectId: string;
  connected: boolean;
  probe: ProbeType;
  cpuState: DebugCpuState;
  pc: number | null;
  lastSnapshot: DebugSnapshot | null;
  breakpoints: Set<string>;
  lastError?: string;
  consecutiveErrors: number;
  pollInFlight: boolean;
  queue: Promise<unknown>;
}

const sessions = new Map<string, DebugSession>();
const symbolCache = new Map<string, SymbolCacheEntry>();
const activeChildren = new Set<ChildProcess>();

// Ensure no child probe process is ever orphaned if the server shuts down
let exitHookRegistered = false;
function ensureExitHook(): void {
  if (exitHookRegistered) return;
  exitHookRegistered = true;
  const cleanup = () => {
    for (const child of activeChildren) {
      try {
        child.kill('SIGKILL');
      } catch {
        // ignore cleanup error
      }
    }
    activeChildren.clear();
  };
  process.once('exit', cleanup);
  process.once('SIGINT', cleanup);
  process.once('SIGTERM', cleanup);
}

function getOrCreateSession(projectId: string, probe: ProbeType): DebugSession {
  let s = sessions.get(projectId);
  if (!s) {
    s = {
      projectId,
      connected: false,
      probe,
      cpuState: 'DISCONNECTED',
      pc: null,
      lastSnapshot: null,
      breakpoints: new Set(),
      consecutiveErrors: 0,
      pollInFlight: false,
      queue: Promise.resolve(),
    };
    sessions.set(projectId, s);
  }
  return s;
}

/**
 * Serializes all SWD/JTAG operations per project so overlapping polls, controls,
 * and breakpoint updates never contend for the same USB debug probe.
 */
function withProjectLock<T>(session: DebugSession, fn: () => Promise<T>): Promise<T> {
  const run = session.queue.then(fn, fn);
  session.queue = run.then(
    () => undefined,
    () => undefined
  );
  return run;
}

export function clampSwdClockKhz(raw?: number): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return 4000;
  return Math.min(12000, Math.max(100, Math.round(n)));
}

/**
 * Restricts direct memory writes to valid 4-byte-aligned MSPM0G3507 SRAM
 * (0x20000000–0x202FFFFF) and peripheral MMIO (0x40000000–0x40FFFFFF) windows.
 */
export function isSafeWritableAddress(addr: number): boolean {
  if (!Number.isFinite(addr) || addr < 0) return false;
  const u = addr >>> 0;
  if ((u & 0x3) !== 0) return false;
  const inSram = u >= 0x20000000 && u <= 0x202fffff;
  const inMmio = u >= 0x40000000 && u <= 0x40ffffff;
  return inSram || inMmio;
}

function makeDebugLog(
  stream: LogMessage['stream'],
  text: string,
  projectId: string
): LogMessage {
  return {
    id: `dbg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: new Date().toISOString(),
    channel: 'output',
    stream,
    text,
    projectId,
  };
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseLinkerMapSymbols(mapPath: string): DebugSymbolEntry[] {
  if (!fs.existsSync(mapPath)) return [];
  const results: DebugSymbolEntry[] = [];
  const seen = new Set<string>();
  try {
    const content = fs.readFileSync(mapPath, 'utf8');
    // Match TI ARM linker map global symbol lines: "20200010  g_systick_ms" or "00000420  Burst_5x_run"
    const tiSymRegex = /^\s*([0-9a-fA-F]{8})\s+([A-Za-z_][A-Za-z0-9_]*)\s*$/gm;
    let m: RegExpExecArray | null;
    while ((m = tiSymRegex.exec(content)) !== null) {
      const addr = parseInt(m[1], 16) >>> 0;
      const name = m[2];
      if (!seen.has(name) && addr < 0x50000000) {
        seen.add(name);
        results.push({ name, address: addr, size: 4 });
      }
    }
  } catch {
    // ignore unreadable map
  }
  return results;
}

async function runQuickCommand(
  binary: string,
  args: string[],
  timeoutMs = DEFAULT_CMD_TIMEOUT_MS
): Promise<{ code: number; stdout: string; stderr: string; timedOut: boolean }> {
  ensureExitHook();
  return new Promise((resolve) => {
    let stdout = '';
    let stderr = '';
    let settled = false;
    let child: ChildProcess;
    let killTimer: ReturnType<typeof setTimeout> | undefined;

    try {
      child = spawn(binary, args, { shell: false, windowsHide: true });
    } catch (err) {
      resolve({
        code: -1,
        stdout: '',
        stderr: err instanceof Error ? err.message : String(err),
        timedOut: false,
      });
      return;
    }

    activeChildren.add(child);

    const finalize = (code: number, timedOut: boolean, extraErr?: string) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (killTimer) clearTimeout(killTimer);
      activeChildren.delete(child);
      resolve({
        code,
        stdout,
        stderr: extraErr ? `${stderr}${stderr ? '\n' : ''}${extraErr}` : stderr,
        timedOut,
      });
    };

    const timer = setTimeout(() => {
      try {
        child.kill('SIGTERM');
      } catch {
        // ignore kill errors
      }
      killTimer = setTimeout(() => {
        try {
          if (!child.killed) child.kill('SIGKILL');
        } catch {
          // ignore kill errors
        }
      }, 500);
      finalize(-2, true, `Probe command timed out after ${timeoutMs} ms.`);
    }, timeoutMs);

    child.stdout?.on('data', (chunk: Buffer) => {
      if (stdout.length < MAX_OUTPUT_BYTES) {
        stdout += chunk.toString('utf8').slice(0, MAX_OUTPUT_BYTES - stdout.length);
      }
    });
    child.stderr?.on('data', (chunk: Buffer) => {
      if (stderr.length < MAX_OUTPUT_BYTES) {
        stderr += chunk.toString('utf8').slice(0, MAX_OUTPUT_BYTES - stderr.length);
      }
    });
    child.on('error', (err) => finalize(-1, false, err.message));
    child.on('close', (code) => finalize(code ?? -1, false));
  });
}

function listCompilerSubdirs(parent: string): string[] {
  if (!parent || !fs.existsSync(parent)) return [];
  try {
    return fs
      .readdirSync(parent, { withFileTypes: true })
      .filter((d) => d.isDirectory() && d.name.toLowerCase().startsWith('ti-cgt-armllvm'))
      .map((d) => path.join(parent, d.name))
      .sort()
      .reverse();
  } catch {
    return [];
  }
}

export function findNmBinary(settings: SettingsRecord): string {
  const isWin = os.platform() === 'win32';
  const exe = isWin ? '.exe' : '';
  const detected = detectToolchain();

  // 1. Sibling of detected tiarmclang
  if (detected.tiarmclangPath) {
    const tiNm = path.join(path.dirname(detected.tiarmclangPath), `tiarmnm${exe}`);
    if (fs.existsSync(tiNm)) return tiNm;
  }

  // 2. Real CCS 21.0.0 compiler layout (ccs/tools/compiler/ti-cgt-armllvm*/bin/tiarmnm)
  if (settings.ccsPath) {
    const directCandidates = [
      path.join(settings.ccsPath, 'bin', `tiarmnm${exe}`),
      ...listCompilerSubdirs(path.join(settings.ccsPath, 'ccs', 'tools', 'compiler')).map((d) =>
        path.join(d, 'bin', `tiarmnm${exe}`)
      ),
      ...listCompilerSubdirs(path.join(settings.ccsPath, 'tools', 'compiler')).map((d) =>
        path.join(d, 'bin', `tiarmnm${exe}`)
      ),
    ];
    for (const c of directCandidates) {
      if (fs.existsSync(c)) return c;
    }
  }

  // 3. PATH fallback (prefer ARM embedded nm over host nm)
  const pathEnv = process.env.PATH || '';
  const names = [`tiarmnm${exe}`, `arm-none-eabi-nm${exe}`, `llvm-nm${exe}`, `nm${exe}`];
  for (const name of names) {
    for (const dir of pathEnv.split(path.delimiter).filter(Boolean)) {
      const candidate = path.join(dir, name);
      if (fs.existsSync(candidate)) return candidate;
    }
  }
  return '';
}

export async function loadProjectSymbols(
  projectDir: string,
  settings: SettingsRecord
): Promise<{ elfExists: boolean; mapExists: boolean; symbols: DebugSymbolEntry[] }> {
  const elfPath = path.join(projectDir, 'build', 'firmware.out');
  const mapPath = path.join(projectDir, 'build', 'firmware.map');
  const elfExists = fs.existsSync(elfPath);
  const mapExists = fs.existsSync(mapPath);
  const elfMtimeMs = elfExists ? fs.statSync(elfPath).mtimeMs : 0;
  const mapMtimeMs = mapExists ? fs.statSync(mapPath).mtimeMs : 0;

  const cached = symbolCache.get(projectDir);
  if (
    cached &&
    cached.elfExists === elfExists &&
    cached.mapExists === mapExists &&
    cached.elfMtimeMs === elfMtimeMs &&
    cached.mapMtimeMs === mapMtimeMs
  ) {
    return { elfExists, mapExists, symbols: cached.symbols };
  }

  const byName = new Map<string, DebugSymbolEntry>();

  // 1. Parse linker .map symbols (works even without nm binary)
  for (const s of parseLinkerMapSymbols(mapPath)) {
    byName.set(s.name, s);
  }

  // 2. Supplement with real nm output from compiled ELF when available
  if (elfExists) {
    const nmBin = findNmBinary(settings);
    if (nmBin) {
      const res = await runQuickCommand(nmBin, ['-n', '-S', elfPath], 5000);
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

  const symbols = Array.from(byName.values()).sort((a, b) => a.address - b.address);
  symbolCache.set(projectDir, { elfMtimeMs, mapMtimeMs, elfExists, mapExists, symbols });
  return { elfExists, mapExists, symbols };
}

function collectProbeAddresses(
  descriptors: ReturnType<typeof buildDebugTargetMap>
): number[] {
  const set = new Set<number>();
  set.add(CORTEX_DEBUG_ADDR.DHCSR);
  for (const desc of descriptors) {
    for (const p of desc.probes) {
      if (p.address !== undefined && Number.isFinite(p.address)) {
        set.add(p.address >>> 0);
      }
    }
  }
  return Array.from(set).sort((a, b) => a - b);
}

function resolveProbeBinary(
  settings: SettingsRecord
): { probe: ProbeType; binary: string; missingTool?: string; error?: string } {
  const probe = settings.defaultProbe;
  const detected = detectToolchain();
  if (probe === 'jlink') {
    const binary = settings.jlinkPath || detected.jlinkPath;
    if (!binary || !fs.existsSync(binary)) {
      return {
        probe,
        binary: '',
        missingTool: 'JLinkExe',
        error:
          'SEGGER JLinkExe not found on this host. Install SEGGER J-Link Software or configure its path in Settings.',
      };
    }
    return { probe, binary };
  }
  if (probe === 'openocd' || probe === 'cmsis_dap' || probe === 'stlink') {
    const binary = settings.openocdPath || detected.openocdPath;
    if (!binary || !fs.existsSync(binary)) {
      return {
        probe,
        binary: '',
        missingTool: 'openocd',
        error:
          'OpenOCD executable not found on this host. Install TI OpenOCD or configure openocdPath in Settings.',
      };
    }
    return { probe, binary };
  }
  if (probe === 'xds110') {
    const binary = settings.dslitePath || detected.dslitePath;
    if (!binary || !fs.existsSync(binary)) {
      return {
        probe,
        binary: '',
        missingTool: 'DSLite',
        error:
          'TI DSLite (XDS110) not found. Configure CCS 21.0.0 path in Settings, or switch to J-Link / OpenOCD for live SWD reads.',
      };
    }
    return {
      probe,
      binary,
      error:
        'Live SWD memory polling is supported via J-Link, OpenOCD, CMSIS-DAP, and ST-Link. XDS110 supports Build & Flash.',
    };
  }
  return {
    probe,
    binary: '',
    error:
      'UART BSL is bootloader-only and does not support live JTAG/SWD debugging. Select J-Link, OpenOCD, CMSIS-DAP, or ST-Link in Settings.',
  };
}

export function buildDebugReadiness(
  projectDir: string,
  settings: SettingsRecord,
  elfExists: boolean,
  mapExists: boolean
): DebugReadinessReport {
  const probeInfo = resolveProbeBinary(settings);
  const probe = settings.defaultProbe;
  const isOcd = probe === 'openocd' || probe === 'cmsis_dap' || probe === 'stlink';
  const ocdScripts = isOcd
    ? resolveOpenOcdScriptsDir(probeInfo.binary)
    : { scriptsDir: '', targetCfg: '', targetCfgFound: true };
  const nmBinary = findNmBinary(settings);
  const swdClockKhz = clampSwdClockKhz(settings.swdClockKhz);
  const issues: string[] = [];
  const setupHints: string[] = [];

  if (!probeInfo.binary) {
    issues.push(probeInfo.error || `${probe} binary not found.`);
    if (probe === 'jlink') {
      setupHints.push(
        os.platform() === 'win32'
          ? 'Install SEGGER J-Link Software (default C:\\Program Files\\SEGGER\\JLink*) and click Rescan in Settings.'
          : 'Install SEGGER J-Link Software (default /opt/SEGGER/JLink*) or add JLinkExe to PATH.'
      );
    } else if (isOcd) {
      setupHints.push(
        'Install OpenOCD with TI MSPM0 target support (e.g. under C:\\ti\\openocd or /opt/ti/openocd) and set its path in Settings.'
      );
    } else if (probe === 'uart_bsl') {
      setupHints.push('Change Default Probe to J-Link, OpenOCD, CMSIS-DAP, or ST-Link in Settings for SWD debugging.');
    }
  } else if (probeInfo.error) {
    issues.push(probeInfo.error);
  }

  if (isOcd && probeInfo.binary) {
    if (!ocdScripts.scriptsDir) {
      issues.push('OpenOCD scripts directory (containing interface/ and target/) was not found.');
      setupHints.push('Ensure OpenOCD ships with share/openocd/scripts alongside the executable.');
    } else if (!ocdScripts.targetCfgFound) {
      issues.push(`MSPM0 target config (${ocdScripts.targetCfg}) was not found inside ${ocdScripts.scriptsDir}.`);
      setupHints.push('Use a TI MSPM0-enabled OpenOCD build containing target/ti_mspm0.cfg.');
    }
  }

  if (!elfExists && !mapExists) {
    issues.push(`No built firmware symbols found in ${path.join(projectDir, 'build')}.`);
    setupHints.push('Run Build first so SRAM variables (g_*) and breakpoint function addresses resolve from firmware.map / firmware.out.');
  } else if (elfExists && !nmBinary) {
    issues.push('No nm symbol reader (tiarmnm / arm-none-eabi-nm) found; falling back to linker .map symbols only.');
  }

  const ready =
    Boolean(probeInfo.binary) &&
    !probeInfo.error &&
    (!isOcd || (Boolean(ocdScripts.scriptsDir) && ocdScripts.targetCfgFound));

  return {
    ready,
    platform: os.platform(),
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
    setupHints,
  };
}

export function parseJLinkMemoryOutput(output: string): {
  rawReads: Record<string, number>;
  pc: number | null;
  registers: Record<string, number>;
} {
  const rawReads: Record<string, number> = {};
  const registers: Record<string, number> = {};
  let pc: number | null = null;

  for (const line of output.split(/\r?\n/)) {
    const trimmed = line.trim();
    // J-Link mem32 line format: "400A1380 = 00040000" (may show multiple words)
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
    let rm: RegExpExecArray | null;
    while ((rm = rMatch.exec(line)) !== null) {
      registers[rm[1].toUpperCase()] = parseInt(rm[2], 16) >>> 0;
    }
  }
  return { rawReads, pc, registers };
}

export function parseOpenOcdMemoryOutput(output: string): {
  rawReads: Record<string, number>;
  pc: number | null;
  registers: Record<string, number>;
} {
  const rawReads: Record<string, number> = {};
  const registers: Record<string, number> = {};
  let pc: number | null = null;

  for (const line of output.split(/\r?\n/)) {
    const trimmed = line.trim();
    // OpenOCD mdw line format: "0x400a1380: 00040000" or "0x400a1380: 00040000 00000001 ..."
    const memMatch = /^(0x[0-9a-fA-F]+):\s*([0-9a-fA-F]{8})\b/.exec(trimmed);
    if (memMatch) {
      const addr = parseInt(memMatch[1], 16) >>> 0;
      const val = parseInt(memMatch[2], 16) >>> 0;
      rawReads[formatHex32(addr)] = val;
    }
    // OpenOCD reg pc output: "pc (/32): 0x00000456"
    const pcMatch = /\bpc\s*\(\/32\):\s*(0x[0-9a-fA-F]+)/i.exec(line);
    if (pcMatch) {
      pc = parseInt(pcMatch[1], 16) >>> 0;
      registers.PC = pc;
    }
  }
  return { rawReads, pc, registers };
}

function isTransientProbeError(text: string): boolean {
  return /timed out|busy|temporary|reset failed|transfer error|swd wait|retrying|resource busy/i.test(
    text
  );
}

async function executeProbeReadBatchOnce(
  settings: SettingsRecord,
  binary: string,
  addresses: number[],
  extraCommands?: {
    jlink?: string[];
    openocd?: string[];
    includeRegs?: boolean;
    resetTypeNormal?: boolean;
    speedOverrideKhz?: number;
  }
): Promise<{
  ok: boolean;
  rawReads: Record<string, number>;
  pc: number | null;
  registers: Record<string, number>;
  rawOutput: string;
  error?: string;
  transient?: boolean;
}> {
  const probe = settings.defaultProbe;
  const swdKhz = clampSwdClockKhz(settings.swdClockKhz);
  const includeRegs = extraCommands?.includeRegs ?? true;

  if (probe === 'jlink') {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mlc-jdbg-'));
    const scriptPath = path.join(tmpDir, 'cmd.jlink');
    try {
      const lines = [
        'ExitOnError 1',
        ...(extraCommands?.resetTypeNormal ? ['rsettype 0'] : ['connect']),
        ...(extraCommands?.jlink || []),
        // Skip `regs` on live polls so J-Link does not force-halt a running Cortex-M0+ core
        ...(includeRegs ? ['regs'] : []),
        ...addresses.map((a) => `mem32 ${formatHex32(a)}, 1`),
        'qc',
      ];
      fs.writeFileSync(scriptPath, `${lines.join('\n')}\n`, 'utf8');
      const res = await runQuickCommand(
        binary,
        [
          '-Device',
          'MSPM0G3507',
          '-If',
          'SWD',
          '-Speed',
          String(extraCommands?.speedOverrideKhz ?? swdKhz),
          '-ExitOnError',
          '1',
          '-CommandFile',
          scriptPath,
        ],
        DEFAULT_CMD_TIMEOUT_MS
      );
      const combined = `${res.stdout}\n${res.stderr}`.trim();
      const parsed = parseJLinkMemoryOutput(combined);
      const fatalMatch =
        /error occurred:|could not connect to the target device|cannot connect to target|no emulators connected|error while identifying|failed to open|could not read cpuid|could not read ahb rom|could not find core/i.test(
          combined
        );
      const failed = res.timedOut || res.code !== 0 || fatalMatch;
      const errLine = failed
        ? combined.split(/\r?\n/).find((l) => /error|cannot|could not|no emulator|timed out|failed/i.test(l)) ||
          `J-Link exited (${res.code})`
        : undefined;
      return {
        ok: !failed && Object.keys(parsed.rawReads).length > 0,
        ...parsed,
        rawOutput: combined,
        error: errLine,
        transient:
          failed &&
          (res.timedOut ||
            /cpuid|ahb rom|could not find core|could not connect/i.test(combined) ||
            isTransientProbeError(combined)),
      };
    } finally {
      try {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      } catch {
        // ignore cleanup error
      }
    }
  }

  // OpenOCD / CMSIS-DAP / ST-Link (always passes resolved -s <scriptsDir> & safe catch around reg pc)
  const ocdScripts = resolveOpenOcdScriptsDir(binary);
  if (ocdScripts.scriptsDir && !ocdScripts.targetCfgFound) {
    return {
      ok: false,
      rawReads: {},
      pc: null,
      registers: {},
      rawOutput: '',
      error: `MSPM0 target config (${ocdScripts.targetCfg}) missing in ${ocdScripts.scriptsDir}.`,
      transient: false,
    };
  }

  const ifaceCfg = probe === 'stlink' ? 'interface/stlink.cfg' : 'interface/cmsis-dap.cfg';
  const args = [
    ...(ocdScripts.scriptsDir ? ['-s', ocdScripts.scriptsDir] : []),
    '-f',
    ifaceCfg,
    '-f',
    ocdScripts.targetCfg,
    '-c',
    `adapter speed ${swdKhz}`,
    '-c',
    'init',
    ...(extraCommands?.openocd || []).flatMap((cmd) => ['-c', cmd]),
    // Use catch so live memory polling still succeeds non-intrusively while MCU is running
    '-c',
    'catch { reg pc }',
    ...addresses.flatMap((a) => ['-c', `catch { mdw ${formatHex32(a)} }`]),
    '-c',
    'shutdown',
  ];
  const res = await runQuickCommand(binary, args, DEFAULT_CMD_TIMEOUT_MS);
  const combined = `${res.stdout}\n${res.stderr}`.trim();
  const parsed = parseOpenOcdMemoryOutput(combined);
  const fatalMatch = /unable to open|no device found|can't find .*\.cfg|libusb_open\(\) failed/i.test(
    combined
  );
  const failed = res.timedOut || (res.code !== 0 && Object.keys(parsed.rawReads).length === 0) || fatalMatch;
  const errLine = failed
    ? combined.split(/\r?\n/).find((l) => /error:|unable|no device|can't find|timed out|libusb/i.test(l)) ||
      `OpenOCD exited (${res.code})`
    : undefined;
  return {
    ok: !failed && Object.keys(parsed.rawReads).length > 0,
    ...parsed,
    rawOutput: combined,
    error: errLine,
    transient: failed && (res.timedOut || isTransientProbeError(combined)),
  };
}

async function executeProbeReadBatch(
  settings: SettingsRecord,
  binary: string,
  addresses: number[],
  extraCommands?: {
    jlink?: string[];
    openocd?: string[];
    includeRegs?: boolean;
    resetTypeNormal?: boolean;
    speedOverrideKhz?: number;
  }
) {
  const first = await executeProbeReadBatchOnce(settings, binary, addresses, extraCommands);
  if (first.ok || !first.transient) return first;
  // Single automatic retry with brief backoff; on MSPM0G3507 CPUID/AHB ROM drops, switch to rsettype 0 @ 100 kHz
  await delay(180);
  const attachDrop =
    settings.defaultProbe === 'jlink' &&
    /cpuid|ahb rom|could not find core|could not connect/i.test(first.rawOutput);
  return executeProbeReadBatchOnce(
    settings,
    binary,
    addresses,
    attachDrop
      ? {
          ...extraCommands,
          resetTypeNormal: true,
          speedOverrideKhz: Math.min(clampSwdClockKhz(settings.swdClockKhz), 100),
        }
      : extraCommands
  );
}

function buildBreakpointCommands(
  breakpoints: Set<string>,
  targetMap: ReturnType<typeof buildDebugTargetMap>
): { jlink: string[]; openocd: string[] } {
  const jlink: string[] = [];
  const openocd: string[] = [];
  const descMap = new Map(targetMap.map((d) => [d.nodeId, d]));
  for (const nodeId of breakpoints) {
    const addr = descMap.get(nodeId)?.breakpointAddress;
    if (addr !== undefined && Number.isFinite(addr)) {
      const hex = formatHex32(addr);
      jlink.push(`SetBP ${hex} A`);
      openocd.push(`catch { bp ${hex} 2 hw }`);
    }
  }
  return { jlink, openocd };
}

export async function getDebugStatus(
  projectId: string,
  projectDir: string,
  graph: SchematicGraph,
  settings: SettingsRecord
): Promise<DebugStatusResponse> {
  const session = getOrCreateSession(projectId, settings.defaultProbe);
  const { elfExists, mapExists, symbols } = await loadProjectSymbols(projectDir, settings);
  const targetMap = buildDebugTargetMap(graph, symbols);
  const probeInfo = resolveProbeBinary(settings);
  const readiness = buildDebugReadiness(projectDir, settings, elfExists, mapExists);

  return {
    connected: session.connected,
    probe: settings.defaultProbe,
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
    missingTool: probeInfo.missingTool,
  };
}

export async function pollDebugSnapshot(
  projectId: string,
  projectDir: string,
  graph: SchematicGraph,
  settings: SettingsRecord
): Promise<{
  ok: boolean;
  snapshot: DebugSnapshot;
  targetMap: ReturnType<typeof buildDebugTargetMap>;
  missingTool?: string;
  error?: string;
  skipped?: boolean;
}> {
  const session = getOrCreateSession(projectId, settings.defaultProbe);
  session.probe = settings.defaultProbe;

  // Coalesce overlapping polls so USB probes are never spammed
  if (session.pollInFlight && session.lastSnapshot) {
    const { symbols } = await loadProjectSymbols(projectDir, settings);
    return {
      ok: session.connected,
      snapshot: session.lastSnapshot,
      targetMap: buildDebugTargetMap(graph, symbols),
      skipped: true,
    };
  }

  session.pollInFlight = true;
  try {
    return await withProjectLock(session, async () => {
      const start = Date.now();
      const { symbols } = await loadProjectSymbols(projectDir, settings);
      const targetMap = buildDebugTargetMap(graph, symbols);
      const probeInfo = resolveProbeBinary(settings);

      if (!probeInfo.binary || probeInfo.error) {
        session.connected = false;
        session.cpuState = 'DISCONNECTED';
        session.consecutiveErrors = 0;
        session.lastError = probeInfo.error;
        const emptyEval = evaluateDebugSnapshot(graph, targetMap, {}, null, false);
        const snapshot: DebugSnapshot = {
          timestamp: new Date().toISOString(),
          connected: false,
          probe: settings.defaultProbe,
          cpuState: 'DISCONNECTED',
          pc: null,
          registers: {},
          rawReads: {},
          latencyMs: Date.now() - start,
          ...emptyEval,
          error: probeInfo.error,
        };
        session.lastSnapshot = snapshot;
        return {
          ok: false,
          snapshot,
          targetMap,
          missingTool: probeInfo.missingTool,
          error: probeInfo.error,
        };
      }

      const addresses = collectProbeAddresses(targetMap);
      const readRes = await executeProbeReadBatch(settings, probeInfo.binary, addresses, {
        includeRegs: session.cpuState === 'HALTED',
      });

      if (!readRes.ok) {
        session.consecutiveErrors += 1;
        session.lastError = readRes.error || 'Target did not respond over SWD/JTAG.';

        // Keep last valid snapshot marked stale for brief transient drops; disconnect after 3 failures
        if (session.connected && session.lastSnapshot && session.consecutiveErrors < MAX_CONSECUTIVE_ERRORS) {
          const staleSnap: DebugSnapshot = {
            ...session.lastSnapshot,
            timestamp: new Date().toISOString(),
            stale: true,
            latencyMs: Date.now() - start,
            error: `${session.lastError} (retry ${session.consecutiveErrors}/${MAX_CONSECUTIVE_ERRORS})`,
          };
          session.lastSnapshot = staleSnap;
          return { ok: false, snapshot: staleSnap, targetMap, error: staleSnap.error };
        }

        session.connected = false;
        session.cpuState = 'DISCONNECTED';
        const emptyEval = evaluateDebugSnapshot(graph, targetMap, {}, null, false);
        const snapshot: DebugSnapshot = {
          timestamp: new Date().toISOString(),
          connected: false,
          probe: settings.defaultProbe,
          cpuState: 'DISCONNECTED',
          pc: null,
          registers: {},
          rawReads: {},
          latencyMs: Date.now() - start,
          ...emptyEval,
          error: session.lastError,
        };
        session.lastSnapshot = snapshot;
        return { ok: false, snapshot, targetMap, error: session.lastError };
      }

      const dhcsr = readRes.rawReads[formatHex32(CORTEX_DEBUG_ADDR.DHCSR)];
      const cpuState: DebugCpuState =
        dhcsr !== undefined ? ((dhcsr & (1 << 17)) !== 0 ? 'HALTED' : 'RUNNING') : 'UNKNOWN';

      session.connected = true;
      session.cpuState = cpuState;
      session.pc = readRes.pc;
      session.consecutiveErrors = 0;
      session.lastError = undefined;

      const evaluated = evaluateDebugSnapshot(graph, targetMap, readRes.rawReads, readRes.pc, true);
      const snapshot: DebugSnapshot = {
        timestamp: new Date().toISOString(),
        connected: true,
        probe: settings.defaultProbe,
        cpuState,
        pc: readRes.pc,
        registers: readRes.registers,
        rawReads: readRes.rawReads,
        stale: false,
        latencyMs: Date.now() - start,
        ...evaluated,
      };
      session.lastSnapshot = snapshot;

      return { ok: true, snapshot, targetMap };
    });
  } finally {
    session.pollInFlight = false;
  }
}

export async function connectDebugSession(
  projectId: string,
  projectDir: string,
  graph: SchematicGraph,
  settings: SettingsRecord,
  emit: LogEmitter
): Promise<{
  ok: boolean;
  snapshot: DebugSnapshot;
  targetMap: ReturnType<typeof buildDebugTargetMap>;
  symbolCount: number;
  missingTool?: string;
  error?: string;
}> {
  const session = getOrCreateSession(projectId, settings.defaultProbe);
  session.consecutiveErrors = 0;
  const { elfExists, mapExists, symbols } = await loadProjectSymbols(projectDir, settings);
  const readiness = buildDebugReadiness(projectDir, settings, elfExists, mapExists);
  const targetMap = buildDebugTargetMap(graph, symbols);

  emit(
    makeDebugLog(
      'info',
      `[Debug] Attaching via ${settings.defaultProbe} (${readiness.swdClockKhz} kHz) · ${symbols.length} symbol(s) loaded...`,
      projectId
    )
  );

  const bpCmds = buildBreakpointCommands(session.breakpoints, targetMap);
  const probeInfo = resolveProbeBinary(settings);
  if (probeInfo.binary && !probeInfo.error && (bpCmds.jlink.length > 0 || bpCmds.openocd.length > 0)) {
    await withProjectLock(session, async () => {
      await executeProbeReadBatch(settings, probeInfo.binary, [CORTEX_DEBUG_ADDR.DHCSR], bpCmds);
    });
  }

  const res = await pollDebugSnapshot(projectId, projectDir, graph, settings);
  if (res.ok) {
    emit(
      makeDebugLog(
        'success',
        `[Debug] Connected (${res.snapshot.cpuState}${res.snapshot.pc !== null ? ` @ ${formatHex32(res.snapshot.pc)}` : ''}) · ${Object.keys(res.snapshot.rawReads).length} register(s)/symbol(s) read in ${res.snapshot.latencyMs ?? 0} ms.`,
        projectId
      )
    );
  } else {
    emit(makeDebugLog('error', `[Debug] ${res.error || 'Connection failed.'}`, projectId));
  }
  return { ...res, symbolCount: symbols.length };
}

export function disconnectDebugSession(projectId: string, emit: LogEmitter): void {
  const s = sessions.get(projectId);
  if (s) {
    s.connected = false;
    s.cpuState = 'DISCONNECTED';
    s.pc = null;
    s.consecutiveErrors = 0;
    s.lastSnapshot = null;
    s.lastError = undefined;
  }
  emit(makeDebugLog('info', '[Debug] Session disconnected.', projectId));
}

export async function toggleDebugBreakpoint(
  projectId: string,
  projectDir: string,
  graph: SchematicGraph,
  settings: SettingsRecord,
  nodeId: string,
  emit?: LogEmitter
): Promise<{ activeBreakpoints: string[]; syncedToHardware: boolean; note?: string }> {
  const s = getOrCreateSession(projectId, settings.defaultProbe);
  const adding = !s.breakpoints.has(nodeId);
  if (adding) s.breakpoints.add(nodeId);
  else s.breakpoints.delete(nodeId);

  const { symbols } = await loadProjectSymbols(projectDir, settings);
  const targetMap = buildDebugTargetMap(graph, symbols);
  const desc = targetMap.find((d) => d.nodeId === nodeId);
  const addr = desc?.breakpointAddress;

  if (!s.connected || addr === undefined) {
    const note =
      addr === undefined
        ? 'Breakpoint queued (build firmware so symbol address resolves).'
        : 'Breakpoint queued for next SWD attach.';
    return { activeBreakpoints: Array.from(s.breakpoints), syncedToHardware: false, note };
  }

  const probeInfo = resolveProbeBinary(settings);
  if (!probeInfo.binary || probeInfo.error) {
    return { activeBreakpoints: Array.from(s.breakpoints), syncedToHardware: false, note: probeInfo.error };
  }

  const hex = formatHex32(addr);
  const res = await withProjectLock(s, async () =>
    executeProbeReadBatch(settings, probeInfo.binary, [CORTEX_DEBUG_ADDR.DHCSR], {
      jlink: [adding ? `SetBP ${hex} A` : `ClrBP ${hex}`],
      openocd: [adding ? `catch { bp ${hex} 2 hw }` : `catch { rbp ${hex} }`],
    })
  );

  if (emit) {
    emit(
      makeDebugLog(
        res.ok ? 'info' : 'error',
        res.ok
          ? `[Debug] Hardware breakpoint ${adding ? 'set' : 'cleared'} at ${hex} (${desc?.label || nodeId}).`
          : `[Debug] Breakpoint sync failed at ${hex}: ${res.error}`,
        projectId
      )
    );
  }
  return {
    activeBreakpoints: Array.from(s.breakpoints),
    syncedToHardware: res.ok,
    note: res.ok ? undefined : res.error,
  };
}

export async function runDebugControl(
  projectId: string,
  projectDir: string,
  graph: SchematicGraph,
  settings: SettingsRecord,
  req: DebugControlRequest,
  emit: LogEmitter
): Promise<{
  ok: boolean;
  snapshot: DebugSnapshot | null;
  error?: string;
}> {
  const probeInfo = resolveProbeBinary(settings);
  if (!probeInfo.binary || probeInfo.error) {
    return { ok: false, snapshot: null, error: probeInfo.error };
  }

  const session = getOrCreateSession(projectId, settings.defaultProbe);
  return withProjectLock(session, async () => {
    const start = Date.now();
    const { symbols } = await loadProjectSymbols(projectDir, settings);
    const symbolMap = new Map(symbols.map((s) => [s.name, s.address]));
    const targetMap = buildDebugTargetMap(graph, symbols);
    const addresses = collectProbeAddresses(targetMap);

    const jlinkCmds: string[] = [];
    const ocdCmds: string[] = [];

    if (req.action === 'halt') {
      jlinkCmds.push('h');
      ocdCmds.push('halt');
    } else if (req.action === 'resume') {
      jlinkCmds.push('g');
      ocdCmds.push('resume');
    } else if (req.action === 'step') {
      jlinkCmds.push('s');
      ocdCmds.push('step');
    } else if (req.action === 'reset') {
      jlinkCmds.push('r', 'g');
      ocdCmds.push('reset run');
    } else if (req.action === 'write_reg' || req.action === 'write_sym') {
      const addr =
        req.action === 'write_sym' && req.symbol ? symbolMap.get(req.symbol) : req.address;
      if (addr === undefined || !Number.isFinite(addr)) {
        return { ok: false, snapshot: null, error: 'Target address or symbol not resolved.' };
      }
      if (!isSafeWritableAddress(addr)) {
        return {
          ok: false,
          snapshot: null,
          error: `Write blocked for safety: ${formatHex32(addr)} is outside 4-byte-aligned MSPM0G3507 SRAM/MMIO windows.`,
        };
      }
      const val = (req.value ?? 0) >>> 0;
      const addrHex = formatHex32(addr);
      const valHex = formatHex32(val);
      jlinkCmds.push(`w4 ${addrHex}, ${valHex}`);
      ocdCmds.push(`catch { mww ${addrHex} ${valHex} }`);
    }

    const includeRegs = req.action === 'halt' || req.action === 'step';
    const readRes = await executeProbeReadBatch(settings, probeInfo.binary, addresses, {
      jlink: jlinkCmds,
      openocd: ocdCmds,
      includeRegs,
    });

    if (!readRes.ok) {
      session.consecutiveErrors += 1;
      session.lastError = readRes.error;
      emit(makeDebugLog('error', `[Debug] Control '${req.action}' failed: ${readRes.error}`, projectId));
      return { ok: false, snapshot: null, error: readRes.error };
    }

    const dhcsr = readRes.rawReads[formatHex32(CORTEX_DEBUG_ADDR.DHCSR)];
    const cpuState: DebugCpuState =
      dhcsr !== undefined ? ((dhcsr & (1 << 17)) !== 0 ? 'HALTED' : 'RUNNING') : 'UNKNOWN';

    session.connected = true;
    session.cpuState = cpuState;
    session.pc = readRes.pc;
    session.consecutiveErrors = 0;
    session.lastError = undefined;
    const evaluated = evaluateDebugSnapshot(graph, targetMap, readRes.rawReads, readRes.pc, true);
    const snapshot: DebugSnapshot = {
      timestamp: new Date().toISOString(),
      connected: true,
      probe: settings.defaultProbe,
      cpuState,
      pc: readRes.pc,
      registers: readRes.registers,
      rawReads: readRes.rawReads,
      stale: false,
      latencyMs: Date.now() - start,
      ...evaluated,
    };
    session.lastSnapshot = snapshot;
    emit(
      makeDebugLog(
        'info',
        `[Debug] ${req.action.toUpperCase()} completed (${cpuState}, ${snapshot.latencyMs} ms).`,
        projectId
      )
    );
    return { ok: true, snapshot };
  });
}
