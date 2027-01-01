import { spawn } from 'node:child_process';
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
  DebugSnapshot,
  DebugStatusResponse,
  DebugSymbolEntry,
  LogMessage,
  ProbeType,
  SchematicGraph,
  SettingsRecord,
} from '../shared/types.ts';
import { detectToolchain, type LogEmitter } from './toolchain.ts';

interface DebugSession {
  projectId: string;
  connected: boolean;
  probe: ProbeType;
  cpuState: DebugCpuState;
  pc: number | null;
  lastSnapshot: DebugSnapshot | null;
  breakpoints: Set<string>;
  lastError?: string;
}

const sessions = new Map<string, DebugSession>();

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
    };
    sessions.set(projectId, s);
  }
  return s;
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

function parseLinkerMapSymbols(mapPath: string): DebugSymbolEntry[] {
  if (!fs.existsSync(mapPath)) return [];
  const results: DebugSymbolEntry[] = [];
  const seen = new Set<string>();
  try {
    const content = fs.readFileSync(mapPath, 'utf8');
    // Match TI ARM linker map global symbols section lines: e.g. "20000010  g_systick_ms" or "00000420  Burst_5x_run"
    const tiSymRegex = /^\s*([0-9a-fA-F]{8})\s+([A-Za-z_][A-Za-z0-9_]*)\s*$/gm;
    let m: RegExpExecArray | null;
    while ((m = tiSymRegex.exec(content)) !== null) {
      const addr = parseInt(m[1], 16) >>> 0;
      const name = m[2];
      if (!seen.has(name) && (addr >= 0x00000000 && addr < 0x50000000)) {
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
  timeoutMs = 6000
): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    let stdout = '';
    let stderr = '';
    let settled = false;
    let child;
    try {
      child = spawn(binary, args, { shell: false, windowsHide: true });
    } catch (err) {
      resolve({ code: -1, stdout: '', stderr: err instanceof Error ? err.message : String(err) });
      return;
    }

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try {
        child.kill();
      } catch {
        // ignore kill errors
      }
      resolve({ code: -2, stdout, stderr: `${stderr}\nProbe command timed out after ${timeoutMs} ms.` });
    }, timeoutMs);

    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString('utf8');
    });
    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf8');
    });
    child.on('error', (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ code: -1, stdout, stderr: err.message });
    });
    child.on('close', (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ code: code ?? -1, stdout, stderr });
    });
  });
}

function findNmBinary(settings: SettingsRecord): string {
  const isWin = os.platform() === 'win32';
  const exe = isWin ? '.exe' : '';
  const detected = detectToolchain();
  if (detected.tiarmclangPath) {
    const tiNm = path.join(path.dirname(detected.tiarmclangPath), `tiarmnm${exe}`);
    if (fs.existsSync(tiNm)) return tiNm;
  }
  if (settings.ccsPath) {
    const direct = path.join(settings.ccsPath, 'bin', `tiarmnm${exe}`);
    if (fs.existsSync(direct)) return direct;
  }
  const pathEnv = process.env.PATH || '';
  for (const dir of pathEnv.split(path.delimiter).filter(Boolean)) {
    for (const name of [`tiarmnm${exe}`, `arm-none-eabi-nm${exe}`, `nm${exe}`]) {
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

  return {
    elfExists,
    mapExists,
    symbols: Array.from(byName.values()).sort((a, b) => a.address - b.address),
  };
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
    if (!binary) {
      return {
        probe,
        binary: '',
        missingTool: 'JLinkExe',
        error: 'SEGGER JLinkExe not found on this host. Configure J-Link path in Settings to enable live SWD/JTAG debugging.',
      };
    }
    return { probe, binary };
  }
  if (probe === 'openocd' || probe === 'cmsis_dap' || probe === 'stlink') {
    const binary = settings.openocdPath || detected.openocdPath;
    if (!binary) {
      return {
        probe,
        binary: '',
        missingTool: 'openocd',
        error: 'OpenOCD executable not found on this host. Configure OpenOCD path in Settings to enable live SWD/JTAG debugging.',
      };
    }
    return { probe, binary };
  }
  if (probe === 'xds110') {
    const binary = settings.dslitePath || detected.dslitePath;
    if (!binary) {
      return {
        probe,
        binary: '',
        missingTool: 'DSLite',
        error: 'TI DSLite (XDS110) executable not found. Configure CCS 21.0.0 path in Settings, or switch to OpenOCD/J-Link for live SWD memory reads.',
      };
    }
    return {
      probe,
      binary,
      error: 'Live SWD memory polling is currently supported via J-Link, OpenOCD, CMSIS-DAP, and ST-Link. XDS110 supports Build & Flash.',
    };
  }
  return {
    probe,
    binary: '',
    error: 'UART BSL is a bootloader-only transport and does not support live JTAG/SWD debugging. Select J-Link, OpenOCD, CMSIS-DAP, or ST-Link in Settings.',
  };
}

function parseJLinkMemoryOutput(output: string): {
  rawReads: Record<string, number>;
  pc: number | null;
  registers: Record<string, number>;
} {
  const rawReads: Record<string, number> = {};
  const registers: Record<string, number> = {};
  let pc: number | null = null;

  for (const line of output.split(/\r?\n/)) {
    // J-Link mem32 line format: "400A1380 = 00040000"
    const memMatch = /^([0-9a-fA-F]{8})\s*=\s*([0-9a-fA-F]{8})\b/.exec(line.trim());
    if (memMatch) {
      const addr = parseInt(memMatch[1], 16) >>> 0;
      const val = parseInt(memMatch[2], 16) >>> 0;
      rawReads[formatHex32(addr)] = val;
    }
    // J-Link register line format: "PC = 00000456, CycleCnt = ..."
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

function parseOpenOcdMemoryOutput(output: string): {
  rawReads: Record<string, number>;
  pc: number | null;
  registers: Record<string, number>;
} {
  const rawReads: Record<string, number> = {};
  const registers: Record<string, number> = {};
  let pc: number | null = null;

  for (const line of output.split(/\r?\n/)) {
    // OpenOCD mdw line format: "0x400a1380: 00040000"
    const memMatch = /^(0x[0-9a-fA-F]+):\s*([0-9a-fA-F]{8})\b/.exec(line.trim());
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

async function executeProbeReadBatch(
  settings: SettingsRecord,
  binary: string,
  addresses: number[],
  extraCommands?: { jlink?: string[]; openocd?: string[] }
): Promise<{
  ok: boolean;
  rawReads: Record<string, number>;
  pc: number | null;
  registers: Record<string, number>;
  rawOutput: string;
  error?: string;
}> {
  const probe = settings.defaultProbe;
  if (probe === 'jlink') {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mlc-jdbg-'));
    const scriptPath = path.join(tmpDir, 'cmd.jlink');
    try {
      const lines = [
        'device MSPM0G3507',
        'si SWD',
        `speed ${settings.swdClockKhz}`,
        'connect',
        ...(extraCommands?.jlink || []),
        'regs',
        ...addresses.map((a) => `mem32 ${formatHex32(a)}, 1`),
        'qc',
      ];
      fs.writeFileSync(scriptPath, `${lines.join('\n')}\n`, 'utf8');
      const res = await runQuickCommand(binary, ['-CommandFile', scriptPath], 6000);
      const combined = `${res.stdout}\n${res.stderr}`.trim();
      const parsed = parseJLinkMemoryOutput(combined);
      const failed =
        res.code !== 0 ||
        /cannot connect to target|no emulators connected|error while identifying/i.test(combined);
      return {
        ok: !failed && Object.keys(parsed.rawReads).length > 0,
        ...parsed,
        rawOutput: combined,
        error: failed
          ? combined.split(/\r?\n/).find((l) => /error|cannot|no emulator/i.test(l)) || `J-Link exited (${res.code})`
          : undefined,
      };
    } finally {
      try {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      } catch {
        // ignore cleanup error
      }
    }
  }

  // OpenOCD / CMSIS-DAP / ST-Link
  const ifaceCfg = probe === 'stlink' ? 'interface/stlink.cfg' : 'interface/cmsis-dap.cfg';
  const args = [
    '-f',
    ifaceCfg,
    '-f',
    'target/ti_mspm0.cfg',
    '-c',
    `adapter speed ${settings.swdClockKhz}`,
    '-c',
    'init',
    ...(extraCommands?.openocd || []).flatMap((cmd) => ['-c', cmd]),
    '-c',
    'reg pc',
    ...addresses.flatMap((a) => ['-c', `mdw ${formatHex32(a)}`]),
    '-c',
    'shutdown',
  ];
  const res = await runQuickCommand(binary, args, 6000);
  const combined = `${res.stdout}\n${res.stderr}`.trim();
  const parsed = parseOpenOcdMemoryOutput(combined);
  const failed = res.code !== 0 || /error:|unable to open|no device found/i.test(combined);
  return {
    ok: !failed && Object.keys(parsed.rawReads).length > 0,
    ...parsed,
    rawOutput: combined,
    error: failed
      ? combined.split(/\r?\n/).find((l) => /error:|unable|no device/i.test(l)) || `OpenOCD exited (${res.code})`
      : undefined,
  };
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
}> {
  const session = getOrCreateSession(projectId, settings.defaultProbe);
  session.probe = settings.defaultProbe;
  const { symbols } = await loadProjectSymbols(projectDir, settings);
  const targetMap = buildDebugTargetMap(graph, symbols);
  const probeInfo = resolveProbeBinary(settings);

  if (!probeInfo.binary || probeInfo.error) {
    session.connected = false;
    session.cpuState = 'DISCONNECTED';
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
  const readRes = await executeProbeReadBatch(settings, probeInfo.binary, addresses);

  if (!readRes.ok) {
    session.connected = false;
    session.cpuState = 'DISCONNECTED';
    session.lastError = readRes.error || 'Target did not respond over SWD/JTAG.';
    const emptyEval = evaluateDebugSnapshot(graph, targetMap, {}, null, false);
    const snapshot: DebugSnapshot = {
      timestamp: new Date().toISOString(),
      connected: false,
      probe: settings.defaultProbe,
      cpuState: 'DISCONNECTED',
      pc: null,
      registers: {},
      rawReads: {},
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
    ...evaluated,
  };
  session.lastSnapshot = snapshot;

  return { ok: true, snapshot, targetMap };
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
  const { symbols } = await loadProjectSymbols(projectDir, settings);
  emit(
    makeDebugLog(
      'info',
      `[Debug] Connecting to target via ${settings.defaultProbe} (${settings.swdClockKhz} kHz) · ${symbols.length} symbol(s) loaded...`,
      projectId
    )
  );
  const res = await pollDebugSnapshot(projectId, projectDir, graph, settings);
  if (res.ok) {
    emit(
      makeDebugLog(
        'success',
        `[Debug] Connected (${res.snapshot.cpuState}${res.snapshot.pc !== null ? ` @ ${formatHex32(res.snapshot.pc)}` : ''}) · ${Object.keys(res.snapshot.rawReads).length} register(s)/symbol(s) acquired.`,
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
    s.lastSnapshot = null;
    s.lastError = undefined;
  }
  emit(makeDebugLog('info', '[Debug] Session disconnected.', projectId));
}

export function toggleDebugBreakpoint(projectId: string, nodeId: string, probe: ProbeType): string[] {
  const s = getOrCreateSession(projectId, probe);
  if (s.breakpoints.has(nodeId)) {
    s.breakpoints.delete(nodeId);
  } else {
    s.breakpoints.add(nodeId);
  }
  return Array.from(s.breakpoints);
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
    const val = (req.value ?? 0) >>> 0;
    const addrHex = formatHex32(addr);
    const valHex = formatHex32(val);
    jlinkCmds.push(`w4 ${addrHex}, ${valHex}`);
    ocdCmds.push(`mww ${addrHex} ${valHex}`);
  }

  const readRes = await executeProbeReadBatch(settings, probeInfo.binary, addresses, {
    jlink: jlinkCmds,
    openocd: ocdCmds,
  });

  if (!readRes.ok) {
    emit(makeDebugLog('error', `[Debug] Control '${req.action}' failed: ${readRes.error}`, projectId));
    return { ok: false, snapshot: null, error: readRes.error };
  }

  const session = getOrCreateSession(projectId, settings.defaultProbe);
  const dhcsr = readRes.rawReads[formatHex32(CORTEX_DEBUG_ADDR.DHCSR)];
  const cpuState: DebugCpuState =
    dhcsr !== undefined ? ((dhcsr & (1 << 17)) !== 0 ? 'HALTED' : 'RUNNING') : 'UNKNOWN';

  session.connected = true;
  session.cpuState = cpuState;
  session.pc = readRes.pc;
  const evaluated = evaluateDebugSnapshot(graph, targetMap, readRes.rawReads, readRes.pc, true);
  const snapshot: DebugSnapshot = {
    timestamp: new Date().toISOString(),
    connected: true,
    probe: settings.defaultProbe,
    cpuState,
    pc: readRes.pc,
    registers: readRes.registers,
    rawReads: readRes.rawReads,
    ...evaluated,
  };
  session.lastSnapshot = snapshot;
  emit(makeDebugLog('info', `[Debug] ${req.action.toUpperCase()} completed (${cpuState}).`, projectId));
  return { ok: true, snapshot };
}
