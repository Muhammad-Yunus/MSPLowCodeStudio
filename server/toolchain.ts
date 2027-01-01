import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type {
  BuildMetrics,
  BuildResponse,
  CDiagnostic,
  CustomCPortConfig,
  DetectedToolchain,
  FlashResponse,
  LogMessage,
  ProblemEntry,
  SettingsRecord,
  ValidatePinsResponse,
} from '../shared/types.ts';
import { MCU_INFO } from '../shared/catalog.ts';
import { buildCustomCFullSource } from '../shared/cSyntaxCheck.ts';

export type LogEmitter = (msg: LogMessage) => void;

function makeLog(
  channel: LogMessage['channel'],
  stream: LogMessage['stream'],
  text: string,
  projectId?: string
): LogMessage {
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    timestamp: new Date().toISOString(),
    channel,
    stream,
    text,
    projectId,
  };
}

function findExecutableInPath(names: string[]): string {
  const pathEnv = process.env.PATH || '';
  const dirs = pathEnv.split(path.delimiter).filter(Boolean);
  for (const dir of dirs) {
    for (const name of names) {
      const candidate = path.join(dir, name);
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
        return candidate;
      }
    }
  }
  return '';
}

function firstExisting(candidates: string[]): string {
  for (const c of candidates) {
    if (c && fs.existsSync(c)) return c;
  }
  return '';
}

function listMatchingSubdirs(parent: string, prefix: string): string[] {
  if (!parent || !fs.existsSync(parent)) return [];
  try {
    return fs
      .readdirSync(parent, { withFileTypes: true })
      .filter((d) => d.isDirectory() && d.name.toLowerCase().startsWith(prefix.toLowerCase()))
      .map((d) => path.join(parent, d.name))
      .sort()
      .reverse();
  } catch {
    return [];
  }
}

function findFileUnder(root: string, fileName: string, maxDepth = 4): string {
  if (!root || !fs.existsSync(root)) return '';
  const targetLower = fileName.toLowerCase();
  const skipDirs = new Set([
    'node_modules',
    '.git',
    'doc',
    'docs',
    'examples',
    'source',
    'tirex4',
    'eclipse',
    'theia',
    'install_info',
    'install_logs',
    'uninstallers',
  ]);
  const matches: string[] = [];

  const walk = (dir: string, depth: number) => {
    if (depth > maxDepth) return;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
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
  return matches.sort().reverse()[0] || '';
}

export function detectToolchain(): DetectedToolchain {
  const platform = os.platform();
  const isWin = platform === 'win32';
  const exe = isWin ? '.exe' : '';
  const home = os.homedir();

  const tiRoots = isWin
    ? ['C:\\ti', path.join(home, 'ti')]
    : [path.join(home, 'ti'), '/opt/ti', '/Applications/ti'];

  const ccsCandidates: string[] = [];
  const sdkCandidates: string[] = [];
  const syscfgCandidates: string[] = [];
  const openocdSubdirs: string[] = [];

  for (const root of tiRoots) {
    for (const d of listMatchingSubdirs(root, 'ccs21')) ccsCandidates.push(d);
    for (const d of listMatchingSubdirs(root, 'ccs')) {
      if (!ccsCandidates.includes(d)) ccsCandidates.push(d);
    }
    for (const d of listMatchingSubdirs(root, 'mspm0_sdk')) sdkCandidates.push(d);
    for (const d of listMatchingSubdirs(root, 'sysconfig')) {
      syscfgCandidates.push(path.join(d, isWin ? 'sysconfig_cli.bat' : 'sysconfig_cli.sh'));
    }
    if (fs.existsSync(root)) {
      try {
        const dirs = fs
          .readdirSync(root, { withFileTypes: true })
          .filter((d) => d.isDirectory() && d.name.toLowerCase().includes('openocd'))
          .map((d) => path.join(root, d.name))
          .sort()
          .reverse();
        openocdSubdirs.push(...dirs);
      } catch {
        // ignore unreadable TI root
      }
    }
  }

  const ccsPath = firstExisting(ccsCandidates);

  // Strictly prefer CCS-bundled tiarmclang (supports any ti-cgt-armllvm* version including 5.x)
  const tiarmclangCandidates: string[] = [];
  for (const ccs of ccsCandidates) {
    const compilerParents = [
      path.join(ccs, 'ccs', 'tools', 'compiler'),
      path.join(ccs, 'tools', 'compiler'),
    ];
    for (const parent of compilerParents) {
      for (const d of listMatchingSubdirs(parent, 'ti-cgt-armllvm')) {
        tiarmclangCandidates.push(path.join(d, 'bin', `tiarmclang${exe}`));
      }
    }
  }
  const tiarmclangPath = firstExisting(tiarmclangCandidates);

  // Prefer CCS-bundled sysconfig_cli, then standalone SysConfig under TI roots
  const syscfgCliName = isWin ? 'sysconfig_cli.bat' : 'sysconfig_cli.sh';
  const ccsSyscfgCandidates: string[] = [];
  for (const ccs of ccsCandidates) {
    for (const utilsDir of [path.join(ccs, 'ccs', 'utils'), path.join(ccs, 'utils')]) {
      for (const sd of listMatchingSubdirs(utilsDir, 'sysconfig')) {
        ccsSyscfgCandidates.push(path.join(sd, syscfgCliName));
      }
    }
  }
  const sysconfigPath = firstExisting([...ccsSyscfgCandidates, ...syscfgCandidates]);

  const sdkPath = firstExisting(sdkCandidates);

  const jlinkCandidates: string[] = [];
  if (isWin) {
    for (const seggerRoot of ['C:\\Program Files\\SEGGER', 'C:\\Program Files (x86)\\SEGGER']) {
      for (const d of listMatchingSubdirs(seggerRoot, 'JLink')) {
        jlinkCandidates.push(path.join(d, 'JLink.exe'));
      }
    }
  } else {
    for (const d of listMatchingSubdirs('/opt/SEGGER', 'JLink')) {
      jlinkCandidates.push(path.join(d, 'JLinkExe'));
    }
    jlinkCandidates.push('/usr/bin/JLinkExe', '/usr/local/bin/JLinkExe');
  }
  const jlinkPath =
    findExecutableInPath(isWin ? ['JLink.exe'] : ['JLinkExe']) ||
    firstExisting(jlinkCandidates);

  // Strictly detect OpenOCD ONLY under TI directories (e.g. C:\ti) — ignore unrelated PATH installs such as oss-cad-suite
  const openocdExe = `openocd${exe}`;
  const openocdCandidates: string[] = [];
  for (const ccs of ccsCandidates) {
    for (const sub of [
      path.join(ccs, 'ccs', 'tools'),
      path.join(ccs, 'ccs', 'ccs_base'),
      path.join(ccs, 'ccs', 'utils'),
      path.join(ccs, 'tools'),
      path.join(ccs, 'ccs_base'),
    ]) {
      const hit = findFileUnder(sub, openocdExe, 4);
      if (hit) openocdCandidates.push(hit);
    }
  }
  for (const d of openocdSubdirs) {
    openocdCandidates.push(path.join(d, 'bin', openocdExe));
    openocdCandidates.push(path.join(d, openocdExe));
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
      path.join(ccs, 'ccs', 'ccs_base', 'DebugServer', 'bin', isWin ? 'DSLite.exe' : 'DSLite'),
      path.join(ccs, 'ccs_base', 'DebugServer', 'bin', isWin ? 'DSLite.exe' : 'DSLite'),
    ])
  );

  const bslCliPath =
    firstExisting(
      sdkCandidates.map((sdk) => path.join(sdk, 'tools', 'bsl', 'BSL_GUI_exe', 'MSPM0_BSL_GUI.exe'))
    ) || findExecutableInPath([`MSPM0_BSL_GUI${exe}`, 'mspm0-bsl', 'bsl-scripter']);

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
      bslCli: Boolean(bslCliPath),
    },
  };
}

/**
 * Resolves OpenOCD's scripts directory and verifies MSPM0 target configuration file
 * so OpenOCD works reliably even when installed outside standard OS paths.
 */
export function resolveOpenOcdScriptsDir(binary: string): {
  scriptsDir: string;
  targetCfg: string;
  targetCfgFound: boolean;
} {
  if (!binary) {
    return { scriptsDir: '', targetCfg: 'target/ti_mspm0.cfg', targetCfgFound: false };
  }
  const binDir = path.dirname(binary);
  const parent = path.dirname(binDir);
  const candidates = [
    path.join(parent, 'share', 'openocd', 'scripts'),
    path.join(parent, 'openocd', 'scripts'),
    path.join(parent, 'scripts'),
    path.join(binDir, 'scripts'),
    '/usr/share/openocd/scripts',
    '/usr/local/share/openocd/scripts',
  ];

  let scriptsDir = '';
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'interface'))) {
      scriptsDir = dir;
      break;
    }
  }
  if (!scriptsDir) {
    return { scriptsDir: '', targetCfg: 'target/ti_mspm0.cfg', targetCfgFound: false };
  }

  for (const cfg of ['target/ti_mspm0.cfg', 'target/ti_mspm0l.cfg']) {
    if (fs.existsSync(path.join(scriptsDir, cfg))) {
      return { scriptsDir, targetCfg: cfg, targetCfgFound: true };
    }
  }
  return { scriptsDir, targetCfg: 'target/ti_mspm0.cfg', targetCfgFound: false };
}

function resolveTiarmclangFromSettings(settings: SettingsRecord): string {
  const isWin = os.platform() === 'win32';
  const exe = isWin ? '.exe' : '';
  if (settings.ccsPath) {
    const directCompilerDir = path.join(settings.ccsPath, 'ccs', 'tools', 'compiler');
    const clangDirs = listMatchingSubdirs(directCompilerDir, 'ti-cgt-armllvm');
    for (const d of clangDirs) {
      const bin = path.join(d, 'bin', `tiarmclang${exe}`);
      if (fs.existsSync(bin)) return bin;
    }
    const direct = path.join(settings.ccsPath, 'bin', `tiarmclang${exe}`);
    if (fs.existsSync(direct)) return direct;
  }
  return detectToolchain().tiarmclangPath;
}

function resolveSysconfigFromSettings(settings: SettingsRecord): string {
  if (settings.sysconfigPath && fs.existsSync(settings.sysconfigPath)) {
    return settings.sysconfigPath;
  }
  return detectToolchain().sysconfigPath;
}

function quoteCmdArg(arg: string): string {
  const safe = String(arg).replace(/"/g, '""');
  return `"${safe}"`;
}

function detectFlashOutputError(probe: SettingsRecord['defaultProbe'], output: string): string | null {
  const patterns: RegExp[] =
    probe === 'jlink'
      ? [
          /error occurred:\s*.+/i,
          /could not connect to the target device/i,
          /cannot connect to target/i,
          /no emulators connected/i,
          /failed to open/i,
          /could not read cpuid/i,
          /downloading failed|verification failed|programming failed/i,
          /target voltage too low|vtarget\s*=\s*0\.0/i,
          /unknown device|unsupported device/i,
        ]
      : probe === 'openocd' || probe === 'cmsis_dap' || probe === 'stlink'
        ? [
            /\*\*\s*(?:Programming|Verify)\s+Failed\s*\*\*/i,
            /unable to open|no device found|can't find .*\.cfg|libusb_open\(\) failed/i,
            /\bError:\s*.+/i,
          ]
        : probe === 'xds110'
          ? [/\bError:\s*.+/i, /failed to connect|target is held in reset/i]
          : [/\berror\b/i];

  const lines = output.split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    if (patterns.some((re) => re.test(trimmed))) return trimmed;
  }
  return null;
}

async function runProcess(
  command: string,
  args: string[],
  cwd: string,
  projectId: string,
  emit: LogEmitter
): Promise<{ code: number; stdout: string; stderr: string }> {
  emit(makeLog('terminal', 'command', `$ ${command} ${args.join(' ')}`, projectId));
  const isWinBatch = os.platform() === 'win32' && /\.(bat|cmd)$/i.test(command);
  const spawnCmd = isWinBatch ? process.env.COMSPEC || 'cmd.exe' : command;
  const spawnArgs = isWinBatch
    ? ['/d', '/s', '/c', `"${[command, ...args].map(quoteCmdArg).join(' ')}"`]
    : args;

  return new Promise((resolve) => {
    let stdout = '';
    let stderr = '';
    let settled = false;
    const finish = (result: { code: number; stdout: string; stderr: string }) => {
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
        windowsVerbatimArguments: isWinBatch,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      emit(makeLog('terminal', 'error', message, projectId));
      finish({ code: -1, stdout: '', stderr: message });
      return;
    }

    child.stdout.on('data', (chunk: Buffer) => {
      const text = chunk.toString('utf8');
      stdout += text;
      for (const line of text.split(/\r?\n/)) {
        if (line.trim()) emit(makeLog('terminal', 'stdout', line, projectId));
      }
    });

    child.stderr.on('data', (chunk: Buffer) => {
      const text = chunk.toString('utf8');
      stderr += text;
      for (const line of text.split(/\r?\n/)) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        const isWarn = /\bwarning\s*:/i.test(trimmed) && !/\berror\s*:/i.test(trimmed);
        emit(makeLog('terminal', isWarn ? 'warning' : 'stderr', line, projectId));
      }
    });

    child.on('error', (err) => {
      stderr += err.message;
      emit(makeLog('terminal', 'error', `Process launch error: ${err.message}`, projectId));
      finish({ code: -1, stdout, stderr });
    });

    child.on('close', (code) => {
      finish({ code: code ?? -1, stdout, stderr });
    });
  });
}

function parseCompilerProblems(output: string): ProblemEntry[] {
  const problems: ProblemEntry[] = [];
  const lines = output.split(/\r?\n/);
  lines.forEach((line, idx) => {
    const m = /^(.+?):(\d+):(\d+):\s+(error|warning|fatal error):\s+(.+)$/i.exec(line.trim());
    if (m) {
      problems.push({
        id: `cmp-${idx}`,
        severity: m[4].toLowerCase().includes('warning') ? 'warning' : 'error',
        source: 'compiler',
        file: path.basename(m[1]),
        line: Number(m[2]),
        column: Number(m[3]),
        message: m[5],
      });
    } else if (/^error:/i.test(line.trim()) || /conflict/i.test(line.trim())) {
      problems.push({
        id: `gen-${idx}`,
        severity: 'error',
        source: 'sysconfig',
        message: line.trim(),
      });
    }
  });
  return problems;
}

function parseMemoryMap(mapPath: string): { flash: number | null; sram: number | null } {
  if (!fs.existsSync(mapPath)) return { flash: null, sram: null };
  try {
    const text = fs.readFileSync(mapPath, 'utf8');
    const flashMatch = /FLASH\s+[0-9a-fA-F]+\s+[0-9a-fA-F]+\s+([0-9a-fA-F]+)/.exec(text);
    const sramMatch = /SRAM\s+[0-9a-fA-F]+\s+[0-9a-fA-F]+\s+([0-9a-fA-F]+)/.exec(text);
    return {
      flash: flashMatch ? parseInt(flashMatch[1], 16) : null,
      sram: sramMatch ? parseInt(sramMatch[1], 16) : null,
    };
  } catch {
    return { flash: null, sram: null };
  }
}

export async function runSysConfigValidation(
  settings: SettingsRecord,
  projectId: string,
  projectDir: string,
  emit: LogEmitter
): Promise<ValidatePinsResponse> {
  const syscfgPath = path.join(projectDir, 'project.syscfg');
  const cli = resolveSysconfigFromSettings(settings);
  if (!cli) {
    const msg =
      'TI SysConfig CLI (sysconfig_cli) was not detected on this host machine. Configure the SysConfig path in Settings to run real hardware constraint solving.';
    emit(makeLog('output', 'stderr', msg, projectId));
    return {
      success: false,
      invokedCli: false,
      conflicts: [],
      warnings: [
        {
          id: 'syscfg-missing',
          severity: 'warning',
          source: 'sysconfig',
          message: msg,
          file: 'project.syscfg',
        },
      ],
      rawOutput: msg,
      missingTool: 'sysconfig_cli',
    };
  }

  // TI SysConfig expects the base device ID (MSPM0G3507), not the full orderable package suffix (SRHB)
  const syscfgDevice = MCU_INFO.partNumber.replace(/SRHB$/i, '');
  const args = ['-d', syscfgDevice, '--compiler', 'ticlang', '-o', path.join(projectDir, 'build'), syscfgPath];
  if (settings.sdkPath && fs.existsSync(settings.sdkPath)) {
    const productJson = path.join(settings.sdkPath, '.metadata', 'product.json');
    if (fs.existsSync(productJson)) {
      args.unshift('-s', productJson);
    }
  }

  const res = await runProcess(cli, args, projectDir, projectId, emit);
  const combined = `${res.stdout}\n${res.stderr}`.trim();
  const parsed = parseCompilerProblems(combined);
  const conflicts = parsed.filter((p) => p.severity === 'error');
  const warnings = parsed.filter((p) => p.severity === 'warning');
  if (res.code !== 0 && conflicts.length === 0) {
    conflicts.push({
      id: 'syscfg-exec-failed',
      severity: 'error',
      source: 'sysconfig',
      file: 'project.syscfg',
      message: combined || `SysConfig CLI exited with code ${res.code}.`,
    });
  }

  return {
    success: res.code === 0 && conflicts.length === 0,
    invokedCli: true,
    conflicts,
    warnings,
    rawOutput: combined,
  };
}

function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms} ms`;
  return `${(ms / 1000).toFixed(2)} s`;
}

export async function runCcsBuild(
  settings: SettingsRecord,
  projectId: string,
  projectDir: string,
  emit: LogEmitter
): Promise<BuildResponse> {
  const buildStart = Date.now();
  const step1Start = Date.now();
  emit(makeLog('output', 'info', `[1/4] Checking CCS 21.0.0 toolchain & MSPM0 SDK for ${MCU_INFO.partNumber}...`, projectId));

  const clang = resolveTiarmclangFromSettings(settings);
  const buildDir = path.join(projectDir, 'build');
  fs.mkdirSync(buildDir, { recursive: true });

  if (!clang) {
    const msg =
      'Code Composer Studio 21.0.0 compiler (tiarmclang) was not found on this host machine. Set your local CCS 21.0.0 and MSPM0 SDK paths in Settings.';
    emit(makeLog('output', 'error', `[1/4] Toolchain check failed (${formatDuration(Date.now() - step1Start)}): ${msg}`, projectId));
    return {
      success: false,
      metrics: {
        status: 'TOOLCHAIN_MISSING',
        flashUsedBytes: null,
        flashTotalBytes: MCU_INFO.flashBytes,
        sramUsedBytes: null,
        sramTotalBytes: MCU_INFO.sramBytes,
        errors: 1,
        warnings: 0,
        lastBuildAt: new Date().toISOString(),
        elfPath: null,
        hexPath: null,
      },
      problems: [
        {
          id: 'missing-tiarmclang',
          severity: 'error',
          source: 'compiler',
          message: msg,
        },
      ],
      rawOutput: msg,
      missingTool: 'tiarmclang',
    };
  }

  const syscfgCli = resolveSysconfigFromSettings(settings);
  const elfPath = path.join(buildDir, 'firmware.out');
  const hexPath = path.join(buildDir, 'firmware.hex');
  const mapPath = path.join(buildDir, 'firmware.map');
  const args = [
    '-mcpu=cortex-m0plus',
    '-march=thumbv6m',
    '-mfloat-abi=soft',
    '-mthumb',
    '-D__MSPM0G3507__',
    '-O2',
    '-Wall',
    '-I',
    projectDir,
  ];
  const extraSources: string[] = [];
  const extraLibs: string[] = [];
  let startupCandidate = '';
  let driverlibCandidate = '';
  let linkerCandidate = '';
  if (settings.sdkPath && fs.existsSync(settings.sdkPath)) {
    const sdkSrc = path.join(settings.sdkPath, 'source');
    const cmsisInc = path.join(sdkSrc, 'third_party', 'CMSIS', 'Core', 'Include');
    if (fs.existsSync(sdkSrc)) args.push('-I', sdkSrc);
    if (fs.existsSync(cmsisInc)) args.push('-I', cmsisInc);

    startupCandidate = firstExisting([
      path.join(sdkSrc, 'ti', 'devices', 'msp', 'm0p', 'startup_system_files', 'ticlang', 'startup_mspm0g3507_ticlang.c'),
      path.join(sdkSrc, 'ti', 'devices', 'msp', 'm0p', 'startup_system_files', 'ticlang', 'startup_mspm0g350x_ticlang.c'),
    ]);
    if (startupCandidate) extraSources.push(startupCandidate);

    driverlibCandidate = firstExisting([
      path.join(sdkSrc, 'ti', 'driverlib', 'lib', 'ticlang', 'm0p', 'mspm0g1x0x_g3x0x', 'driverlib.a'),
      path.join(sdkSrc, 'ti', 'driverlib', 'lib', 'ticlang', 'm0p', 'mspm0g350x', 'driverlib.a'),
    ]);
    if (driverlibCandidate) extraLibs.push(driverlibCandidate);

    linkerCandidate = firstExisting([
      path.join(sdkSrc, 'ti', 'devices', 'msp', 'm0p', 'linker_files', 'ticlang', 'mspm0g3507.cmd'),
    ]);
    if (linkerCandidate) extraLibs.push(linkerCandidate);
  }
  args.push(
    path.join(projectDir, 'main.c'),
    path.join(projectDir, 'ti_msp_dl_config.c'),
    ...extraSources,
    ...extraLibs,
    `-Wl,-m${mapPath}`,
    '-o',
    elfPath
  );

  emit(makeLog('output', 'stdout', `  compiler : ${clang}`, projectId));
  emit(makeLog('output', 'stdout', `  startup  : ${startupCandidate ? path.basename(startupCandidate) : 'none'}`, projectId));
  emit(makeLog('output', 'stdout', `  driverlib: ${driverlibCandidate ? path.basename(driverlibCandidate) : 'none'}`, projectId));
  emit(makeLog('output', 'stdout', `  linker   : ${linkerCandidate ? path.basename(linkerCandidate) : 'none'}`, projectId));
  emit(makeLog('output', 'stdout', `  sysconfig: ${syscfgCli || 'not configured'}`, projectId));
  emit(makeLog('output', 'success', `[1/4] Toolchain & SDK ready (${formatDuration(Date.now() - step1Start)}).`, projectId));

  // Step 2: Run SysConfig validation if available
  const step2Start = Date.now();
  const syscfgProblems: ProblemEntry[] = [];
  if (syscfgCli) {
    emit(makeLog('output', 'info', '[2/4] Running TI SysConfig pin & peripheral validation...', projectId));
    const syscfgRes = await runSysConfigValidation(settings, projectId, projectDir, emit);
    syscfgProblems.push(...syscfgRes.conflicts, ...syscfgRes.warnings);
    const syscfgStream: LogMessage['stream'] = !syscfgRes.success
      ? 'error'
      : syscfgRes.warnings.length > 0
        ? 'warning'
        : 'success';
    emit(
      makeLog(
        'output',
        syscfgStream,
        `[2/4] SysConfig validation finished (${formatDuration(Date.now() - step2Start)}) — ${syscfgRes.conflicts.length} errors, ${syscfgRes.warnings.length} warnings.`,
        projectId
      )
    );
  } else {
    emit(makeLog('output', 'warning', '[2/4] Skipped SysConfig validation (sysconfig_cli not configured).', projectId));
  }

  // Step 3: Compile & link with real tiarmclang
  const step3Start = Date.now();
  emit(makeLog('output', 'info', `[3/4] Compiling & linking firmware for ${MCU_INFO.partNumber} (tiarmclang)...`, projectId));
  const res = await runProcess(clang, args, projectDir, projectId, emit);
  const combined = `${res.stdout}\n${res.stderr}`.trim();
  const compileProblems = parseCompilerProblems(combined);
  const compileErrors = compileProblems.filter((p) => p.severity === 'error').length || (res.code === 0 ? 0 : 1);
  const compileWarnings = compileProblems.filter((p) => p.severity === 'warning').length;
  const compileSuccess = res.code === 0;
  emit(
    makeLog(
      'output',
      compileSuccess ? (compileWarnings > 0 ? 'warning' : 'success') : 'error',
      `[3/4] Compile & link ${compileSuccess ? 'finished' : 'failed'} (${formatDuration(Date.now() - step3Start)}, exit=${res.code}) — ${compileErrors} errors, ${compileWarnings} warnings.`,
      projectId
    )
  );

  const syscfgErrors = syscfgProblems.filter((p) => p.severity === 'error').length;
  const syscfgWarnings = syscfgProblems.filter((p) => p.severity === 'warning').length;
  const problems = [...syscfgProblems, ...compileProblems];
  const errors = syscfgErrors + compileErrors;
  const warnings = syscfgWarnings + compileWarnings;
  const success = compileSuccess;

  // Step 4: Generate Intel HEX & parse memory map
  const step4Start = Date.now();
  let producedHex: string | null = null;
  const mem = parseMemoryMap(mapPath);
  if (success) {
    const objcopy = path.join(path.dirname(clang), os.platform() === 'win32' ? 'tiarmobjcopy.exe' : 'tiarmobjcopy');
    if (fs.existsSync(objcopy)) {
      emit(makeLog('output', 'info', '[4/4] Generating Intel HEX image (tiarmobjcopy)...', projectId));
      const hexRes = await runProcess(objcopy, ['-O', 'ihex', elfPath, hexPath], projectDir, projectId, emit);
      if (hexRes.code === 0 && fs.existsSync(hexPath)) {
        producedHex = hexPath;
        const hexSize = fs.statSync(hexPath).size;
        emit(
          makeLog(
            'output',
            'success',
            `[4/4] HEX generated: ${path.basename(hexPath)} (${hexSize.toLocaleString()} bytes, ${formatDuration(Date.now() - step4Start)}).`,
            projectId
          )
        );
      } else {
        emit(
          makeLog(
            'output',
            'error',
            `[4/4] HEX generation failed (exit=${hexRes.code}, ${formatDuration(Date.now() - step4Start)}).`,
            projectId
          )
        );
      }
    } else {
      emit(makeLog('output', 'warning', '[4/4] Skipped HEX generation (tiarmobjcopy not found).', projectId));
    }

    if (mem.flash !== null || mem.sram !== null) {
      const flashStr = mem.flash !== null ? `${mem.flash.toLocaleString()} / ${MCU_INFO.flashBytes.toLocaleString()} B` : '—';
      const sramStr = mem.sram !== null ? `${mem.sram.toLocaleString()} / ${MCU_INFO.sramBytes.toLocaleString()} B` : '—';
      emit(makeLog('output', 'info', `  memory   : Flash ${flashStr} | SRAM ${sramStr}`, projectId));
    }
  } else {
    emit(makeLog('output', 'warning', '[4/4] Skipped HEX generation due to compile/link failure.', projectId));
  }

  const totalDur = formatDuration(Date.now() - buildStart);
  const summaryStream: LogMessage['stream'] = !compileSuccess
    ? 'error'
    : errors > 0 || warnings > 0
      ? 'warning'
      : 'success';
  const summaryMsg = !compileSuccess
    ? `Build failed with exit code ${res.code} (${errors} errors, ${warnings} warnings) in ${totalDur}`
    : syscfgErrors > 0
      ? `Build compiled with ${syscfgErrors} SysConfig error(s) (${errors} errors, ${warnings} warnings) in ${totalDur}`
      : `Build succeeded (${errors} errors, ${warnings} warnings) in ${totalDur}`;
  emit(makeLog('output', summaryStream, summaryMsg, projectId));

  return {
    success,
    metrics: {
      status: success ? 'SUCCESS' : 'FAILED',
      flashUsedBytes: mem.flash,
      flashTotalBytes: MCU_INFO.flashBytes,
      sramUsedBytes: mem.sram,
      sramTotalBytes: MCU_INFO.sramBytes,
      errors,
      warnings,
      lastBuildAt: new Date().toISOString(),
      elfPath: success ? elfPath : null,
      hexPath: producedHex,
    },
    problems,
    rawOutput: combined,
  };
}

export async function runProbeFlash(
  settings: SettingsRecord,
  projectId: string,
  projectDir: string,
  emit: LogEmitter
): Promise<FlashResponse> {
  const flashStart = Date.now();
  const probe = settings.defaultProbe;
  const detected = detectToolchain();
  const firmwarePath = path.join(projectDir, 'build', 'firmware.out');

  emit(makeLog('output', 'info', `[1/2] Preparing probe (${probe}) & checking firmware binary...`, projectId));

  let binary = '';
  let args: string[] = [];

  if (probe === 'jlink') {
    binary = settings.jlinkPath || detected.jlinkPath;
    if (!binary) {
      const msg = 'SEGGER JLinkExe not found. Configure J-Link path in Settings or install SEGGER J-Link Software.';
      emit(makeLog('output', 'error', `[1/2] Failed: ${msg}`, projectId));
      return { success: false, probe, command: 'JLinkExe', rawOutput: msg, missingTool: 'JLinkExe' };
    }
    const swdKhz = Math.min(12000, Math.max(100, Math.round(Number(settings.swdClockKhz) || 4000)));
    const scriptPath = path.join(projectDir, 'build', 'flash.jlink');
    fs.writeFileSync(
      scriptPath,
      `ExitOnError 1\nconnect\nloadfile "${firmwarePath}"\nr\ng\nqc\n`,
      'utf8'
    );
    args = [
      '-Device',
      'MSPM0G3507',
      '-If',
      'SWD',
      '-Speed',
      String(swdKhz),
      '-ExitOnError',
      '1',
      '-CommandFile',
      scriptPath,
    ];
  } else if (probe === 'openocd' || probe === 'cmsis_dap' || probe === 'stlink') {
    binary = settings.openocdPath || detected.openocdPath;
    if (!binary) {
      const msg = 'OpenOCD executable not found. Configure OpenOCD path in Settings.';
      emit(makeLog('output', 'error', `[1/2] Failed: ${msg}`, projectId));
      return { success: false, probe, command: 'openocd', rawOutput: msg, missingTool: 'openocd' };
    }
    const ifaceCfg = probe === 'stlink' ? 'interface/stlink.cfg' : 'interface/cmsis-dap.cfg';
    const ocdScripts = resolveOpenOcdScriptsDir(binary);
    args = [
      ...(ocdScripts.scriptsDir ? ['-s', ocdScripts.scriptsDir] : []),
      '-f',
      ifaceCfg,
      '-f',
      ocdScripts.targetCfg,
      '-c',
      `adapter speed ${Math.min(12000, Math.max(100, Number(settings.swdClockKhz) || 4000))}`,
      '-c',
      `program "${firmwarePath}" verify reset exit`,
    ];
  } else if (probe === 'xds110') {
    binary = settings.dslitePath || detected.dslitePath;
    if (!binary) {
      const msg = 'TI DSLite (XDS110) executable not found. Configure CCS 21.0.0 path in Settings.';
      emit(makeLog('output', 'error', `[1/2] Failed: ${msg}`, projectId));
      return { success: false, probe, command: 'DSLite', rawOutput: msg, missingTool: 'DSLite' };
    }
    args = ['load', '-f', firmwarePath];
  } else {
    binary = settings.bslCliPath || detected.bslCliPath;
    if (!binary) {
      const msg = 'UART BSL CLI tool not found. Configure BSL CLI path in Settings.';
      emit(makeLog('output', 'error', `[1/2] Failed: ${msg}`, projectId));
      return { success: false, probe, command: 'uart_bsl', rawOutput: msg, missingTool: 'uart_bsl' };
    }
    args = ['--port', settings.uartPort || 'COM3', '--file', firmwarePath];
  }

  if (!fs.existsSync(firmwarePath)) {
    const msg = `No compiled firmware found at ${firmwarePath}. Run Build first with CCS 21.0.0.`;
    emit(makeLog('output', 'error', `[1/2] Failed: ${msg}`, projectId));
    return { success: false, probe, command: binary, rawOutput: msg };
  }

  const fwSize = fs.statSync(firmwarePath).size;
  emit(makeLog('output', 'stdout', `  probe    : ${binary}`, projectId));
  emit(makeLog('output', 'stdout', `  firmware : ${path.basename(firmwarePath)} (${fwSize.toLocaleString()} bytes)`, projectId));
  emit(makeLog('output', 'success', `[1/2] Probe & firmware ready (${formatDuration(Date.now() - flashStart)}).`, projectId));

  const step2Start = Date.now();
  const swdKhzDisplay = Math.min(12000, Math.max(100, Math.round(Number(settings.swdClockKhz) || 4000)));
  emit(makeLog('output', 'info', `[2/2] Flashing target ${MCU_INFO.partNumber} via ${probe} (${swdKhzDisplay} kHz)...`, projectId));
  let res = await runProcess(binary, args, projectDir, projectId, emit);
  let combined = `${res.stdout}\n${res.stderr}`.trim();
  let outputError = detectFlashOutputError(probe, combined);
  let flashOk = res.code === 0 && !outputError;
  let usedArgs = args;

  // On MSPM0G3507, SWD attach can intermittently fail to read CPUID/AHB ROM until reset type NORMAL (0) at low clock is used
  if (!flashOk && probe === 'jlink' && /could not connect|cannot connect|cpuid|ahb rom|could not find core/i.test(combined)) {
    const retrySpeed = Math.min(swdKhzDisplay, 100);
    const retryScriptPath = path.join(projectDir, 'build', 'flash_retry.jlink');
    fs.writeFileSync(
      retryScriptPath,
      `ExitOnError 1\nrsettype 0\nloadfile "${firmwarePath}"\nr\ng\nqc\n`,
      'utf8'
    );
    usedArgs = [
      '-Device',
      'MSPM0G3507',
      '-If',
      'SWD',
      '-Speed',
      String(retrySpeed),
      '-ExitOnError',
      '1',
      '-CommandFile',
      retryScriptPath,
    ];
    emit(
      makeLog(
        'output',
        'warning',
        `[2/2] SWD attach failed at ${swdKhzDisplay} kHz — retrying with rsettype 0 (NORMAL) at ${retrySpeed} kHz...`,
        projectId
      )
    );
    res = await runProcess(binary, usedArgs, projectDir, projectId, emit);
    combined = `${res.stdout}\n${res.stderr}`.trim();
    outputError = detectFlashOutputError(probe, combined);
    flashOk = res.code === 0 && !outputError;
  }

  const failDetail = outputError ? ` — ${outputError}` : '';
  emit(
    makeLog(
      'output',
      flashOk ? 'success' : 'error',
      flashOk
        ? `[2/2] Flash succeeded via ${probe} (${formatDuration(Date.now() - step2Start)}).`
        : `[2/2] Flash failed via ${probe} (exit=${res.code}, ${formatDuration(Date.now() - step2Start)})${failDetail}`,
      projectId
    )
  );
  if (!flashOk && probe === 'jlink' && /could not connect|cannot connect|cpuid|ahb rom|vtarget|sector is locked/i.test(combined)) {
    emit(
      makeLog(
        'output',
        'warning',
        'Hint: Check SWDIO/SWCLK/nRST/GND & 3.3V power, set SWD Clock to 100 kHz, or power-cycle / hold BSL (PA18) while resetting. Do NOT run bare `erase` in J-Link (0x41C00000 is protected NONMAIN); use `loadfile` directly or `erase 0x00000000 0x0001FFFF`.',
        projectId
      )
    );
  }
  return {
    success: flashOk,
    probe,
    command: `${binary} ${usedArgs.join(' ')}`,
    rawOutput: combined,
  };
}

export async function checkCSyntaxWithCompiler(
  settings: SettingsRecord,
  payload: {
    label: string;
    inputs: CustomCPortConfig[];
    outputs: CustomCPortConfig[];
    code: string;
    signatureOverride?: string;
    scopeStubs?: string[];
  }
): Promise<{ ok: boolean; compiler: string | null; diagnostics: CDiagnostic[] }> {
  const isWin = os.platform() === 'win32';
  const tiarmclang = resolveTiarmclangFromSettings(settings);
  const compiler =
    tiarmclang ||
    findExecutableInPath(isWin ? ['clang.exe', 'gcc.exe'] : ['clang', 'gcc']);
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
      scopeStubs: payload.scopeStubs,
    }
  );
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mlc-ccheck-'));
  const tmpFile = path.join(tmpDir, 'block.c');

  try {
    fs.writeFileSync(tmpFile, source, 'utf8');
    const args = ['-fsyntax-only', '-x', 'c', '-std=c99', '-Wall', '-Wextra'];
    if (compiler === tiarmclang) {
      args.unshift('-mcpu=cortex-m0plus', '-march=thumbv6m', '-mthumb');
    }
    args.push(tmpFile);

    const output = await new Promise<{ code: number; stderr: string }>((resolve) => {
      let stderr = '';
      let child;
      try {
        child = spawn(compiler, args, { shell: false, windowsHide: true });
      } catch (err) {
        resolve({ code: -1, stderr: err instanceof Error ? err.message : String(err) });
        return;
      }
      child.stderr.on('data', (chunk: Buffer) => {
        stderr += chunk.toString('utf8');
      });
      child.on('error', (err) => {
        resolve({ code: -1, stderr: err.message });
      });
      child.on('close', (code) => {
        resolve({ code: code ?? -1, stderr });
      });
    });

    const diagnostics: CDiagnostic[] = [];
    const diagRegex = /^.+?:(\d+):(?:(\d+):)?\s*(fatal error|error|warning|note):\s*(.+)$/;
    for (const rawLine of output.stderr.split(/\r?\n/)) {
      const m = rawLine.trim().match(diagRegex);
      if (!m) continue;
      const absLine = Number(m[1]);
      const col = m[2] ? Number(m[2]) : undefined;
      const sevRaw = m[3];
      const msg = m[4].trim();
      const bodyLinesCount = Math.max(1, payload.code.replace(/\r\n/g, '\n').split('\n').length);
      const relLine = Math.max(1, Math.min(bodyLinesCount, absLine - bodyStartLine + 1));
      diagnostics.push({
        line: relLine,
        column: col ? Math.max(1, col - 4) : undefined,
        severity: sevRaw.includes('error') ? 'error' : sevRaw === 'warning' ? 'warning' : 'info',
        message: msg,
        source: 'compiler',
      });
    }

    return {
      ok: output.code === 0 && !diagnostics.some((d) => d.severity === 'error'),
      compiler: path.basename(compiler),
      diagnostics,
    };
  } finally {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // ignore temp cleanup errors
    }
  }
}
