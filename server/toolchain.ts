import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type {
  BuildMetrics,
  BuildResponse,
  DetectedToolchain,
  FlashResponse,
  LogMessage,
  ProblemEntry,
  SettingsRecord,
  ValidatePinsResponse,
} from '../shared/types.ts';
import { MCU_INFO } from '../shared/catalog.ts';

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

  for (const root of tiRoots) {
    for (const d of listMatchingSubdirs(root, 'ccs21')) ccsCandidates.push(d);
    for (const d of listMatchingSubdirs(root, 'ccs')) ccsCandidates.push(d);
    for (const d of listMatchingSubdirs(root, 'mspm0_sdk')) sdkCandidates.push(d);
    for (const d of listMatchingSubdirs(root, 'sysconfig')) {
      syscfgCandidates.push(path.join(d, isWin ? 'sysconfig_cli.bat' : 'sysconfig_cli.sh'));
    }
  }

  const ccsPath = firstExisting(ccsCandidates);
  const tiarmclangPath =
    findExecutableInPath([`tiarmclang${exe}`]) ||
    firstExisting(
      ccsCandidates.flatMap((ccs) => [
        path.join(ccs, 'ccs', 'tools', 'compiler', 'ti-cgt-armllvm_4.0.1.LTS', 'bin', `tiarmclang${exe}`),
        path.join(ccs, 'ccs', 'tools', 'compiler', 'ti-cgt-armllvm_4.0.0.LTS', 'bin', `tiarmclang${exe}`),
        path.join(ccs, 'ccs', 'tools', 'compiler', 'ti-cgt-armllvm_3.2.2.LTS', 'bin', `tiarmclang${exe}`),
      ])
    );

  const sysconfigPath =
    findExecutableInPath([isWin ? 'sysconfig_cli.bat' : 'sysconfig_cli.sh', 'sysconfig_cli']) ||
    firstExisting([
      ...syscfgCandidates,
      ...ccsCandidates.map((ccs) =>
        path.join(ccs, 'ccs', 'utils', 'sysconfig_1.22.0', isWin ? 'sysconfig_cli.bat' : 'sysconfig_cli.sh')
      ),
    ]);

  const sdkPath = firstExisting(sdkCandidates);

  const jlinkPath =
    findExecutableInPath(isWin ? ['JLink.exe'] : ['JLinkExe']) ||
    firstExisting(
      isWin
        ? ['C:\\Program Files\\SEGGER\\JLink\\JLink.exe', 'C:\\Program Files (x86)\\SEGGER\\JLink\\JLink.exe']
        : ['/usr/bin/JLinkExe', '/usr/local/bin/JLinkExe', '/opt/SEGGER/JLink/JLinkExe']
    );

  const openocdPath =
    findExecutableInPath([`openocd${exe}`]) ||
    firstExisting(
      isWin
        ? ['C:\\Program Files\\OpenOCD\\bin\\openocd.exe']
        : ['/usr/bin/openocd', '/usr/local/bin/openocd', '/opt/homebrew/bin/openocd']
    );

  const dslitePath =
    findExecutableInPath([`DSLite${exe}`]) ||
    firstExisting(
      ccsCandidates.map((ccs) =>
        path.join(ccs, 'ccs', 'ccs_base', 'DebugServer', 'bin', isWin ? 'DSLite.exe' : 'DSLite')
      )
    );

  const bslCliPath =
    findExecutableInPath([`MSPM0_BSL_GUI${exe}`, 'mspm0-bsl', 'bsl-scripter']) ||
    firstExisting(
      sdkCandidates.map((sdk) => path.join(sdk, 'tools', 'bsl', 'BSL_GUI_exe', 'MSPM0_BSL_GUI.exe'))
    );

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

async function runProcess(
  command: string,
  args: string[],
  cwd: string,
  projectId: string,
  emit: LogEmitter
): Promise<{ code: number; stdout: string; stderr: string }> {
  emit(makeLog('terminal', 'command', `$ ${command} ${args.join(' ')}`, projectId));
  return new Promise((resolve) => {
    let stdout = '';
    let stderr = '';
    let child;
    try {
      child = spawn(command, args, {
        cwd,
        shell: false,
        windowsHide: true,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      emit(makeLog('terminal', 'error', message, projectId));
      resolve({ code: -1, stdout: '', stderr: message });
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
        if (line.trim()) emit(makeLog('terminal', 'stderr', line, projectId));
      }
    });

    child.on('error', (err) => {
      stderr += err.message;
      emit(makeLog('terminal', 'error', `Process launch error: ${err.message}`, projectId));
      resolve({ code: -1, stdout, stderr });
    });

    child.on('close', (code) => {
      resolve({ code: code ?? -1, stdout, stderr });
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

  const args = ['-d', MCU_INFO.partNumber, '-o', path.join(projectDir, 'build'), syscfgPath];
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

  return {
    success: res.code === 0 && conflicts.length === 0,
    invokedCli: true,
    conflicts,
    warnings,
    rawOutput: combined,
  };
}

export async function runCcsBuild(
  settings: SettingsRecord,
  projectId: string,
  projectDir: string,
  emit: LogEmitter
): Promise<BuildResponse> {
  const clang = resolveTiarmclangFromSettings(settings);
  const buildDir = path.join(projectDir, 'build');
  fs.mkdirSync(buildDir, { recursive: true });

  if (!clang) {
    const msg =
      'Code Composer Studio 21.0.0 compiler (tiarmclang) was not found on this host machine. Set your local CCS 21.0.0 and MSPM0 SDK paths in Settings.';
    emit(makeLog('terminal', 'error', msg, projectId));
    emit(makeLog('output', 'stderr', msg, projectId));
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

  // Step 1: Run SysConfig if available
  const syscfgCli = resolveSysconfigFromSettings(settings);
  if (syscfgCli) {
    await runSysConfigValidation(settings, projectId, projectDir, emit);
  }

  // Step 2: Invoke real tiarmclang compiler & linker with MSPM0 SDK artifacts when present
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
  if (settings.sdkPath && fs.existsSync(settings.sdkPath)) {
    const sdkSrc = path.join(settings.sdkPath, 'source');
    const cmsisInc = path.join(sdkSrc, 'third_party', 'CMSIS', 'Core', 'Include');
    if (fs.existsSync(sdkSrc)) args.push('-I', sdkSrc);
    if (fs.existsSync(cmsisInc)) args.push('-I', cmsisInc);

    const startupCandidate = firstExisting([
      path.join(sdkSrc, 'ti', 'devices', 'msp', 'm0p', 'startup_system_files', 'ticlang', 'startup_mspm0g3507_ticlang.c'),
      path.join(sdkSrc, 'ti', 'devices', 'msp', 'm0p', 'startup_system_files', 'ticlang', 'startup_mspm0g350x_ticlang.c'),
    ]);
    if (startupCandidate) extraSources.push(startupCandidate);

    const driverlibCandidate = firstExisting([
      path.join(sdkSrc, 'ti', 'driverlib', 'lib', 'ticlang', 'm0p', 'mspm0g1x0x_g3x0x', 'driverlib.a'),
      path.join(sdkSrc, 'ti', 'driverlib', 'lib', 'ticlang', 'm0p', 'mspm0g350x', 'driverlib.a'),
    ]);
    if (driverlibCandidate) extraLibs.push(driverlibCandidate);

    const linkerCandidate = firstExisting([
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

  emit(makeLog('output', 'info', `Starting real CCS 21.0.0 build for ${MCU_INFO.partNumber}...`, projectId));
  const res = await runProcess(clang, args, projectDir, projectId, emit);
  const combined = `${res.stdout}\n${res.stderr}`.trim();
  const problems = parseCompilerProblems(combined);
  const mem = parseMemoryMap(mapPath);
  const errors = problems.filter((p) => p.severity === 'error').length || (res.code === 0 ? 0 : 1);
  const warnings = problems.filter((p) => p.severity === 'warning').length;

  let producedHex: string | null = null;
  const success = res.code === 0;
  if (success) {
    const objcopy = path.join(path.dirname(clang), os.platform() === 'win32' ? 'tiarmobjcopy.exe' : 'tiarmobjcopy');
    if (fs.existsSync(objcopy)) {
      const hexRes = await runProcess(objcopy, ['-O', 'ihex', elfPath, hexPath], projectDir, projectId, emit);
      if (hexRes.code === 0 && fs.existsSync(hexPath)) producedHex = hexPath;
    }
  }
  emit(
    makeLog(
      'output',
      success ? 'info' : 'stderr',
      success ? `Build succeeded (${errors} errors, ${warnings} warnings)` : `Build failed with exit code ${res.code}`,
      projectId
    )
  );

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
  const probe = settings.defaultProbe;
  const detected = detectToolchain();
  const firmwarePath = path.join(projectDir, 'build', 'firmware.out');

  let binary = '';
  let args: string[] = [];

  if (probe === 'jlink') {
    binary = settings.jlinkPath || detected.jlinkPath;
    if (!binary) {
      const msg = 'SEGGER JLinkExe not found. Configure J-Link path in Settings or install SEGGER J-Link Software.';
      emit(makeLog('terminal', 'error', msg, projectId));
      return { success: false, probe, command: 'JLinkExe', rawOutput: msg, missingTool: 'JLinkExe' };
    }
    const scriptPath = path.join(projectDir, 'build', 'flash.jlink');
    fs.writeFileSync(
      scriptPath,
      `device MSPM0G3507\nsi SWD\nspeed ${settings.swdClockKhz}\nloadfile "${firmwarePath}"\nr\ng\nqc\n`,
      'utf8'
    );
    args = ['-CommandFile', scriptPath];
  } else if (probe === 'openocd' || probe === 'cmsis_dap' || probe === 'stlink') {
    binary = settings.openocdPath || detected.openocdPath;
    if (!binary) {
      const msg = 'OpenOCD executable not found. Configure OpenOCD path in Settings.';
      emit(makeLog('terminal', 'error', msg, projectId));
      return { success: false, probe, command: 'openocd', rawOutput: msg, missingTool: 'openocd' };
    }
    const ifaceCfg = probe === 'stlink' ? 'interface/stlink.cfg' : 'interface/cmsis-dap.cfg';
    args = [
      '-f',
      ifaceCfg,
      '-f',
      'target/ti_mspm0.cfg',
      '-c',
      `adapter speed ${settings.swdClockKhz}`,
      '-c',
      `program "${firmwarePath}" verify reset exit`,
    ];
  } else if (probe === 'xds110') {
    binary = settings.dslitePath || detected.dslitePath;
    if (!binary) {
      const msg = 'TI DSLite (XDS110) executable not found. Configure CCS 21.0.0 path in Settings.';
      emit(makeLog('terminal', 'error', msg, projectId));
      return { success: false, probe, command: 'DSLite', rawOutput: msg, missingTool: 'DSLite' };
    }
    args = ['load', '-f', firmwarePath];
  } else {
    binary = settings.bslCliPath || detected.bslCliPath;
    if (!binary) {
      const msg = 'UART BSL CLI tool not found. Configure BSL CLI path in Settings.';
      emit(makeLog('terminal', 'error', msg, projectId));
      return { success: false, probe, command: 'uart_bsl', rawOutput: msg, missingTool: 'uart_bsl' };
    }
    args = ['--port', settings.uartPort || 'COM3', '--file', firmwarePath];
  }

  if (!fs.existsSync(firmwarePath)) {
    const msg = `No compiled firmware found at ${firmwarePath}. Run Build first with CCS 21.0.0.`;
    emit(makeLog('terminal', 'error', msg, projectId));
    return { success: false, probe, command: binary, rawOutput: msg };
  }

  const res = await runProcess(binary, args, projectDir, projectId, emit);
  return {
    success: res.code === 0,
    probe,
    command: `${binary} ${args.join(' ')}`,
    rawOutput: `${res.stdout}\n${res.stderr}`.trim(),
  };
}
