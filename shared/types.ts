export type SignalDomain = 'analog' | 'digital' | 'clock' | 'power' | 'isr' | 'comm';

export type PortDirection = 'in' | 'out';

export type ProbeType = 'jlink' | 'openocd' | 'cmsis_dap' | 'stlink' | 'xds110' | 'uart_bsl';

export type ViewMode = 'node' | 'split' | 'code';

export type SchematicTool = 'select' | 'wire' | 'probe';

export type InspectorTab = 'properties' | 'debug' | 'board';

export type BottomTab = 'output' | 'terminal' | 'problems' | 'telemetry' | 'debug';

export type ComponentCategoryId =
  | 'pins'
  | 'analog'
  | 'clock_timers'
  | 'digital_logic'
  | 'filter_dsp'
  | 'communication'
  | 'code_control';

export interface PortDef {
  id: string;
  label: string;
  direction: PortDirection;
  domain: SignalDomain;
  yOffset: number; // relative Y from node top
  side: 'left' | 'right' | 'top' | 'bottom';
  xOffset?: number;
}

export type BlockTheme = 'yellow' | 'blue' | 'green' | 'purple' | 'minimal_pin' | 'minimal_vref' | 'minimal_gnd' | 'minimal_isr';

export interface ParamFieldDef {
  key: string;
  label: string;
  type: 'text' | 'number' | 'select' | 'code' | 'pin' | 'boolean';
  options?: { value: string; label: string }[];
  unit?: string;
  min?: number;
  max?: number;
}

export interface ComponentDef {
  type: string;
  name: string;
  shortName: string;
  category: ComponentCategoryId;
  description: string;
  width: number;
  height: number;
  theme: BlockTheme;
  symbol:
    | 'adc'
    | 'opa'
    | 'dac'
    | 'comp'
    | 'vref'
    | 'gnd'
    | 'clock'
    | 'timer'
    | 'pwm'
    | 'systick'
    | 'dma'
    | 'rtc'
    | 'pin_in'
    | 'pin_out'
    | 'pin_analog'
    | 'pin_pwm'
    | 'pin_comm'
    | 'and'
    | 'or'
    | 'not'
    | 'compare'
    | 'ctrl_reg'
    | 'stat_reg'
    | 'filter'
    | 'mathacl'
    | 'pid'
    | 'uart'
    | 'i2c'
    | 'spi'
    | 'mcan'
    | 'isr'
    | 'rtos_task'
    | 'delay'
    | 'custom_c'
    | 'exec_region'
    | 'call_region';
  ports: PortDef[];
  defaultParams: Record<string, string | number | boolean>;
  paramSchema: ParamFieldDef[];
  peripheralPrefix?: string;
}

export interface SchematicNode {
  id: string;
  type: string;
  label: string;
  subtitle?: string;
  x: number;
  y: number;
  params: Record<string, string | number | boolean>;
  pin?: string;
  peripheral?: string;
  signal?: string;
  direction?: 'INPUT' | 'OUTPUT' | 'BIDIR';
}

export interface SchematicEdge {
  id: string;
  sourceNodeId: string;
  sourcePortId: string;
  targetNodeId: string;
  targetPortId: string;
  domain: SignalDomain;
  label?: string;
  waypoints?: { x: number; y: number }[];
}

export interface SchematicViewport {
  x: number;
  y: number;
  zoom: number;
}

export interface SchematicGraph {
  nodes: SchematicNode[];
  edges: SchematicEdge[];
  viewport: SchematicViewport;
}

export interface PinAssignmentRecord {
  id?: number;
  projectId: string;
  pinName: string;
  peripheral: string;
  signal: string;
  direction: string;
  label: string;
  isLocked: boolean;
}

export interface SettingsRecord {
  id: number;
  ccsPath: string;
  sdkPath: string;
  sysconfigPath: string;
  workspaceDir: string;
  defaultProbe: ProbeType;
  swdClockKhz: number;
  jlinkPath: string;
  openocdPath: string;
  dslitePath: string;
  bslCliPath: string;
  uartPort: string;
  uartBaud: number;
  updatedAt: string;
}

export interface ProjectSummary {
  id: string;
  name: string;
  slug: string;
  targetMcu: string;
  workspacePath: string;
  lastOpenedAt: string;
  createdAt: string;
}

export interface GeneratedFiles {
  configC: string;
  configH: string;
  mainC: string;
  syscfg: string;
}

export interface ProjectDetail extends ProjectSummary {
  schematic: SchematicGraph;
  pinAssignments: PinAssignmentRecord[];
  generatedFiles: GeneratedFiles;
  updatedAt: string;
}

export interface ProblemEntry {
  id: string;
  severity: 'error' | 'warning' | 'info';
  source: 'drc' | 'sysconfig' | 'compiler' | 'linker' | 'probe' | 'pin_planner';
  message: string;
  code?: string;
  file?: string;
  line?: number;
  column?: number;
  pin?: string;
  nodeId?: string;
  edgeId?: string;
}

export interface BuildMetrics {
  status: 'IDLE' | 'BUILDING' | 'SUCCESS' | 'FAILED' | 'TOOLCHAIN_MISSING';
  flashUsedBytes: number | null;
  flashTotalBytes: number;
  sramUsedBytes: number | null;
  sramTotalBytes: number;
  errors: number;
  warnings: number;
  lastBuildAt: string | null;
  elfPath: string | null;
  hexPath: string | null;
}

export interface LogMessage {
  id: string;
  timestamp: string;
  channel: 'output' | 'terminal' | 'telemetry';
  stream: 'stdout' | 'stderr' | 'info' | 'command' | 'success' | 'warning' | 'error';
  text: string;
  projectId?: string;
}

export type CustomCType =
  | 'uint32_t'
  | 'int32_t'
  | 'uint16_t'
  | 'int16_t'
  | 'uint8_t'
  | 'int8_t'
  | 'float'
  | 'double'
  | 'bool'
  | 'char'
  | 'string'
  | 'void_ptr'
  | 'custom';

export interface CustomCPortConfig {
  id: string;
  name: string;
  type: CustomCType;
  /** For type === 'custom': real C struct, typedef, or pointer type (e.g. "Filter_1_state_t", "UART_Regs*", "MyPacket_t") */
  customType?: string;
  /** 1 or undefined = scalar; 2..256 = fixed-size array (for 'string' outputs, default buffer length is 32) */
  arrayLen?: number;
  /** Optional display hint when selected from a canvas block's output or global object */
  refLabel?: string;
}

export interface CDiagnostic {
  line: number; // 1-indexed relative to user body
  column?: number;
  severity: 'error' | 'warning' | 'info';
  message: string;
  source?: 'syntax' | 'semantic' | 'compiler';
}

export interface ScopeSymbol {
  symbol: string;
  insertText?: string;
  kind: 'param' | 'global' | 'instance' | 'macro' | 'func';
  type: string;
  detail: string;
  declStub?: string;
}

export interface DetectedToolchain {
  platform: string;
  ccsPath: string;
  tiarmclangPath: string;
  sysconfigPath: string;
  sdkPath: string;
  jlinkPath: string;
  openocdPath: string;
  dslitePath: string;
  bslCliPath: string;
  detected: Record<string, boolean>;
}

export interface BoardPinDef {
  pinName: string; // e.g., 'PA25', 'GND', '5V', '3V3', 'NRST'
  silkLabel: string; // label printed on PCB
  side: 'left' | 'right' | 'swd';
  index: number;
  isGpio: boolean;
  functions: string[];
  imgX: number; // percentage X on real board image (0..100)
  imgY: number; // percentage Y on real board image (0..100)
}

export interface DiskFileEntry {
  name: string;
  relativePath: string;
  sizeBytes: number;
  kind: 'source' | 'header' | 'syscfg' | 'schematic' | 'build' | 'other';
  directory: string;
}

export interface ValidatePinsResponse {
  success: boolean;
  invokedCli: boolean;
  conflicts: ProblemEntry[];
  warnings: ProblemEntry[];
  rawOutput: string;
  missingTool?: string;
}

export interface BuildResponse {
  success: boolean;
  metrics: BuildMetrics;
  problems: ProblemEntry[];
  rawOutput: string;
  missingTool?: string;
}

export interface FlashResponse {
  success: boolean;
  probe: ProbeType;
  command: string;
  rawOutput: string;
  missingTool?: string;
}

export type DebugCpuState = 'DISCONNECTED' | 'RUNNING' | 'HALTED' | 'UNKNOWN';

export type DebugValueFormat =
  | 'bool'
  | 'dec'
  | 'hex'
  | 'pct'
  | 'volt'
  | 'float'
  | 'ms'
  | 'hz'
  | 'flags'
  | 'ascii4';

export interface DebugProbeDef {
  key: string;
  label: string;
  source: 'mmio' | 'symbol' | 'derived';
  peripheral?: string;
  registerName?: string;
  address?: number;
  symbol?: string;
  bitShift?: number;
  bitMask?: number;
  scale?: number;
  unit?: string;
  format: DebugValueFormat;
  writable?: boolean;
  byteWidth?: 1 | 2 | 4;
}

export interface NodeDebugDescriptor {
  nodeId: string;
  label: string;
  type: string;
  category: ComponentCategoryId;
  probes: DebugProbeDef[];
  breakpointSymbol?: string;
  breakpointAddress?: number;
}

export interface DebugNodeValue {
  nodeId: string;
  label: string;
  type: string;
  primaryText: string;
  secondaryText?: string;
  rawValue: number | null;
  active: boolean;
  level: number; // 0..1 normalized signal intensity for visual glow/flow
  source: 'hardware' | 'derived' | 'unavailable';
  details: {
    key: string;
    label: string;
    text: string;
    addressHex?: string;
    symbol?: string;
    writable?: boolean;
    rawValue: number | null;
  }[];
  breakpointAddress?: number;
  breakpointSymbol?: string;
}

export interface DebugEdgeState {
  edgeId: string;
  active: boolean;
  level: number; // 0..1
  label: string;
}

export interface DebugRegionState {
  nodeId: string;
  label: string;
  regionKind: string;
  active: boolean;
  badgeText: string;
}

export interface DebugSnapshot {
  timestamp: string;
  connected: boolean;
  probe: ProbeType;
  cpuState: DebugCpuState;
  pc: number | null;
  registers: Record<string, number>;
  nodeValues: Record<string, DebugNodeValue>;
  edgeStates: Record<string, DebugEdgeState>;
  regionStates: Record<string, DebugRegionState>;
  rawReads: Record<string, number>;
  stale?: boolean;
  latencyMs?: number;
  error?: string;
}

export interface DebugSymbolEntry {
  name: string;
  address: number;
  size: number;
  section?: string;
}

export interface DebugReadinessReport {
  ready: boolean;
  platform: string;
  probe: ProbeType;
  probeBinary: string;
  probeBinaryFound: boolean;
  scriptsDir: string;
  targetCfg: string;
  targetCfgFound: boolean;
  nmBinary: string;
  nmFound: boolean;
  elfExists: boolean;
  mapExists: boolean;
  swdClockKhz: number;
  issues: string[];
  setupHints: string[];
}

export interface DebugStatusResponse {
  connected: boolean;
  probe: ProbeType;
  cpuState: DebugCpuState;
  pc: number | null;
  elfExists: boolean;
  mapExists: boolean;
  symbolCount: number;
  symbols: DebugSymbolEntry[];
  targetMap: NodeDebugDescriptor[];
  lastSnapshot: DebugSnapshot | null;
  activeBreakpoints: string[]; // nodeIds
  consecutiveErrors?: number;
  readiness?: DebugReadinessReport;
  error?: string;
  missingTool?: string;
}

export interface DebugControlRequest {
  action: 'halt' | 'resume' | 'step' | 'reset' | 'write_reg' | 'write_sym';
  address?: number;
  symbol?: string;
  value?: number;
}

export type BlockExecutionPhase =
  | 'hardware'
  | 'boot_init'
  | 'init'
  | 'main_loop'
  | 'periodic'
  | 'sub_loop'
  | 'isr';

export interface BlockDebugVariable {
  key: string;
  name: string;
  kind: 'input' | 'output' | 'local' | 'global' | 'register' | 'state';
  dataType: string;
  note?: string;
}

export interface BlockConnectionInfo {
  edgeId: string;
  direction: 'in' | 'out';
  localPort: string;
  peerNodeId: string;
  peerLabel: string;
  peerPort: string;
  domain: SignalDomain;
}

export interface BlockExecutionStep {
  stepNumber: number;
  nodeId: string;
  label: string;
  type: string;
  phase: BlockExecutionPhase;
  regionLabel: string;
  summary: string;
  codePreview: string;
}

export interface BlockDebugInfo {
  nodeId: string;
  label: string;
  type: string;
  phase: BlockExecutionPhase;
  phaseLabel: string;
  regionId?: string;
  regionLabel?: string;
  stepNumber?: number;
  initCode: string;
  runtimeCode: string;
  codeSourceFile: 'main.c' | 'ti_msp_dl_config.c' | 'ti_msp_dl_config.h';
  variables: BlockDebugVariable[];
  connections: BlockConnectionInfo[];
}


