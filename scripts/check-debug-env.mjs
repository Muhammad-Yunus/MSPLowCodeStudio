/**
 * Audits host toolchain & SWD/JTAG debug readiness for MSPM0G3507SRHB.
 * Run with: npm run check:debug
 */
import { detectToolchain, resolveOpenOcdScriptsDir } from '../server/toolchain.ts';
import { findNmBinary } from '../server/debugger.ts';

const detected = detectToolchain();
const ocdScripts = resolveOpenOcdScriptsDir(detected.openocdPath);
const nmBin = findNmBinary({
  id: 1,
  ccsPath: detected.ccsPath,
  sysconfigPath: detected.sysconfigPath,
  sdkPath: detected.sdkPath,
  jlinkPath: detected.jlinkPath,
  openocdPath: detected.openocdPath,
  dslitePath: detected.dslitePath,
  bslCliPath: detected.bslCliPath,
  defaultProbe: detected.jlinkPath ? 'jlink' : 'openocd',
  swdClockKhz: 4000,
  uartPort: '',
  uartBaud: 115200,
  projectsRoot: '',
});

const rows = [
  ['Platform', detected.platform],
  ['CCS 21.0.0', detected.ccsPath || 'MISSING'],
  ['tiarmclang', detected.tiarmclangPath || 'MISSING'],
  ['sysconfig_cli', detected.sysconfigPath || 'MISSING'],
  ['MSPM0 SDK', detected.sdkPath || 'MISSING'],
  ['SEGGER JLinkExe', detected.jlinkPath || 'MISSING'],
  ['OpenOCD (TI)', detected.openocdPath || 'MISSING'],
  ['OpenOCD scripts/', ocdScripts.scriptsDir || 'MISSING'],
  ['OpenOCD target cfg', ocdScripts.targetCfgFound ? ocdScripts.targetCfg : `MISSING (${ocdScripts.targetCfg})`],
  ['DSLite (XDS110)', detected.dslitePath || 'MISSING'],
  ['Symbol reader (nm)', nmBin || 'MISSING'],
  ['UART BSL CLI', detected.bslCliPath || 'MISSING'],
];

console.log('\n=== MSPM0G3507 JTAG/SWD & Toolchain Readiness ===');
for (const [label, val] of rows) {
  console.log(`${label.padEnd(20)}: ${val}`);
}

const canDebugLive = Boolean(
  detected.jlinkPath || (detected.openocdPath && ocdScripts.scriptsDir && ocdScripts.targetCfgFound)
);
console.log(`\nLive SWD/JTAG debug : ${canDebugLive ? 'READY' : 'NOT READY (install J-Link or TI OpenOCD with target/ti_mspm0.cfg)'}`);
console.log('');
