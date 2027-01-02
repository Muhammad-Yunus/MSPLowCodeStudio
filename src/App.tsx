import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  ChevronRight,
  ChevronDown,
  Hammer,
  ArrowDownCircle,
  Settings,
  Network,
  Columns2,
  Code2,
  Terminal,
  AlertTriangle,
  Activity,
  FileText,
  SlidersHorizontal,
  Cpu,
  Pin,
  Waves,
  Clock,
  ArrowLeftRight,
  Radio,
  Minus,
  Plus,
  Gauge,
  Triangle,
  Zap,
  GitCommitHorizontal,
  Timer,
  Sliders,
  Database,
  CalendarClock,
  Binary,
  Calculator,
  Braces,
  BellRing,
  Repeat,
  Hourglass,
  ArrowDownToLine,
  ArrowUpFromLine,
  Cable,
  AudioWaveform,
  GitCompareArrows,
  SquareTerminal,
  FolderOpen,
  Save,
  MousePointer2,
  GitBranch,
  PanelBottom,
  ShieldCheck,
  FolderKanban,
  ScanSearch,
  BookOpen,
  Trash2,
  Grid,
  RefreshCw,
  Layers,
  Lightbulb,
  ToggleLeft,
  Wrench,
  Loader2,
  Bug,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Undo2,
  Redo2,
} from 'lucide-react';
import {
  COMPONENT_CATALOG,
  COMPONENT_CATEGORIES,
  getComponentDef,
  MCU_INFO,
  snapToGrid,
} from '../shared/catalog.ts';
import {
  EXAMPLE_CATEGORIES,
  EXAMPLE_PRESETS,
  type ExampleCategoryId,
  type ExamplePreset,
} from '../shared/examples.ts';
import { runSchematicDRC } from '../shared/drc.ts';
import {
  detectLocalPinConflicts,
  extractPinAssignments,
  generateProjectCode,
} from '../shared/generator.ts';
import type {
  BottomTab,
  BuildMetrics,
  ComponentCategoryId,
  DebugControlRequest,
  DebugReadinessReport,
  DebugSnapshot,
  InspectorTab,
  LogMessage,
  NodeDebugDescriptor,
  ProblemEntry,
  ProjectDetail,
  ProjectSummary,
  SchematicGraph,
  SchematicNode,
  SchematicTool,
  SettingsRecord,
  ViewMode,
} from '../shared/types.ts';
import { buildDebugTargetMap } from '../shared/debugMap.ts';
import { buildBlockDebugAnalysis } from '../shared/blockDebugInfo.ts';
import { api, connectLogStream } from './lib/api.ts';
import { SchematicCanvas } from './components/SchematicCanvas.tsx';
import { CodePreviewPanel } from './components/CodePreviewPanel.tsx';
import { BoardView } from './components/BoardView.tsx';
import { PropertiesPanel } from './components/PropertiesPanel.tsx';
import { SettingsModal } from './components/SettingsModal.tsx';
import { ProjectModal } from './components/ProjectModal.tsx';
import { LiveTelemetryPanel } from './components/LiveTelemetryPanel.tsx';
import { ExampleProjectModal } from './components/ExampleProjectModal.tsx';
import { DebugWatchPanel } from './components/DebugWatchPanel.tsx';
import { BlockDebugInspector } from './components/BlockDebugInspector.tsx';

const MENU_ITEMS = ['File', 'Edit', 'View', 'Project', 'Hardware & Probe', 'Tools', 'Window', 'Help'] as const;

const CATEGORY_ICONS: Record<ComponentCategoryId, React.ReactNode> = {
  pins: <Pin className="w-3.5 h-3.5 text-[#57606a]" />,
  analog: <Waves className="w-3.5 h-3.5 text-[#57606a]" />,
  clock_timers: <Clock className="w-3.5 h-3.5 text-[#57606a]" />,
  digital_logic: <ArrowLeftRight className="w-3.5 h-3.5 text-[#57606a]" />,
  filter_dsp: <Activity className="w-3.5 h-3.5 text-[#57606a]" />,
  communication: <Radio className="w-3.5 h-3.5 text-[#57606a]" />,
  code_control: <Code2 className="w-3.5 h-3.5 text-[#57606a]" />,
};

function renderComponentIcon(symbol: string): React.ReactNode {
  const cls = 'w-3.5 h-3.5 shrink-0';
  switch (symbol) {
    case 'pin_analog':
      return <AudioWaveform className={`${cls} text-[#b85c1b]`} />;
    case 'pin_in':
      return <ArrowDownToLine className={`${cls} text-[#1a7f37]`} />;
    case 'pin_out':
      return <ArrowUpFromLine className={`${cls} text-[#1a7f37]`} />;
    case 'pin_pwm':
      return <Activity className={`${cls} text-[#1a7f37]`} />;
    case 'pin_comm':
      return <Cable className={`${cls} text-[#0b7285]`} />;
    case 'adc':
      return <Gauge className={`${cls} text-[#b85c1b]`} />;
    case 'opa':
      return <Triangle className={`${cls} text-[#b85c1b] rotate-90`} />;
    case 'dac':
      return <Waves className={`${cls} text-[#b85c1b]`} />;
    case 'comp':
      return <GitCompareArrows className={`${cls} text-[#b85c1b]`} />;
    case 'vref':
      return <Zap className={`${cls} text-[#9a6700]`} />;
    case 'gnd':
      return <GitCommitHorizontal className={`${cls} text-[#6e5a33]`} />;
    case 'clock':
      return <Clock className={`${cls} text-[#1f6feb]`} />;
    case 'timer':
      return <Timer className={`${cls} text-[#1f6feb]`} />;
    case 'pwm':
      return <Activity className={`${cls} text-[#1a7f37]`} />;
    case 'systick':
      return <Timer className={`${cls} text-[#1f6feb]`} />;
    case 'dma':
      return <ArrowLeftRight className={`${cls} text-[#1f6feb]`} />;
    case 'rtc':
      return <CalendarClock className={`${cls} text-[#1f6feb]`} />;
    case 'and':
    case 'or':
    case 'not':
      return <Binary className={`${cls} text-[#1a7f37]`} />;
    case 'compare':
      return <GitCompareArrows className={`${cls} text-[#1f6feb]`} />;
    case 'ctrl_reg':
    case 'stat_reg':
      return <Database className={`${cls} text-[#1a7f37]`} />;
    case 'filter':
      return <Sliders className={`${cls} text-[#1a7f37]`} />;
    case 'mathacl':
      return <Calculator className={`${cls} text-[#1f6feb]`} />;
    case 'pid':
      return <Activity className={`${cls} text-[#1a7f37]`} />;
    case 'uart':
    case 'i2c':
    case 'spi':
    case 'mcan':
      return <Radio className={`${cls} text-[#0b7285]`} />;
    case 'isr':
      return <BellRing className={`${cls} text-[#cf222e]`} />;
    case 'rtos_task':
      return <Repeat className={`${cls} text-[#8250df]`} />;
    case 'delay':
      return <Hourglass className={`${cls} text-[#8250df]`} />;
    case 'custom_c':
      return <SquareTerminal className={`${cls} text-[#8250df]`} />;
    default:
      return <Braces className={`${cls} text-[#57606a]`} />;
  }
}

const PROBE_LABEL: Record<string, string> = {
  jlink: 'J-Link SWD',
  openocd: 'OpenOCD SWD',
  cmsis_dap: 'CMSIS-DAP',
  stlink: 'ST-Link',
  xds110: 'XDS110',
  uart_bsl: 'UART BSL',
};

const DEFAULT_GRAPH: SchematicGraph = {
  nodes: [],
  edges: [],
  viewport: { x: 24, y: 18, zoom: 1 },
};

export default function App() {
  const [settings, setSettings] = useState<SettingsRecord | null>(null);
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [activeProject, setActiveProject] = useState<ProjectDetail | null>(null);
  const [graph, setGraph] = useState<SchematicGraph>(DEFAULT_GRAPH);
  const graphRef = useRef<SchematicGraph>(DEFAULT_GRAPH);
  const undoStackRef = useRef<SchematicGraph[]>([]);
  const redoStackRef = useRef<SchematicGraph[]>([]);
  const pendingUndoSnapshotRef = useRef<{ snapshot: SchematicGraph; key: string } | null>(null);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // IDE view state
  const [viewMode, setViewMode] = useState<ViewMode>('split');
  const [tool, setTool] = useState<SchematicTool>('select');
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('board');
  const [bottomTab, setBottomTab] = useState<BottomTab>('terminal');
  const [bottomCollapsed, setBottomCollapsed] = useState(false);
  const [catalogCollapsed, setCatalogCollapsed] = useState(false);
  const [inspectorCollapsed, setInspectorCollapsed] = useState(false);

  // Resizable panel dimensions
  const [splitRatio, setSplitRatio] = useState(0.62);
  const [inspectorWidth, setInspectorWidth] = useState(324);

  // Selection & search
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [selectedBoardPin, setSelectedBoardPin] = useState<string | null>(null);
  const [catalogSearch, setCatalogSearch] = useState('');
  const [expandedCats, setExpandedCats] = useState<Record<ComponentCategoryId, boolean>>({
    pins: false,
    analog: false,
    clock_timers: false,
    digital_logic: false,
    filter_dsp: false,
    communication: false,
    code_control: true,
  });

  // Modals & menus
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [projectsOpen, setProjectsOpen] = useState(false);
  const [pendingExample, setPendingExample] = useState<ExamplePreset | null>(null);
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const [examplesSubmenuOpen, setExamplesSubmenuOpen] = useState(false);

  // Execution state (real backend results only)
  const [logs, setLogs] = useState<LogMessage[]>([]);
  const [wsConnected, setWsConnected] = useState(false);
  const [cliProblems, setCliProblems] = useState<ProblemEntry[]>([]);
  const [validatingPins, setValidatingPins] = useState(false);
  const [building, setBuilding] = useState(false);
  const [flashing, setFlashing] = useState(false);
  const [diskRefresh, setDiskRefresh] = useState(0);
  const [metrics, setMetrics] = useState<BuildMetrics>({
    status: 'IDLE',
    flashUsedBytes: null,
    flashTotalBytes: MCU_INFO.flashBytes,
    sramUsedBytes: null,
    sramTotalBytes: MCU_INFO.sramBytes,
    errors: 0,
    warnings: 0,
    lastBuildAt: null,
    elfPath: null,
    hexPath: null,
  });

  // JTAG/SWD Visual Block Debugging state (generic for all blocks & presets)
  const [debugSnapshot, setDebugSnapshot] = useState<DebugSnapshot | null>(null);
  const [debugConnecting, setDebugConnecting] = useState(false);
  const [debugPolling, setDebugPolling] = useState(false);
  const [debugPollIntervalMs, setDebugPollIntervalMs] = useState(500);
  const [debugError, setDebugError] = useState<string | undefined>(undefined);
  const [debugServerMap, setDebugServerMap] = useState<NodeDebugDescriptor[] | null>(null);
  const [debugSymbolCount, setDebugSymbolCount] = useState(0);
  const [debugElfExists, setDebugElfExists] = useState(false);
  const [debugMapExists, setDebugMapExists] = useState(false);
  const [debugBreakpoints, setDebugBreakpoints] = useState<Set<string>>(new Set());
  const [debugDetailedOverlays, setDebugDetailedOverlays] = useState(false);
  const [debugReadiness, setDebugReadiness] = useState<DebugReadinessReport | null>(null);

  const debugPollInFlightRef = useRef(false);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const centerPaneRef = useRef<HTMLDivElement>(null);
  const logEndRef = useRef<HTMLDivElement>(null);

  const pushLocalLog = useCallback(
    (channel: LogMessage['channel'], stream: LogMessage['stream'], text: string) => {
      setLogs((prev) => [
        ...prev.slice(-300),
        {
          id: `loc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          timestamp: new Date().toISOString(),
          channel,
          stream,
          text,
        },
      ]);
    },
    []
  );

  // Initial load from SQLite via Express REST API (zero localStorage)
  useEffect(() => {
    let active = true;
    const bootstrap = async () => {
      try {
        const [s, projList] = await Promise.all([api.getSettings(), api.listProjects()]);
        if (!active) return;
        setSettings(s);
        setProjects(projList);
        if (projList.length > 0) {
          const detail = await api.getProject(projList[0].id);
          if (!active) return;
          setActiveProject(detail);
          graphRef.current = detail.schematic;
          undoStackRef.current = [];
          redoStackRef.current = [];
          pendingUndoSnapshotRef.current = null;
          setCanUndo(false);
          setCanRedo(false);
          setGraph(detail.schematic);
        }
      } catch (err) {
        if (!active) return;
        setLoadError(err instanceof Error ? err.message : 'Failed to connect to local backend');
      } finally {
        if (active) setLoading(false);
      }
    };
    bootstrap();

    const disconnect = connectLogStream(
      (msg) => {
        setLogs((prev) => [...prev.slice(-400), msg]);
      },
      setWsConnected
    );

    return () => {
      active = false;
      disconnect();
    };
  }, []);

  useEffect(() => {
    logEndRef.current?.scrollIntoView({ behavior: 'auto' });
  }, [logs, bottomTab]);

  // Deterministic 1:1 live code generation on every schematic edit
  const generatedFiles = useMemo(
    () => generateProjectCode(activeProject?.name || 'mspm0_project.mlc', graph),
    [activeProject?.name, graph]
  );

  const pinAssignments = useMemo(
    () => extractPinAssignments(activeProject?.id || 'local', graph),
    [activeProject?.id, graph]
  );

  const localConflicts = useMemo(
    () => detectLocalPinConflicts(pinAssignments),
    [pinAssignments]
  );

  const drcReport = useMemo(() => runSchematicDRC(graph), [graph]);

  const conflictPins = drcReport.conflictPins;

  const allProblems = useMemo<ProblemEntry[]>(() => {
    return [...drcReport.problems, ...cliProblems];
  }, [drcReport.problems, cliProblems]);

  const persistSchematic = useCallback(
    (projectId: string, nextGraph: SchematicGraph) => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      saveTimerRef.current = setTimeout(async () => {
        try {
          await api.saveSchematic(projectId, nextGraph);
          setDiskRefresh((n) => n + 1);
        } catch (err) {
          pushLocalLog('output', 'stderr', `Save error: ${err instanceof Error ? err.message : String(err)}`);
        }
      }, 220);
    },
    [pushLocalLog]
  );

  const syncHistoryFlags = useCallback(() => {
    setCanUndo(undoStackRef.current.length > 0);
    setCanRedo(redoStackRef.current.length > 0);
  }, []);

  const resetGraph = useCallback((next: SchematicGraph) => {
    graphRef.current = next;
    undoStackRef.current = [];
    redoStackRef.current = [];
    pendingUndoSnapshotRef.current = null;
    setCanUndo(false);
    setCanRedo(false);
    setGraph(next);
  }, []);

  const graphContentKey = (g: SchematicGraph) =>
    JSON.stringify({ nodes: g.nodes, edges: g.edges });

  const updateGraph = useCallback(
    (updater: (prev: SchematicGraph) => SchematicGraph, commit = true) => {
      const prev = graphRef.current;
      const next = updater(prev);
      if (next === prev) return;
      const prevKey = graphContentKey(prev);
      const nextKey = graphContentKey(next);

      if (!commit) {
        if (prevKey !== nextKey && pendingUndoSnapshotRef.current === null) {
          pendingUndoSnapshotRef.current = { snapshot: prev, key: prevKey };
        }
      } else {
        const pending = pendingUndoSnapshotRef.current;
        pendingUndoSnapshotRef.current = null;
        const beforeSnap = pending ? pending.snapshot : prev;
        const beforeKey = pending ? pending.key : prevKey;
        if (beforeKey !== nextKey) {
          undoStackRef.current.push(beforeSnap);
          if (undoStackRef.current.length > 100) {
            undoStackRef.current.shift();
          }
          redoStackRef.current = [];
          syncHistoryFlags();
        }
        if (activeProject) {
          persistSchematic(activeProject.id, next);
        }
      }

      graphRef.current = next;
      setGraph(next);
    },
    [activeProject, persistSchematic, syncHistoryFlags]
  );

  const handleUndo = useCallback(() => {
    if (undoStackRef.current.length === 0) return;
    const prevSnap = undoStackRef.current.pop()!;
    const current = graphRef.current;
    redoStackRef.current.push(current);
    pendingUndoSnapshotRef.current = null;
    const restored: SchematicGraph = { ...prevSnap, viewport: current.viewport };
    graphRef.current = restored;
    setGraph(restored);
    syncHistoryFlags();
    if (selectedNodeId && !restored.nodes.some((n) => n.id === selectedNodeId)) {
      setSelectedNodeId(null);
    }
    if (selectedEdgeId && !restored.edges.some((e) => e.id === selectedEdgeId)) {
      setSelectedEdgeId(null);
    }
    if (activeProject) {
      persistSchematic(activeProject.id, restored);
    }
  }, [activeProject, persistSchematic, selectedNodeId, selectedEdgeId, syncHistoryFlags]);

  const handleRedo = useCallback(() => {
    if (redoStackRef.current.length === 0) return;
    const nextSnap = redoStackRef.current.pop()!;
    const current = graphRef.current;
    undoStackRef.current.push(current);
    pendingUndoSnapshotRef.current = null;
    const restored: SchematicGraph = { ...nextSnap, viewport: current.viewport };
    graphRef.current = restored;
    setGraph(restored);
    syncHistoryFlags();
    if (selectedNodeId && !restored.nodes.some((n) => n.id === selectedNodeId)) {
      setSelectedNodeId(null);
    }
    if (selectedEdgeId && !restored.edges.some((e) => e.id === selectedEdgeId)) {
      setSelectedEdgeId(null);
    }
    if (activeProject) {
      persistSchematic(activeProject.id, restored);
    }
  }, [activeProject, persistSchematic, selectedNodeId, selectedEdgeId, syncHistoryFlags]);

  const addComponentAt = useCallback(
    (type: string, x?: number, y?: number) => {
      const def = getComponentDef(type);
      if (!def) return;
      const count = graph.nodes.filter((n) => n.type === type).length + 1;
      const id = `${type}_${Date.now().toString(36)}`;
      const pinVal = typeof def.defaultParams.pin === 'string' ? def.defaultParams.pin : undefined;
      const sigVal = typeof def.defaultParams.signal === 'string' ? def.defaultParams.signal : undefined;
      const newNode: SchematicNode = {
        id,
        type,
        label: `${def.shortName.replace(/\s+/g, '_')}_${count}`,
        subtitle: pinVal ? `[${pinVal}${sigVal ? ` / ${sigVal}` : ''}]` : undefined,
        x: snapToGrid(x ?? 208 + (count % 5) * 32),
        y: snapToGrid(y ?? 128 + (count % 5) * 32),
        pin: pinVal,
        signal: sigVal,
        peripheral: def.peripheralPrefix,
        params: { ...def.defaultParams },
      };
      updateGraph((prev) => ({ ...prev, nodes: [...prev.nodes, newNode] }), true);
      setSelectedNodeId(id);
      setSelectedEdgeId(null);
      setInspectorTab('properties');
    },
    [graph.nodes, updateGraph]
  );

  const handleUpdateNode = useCallback(
    (nodeId: string, patch: Partial<SchematicNode>) => {
      updateGraph(
        (prev) => ({
          ...prev,
          nodes: prev.nodes.map((n) => (n.id === nodeId ? { ...n, ...patch } : n)),
        }),
        true
      );
    },
    [updateGraph]
  );

  const handleUpdateNodeParam = useCallback(
    (nodeId: string, key: string, value: string | number | boolean) => {
      updateGraph(
        (prev) => ({
          ...prev,
          nodes: prev.nodes.map((n) =>
            n.id === nodeId ? { ...n, params: { ...n.params, [key]: value } } : n
          ),
        }),
        true
      );
    },
    [updateGraph]
  );

  const handleDeleteNode = useCallback(
    (nodeId: string) => {
      updateGraph(
        (prev) => ({
          ...prev,
          nodes: prev.nodes.filter((n) => n.id !== nodeId),
          edges: prev.edges.filter((e) => e.sourceNodeId !== nodeId && e.targetNodeId !== nodeId),
        }),
        true
      );
      if (selectedNodeId === nodeId) setSelectedNodeId(null);
    },
    [selectedNodeId, updateGraph]
  );

  const handleDeleteEdge = useCallback(
    (edgeId: string) => {
      updateGraph(
        (prev) => ({
          ...prev,
          edges: prev.edges.filter((e) => e.id !== edgeId),
        }),
        true
      );
      if (selectedEdgeId === edgeId) setSelectedEdgeId(null);
    },
    [selectedEdgeId, updateGraph]
  );

  // Keyboard shortcuts: Undo / Redo / Delete / Escape
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.isContentEditable)) {
        return;
      }
      const mod = e.ctrlKey || e.metaKey;
      if (mod && !e.altKey) {
        const key = e.key.toLowerCase();
        if (key === 'z' && !e.shiftKey) {
          e.preventDefault();
          handleUndo();
          return;
        }
        if ((key === 'z' && e.shiftKey) || key === 'y') {
          e.preventDefault();
          handleRedo();
          return;
        }
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedNodeId) handleDeleteNode(selectedNodeId);
        else if (selectedEdgeId) handleDeleteEdge(selectedEdgeId);
      } else if (e.key === 'Escape') {
        setOpenMenu(null);
        setExamplesSubmenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedNodeId, selectedEdgeId, handleDeleteNode, handleDeleteEdge, handleUndo, handleRedo]);

  // Real Backend Actions
  const handleRunDrc = () => {
    setBottomTab('problems');
    setBottomCollapsed(false);
    pushLocalLog(
      'output',
      drcReport.errors.length > 0 ? 'stderr' : 'info',
      `[DRC] Completed: ${drcReport.errors.length} error(s), ${drcReport.warnings.length} warning(s).`
    );
  };

  const handleSaveNow = async () => {
    if (!activeProject) return;
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    try {
      await api.saveSchematic(activeProject.id, graph);
      setDiskRefresh((n) => n + 1);
      pushLocalLog('output', 'info', `Saved schematic and regenerated C/SysConfig files for ${activeProject.name}.`);
      setBottomTab('output');
      setBottomCollapsed(false);
    } catch (err) {
      pushLocalLog('output', 'stderr', `Save failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const handleSnapAllToGrid = () => {
    updateGraph(
      (prev) => ({
        ...prev,
        nodes: prev.nodes.map((n) => ({ ...n, x: snapToGrid(n.x), y: snapToGrid(n.y) })),
        edges: prev.edges.map((e) => ({ ...e, waypoints: undefined })),
      }),
      true
    );
    pushLocalLog('output', 'info', `Snapped ${graph.nodes.length} block(s) to 16px schematic dot grid.`);
  };

  const handleValidatePins = async () => {
    if (!activeProject) return;
    setValidatingPins(true);
    try {
      await api.saveSchematic(activeProject.id, graph);
      const res = await api.validatePins(activeProject.id);
      setCliProblems([...res.conflicts, ...res.warnings]);
      pushLocalLog(
        'output',
        res.success ? 'info' : 'stderr',
        res.invokedCli
          ? `[SysConfig] Validation finished: ${res.conflicts.length} conflict(s), ${res.warnings.length} warning(s).`
          : `[SysConfig] ${res.rawOutput}`
      );
      setBottomTab(res.conflicts.length > 0 || res.warnings.length > 0 ? 'problems' : 'output');
      setBottomCollapsed(false);
    } catch (err) {
      pushLocalLog('output', 'stderr', err instanceof Error ? err.message : 'Pin validation failed');
    } finally {
      setValidatingPins(false);
    }
  };

  const handleBuild = async () => {
    if (!activeProject || building || flashing) return;
    setBuilding(true);
    setBottomCollapsed(false);
    setBottomTab('terminal');
    setMetrics((m) => ({ ...m, status: 'BUILDING' }));
    pushLocalLog('output', 'info', `[Build] Saving schematic & preparing ${activeProject.name}...`);
    try {
      await api.saveSchematic(activeProject.id, graph);
      const res = await api.buildProject(activeProject.id);
      setMetrics(res.metrics);
      setCliProblems(res.problems);
      setDiskRefresh((n) => n + 1);
      if (!res.success && res.missingTool) {
        setBottomTab('terminal');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Build request failed';
      pushLocalLog('terminal', 'error', msg);
      setMetrics((m) => ({ ...m, status: 'FAILED', errors: 1 }));
    } finally {
      setBuilding(false);
    }
  };

  const handleFlash = async () => {
    if (!activeProject || building || flashing) return;
    setFlashing(true);
    setBottomCollapsed(false);
    setBottomTab('terminal');
    pushLocalLog('output', 'info', `[Flash] Initiating Flash for ${activeProject.name}...`);
    try {
      const res = await api.flashProject(activeProject.id);
      if (!res.success) {
        setCliProblems((prev) => [
          ...prev.filter((p) => p.source !== 'probe'),
          {
            id: `probe-${Date.now()}`,
            severity: 'error',
            source: 'probe',
            message: res.rawOutput || 'Flashing failed',
          },
        ]);
      }
    } catch (err) {
      pushLocalLog('terminal', 'error', err instanceof Error ? err.message : 'Flash request failed');
    } finally {
      setFlashing(false);
    }
  };

  // Generic JTAG/SWD Visual Block Debugging handlers
  const refreshDebugStatus = useCallback(async (projectId: string) => {
    try {
      const st = await api.getDebugStatus(projectId);
      setDebugServerMap(st.targetMap);
      setDebugSymbolCount(st.symbolCount);
      setDebugElfExists(st.elfExists);
      setDebugMapExists(st.mapExists);
      setDebugBreakpoints(new Set(st.activeBreakpoints));
      if (st.readiness) setDebugReadiness(st.readiness);
      if (st.lastSnapshot) setDebugSnapshot(st.lastSnapshot);
      if (st.error) setDebugError(st.error);
    } catch {
      // keep client-computed target map fallback
    }
  }, []);

  useEffect(() => {
    if (activeProject && (bottomTab === 'debug' || debugSnapshot?.connected)) {
      refreshDebugStatus(activeProject.id);
    }
  }, [activeProject, bottomTab, debugSnapshot?.connected, refreshDebugStatus]);

  const handleDebugConnect = async () => {
    if (!activeProject || debugConnecting) return;
    setDebugConnecting(true);
    setDebugError(undefined);
    setBottomTab('debug');
    setBottomCollapsed(false);
    try {
      const res = await api.connectDebug(activeProject.id);
      setDebugSnapshot(res.snapshot);
      setDebugServerMap(res.targetMap);
      setDebugSymbolCount(res.symbolCount);
      if (res.ok) {
        setDebugPolling(true);
      } else {
        setDebugPolling(false);
        setDebugError(res.error || 'Target probe not connected.');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Debug connection failed';
      setDebugError(msg);
      setDebugPolling(false);
      pushLocalLog('output', 'stderr', `[Debug] ${msg}`);
    } finally {
      setDebugConnecting(false);
    }
  };

  const handleDebugDisconnect = async () => {
    setDebugPolling(false);
    if (!activeProject) return;
    try {
      await api.disconnectDebug(activeProject.id);
    } catch {
      // ignore
    }
    setDebugSnapshot(null);
    setDebugError(undefined);
  };

  const handleDebugPollOnce = useCallback(async () => {
    if (!activeProject || debugPollInFlightRef.current) return;
    debugPollInFlightRef.current = true;
    try {
      const res = await api.pollDebug(activeProject.id);
      setDebugSnapshot(res.snapshot);
      setDebugServerMap(res.targetMap);
      if (!res.ok) {
        // Keep Auto-Poll alive while server retains a stale snapshot during brief transient retries
        if (!res.snapshot.connected && !res.snapshot.stale) {
          setDebugPolling(false);
        }
        setDebugError(res.error || 'Target read failed.');
      } else {
        setDebugError(undefined);
      }
    } catch (err) {
      setDebugPolling(false);
      setDebugError(err instanceof Error ? err.message : 'Debug poll failed');
    } finally {
      debugPollInFlightRef.current = false;
    }
  }, [activeProject]);

  useEffect(() => {
    if (!debugPolling || !debugSnapshot?.connected || !activeProject) return;
    const id = setInterval(() => {
      handleDebugPollOnce();
    }, debugPollIntervalMs);
    return () => clearInterval(id);
  }, [debugPolling, debugSnapshot?.connected, activeProject, debugPollIntervalMs, handleDebugPollOnce]);

  const handleDebugControl = async (req: DebugControlRequest) => {
    if (!activeProject) return;
    try {
      const res = await api.controlDebug(activeProject.id, req);
      if (res.snapshot) setDebugSnapshot(res.snapshot);
      if (!res.ok) setDebugError(res.error || `Control '${req.action}' failed.`);
    } catch (err) {
      setDebugError(err instanceof Error ? err.message : 'Debug control failed');
    }
  };

  const handleToggleBreakpoint = async (nodeId: string) => {
    if (!activeProject) return;
    try {
      const res = await api.toggleDebugBreakpoint(activeProject.id, nodeId);
      setDebugBreakpoints(new Set(res.activeBreakpoints));
      if (res.note) pushLocalLog('output', 'info', `[Debug] ${res.note}`);
    } catch (err) {
      pushLocalLog('output', 'stderr', `[Debug] Breakpoint error: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const handleOpenProject = async (id: string) => {
    try {
      const detail = await api.getProject(id);
      setActiveProject(detail);
      resetGraph(detail.schematic);
      setSelectedNodeId(null);
      setSelectedEdgeId(null);
      setCliProblems([]);
      setMetrics((m) => ({ ...m, status: 'IDLE', flashUsedBytes: null, sramUsedBytes: null, errors: 0, warnings: 0 }));
    } catch (err) {
      pushLocalLog('output', 'stderr', err instanceof Error ? err.message : 'Failed to open project');
    }
  };

  const handleCreateProject = async (name: string, empty: boolean) => {
    const detail = await api.createProject(name, empty);
    const list = await api.listProjects();
    setProjects(list);
    setActiveProject(detail);
    resetGraph(detail.schematic);
    setSelectedNodeId(null);
    setSelectedEdgeId(null);
  };

  const handleDeleteProject = async (id: string) => {
    await api.deleteProject(id);
    const list = await api.listProjects();
    setProjects(list);
    if (activeProject?.id === id && list.length > 0) {
      await handleOpenProject(list[0].id);
    }
  };

  const handleLoadExample = (preset: ExamplePreset) => {
    setOpenMenu(null);
    setExamplesSubmenuOpen(false);
    setPendingExample(preset);
  };

  const handleConfirmCreateFromExample = async (preset: ExamplePreset, projectName: string) => {
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    const nextGraph = preset.buildGraph();
    const drc = runSchematicDRC(nextGraph);
    const detail = await api.createProject(projectName, false, nextGraph);
    const list = await api.listProjects();
    setProjects(list);
    setActiveProject(detail);
    resetGraph(detail.schematic);
    setSelectedNodeId(null);
    setSelectedEdgeId(null);
    setSelectedBoardPin(null);
    setCliProblems([]);
    setDebugServerMap(null);
    setDiskRefresh((n) => n + 1);
    setMetrics((m) => ({
      ...m,
      status: 'IDLE',
      flashUsedBytes: null,
      sramUsedBytes: null,
      errors: drc.errors.length,
      warnings: drc.warnings.length,
    }));
    pushLocalLog(
      'output',
      drc.errors.length > 0 ? 'stderr' : 'info',
      `[Example] Created new project "${detail.name}" from "${preset.title}" (${nextGraph.nodes.length} blocks, ${nextGraph.edges.length} wires, DRC: ${drc.errors.length} error(s), ${drc.warnings.length} warning(s)).`
    );
    setBottomTab('output');
    setBottomCollapsed(false);
  };

  // Resizable splitter handlers
  const startSplitResize = (e: React.MouseEvent) => {
    e.preventDefault();
    const move = (ev: MouseEvent) => {
      const rect = centerPaneRef.current?.getBoundingClientRect();
      if (!rect) return;
      const ratio = (ev.clientX - rect.left) / rect.width;
      setSplitRatio(Math.min(0.8, Math.max(0.25, ratio)));
    };
    const up = () => {
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', up);
    };
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
  };

  const startInspectorResize = (e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = inspectorWidth;
    const move = (ev: MouseEvent) => {
      const next = startW + (startX - ev.clientX);
      setInspectorWidth(Math.min(520, Math.max(250, next)));
    };
    const up = () => {
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', up);
    };
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
  };

  const selectedNode = useMemo(
    () => graph.nodes.find((n) => n.id === selectedNodeId) ?? null,
    [graph.nodes, selectedNodeId]
  );
  const selectedEdge = useMemo(
    () => graph.edges.find((e) => e.id === selectedEdgeId) ?? null,
    [graph.edges, selectedEdgeId]
  );

  const filteredByCategory = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase();
    return COMPONENT_CATEGORIES.map((cat) => {
      const items = COMPONENT_CATALOG.filter(
        (c) =>
          c.category === cat.id &&
          (!q || c.name.toLowerCase().includes(q) || c.description.toLowerCase().includes(q) || c.shortName.toLowerCase().includes(q))
      );
      return { ...cat, items };
    }).filter((cat) => !q || cat.items.length > 0);
  }, [catalogSearch]);

  // Always keep generic debug target map synced with ALL blocks currently on the canvas
  const localDebugTargetMap = useMemo(() => buildDebugTargetMap(graph), [graph]);
  const activeDebugTargetMap = useMemo(() => {
    if (debugServerMap && debugServerMap.length === graph.nodes.length) {
      const ids = new Set(graph.nodes.map((n) => n.id));
      if (debugServerMap.every((d) => ids.has(d.nodeId))) return debugServerMap;
    }
    return localDebugTargetMap;
  }, [debugServerMap, graph.nodes, localDebugTargetMap]);

  // Complete generic per-block code snippets, local variables, connections, and execution step order
  const blockDebugAnalysis = useMemo(
    () => buildBlockDebugAnalysis(graph, activeDebugTargetMap, generatedFiles),
    [graph, activeDebugTargetMap, generatedFiles]
  );

  const debugModeActive = bottomTab === 'debug' || inspectorTab === 'debug' || Boolean(debugSnapshot?.connected);

  const filteredLogs = useMemo(
    () =>
      logs.filter((l) => {
        if (bottomTab === 'output') return l.channel === 'output';
        if (bottomTab === 'terminal') return l.channel === 'terminal' || l.channel === 'output';
        if (bottomTab === 'telemetry') return l.channel === 'telemetry';
        return false;
      }),
    [logs, bottomTab]
  );

  const menuActions: Record<string, { label: string; icon: React.ReactNode; action: () => void }[]> = {
    File: [
      { label: 'New / Open Project...', icon: <FolderOpen className="w-3.5 h-3.5 text-[#57606a]" />, action: () => setProjectsOpen(true) },
      { label: 'Save Schematic Now', icon: <Save className="w-3.5 h-3.5 text-[#57606a]" />, action: handleSaveNow },
      { label: 'Settings...', icon: <Settings className="w-3.5 h-3.5 text-[#57606a]" />, action: () => setSettingsOpen(true) },
    ],
    Edit: [
      { label: 'Undo (Ctrl+Z)', icon: <Undo2 className="w-3.5 h-3.5 text-[#57606a]" />, action: handleUndo },
      { label: 'Redo (Ctrl+Y)', icon: <Redo2 className="w-3.5 h-3.5 text-[#57606a]" />, action: handleRedo },
      { label: 'Select Tool', icon: <MousePointer2 className="w-3.5 h-3.5 text-[#57606a]" />, action: () => setTool('select') },
      { label: 'Wire Tool', icon: <GitBranch className="w-3.5 h-3.5 text-[#57606a]" />, action: () => setTool('wire') },
      { label: 'Probe Tool', icon: <Activity className="w-3.5 h-3.5 text-[#57606a]" />, action: () => setTool('probe') },
      {
        label: 'Delete Selected',
        icon: <Trash2 className="w-3.5 h-3.5 text-[#cf222e]" />,
        action: () => {
          if (selectedNodeId) handleDeleteNode(selectedNodeId);
          else if (selectedEdgeId) handleDeleteEdge(selectedEdgeId);
          else pushLocalLog('output', 'info', 'No block or wire selected to delete.');
        },
      },
      { label: 'Snap All Blocks to Grid (16px)', icon: <Grid className="w-3.5 h-3.5 text-[#57606a]" />, action: handleSnapAllToGrid },
    ],
    View: [
      { label: 'Node (Canvas Only)', icon: <Network className="w-3.5 h-3.5 text-[#57606a]" />, action: () => setViewMode('node') },
      { label: 'Split (Canvas + Code)', icon: <Columns2 className="w-3.5 h-3.5 text-[#57606a]" />, action: () => setViewMode('split') },
      { label: 'Code Preview Only', icon: <Code2 className="w-3.5 h-3.5 text-[#57606a]" />, action: () => setViewMode('code') },
      { label: catalogCollapsed ? 'Show Component Catalog' : 'Hide Component Catalog', icon: <PanelLeftOpen className="w-3.5 h-3.5 text-[#57606a]" />, action: () => setCatalogCollapsed((c) => !c) },
      { label: inspectorCollapsed ? 'Show Properties / Board View' : 'Hide Properties / Board View', icon: <PanelRightOpen className="w-3.5 h-3.5 text-[#57606a]" />, action: () => setInspectorCollapsed((c) => !c) },
      { label: bottomCollapsed ? 'Show Bottom Panel' : 'Hide Bottom Panel', icon: <PanelBottom className="w-3.5 h-3.5 text-[#57606a]" />, action: () => setBottomCollapsed((c) => !c) },
    ],
    Project: [
      { label: 'Build with CCS 21.0.0', icon: <Hammer className="w-3.5 h-3.5 text-[#57606a]" />, action: handleBuild },
      { label: 'Run Schematic DRC', icon: <AlertTriangle className="w-3.5 h-3.5 text-[#9a6700]" />, action: handleRunDrc },
      { label: 'Validate Pins (SysConfig)', icon: <ShieldCheck className="w-3.5 h-3.5 text-[#57606a]" />, action: handleValidatePins },
      { label: 'Manage Projects...', icon: <FolderKanban className="w-3.5 h-3.5 text-[#57606a]" />, action: () => setProjectsOpen(true) },
    ],
    'Hardware & Probe': [
      { label: 'Flash Target', icon: <ArrowDownCircle className="w-3.5 h-3.5 text-[#57606a]" />, action: handleFlash },
      { label: 'Open Debug / Watch (SWD)', icon: <Bug className="w-3.5 h-3.5 text-[#CC0000]" />, action: () => { setBottomTab('debug'); setBottomCollapsed(false); } },
      { label: 'Configure Probe...', icon: <Settings className="w-3.5 h-3.5 text-[#57606a]" />, action: () => setSettingsOpen(true) },
      { label: 'Board View / Pin Planner', icon: <Cpu className="w-3.5 h-3.5 text-[#57606a]" />, action: () => { setInspectorCollapsed(false); setInspectorTab('board'); } },
    ],
    Tools: [
      {
        label: 'Auto-Detect Toolchain',
        icon: <ScanSearch className="w-3.5 h-3.5 text-[#57606a]" />,
        action: async () => {
          try {
            const det = await api.detectToolchain();
            pushLocalLog(
              'output',
              'info',
              `[Toolchain] ${det.platform}: CCS=${det.detected.ccs ? 'found' : 'missing'}, tiarmclang=${det.detected.tiarmclang ? 'found' : 'missing'}, sysconfig_cli=${det.detected.sysconfig ? 'found' : 'missing'}, SDK=${det.detected.sdk ? 'found' : 'missing'}, J-Link=${det.detected.jlink ? 'found' : 'missing'}, OpenOCD=${det.detected.openocd ? 'found' : 'missing'}.`
            );
          } catch (err) {
            pushLocalLog('output', 'stderr', `Toolchain scan failed: ${err instanceof Error ? err.message : String(err)}`);
          }
          setBottomTab('output');
          setBottomCollapsed(false);
        },
      },
      {
        label: 'Refresh Project Files',
        icon: <RefreshCw className="w-3.5 h-3.5 text-[#57606a]" />,
        action: () => {
          setDiskRefresh((n) => n + 1);
          setViewMode('code');
          pushLocalLog('output', 'info', 'Refreshed workspace file explorer.');
        },
      },
    ],
    Window: [
      { label: 'Focus Properties Tab', icon: <SlidersHorizontal className="w-3.5 h-3.5 text-[#57606a]" />, action: () => { setInspectorCollapsed(false); setInspectorTab('properties'); } },
      { label: 'Focus Board View Tab', icon: <Cpu className="w-3.5 h-3.5 text-[#57606a]" />, action: () => { setInspectorCollapsed(false); setInspectorTab('board'); } },
      { label: 'Open Output Panel', icon: <FileText className="w-3.5 h-3.5 text-[#57606a]" />, action: () => { setBottomTab('output'); setBottomCollapsed(false); } },
      { label: 'Open Terminal', icon: <Terminal className="w-3.5 h-3.5 text-[#57606a]" />, action: () => { setBottomTab('terminal'); setBottomCollapsed(false); } },
      { label: 'Open Problems', icon: <AlertTriangle className="w-3.5 h-3.5 text-[#57606a]" />, action: () => { setBottomTab('problems'); setBottomCollapsed(false); } },
      { label: 'Open Debug / Watch', icon: <Bug className="w-3.5 h-3.5 text-[#CC0000]" />, action: () => { setBottomTab('debug'); setBottomCollapsed(false); } },
      { label: 'Open Live Telemetry', icon: <Activity className="w-3.5 h-3.5 text-[#57606a]" />, action: () => { setBottomTab('telemetry'); setBottomCollapsed(false); } },
    ],
    Help: [
      {
        label: 'Target Datasheet Info (MSPM0G3507SRHB)',
        icon: <BookOpen className="w-3.5 h-3.5 text-[#57606a]" />,
        action: () => {
          pushLocalLog(
            'output',
            'info',
            `${MCU_INFO.boardName} · ${MCU_INFO.core} · ${MCU_INFO.maxFreqMhz} MHz MCLK / 40 MHz ULPCLK · 128 KB Flash · 32 KB SRAM · ${MCU_INFO.package}`
          );
          setBottomTab('output');
          setBottomCollapsed(false);
        },
      },
      {
        label: 'DRC & Wiring Rules Summary',
        icon: <ShieldCheck className="w-3.5 h-3.5 text-[#57606a]" />,
        action: () => {
          pushLocalLog(
            'output',
            'info',
            'DRC Rules: (1) OUT→IN direction only, (2) Strict signal domain match (analog, digital, clock, power, isr, comm; GND allowed on analog negative ref), (3) Single driver per input, (4) Unique physical PA* pin & peripheral instance, (5) Exact MSPM0G3507SRHB IOMUX_PINCMx_PF_* validation.'
          );
          setBottomTab('output');
          setBottomCollapsed(false);
        },
      },
    ],
  };

  if (loading) {
    return (
      <div className="h-screen w-screen flex items-center justify-center bg-[#f6f8fa] text-[#000000] text-[13px]">
        Initializing MSP Low Code Studio workspace...
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="h-screen w-screen flex items-center justify-center bg-[#f6f8fa] p-6">
        <div className="max-w-md border border-[#CC0000] bg-white p-5 space-y-2 text-[13px]">
          <div className="font-semibold text-[#CC0000]">Backend Connection Error</div>
          <p className="text-[#57606a]">{loadError}</p>
        </div>
      </div>
    );
  }

  const flashLabel =
    metrics.flashUsedBytes !== null
      ? `${(metrics.flashUsedBytes / 1024).toFixed(1)} KB / 128 KB (${((metrics.flashUsedBytes / metrics.flashTotalBytes) * 100).toFixed(1)}%)`
      : '— / 128 KB';
  const sramLabel =
    metrics.sramUsedBytes !== null
      ? `${(metrics.sramUsedBytes / 1024).toFixed(1)} KB / 32 KB (${((metrics.sramUsedBytes / metrics.sramTotalBytes) * 100).toFixed(1)}%)`
      : '— / 32 KB';

  const getExampleCategoryIcon = (cat: ExampleCategoryId): React.ReactNode => {
    const cls = 'w-3.5 h-3.5 text-[#57606a] shrink-0';
    switch (cat) {
      case 'basics':
        return <Lightbulb className={cls} />;
      case 'analog_dsp':
        return <Waves className={cls} />;
      case 'logic_timing':
        return <ToggleLeft className={cls} />;
      case 'protocols':
        return <Radio className={cls} />;
      case 'advanced':
        return <Wrench className={cls} />;
    }
  };

  const getExampleItemIcon = (id: string): React.ReactNode => {
    const cls = 'w-3.5 h-3.5 shrink-0';
    if (id.includes('blink')) return <Lightbulb className={`${cls} text-[#9a6700]`} />;
    if (id.includes('button')) return <ToggleLeft className={`${cls} text-[#1a7f37]`} />;
    if (id.includes('uart')) return <Terminal className={`${cls} text-[#0b7285]`} />;
    if (id.includes('adc') || id.includes('opa')) return <Gauge className={`${cls} text-[#b85c1b]`} />;
    if (id.includes('pwm') || id.includes('pot')) return <Activity className={`${cls} text-[#1a7f37]`} />;
    if (id.includes('comp')) return <GitCompareArrows className={`${cls} text-[#b85c1b]`} />;
    if (id.includes('dac')) return <AudioWaveform className={`${cls} text-[#b85c1b]`} />;
    if (id.includes('logic')) return <Binary className={`${cls} text-[#1a7f37]`} />;
    if (id.includes('systick') || id.includes('rtc')) return <CalendarClock className={`${cls} text-[#1f6feb]`} />;
    if (id.includes('i2c') || id.includes('spi') || id.includes('canfd')) return <Radio className={`${cls} text-[#0b7285]`} />;
    if (id.includes('dma')) return <ArrowLeftRight className={`${cls} text-[#1f6feb]`} />;
    if (id.includes('motor') || id.includes('foc')) return <Calculator className={`${cls} text-[#8250df]`} />;
    return <Cpu className={`${cls} text-[#CC0000]`} />;
  };

  return (
    <div
      className="h-screen w-screen flex flex-col bg-[#f6f8fa] text-[#000000] overflow-hidden"
      onClick={() => {
        if (openMenu) setOpenMenu(null);
        if (examplesSubmenuOpen) setExamplesSubmenuOpen(false);
      }}
    >
      {/* 1. Unified Single-Row Header — Solid Brand Red (#CC0000) */}
      <header className="h-9 bg-[#CC0000] border-b border-[#990000] px-3 flex items-center justify-between gap-3 shrink-0 select-none relative z-30">
        {/* Left: Brand Identity + Menu Items in one single row */}
        <div className="flex items-center min-w-0">
          <div className="flex items-center gap-2 pr-3 mr-2 border-r border-white/25 text-[12.5px] font-semibold text-white whitespace-nowrap shrink-0">
            <Cpu className="w-4 h-4 text-white shrink-0" />
            <span>MSP Low Code Studio</span>
          </div>

          <nav className="flex items-center gap-0.5">
            {MENU_ITEMS.map((item) => (
              <div key={item} className="relative" onClick={(e) => e.stopPropagation()}>
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenu(openMenu === item ? null : item);
                    setExamplesSubmenuOpen(false);
                  }}
                  className={`px-2 py-1 text-[12px] text-white hover:bg-[#990000] whitespace-nowrap cursor-pointer ${
                    openMenu === item ? 'bg-[#990000] font-medium' : ''
                  }`}
                >
                  {item}
                </button>
                {openMenu === item && (
                  <div className="absolute left-0 top-full mt-px min-w-[230px] border border-[#d0d7de] bg-white shadow-[0_4px_12px_rgba(0,0,0,0.16)] py-1 z-40">
                    {menuActions[item].map((act, idx) => (
                      <React.Fragment key={act.label}>
                        <button
                          type="button"
                          onClick={() => {
                            setOpenMenu(null);
                            setExamplesSubmenuOpen(false);
                            act.action();
                          }}
                          className="w-full flex items-center gap-2.5 text-left px-3 py-1.5 text-[12px] text-[#000000] hover:bg-[#fdecec] hover:text-[#CC0000] cursor-pointer whitespace-nowrap"
                        >
                          {act.icon}
                          <span>{act.label}</span>
                        </button>
                        {/* File > Examples cascading submenu */}
                        {item === 'File' && idx === 1 && (
                          <div
                            className="relative"
                            onMouseEnter={() => setExamplesSubmenuOpen(true)}
                          >
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setExamplesSubmenuOpen((v) => !v);
                              }}
                              className={`w-full flex items-center justify-between gap-2.5 text-left px-3 py-1.5 text-[12px] cursor-pointer whitespace-nowrap ${
                                examplesSubmenuOpen
                                  ? 'bg-[#fdecec] text-[#CC0000]'
                                  : 'text-[#000000] hover:bg-[#fdecec] hover:text-[#CC0000]'
                              }`}
                            >
                              <span className="flex items-center gap-2.5">
                                <Layers className="w-3.5 h-3.5 text-[#57606a]" />
                                <span>Examples</span>
                              </span>
                              <ChevronRight className="w-3.5 h-3.5 text-[#57606a]" />
                            </button>
                            {examplesSubmenuOpen && (
                              <div className="absolute left-full top-[-4px] ml-px w-[320px] max-h-[75vh] overflow-y-auto border border-[#d0d7de] bg-white shadow-[0_6px_18px_rgba(0,0,0,0.18)] py-1 z-50">
                                {EXAMPLE_CATEGORIES.map((cat, catIdx) => {
                                  const items = EXAMPLE_PRESETS.filter((p) => p.category === cat.id);
                                  return (
                                    <div key={cat.id} className={catIdx > 0 ? 'border-t border-[#eaeef2] mt-1 pt-1' : ''}>
                                      <div className="px-3 py-1 flex items-center gap-2 text-[10.5px] font-semibold uppercase tracking-wide text-[#57606a] bg-[#f6f8fa]">
                                        {getExampleCategoryIcon(cat.id)}
                                        <span className="truncate">{cat.label}</span>
                                      </div>
                                      {items.map((preset) => (
                                        <button
                                          key={preset.id}
                                          type="button"
                                          onClick={() => handleLoadExample(preset)}
                                          title={`${preset.summary}\nPeripherals: ${preset.peripherals.join(', ')}`}
                                          className="w-full flex items-start gap-2.5 text-left px-3 py-1.5 hover:bg-[#fdecec] group cursor-pointer"
                                        >
                                          <span className="mt-0.5">{getExampleItemIcon(preset.id)}</span>
                                          <span className="min-w-0 flex-1">
                                            <span className="block text-[12px] text-[#000000] group-hover:text-[#CC0000] font-medium truncate">
                                              {preset.title}
                                            </span>
                                            <span className="block text-[10.5px] text-[#57606a] font-mono truncate">
                                              {preset.peripherals.join(' · ')}
                                            </span>
                                          </span>
                                        </button>
                                      ))}
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        )}
                      </React.Fragment>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </nav>
        </div>

        {/* Right: Active Project Selector with Folder Icon */}
        <button
          type="button"
          onClick={() => setProjectsOpen(true)}
          title="Switch or manage project"
          className="inline-flex items-center gap-1.5 px-2 py-1 text-[11.5px] font-mono text-white/95 hover:text-white hover:bg-[#990000] border border-white/25 whitespace-nowrap shrink-0 max-w-[260px] cursor-pointer"
        >
          <FolderOpen className="w-3.5 h-3.5 text-white shrink-0" />
          <span className="truncate">{activeProject?.name || 'Untitled.mlc'}</span>
        </button>
      </header>

      {/* 2. Primary Toolbar (Target left | EXACTLY 3 segmented center | EXACTLY 3 controls right) */}
      <div className="h-11 bg-[#f6f8fa] border-b border-[#d0d7de] px-3 flex items-center justify-between gap-4 shrink-0">
        {/* Left: Target label */}
        <div className="text-[12px] font-medium text-[#000000] whitespace-nowrap truncate">
          Target: {MCU_INFO.boardName} ({MCU_INFO.maxFreqMhz} MHz)
        </div>

        {/* Center: EXACTLY 3 segmented buttons */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={() => setViewMode('node')}
            className={`relative inline-flex items-center gap-1.5 px-3 py-1 text-[12px] font-medium border whitespace-nowrap cursor-pointer ${
              viewMode === 'node'
                ? 'z-10 bg-[#CC0000] border-[#CC0000] text-white'
                : 'bg-[#eef1f5] border-[#d0d7de] text-[#57606a] hover:z-20 hover:border-[#CC0000] hover:text-[#CC0000] hover:bg-[#fdecec]'
            }`}
          >
            <Network className="w-3.5 h-3.5" />
            Node
          </button>
          <button
            type="button"
            onClick={() => setViewMode('split')}
            className={`relative -ml-px inline-flex items-center gap-1.5 px-3 py-1 text-[12px] font-medium border whitespace-nowrap cursor-pointer ${
              viewMode === 'split'
                ? 'z-10 bg-[#CC0000] border-[#CC0000] text-white'
                : 'bg-[#eef1f5] border-[#d0d7de] text-[#57606a] hover:z-20 hover:border-[#CC0000] hover:text-[#CC0000] hover:bg-[#fdecec]'
            }`}
          >
            <Columns2 className="w-3.5 h-3.5" />
            Split
          </button>
          <button
            type="button"
            onClick={() => setViewMode('code')}
            className={`relative -ml-px inline-flex items-center gap-1.5 px-3 py-1 text-[12px] font-medium border whitespace-nowrap cursor-pointer ${
              viewMode === 'code'
                ? 'z-10 bg-[#CC0000] border-[#CC0000] text-white'
                : 'bg-[#eef1f5] border-[#d0d7de] text-[#57606a] hover:z-20 hover:border-[#CC0000] hover:text-[#CC0000] hover:bg-[#fdecec]'
            }`}
          >
            <Code2 className="w-3.5 h-3.5" />
            Code
          </button>
        </div>

        {/* Right: Build | Flash | Debug | Settings gear */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleBuild}
            disabled={building || flashing}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[12px] font-medium border border-transparent hover:border-[#d0d7de] hover:bg-white hover:text-[#CC0000] text-[#000000] disabled:opacity-50 disabled:cursor-not-allowed disabled:pointer-events-none whitespace-nowrap cursor-pointer"
          >
            <Hammer className="w-3.5 h-3.5" />
            {building ? 'Building...' : 'Build'}
          </button>
          <button
            type="button"
            onClick={handleFlash}
            disabled={building || flashing}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[12px] font-medium border border-transparent hover:border-[#CC0000] hover:bg-[#fdecec] hover:text-[#CC0000] text-[#000000] disabled:opacity-50 disabled:cursor-not-allowed disabled:pointer-events-none whitespace-nowrap cursor-pointer"
          >
            <ArrowDownCircle className="w-3.5 h-3.5" />
            {flashing ? 'Flashing...' : 'Flash'}
          </button>
          <button
            type="button"
            onClick={() => {
              setBottomTab('debug');
              setBottomCollapsed(false);
              setInspectorCollapsed(false);
              setInspectorTab('debug');
              if (!debugSnapshot?.connected) {
                handleDebugConnect();
              }
            }}
            title="Visual JTAG/SWD Block Debugger"
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[12px] font-medium border whitespace-nowrap cursor-pointer ${
              debugSnapshot?.connected
                ? 'border-[#1a7f37] bg-[#dafbe1] text-[#116329]'
                : 'border-transparent hover:border-[#CC0000] hover:bg-[#fdecec] hover:text-[#CC0000] text-[#000000]'
            }`}
          >
            <Bug className="w-3.5 h-3.5" />
            {debugConnecting ? 'Attaching...' : debugSnapshot?.connected ? 'Debug Live' : 'Debug'}
          </button>
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            title="Toolchain & Probe Settings"
            aria-label="Settings"
            className="inline-flex items-center justify-center p-1.5 border border-transparent hover:border-[#d0d7de] hover:bg-white text-[#000000] hover:text-[#CC0000] cursor-pointer"
          >
            <Settings className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* 3. Main IDE Workspace */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Left Sidebar: Component Catalog (collapsible with vertical label rail) */}
        {catalogCollapsed ? (
          <aside className="w-8 shrink-0 bg-[#f6f8fa] border-r border-[#d0d7de] flex flex-col items-center select-none">
            <button
              type="button"
              onClick={() => setCatalogCollapsed(false)}
              title="Expand Component Catalog"
              aria-label="Expand Component Catalog"
              className="w-full flex-1 flex flex-col items-center pt-2 pb-4 gap-3 text-[#57606a] hover:text-[#CC0000] hover:bg-[#eaeef2] cursor-pointer"
            >
              <PanelLeftOpen className="w-4 h-4 shrink-0" />
              <span
                style={{ writingMode: 'vertical-rl' }}
                className="rotate-180 text-[11px] font-semibold tracking-wider uppercase whitespace-nowrap"
              >
                Component Catalog
              </span>
            </button>
          </aside>
        ) : (
        <aside className="w-[218px] shrink-0 bg-[#f6f8fa] border-r border-[#d0d7de] flex flex-col overflow-hidden">
          <div className="px-2.5 py-1.5 border-b border-[#e8ecf0] flex items-center justify-between gap-2">
            <span className="text-[12px] font-semibold text-[#000000] truncate">Component Catalog</span>
            <button
              type="button"
              onClick={() => setCatalogCollapsed(true)}
              title="Collapse Component Catalog"
              aria-label="Collapse Component Catalog"
              className="p-1 text-[#57606a] hover:text-[#CC0000] hover:bg-[#eaeef2] cursor-pointer shrink-0"
            >
              <PanelLeftClose className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="p-2 border-b border-[#e8ecf0]">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#57606a] absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={catalogSearch}
                onChange={(e) => setCatalogSearch(e.target.value)}
                placeholder="Search components..."
                className="w-full pl-7 pr-2 py-1 text-[12px] border border-[#d0d7de] bg-white focus:outline-none focus:border-[#CC0000]"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto py-1">
            {filteredByCategory.map((cat) => {
              const isOpen = catalogSearch.trim().length > 0 || expandedCats[cat.id];
              return (
                <div key={cat.id} className="select-none">
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedCats((prev) => ({ ...prev, [cat.id]: !prev[cat.id] }))
                    }
                    className="w-full flex items-center gap-1.5 px-2.5 py-1.5 text-[12px] text-[#000000] hover:bg-[#eaeef2] cursor-pointer"
                  >
                    {isOpen ? (
                      <ChevronDown className="w-3 h-3 text-[#57606a] shrink-0" />
                    ) : (
                      <ChevronRight className="w-3 h-3 text-[#57606a] shrink-0" />
                    )}
                    {CATEGORY_ICONS[cat.id]}
                    <span className="truncate font-medium">{cat.label}</span>
                  </button>
                  {isOpen && (
                    <div className="pl-5 pr-1 pb-1 space-y-0.5">
                      {cat.items.map((item) => (
                        <button
                          key={item.type}
                          type="button"
                          draggable
                          onDragStart={(e) => {
                            e.dataTransfer.setData('application/mlc-component', item.type);
                            e.dataTransfer.effectAllowed = 'copy';
                          }}
                          onClick={() => addComponentAt(item.type)}
                          title={`${item.description} (Click or drag onto canvas)`}
                          className="w-full flex items-center gap-2 text-left px-2 py-1 text-[11.5px] text-[#000000] hover:bg-[#fdecec] hover:text-[#CC0000] cursor-pointer"
                        >
                          {renderComponentIcon(item.symbol)}
                          <span className="truncate">{item.name}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </aside>
        )}

        {/* Center Pane: Node | Split | Code */}
        <div ref={centerPaneRef} className="flex-1 flex min-w-0 min-h-0 overflow-hidden">
          {(viewMode === 'node' || viewMode === 'split') && (
            <div
              style={viewMode === 'split' ? { width: `${splitRatio * 100}%` } : { width: '100%' }}
              className="h-full min-w-0 flex"
            >
              <SchematicCanvas
                graph={graph}
                tool={tool}
                selectedNodeId={selectedNodeId}
                selectedEdgeId={selectedEdgeId}
                conflictPins={conflictPins}
                errorEdgeIds={drcReport.errorEdgeIds}
                warningEdgeIds={drcReport.warningEdgeIds}
                errorNodeIds={drcReport.errorNodeIds}
                warningNodeIds={drcReport.warningNodeIds}
                onChangeTool={setTool}
                onSelectNode={(id) => {
                  setSelectedNodeId(id);
                  if (id) {
                    setInspectorTab(debugModeActive ? 'debug' : 'properties');
                  }
                }}
                onSelectEdge={(id) => {
                  setSelectedEdgeId(id);
                  if (id) setInspectorTab('properties');
                }}
                onUpdateGraph={updateGraph}
                canUndo={canUndo}
                canRedo={canRedo}
                onUndo={handleUndo}
                onRedo={handleRedo}
                onDropComponent={addComponentAt}
                onWireRejected={(msg) => {
                  pushLocalLog('output', 'stderr', `[DRC Blocked] ${msg}`);
                }}
                onProbeInspect={(target) => {
                  pushLocalLog('telemetry', 'info', `[Probe] ${target.label} — ${target.info}`);
                  setBottomTab('telemetry');
                  setBottomCollapsed(false);
                }}
                debugSnapshot={debugSnapshot}
                debugBreakpoints={debugBreakpoints}
                debugBlockInfoById={blockDebugAnalysis.byNodeId}
                debugShowSteps={debugModeActive && !bottomCollapsed ? true : Boolean(debugSnapshot?.connected || inspectorTab === 'debug')}
                debugDetailedOverlays={debugDetailedOverlays}
              />
            </div>
          )}

          {viewMode === 'split' && (
            <div
              onMouseDown={startSplitResize}
              className="w-[4px] bg-[#d0d7de] hover:bg-[#CC0000] cursor-col-resize shrink-0 transition-colors"
              title="Drag to resize split pane"
            />
          )}

          {(viewMode === 'split' || viewMode === 'code') && (
            <div
              style={viewMode === 'split' ? { width: `${(1 - splitRatio) * 100}%` } : { width: '100%' }}
              className="h-full min-w-0 flex"
            >
              <CodePreviewPanel
                projectId={activeProject?.id ?? null}
                projectName={activeProject?.name ?? 'mspm0_project.mlc'}
                files={generatedFiles}
                graph={graph}
                refreshSignal={diskRefresh}
              />
            </div>
          )}
        </div>

        {/* Draggable splitter & Right Sidebar: Properties / Board View (collapsible vertical rail) */}
        {inspectorCollapsed ? (
          <aside className="w-8 shrink-0 bg-[#f6f8fa] border-l border-[#d0d7de] flex flex-col items-center select-none">
            <button
              type="button"
              onClick={() => setInspectorCollapsed(false)}
              title="Expand Properties & Board View"
              aria-label="Expand Properties and Board View"
              className="w-full flex-1 flex flex-col items-center pt-2 pb-4 gap-3 text-[#57606a] hover:text-[#CC0000] hover:bg-[#eaeef2] cursor-pointer"
            >
              <PanelRightOpen className="w-4 h-4 shrink-0" />
              <span
                style={{ writingMode: 'vertical-rl' }}
                className="rotate-180 text-[11px] font-semibold tracking-wider uppercase whitespace-nowrap"
              >
                Properties · Board View
              </span>
            </button>
          </aside>
        ) : (
        <>
        <div
          onMouseDown={startInspectorResize}
          className="w-[4px] bg-[#d0d7de] hover:bg-[#CC0000] cursor-col-resize shrink-0 transition-colors"
          title="Drag to resize inspector"
        />

        <aside
          style={{ width: `${inspectorWidth}px` }}
          className="shrink-0 bg-white flex flex-col overflow-hidden"
        >
          <div className="h-9 flex items-center border-b border-[#d0d7de] bg-[#f6f8fa] shrink-0">
            <button
              type="button"
              onClick={() => setInspectorTab('properties')}
              className={`h-full flex-1 inline-flex items-center justify-center gap-1 px-1.5 text-[11.5px] font-medium border-b-2 whitespace-nowrap cursor-pointer min-w-0 ${
                inspectorTab === 'properties'
                  ? 'border-[#CC0000] text-[#000000] bg-white'
                  : 'border-transparent text-[#57606a] hover:text-[#000000]'
              }`}
            >
              <SlidersHorizontal className="w-3 h-3 shrink-0" />
              <span className="truncate">Props</span>
            </button>
            <button
              type="button"
              onClick={() => setInspectorTab('debug')}
              className={`h-full flex-1 inline-flex items-center justify-center gap-1 px-1.5 text-[11.5px] font-medium border-b-2 whitespace-nowrap cursor-pointer min-w-0 ${
                inspectorTab === 'debug'
                  ? 'border-[#CC0000] text-[#000000] bg-white'
                  : 'border-transparent text-[#57606a] hover:text-[#000000]'
              }`}
            >
              <Bug className="w-3 h-3 shrink-0" />
              <span className="truncate">Debug</span>
            </button>
            <button
              type="button"
              onClick={() => setInspectorTab('board')}
              className={`h-full flex-1 inline-flex items-center justify-center gap-1 px-1.5 text-[11.5px] font-medium border-b-2 whitespace-nowrap cursor-pointer min-w-0 ${
                inspectorTab === 'board'
                  ? 'border-[#CC0000] text-[#000000] bg-white'
                  : 'border-transparent text-[#57606a] hover:text-[#000000]'
              }`}
            >
              <Cpu className="w-3 h-3 shrink-0" />
              <span className="truncate">Board</span>
            </button>
            <button
              type="button"
              onClick={() => setInspectorCollapsed(true)}
              title="Collapse Properties, Debug & Board View"
              aria-label="Collapse Properties, Debug and Board View"
              className="h-full px-2 flex items-center justify-center border-l border-[#e8ecf0] text-[#57606a] hover:text-[#CC0000] hover:bg-[#eaeef2] cursor-pointer shrink-0"
            >
              <PanelRightClose className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex-1 min-h-0 overflow-hidden">
            {inspectorTab === 'properties' ? (
              <PropertiesPanel
                graph={graph}
                selectedNode={selectedNode}
                selectedEdge={selectedEdge}
                conflictPins={conflictPins}
                problems={allProblems}
                onUpdateNode={handleUpdateNode}
                onUpdateNodeParam={handleUpdateNodeParam}
                onDeleteNode={handleDeleteNode}
                onDeleteEdge={handleDeleteEdge}
              />
            ) : inspectorTab === 'debug' ? (
              <BlockDebugInspector
                selectedNodeId={selectedNodeId}
                blockInfo={selectedNodeId ? blockDebugAnalysis.byNodeId[selectedNodeId] : undefined}
                descriptor={selectedNodeId ? activeDebugTargetMap.find((d) => d.nodeId === selectedNodeId) : undefined}
                snapshot={debugSnapshot}
                connected={Boolean(debugSnapshot?.connected)}
                hasBreakpoint={Boolean(selectedNodeId && debugBreakpoints.has(selectedNodeId))}
                onToggleBreakpoint={handleToggleBreakpoint}
                onControl={handleDebugControl}
                onSelectNode={(nodeId) => {
                  setSelectedNodeId(nodeId);
                  setSelectedEdgeId(null);
                  setInspectorCollapsed(false);
                  setInspectorTab('debug');
                }}
                onOpenCode={() => setViewMode((m) => (m === 'node' ? 'split' : m))}
              />
            ) : (
              <BoardView
                assignments={pinAssignments}
                conflicts={localConflicts}
                cliProblems={cliProblems}
                selectedPin={selectedBoardPin}
                validating={validatingPins}
                onSelectPin={(pinName) => {
                  setSelectedBoardPin(pinName);
                  const matchingNode = graph.nodes.find(
                    (n) => String(n.pin || n.params.pin || '').toUpperCase() === pinName
                  );
                  if (matchingNode) {
                    setSelectedNodeId(matchingNode.id);
                    setSelectedEdgeId(null);
                  }
                }}
                onValidatePins={handleValidatePins}
              />
            )}
          </div>
        </aside>
        </>
        )}
      </div>

      {/* 4. Bottom Panel (Output, Terminal, Problems, Live Telemetry) */}
      <div className="border-t border-[#d0d7de] bg-white shrink-0 flex flex-col">
        <div className="h-8 bg-[#f6f8fa] border-b border-[#e8ecf0] px-2 flex items-center justify-between">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => {
                setBottomTab('output');
                setBottomCollapsed(false);
              }}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[12px] border-b-2 cursor-pointer whitespace-nowrap ${
                bottomTab === 'output' && !bottomCollapsed
                  ? 'border-[#CC0000] text-[#000000] font-medium'
                  : 'border-transparent text-[#57606a] hover:text-[#000000]'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              Output
            </button>
            <button
              type="button"
              onClick={() => {
                setBottomTab('terminal');
                setBottomCollapsed(false);
              }}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[12px] border-b-2 cursor-pointer whitespace-nowrap ${
                bottomTab === 'terminal' && !bottomCollapsed
                  ? 'border-[#CC0000] text-[#000000] font-medium'
                  : 'border-transparent text-[#57606a] hover:text-[#000000]'
              }`}
            >
              <Terminal className="w-3.5 h-3.5" />
              Terminal
            </button>
            <button
              type="button"
              onClick={() => {
                setBottomTab('problems');
                setBottomCollapsed(false);
              }}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[12px] border-b-2 cursor-pointer whitespace-nowrap ${
                bottomTab === 'problems' && !bottomCollapsed
                  ? 'border-[#CC0000] text-[#000000] font-medium'
                  : 'border-transparent text-[#57606a] hover:text-[#000000]'
              }`}
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              Problems{allProblems.length > 0 ? ` (${allProblems.length})` : ''}
            </button>
            <button
              type="button"
              onClick={() => {
                setBottomTab('debug');
                setBottomCollapsed(false);
              }}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[12px] border-b-2 cursor-pointer whitespace-nowrap ${
                bottomTab === 'debug' && !bottomCollapsed
                  ? 'border-[#CC0000] text-[#000000] font-medium'
                  : 'border-transparent text-[#57606a] hover:text-[#000000]'
              }`}
            >
              <Bug className="w-3.5 h-3.5" />
              Debug / Watch{debugSnapshot?.connected ? ' ●' : ''}
            </button>
            <button
              type="button"
              onClick={() => {
                setBottomTab('telemetry');
                setBottomCollapsed(false);
              }}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[12px] border-b-2 cursor-pointer whitespace-nowrap ${
                bottomTab === 'telemetry' && !bottomCollapsed
                  ? 'border-[#CC0000] text-[#000000] font-medium'
                  : 'border-transparent text-[#57606a] hover:text-[#000000]'
              }`}
            >
              <Activity className="w-3.5 h-3.5" />
              Live Telemetry
            </button>
          </div>
          <button
            type="button"
            onClick={() => setBottomCollapsed((c) => !c)}
            className="p-1 text-[#57606a] hover:text-[#000000] cursor-pointer"
            aria-label={bottomCollapsed ? 'Expand bottom panel' : 'Collapse bottom panel'}
          >
            {bottomCollapsed ? <Plus className="w-3.5 h-3.5" /> : <Minus className="w-3.5 h-3.5" />}
          </button>
        </div>

        {!bottomCollapsed && (
          bottomTab === 'debug' ? (
            <DebugWatchPanel
              probe={settings?.defaultProbe || 'jlink'}
              connected={Boolean(debugSnapshot?.connected)}
              connecting={debugConnecting}
              polling={debugPolling}
              pollIntervalMs={debugPollIntervalMs}
              targetMap={activeDebugTargetMap}
              blockInfoById={blockDebugAnalysis.byNodeId}
              executionSteps={blockDebugAnalysis.executionSteps}
              selectedNodeId={selectedNodeId}
              snapshot={debugSnapshot}
              readiness={debugReadiness}
              symbolCount={debugSymbolCount}
              elfExists={debugElfExists}
              mapExists={debugMapExists}
              breakpoints={debugBreakpoints}
              detailedOverlays={debugDetailedOverlays}
              error={debugError}
              onChangePollInterval={setDebugPollIntervalMs}
              onTogglePolling={() => setDebugPolling((p) => !p)}
              onToggleDetailedOverlays={() => setDebugDetailedOverlays((v) => !v)}
              onConnect={handleDebugConnect}
              onDisconnect={handleDebugDisconnect}
              onPollOnce={handleDebugPollOnce}
              onControl={handleDebugControl}
              onToggleBreakpoint={handleToggleBreakpoint}
              onSelectNode={(nodeId) => {
                setSelectedNodeId(nodeId);
                setSelectedEdgeId(null);
                setInspectorCollapsed(false);
                setInspectorTab('debug');
              }}
            />
          ) : bottomTab === 'telemetry' ? (
            <LiveTelemetryPanel
              logs={filteredLogs}
              defaultPort={settings?.uartPort || ''}
              defaultBaud={settings?.uartBaud || 115200}
              onPushLog={(stream, text) => pushLocalLog('telemetry', stream, text)}
              onClearLogs={() => setLogs((prev) => prev.filter((l) => l.channel !== 'telemetry'))}
            />
          ) : (
            <div className="h-[104px] overflow-y-auto px-3 py-1.5 font-mono text-[11.5px] leading-[1.55] bg-white">
              {bottomTab === 'problems' ? (
                allProblems.length === 0 ? (
                  <div className="text-[#57606a]">No pin conflicts or compiler problems reported.</div>
                ) : (
                  <div className="space-y-0.5">
                    {allProblems.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          if (p.edgeId) {
                            setSelectedEdgeId(p.edgeId);
                            setSelectedNodeId(null);
                            setInspectorTab('properties');
                          } else if (p.nodeId) {
                            setSelectedNodeId(p.nodeId);
                            setSelectedEdgeId(null);
                            setInspectorTab('properties');
                          } else if (p.pin) {
                            setSelectedBoardPin(p.pin);
                            setInspectorTab('board');
                          }
                        }}
                        className={`w-full text-left flex items-start gap-2 px-1 py-0.5 hover:bg-[#f6f8fa] cursor-pointer ${
                          p.severity === 'error' ? 'text-[#cf222e]' : p.severity === 'warning' ? 'text-[#bc4c00]' : 'text-[#57606a]'
                        }`}
                      >
                        <span className="uppercase text-[10px] font-semibold shrink-0">[{p.source}]</span>
                        <span>
                          {p.file ? `${p.file}${p.line ? `:${p.line}` : ''}: ` : ''}
                          {p.message}
                        </span>
                      </button>
                    ))}
                  </div>
                )
              ) : filteredLogs.length === 0 ? (
                <div className="text-[#57606a]">
                  Target: {MCU_INFO.boardName} | Ready. Click Build to invoke local CCS 21.0.0 toolchain.
                </div>
              ) : (
                <div className="space-y-0.5">
                  {filteredLogs.map((l) => (
                    <div
                      key={l.id}
                      className={
                        l.stream === 'error' || l.stream === 'stderr'
                          ? 'text-[#cf222e]'
                          : l.stream === 'warning'
                            ? 'text-[#bc4c00]'
                            : l.stream === 'success'
                              ? 'text-[#1a7f37] font-medium'
                              : l.stream === 'info'
                                ? 'text-[#0969da]'
                                : l.stream === 'command'
                                  ? 'text-[#374151]'
                                  : 'text-[#4b5563]'
                      }
                    >
                      {l.text}
                    </div>
                  ))}
                  <div ref={logEndRef} />
                </div>
              )}
            </div>
          )
        )}
      </div>

      {/* 5. Compact Status Bar */}
      <footer className="h-6 bg-[#f6f8fa] border-t border-[#d0d7de] px-3 flex items-center justify-between text-[11px] text-[#57606a] tabular-nums shrink-0">
        <div className="flex items-center gap-4 truncate">
          <span className="inline-flex items-center gap-1.5">
            {(building || flashing) && (
              <Loader2 className="w-3 h-3 animate-spin text-[#0969da] shrink-0" aria-hidden="true" />
            )}
            <span>Build:</span>{' '}
            <strong
              className={
                building || flashing
                  ? 'text-[#0969da]'
                  : metrics.status === 'SUCCESS'
                    ? 'text-[#1a7f37]'
                    : metrics.status === 'FAILED' || metrics.status === 'TOOLCHAIN_MISSING'
                      ? 'text-[#CC0000]'
                      : 'text-[#000000]'
              }
            >
              {flashing ? 'FLASHING' : building ? 'BUILDING' : metrics.status}
            </strong>
          </span>
          <span>Flash: {flashLabel}</span>
          <span>SRAM: {sramLabel}</span>
          <span>
            Probe: {settings ? PROBE_LABEL[settings.defaultProbe] : '—'} · {settings ? `${settings.swdClockKhz} kHz` : '—'}
          </span>
        </div>
        <div className="flex items-center gap-4 shrink-0">
          <span>{wsConnected ? 'Backend Connected' : 'Backend Reconnecting'}</span>
          <span>Zoom: {Math.round(graph.viewport.zoom * 100)}%</span>
        </div>
      </footer>

      {/* Modals */}
      {settings && (
        <SettingsModal
          open={settingsOpen}
          settings={settings}
          onClose={() => setSettingsOpen(false)}
          onSaved={setSettings}
        />
      )}
      <ProjectModal
        open={projectsOpen}
        projects={projects}
        activeProjectId={activeProject?.id ?? null}
        onClose={() => setProjectsOpen(false)}
        onOpenProject={handleOpenProject}
        onCreateProject={handleCreateProject}
        onDeleteProject={handleDeleteProject}
      />
      <ExampleProjectModal
        preset={pendingExample}
        onClose={() => setPendingExample(null)}
        onConfirm={handleConfirmCreateFromExample}
      />
    </div>
  );
}
