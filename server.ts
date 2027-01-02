import express from 'express';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { WebSocketServer, WebSocket } from 'ws';
import { desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { createBlankSchematic, createStarterSchematic, MCU_INFO } from './shared/catalog.ts';
import { runSchematicDRC } from './shared/drc.ts';
import { extractPinAssignments, generateProjectCode } from './shared/generator.ts';
import type { LogMessage, SchematicGraph, SettingsRecord } from './shared/types.ts';
import { db, initDatabase } from './server/db/index.ts';
import * as schema from './server/db/schema.ts';
import {
  checkCSyntaxWithCompiler,
  detectToolchain,
  runCcsBuild,
  runProbeFlash,
  runSysConfigValidation,
} from './server/toolchain.ts';
import {
  connectDebugSession,
  disconnectDebugSession,
  getDebugStatus,
  pollDebugSnapshot,
  runDebugControl,
  toggleDebugBreakpoint,
} from './server/debugger.ts';
import {
  assertWorkspaceOutsideApp,
  ensureDir,
  removeProjectFolderSafe,
  resolveSafeSubpath,
  sanitizeSlug,
  writeProjectFilesToDisk,
} from './server/workspace.ts';

initDatabase();

const app = express();
app.use(express.json({ limit: '4mb' }));

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws/logs' });

const clients = new Set<WebSocket>();
wss.on('connection', (ws) => {
  clients.add(ws);
  const welcome: LogMessage = {
    id: `boot-${Date.now()}`,
    timestamp: new Date().toISOString(),
    channel: 'output',
    stream: 'info',
    text: `MSP Low Code Studio backend connected (${MCU_INFO.boardName}).`,
  };
  ws.send(JSON.stringify(welcome));

  ws.on('close', () => {
    clients.delete(ws);
  });
});

function broadcastLog(msg: LogMessage): void {
  const payload = JSON.stringify(msg);
  for (const ws of clients) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(payload);
    }
  }
}

function getSettingsRow(): SettingsRecord {
  const row = db.select().from(schema.settings).where(eq(schema.settings.id, 1)).get();
  if (!row) {
    throw new Error('Settings record missing in SQLite.');
  }
  return row as SettingsRecord;
}

const settingsUpdateSchema = z.object({
  ccsPath: z.string().max(500).optional(),
  sdkPath: z.string().max(500).optional(),
  sysconfigPath: z.string().max(500).optional(),
  workspaceDir: z.string().min(1).max(500).optional(),
  defaultProbe: z.enum(['jlink', 'openocd', 'cmsis_dap', 'stlink', 'xds110', 'uart_bsl']).optional(),
  swdClockKhz: z.number().int().min(100).max(16000).optional(),
  jlinkPath: z.string().max(500).optional(),
  openocdPath: z.string().max(500).optional(),
  dslitePath: z.string().max(500).optional(),
  bslCliPath: z.string().max(500).optional(),
  uartPort: z.string().max(120).optional(),
  uartBaud: z.number().int().min(1200).max(3000000).optional(),
});

const schematicUpdateSchema = z.object({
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
      direction: z.enum(['INPUT', 'OUTPUT', 'BIDIR']).optional(),
    })
  ),
  edges: z.array(
    z.object({
      id: z.string().min(1),
      sourceNodeId: z.string().min(1),
      sourcePortId: z.string().min(1),
      targetNodeId: z.string().min(1),
      targetPortId: z.string().min(1),
      domain: z.enum(['analog', 'digital', 'clock', 'power', 'isr', 'comm']),
      label: z.string().optional(),
      waypoints: z.array(z.object({ x: z.number(), y: z.number() })).optional(),
    })
  ),
  viewport: z.object({
    x: z.number(),
    y: z.number(),
    zoom: z.number().min(0.25).max(3),
  }),
});

const createProjectSchema = z.object({
  name: z.string().min(1).max(100),
  empty: z.boolean().optional(),
  schematic: schematicUpdateSchema.optional(),
});

// ---------------- Settings API ----------------
app.get('/api/settings', (_req, res) => {
  try {
    res.json(getSettingsRow());
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load settings' });
  }
});

app.put('/api/settings', (req, res) => {
  const parsed = settingsUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid settings payload', details: parsed.error.flatten() });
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
          error: validationErr instanceof Error ? validationErr.message : 'Workspace directory must be outside the app folder.',
        });
        return;
      }
    }
    ensureDir(nextWorkspace);

    const now = new Date().toISOString();
    db.update(schema.settings)
      .set({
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
        updatedAt: now,
      })
      .where(eq(schema.settings.id, 1))
      .run();

    res.json(getSettingsRow());
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to save settings' });
  }
});

app.post('/api/settings/detect-toolchain', (_req, res) => {
  try {
    const detected = detectToolchain();
    broadcastLog({
      id: `det-${Date.now()}`,
      timestamp: new Date().toISOString(),
      channel: 'output',
      stream: 'info',
      text: `Toolchain scan complete (${detected.platform}): CCS=${detected.detected.ccs ? 'found' : 'missing'}, tiarmclang=${detected.detected.tiarmclang ? 'found' : 'missing'}, sysconfig_cli=${detected.detected.sysconfig ? 'found' : 'missing'}, SDK=${detected.detected.sdk ? 'found' : 'missing'}, J-Link=${detected.detected.jlink ? 'found' : 'missing'}, OpenOCD=${detected.detected.openocd ? 'found' : 'missing'}.`,
    });
    res.json(detected);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Toolchain scan failed' });
  }
});

// ---------------- Projects API ----------------
app.get('/api/projects', (_req, res) => {
  try {
    const list = db
      .select()
      .from(schema.projects)
      .orderBy(desc(schema.projects.lastOpenedAt))
      .all();
    res.json(list);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to list projects' });
  }
});

app.post('/api/projects', (req, res) => {
  const parsed = createProjectSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid project payload', details: parsed.error.flatten() });
    return;
  }
  try {
    const settings = getSettingsRow();
    const rawName = parsed.data.name.trim();
    const baseSlug = sanitizeSlug(rawName);
    let slug = baseSlug;
    let suffix = 1;
    while (db.select().from(schema.projects).where(eq(schema.projects.slug, slug)).get()) {
      slug = `${baseSlug}_${suffix++}`;
    }

    const displayName = rawName.endsWith('.mlc') ? rawName : `${rawName}.mlc`;
    const projectDir = resolveSafeSubpath(settings.workspaceDir, slug);
    const now = new Date().toISOString();
    const graph: SchematicGraph = parsed.data.schematic
      ? (parsed.data.schematic as SchematicGraph)
      : parsed.data.empty
        ? createBlankSchematic()
        : createStarterSchematic();
    const generated = generateProjectCode(displayName, graph);
    const pins = extractPinAssignments(slug, graph);

    db.insert(schema.projects)
      .values({
        id: slug,
        name: displayName,
        slug,
        targetMcu: MCU_INFO.partNumber,
        workspacePath: projectDir,
        lastOpenedAt: now,
        createdAt: now,
      })
      .run();

    db.insert(schema.schematics)
      .values({
        projectId: slug,
        graphJson: JSON.stringify(graph),
        updatedAt: now,
      })
      .run();

    for (const p of pins) {
      db.insert(schema.pinAssignments)
        .values({
          projectId: slug,
          pinName: p.pinName,
          peripheral: p.peripheral,
          signal: p.signal,
          direction: p.direction,
          label: p.label,
          isLocked: p.isLocked,
        })
        .run();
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
      generatedFiles: generated,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to create project' });
  }
});

app.get('/api/projects/:id', (req, res) => {
  try {
    const project = db
      .select()
      .from(schema.projects)
      .where(eq(schema.projects.id, req.params.id))
      .get();
    if (!project) {
      res.status(404).json({ error: 'Project not found' });
      return;
    }

    const now = new Date().toISOString();
    db.update(schema.projects)
      .set({ lastOpenedAt: now })
      .where(eq(schema.projects.id, project.id))
      .run();

    const sch = db
      .select()
      .from(schema.schematics)
      .where(eq(schema.schematics.projectId, project.id))
      .get();
    const graph: SchematicGraph = sch
      ? JSON.parse(sch.graphJson)
      : { nodes: [], edges: [], viewport: { x: 24, y: 18, zoom: 1 } };

    const pins = db
      .select()
      .from(schema.pinAssignments)
      .where(eq(schema.pinAssignments.projectId, project.id))
      .all();

    const generatedFiles = generateProjectCode(project.name, graph);

    res.json({
      ...project,
      lastOpenedAt: now,
      schematic: graph,
      pinAssignments: pins,
      generatedFiles,
      updatedAt: sch?.updatedAt ?? project.createdAt,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load project' });
  }
});

app.delete('/api/projects/:id', (req, res) => {
  try {
    const project = db
      .select()
      .from(schema.projects)
      .where(eq(schema.projects.id, req.params.id))
      .get();
    if (!project) {
      res.status(404).json({ error: 'Project not found' });
      return;
    }

    const settings = getSettingsRow();
    removeProjectFolderSafe(settings.workspaceDir, project.workspacePath);
    db.delete(schema.projects).where(eq(schema.projects.id, project.id)).run();
    res.json({ deleted: true, id: project.id });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to delete project' });
  }
});

app.put('/api/projects/:id/schematic', (req, res) => {
  const parsed = schematicUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid schematic payload', details: parsed.error.flatten() });
    return;
  }
  try {
    const project = db
      .select()
      .from(schema.projects)
      .where(eq(schema.projects.id, req.params.id))
      .get();
    if (!project) {
      res.status(404).json({ error: 'Project not found' });
      return;
    }

    const graph = parsed.data as SchematicGraph;
    const now = new Date().toISOString();
    const generated = generateProjectCode(project.name, graph);
    const pins = extractPinAssignments(project.id, graph);

    db.insert(schema.schematics)
      .values({ projectId: project.id, graphJson: JSON.stringify(graph), updatedAt: now })
      .onConflictDoUpdate({
        target: schema.schematics.projectId,
        set: { graphJson: JSON.stringify(graph), updatedAt: now },
      })
      .run();

    db.delete(schema.pinAssignments)
      .where(eq(schema.pinAssignments.projectId, project.id))
      .run();

    for (const p of pins) {
      db.insert(schema.pinAssignments)
        .values({
          projectId: project.id,
          pinName: p.pinName,
          peripheral: p.peripheral,
          signal: p.signal,
          direction: p.direction,
          label: p.label,
          isLocked: p.isLocked,
        })
        .run();
    }

    writeProjectFilesToDisk(project.workspacePath, graph, generated);

    res.json({
      updatedAt: now,
      pinAssignments: pins,
      generatedFiles: generated,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to save schematic' });
  }
});

app.post('/api/projects/:id/validate-pins', async (req, res) => {
  try {
    const project = db
      .select()
      .from(schema.projects)
      .where(eq(schema.projects.id, req.params.id))
      .get();
    if (!project) {
      res.status(404).json({ error: 'Project not found' });
      return;
    }
    const settings = getSettingsRow();
    const result = await runSysConfigValidation(settings, project.id, project.workspacePath, broadcastLog);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Pin validation error' });
  }
});

app.post('/api/projects/:id/build', async (req, res) => {
  try {
    const project = db
      .select()
      .from(schema.projects)
      .where(eq(schema.projects.id, req.params.id))
      .get();
    if (!project) {
      res.status(404).json({ error: 'Project not found' });
      return;
    }
    const sch = db
      .select()
      .from(schema.schematics)
      .where(eq(schema.schematics.projectId, project.id))
      .get();
    if (sch) {
      const drcStart = Date.now();
      broadcastLog({
        id: `drc-start-${Date.now()}`,
        timestamp: new Date().toISOString(),
        channel: 'output',
        stream: 'info',
        text: '[DRC] Running schematic design rule check...',
        projectId: project.id,
      });
      const graph: SchematicGraph = JSON.parse(sch.graphJson);
      const drc = runSchematicDRC(graph);
      if (drc.errors.length > 0) {
        for (const err of drc.errors) {
          broadcastLog({
            id: `drc-${Date.now()}-${err.id}`,
            timestamp: new Date().toISOString(),
            channel: 'output',
            stream: 'error',
            text: `[DRC ERROR] ${err.message}`,
            projectId: project.id,
          });
        }
        res.json({
          success: false,
          metrics: {
            status: 'FAILED',
            flashUsedBytes: null,
            flashTotalBytes: MCU_INFO.flashBytes,
            sramUsedBytes: null,
            sramTotalBytes: MCU_INFO.sramBytes,
            errors: drc.errors.length,
            warnings: drc.warnings.length,
            lastBuildAt: new Date().toISOString(),
            elfPath: null,
            hexPath: null,
          },
          problems: drc.problems,
          rawOutput: `Build aborted by DRC: ${drc.errors.length} error(s), ${drc.warnings.length} warning(s).`,
        });
        return;
      }
      broadcastLog({
        id: `drc-done-${Date.now()}`,
        timestamp: new Date().toISOString(),
        channel: 'output',
        stream: drc.warnings.length > 0 ? 'warning' : 'success',
        text: `[DRC] Passed (${Date.now() - drcStart} ms) — 0 errors, ${drc.warnings.length} warnings.`,
        projectId: project.id,
      });
    }
    const settings = getSettingsRow();
    const result = await runCcsBuild(settings, project.id, project.workspacePath, broadcastLog);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Build execution error' });
  }
});

const customCPortSchema = z.object({
  id: z.string().min(1).max(64),
  name: z.string().max(64),
  type: z.enum([
    'uint32_t',
    'int32_t',
    'uint16_t',
    'int16_t',
    'uint8_t',
    'int8_t',
    'float',
    'double',
    'bool',
    'char',
    'string',
    'void_ptr',
    'custom',
  ]),
  customType: z.string().max(100).optional(),
  arrayLen: z.number().int().min(2).max(256).optional(),
  refLabel: z.string().max(120).optional(),
});

const checkCSyntaxSchema = z.object({
  label: z.string().min(1).max(120),
  inputs: z.array(customCPortSchema).max(8),
  outputs: z.array(customCPortSchema).max(8),
  code: z.string().max(64000),
  signatureOverride: z.string().min(1).max(400).optional(),
  scopeStubs: z.array(z.string().max(300)).max(120).optional(),
});

app.post('/api/check-c-syntax', async (req, res) => {
  const parsed = checkCSyntaxSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid C syntax check payload' });
    return;
  }
  try {
    const settings = getSettingsRow();
    const result = await checkCSyntaxWithCompiler(settings, parsed.data);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Syntax check failed' });
  }
});

app.post('/api/projects/:id/flash', async (req, res) => {
  try {
    const project = db
      .select()
      .from(schema.projects)
      .where(eq(schema.projects.id, req.params.id))
      .get();
    if (!project) {
      res.status(404).json({ error: 'Project not found' });
      return;
    }
    const settings = getSettingsRow();
    const result = await runProbeFlash(settings, project.id, project.workspacePath, broadcastLog);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Flash execution error' });
  }
});

// ---------------- Visual JTAG/SWD Debug API ----------------
const debugControlSchema = z.object({
  action: z.enum(['halt', 'resume', 'step', 'reset', 'write_reg', 'write_sym']),
  address: z.number().int().nonnegative().optional(),
  symbol: z.string().min(1).max(120).optional(),
  value: z.number().int().optional(),
});

const debugBreakpointSchema = z.object({
  nodeId: z.string().min(1).max(120),
});

function loadProjectGraph(projectId: string): SchematicGraph {
  const sch = db
    .select()
    .from(schema.schematics)
    .where(eq(schema.schematics.projectId, projectId))
    .get();
  return sch ? JSON.parse(sch.graphJson) : { nodes: [], edges: [], viewport: { x: 24, y: 18, zoom: 1 } };
}

app.get('/api/projects/:id/debug/status', async (req, res) => {
  try {
    const project = db.select().from(schema.projects).where(eq(schema.projects.id, req.params.id)).get();
    if (!project) {
      res.status(404).json({ error: 'Project not found' });
      return;
    }
    const settings = getSettingsRow();
    const graph = loadProjectGraph(project.id);
    const status = await getDebugStatus(project.id, project.workspacePath, graph, settings);
    res.json(status);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load debug status' });
  }
});

app.post('/api/projects/:id/debug/connect', async (req, res) => {
  try {
    const project = db.select().from(schema.projects).where(eq(schema.projects.id, req.params.id)).get();
    if (!project) {
      res.status(404).json({ error: 'Project not found' });
      return;
    }
    const settings = getSettingsRow();
    const graph = loadProjectGraph(project.id);
    const result = await connectDebugSession(project.id, project.workspacePath, graph, settings, broadcastLog);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Debug connect error' });
  }
});

app.post('/api/projects/:id/debug/disconnect', (req, res) => {
  try {
    const project = db.select().from(schema.projects).where(eq(schema.projects.id, req.params.id)).get();
    if (!project) {
      res.status(404).json({ error: 'Project not found' });
      return;
    }
    disconnectDebugSession(project.id, broadcastLog);
    res.json({ disconnected: true });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Debug disconnect error' });
  }
});

app.post('/api/projects/:id/debug/poll', async (req, res) => {
  try {
    const project = db.select().from(schema.projects).where(eq(schema.projects.id, req.params.id)).get();
    if (!project) {
      res.status(404).json({ error: 'Project not found' });
      return;
    }
    const settings = getSettingsRow();
    const graph = loadProjectGraph(project.id);
    const result = await pollDebugSnapshot(project.id, project.workspacePath, graph, settings);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Debug poll error' });
  }
});

app.post('/api/projects/:id/debug/control', async (req, res) => {
  const parsed = debugControlSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid debug control payload' });
    return;
  }
  try {
    const project = db.select().from(schema.projects).where(eq(schema.projects.id, req.params.id)).get();
    if (!project) {
      res.status(404).json({ error: 'Project not found' });
      return;
    }
    const settings = getSettingsRow();
    const graph = loadProjectGraph(project.id);
    const result = await runDebugControl(project.id, project.workspacePath, graph, settings, parsed.data, broadcastLog);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Debug control error' });
  }
});

app.post('/api/projects/:id/debug/breakpoints', async (req, res) => {
  const parsed = debugBreakpointSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid breakpoint payload' });
    return;
  }
  try {
    const project = db.select().from(schema.projects).where(eq(schema.projects.id, req.params.id)).get();
    if (!project) {
      res.status(404).json({ error: 'Project not found' });
      return;
    }
    const settings = getSettingsRow();
    const graph = loadProjectGraph(project.id);
    const result = await toggleDebugBreakpoint(
      project.id,
      project.workspacePath,
      graph,
      settings,
      parsed.data.nodeId,
      broadcastLog
    );
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Breakpoint toggle error' });
  }
});

function classifyFileKind(name: string, dir: string): 'source' | 'header' | 'syscfg' | 'schematic' | 'build' | 'other' {
  if (dir === 'build') return 'build';
  if (name.endsWith('.c')) return 'source';
  if (name.endsWith('.h')) return 'header';
  if (name.endsWith('.syscfg')) return 'syscfg';
  if (name.endsWith('.mlc.json') || name.endsWith('.json')) return 'schematic';
  return 'other';
}

app.get('/api/projects/:id/files', (req, res) => {
  try {
    const project = db
      .select()
      .from(schema.projects)
      .where(eq(schema.projects.id, req.params.id))
      .get();
    if (!project) {
      res.status(404).json({ error: 'Project not found' });
      return;
    }
    const files: {
      name: string;
      relativePath: string;
      sizeBytes: number;
      kind: 'source' | 'header' | 'syscfg' | 'schematic' | 'build' | 'other';
      directory: string;
    }[] = [];

    const scanDir = (dirAbs: string, relDir: string) => {
      if (!fs.existsSync(dirAbs)) return;
      for (const entry of fs.readdirSync(dirAbs, { withFileTypes: true })) {
        if (entry.isDirectory()) {
          if (relDir === '' && entry.name === 'build') {
            scanDir(path.join(dirAbs, entry.name), 'build');
          }
          continue;
        }
        const stat = fs.statSync(path.join(dirAbs, entry.name));
        const relativePath = relDir ? `${relDir}/${entry.name}` : entry.name;
        files.push({
          name: entry.name,
          relativePath,
          sizeBytes: stat.size,
          kind: classifyFileKind(entry.name, relDir),
          directory: relDir,
        });
      }
    };
    scanDir(project.workspacePath, '');
    res.json({ files });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to list project files' });
  }
});

app.get('/api/projects/:id/file', (req, res) => {
  try {
    const rel = String(req.query.path || '');
    if (!rel || rel.includes('\0')) {
      res.status(400).json({ error: 'Missing or invalid file path' });
      return;
    }
    const project = db
      .select()
      .from(schema.projects)
      .where(eq(schema.projects.id, req.params.id))
      .get();
    if (!project) {
      res.status(404).json({ error: 'Project not found' });
      return;
    }
    const target = resolveSafeSubpath(project.workspacePath, rel);
    if (!fs.existsSync(target) || !fs.statSync(target).isFile()) {
      res.status(404).json({ error: 'File not found' });
      return;
    }
    const content = fs.readFileSync(target, 'utf8');
    res.json({ relativePath: rel, content });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to read file' });
  }
});

// ---------------- Real Host Serial Ports Discovery ----------------
app.get('/api/serial/ports', (_req, res) => {
  try {
    const ports: { path: string; label: string }[] = [];
    if (process.platform === 'linux' || process.platform === 'darwin') {
      const devDir = '/dev';
      if (fs.existsSync(devDir)) {
        const pattern =
          process.platform === 'darwin'
            ? /^cu\.(usb|SLAB|wch|usbmodem|usbserial)/i
            : /^(ttyACM|ttyUSB|ttyAMA)\d+$/;
        for (const name of fs.readdirSync(devDir)) {
          if (pattern.test(name)) {
            const fullPath = path.join(devDir, name);
            ports.push({ path: fullPath, label: fullPath });
          }
        }
      }
    }
    res.json({ ports, platform: process.platform });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to list serial ports' });
  }
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  const port = Number(process.env.PORT || 3000);
  server.listen(port, '0.0.0.0', () => {
    console.log(`MSP Low Code Studio server running on http://localhost:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
