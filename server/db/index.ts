import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { eq } from 'drizzle-orm';
import path from 'node:path';
import { createStarterSchematic, MCU_INFO } from '../../shared/catalog.ts';
import { extractPinAssignments, generateProjectCode } from '../../shared/generator.ts';
import * as schema from './schema.ts';
import { ensureDir, resolveSafeSubpath, writeProjectFilesToDisk } from '../workspace.ts';

const dataDir = path.resolve(process.cwd(), 'data');
const defaultWorkspaceDir = path.resolve(process.cwd(), 'workspace');
ensureDir(dataDir);
ensureDir(defaultWorkspaceDir);

const dbFile = path.join(dataDir, 'msp_low_code_studio.db');
export const sqlite = new Database(dbFile);
sqlite.pragma('journal_mode = WAL');
sqlite.pragma('foreign_keys = ON');

export const db = drizzle(sqlite, { schema });

export function initDatabase(): void {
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

  const now = new Date().toISOString();
  const existingSettings = db.select().from(schema.settings).where(eq(schema.settings.id, 1)).get();
  if (!existingSettings) {
    db.insert(schema.settings)
      .values({
        id: 1,
        ccsPath: '',
        sdkPath: '',
        sysconfigPath: '',
        workspaceDir: defaultWorkspaceDir,
        defaultProbe: 'jlink',
        swdClockKhz: 4000,
        jlinkPath: '',
        openocdPath: '',
        dslitePath: '',
        bslCliPath: '',
        uartPort: '',
        uartBaud: 115200,
        updatedAt: now,
      })
      .run();
  }

  const existingProjects = db.select().from(schema.projects).all();
  if (existingProjects.length === 0) {
    const starterId = 'mspm0g3507_industrial_io';
    const starterSlug = 'mspm0g3507_industrial_io';
    const starterName = 'mspm0g3507_industrial_io.mlc';
    const projectDir = resolveSafeSubpath(defaultWorkspaceDir, starterSlug);
    const starterGraph = createStarterSchematic();
    const generated = generateProjectCode(starterName, starterGraph);
    const pins = extractPinAssignments(starterId, starterGraph);

    db.insert(schema.projects)
      .values({
        id: starterId,
        name: starterName,
        slug: starterSlug,
        targetMcu: MCU_INFO.partNumber,
        workspacePath: projectDir,
        lastOpenedAt: now,
        createdAt: now,
      })
      .run();

    db.insert(schema.schematics)
      .values({
        projectId: starterId,
        graphJson: JSON.stringify(starterGraph),
        updatedAt: now,
      })
      .run();

    for (const p of pins) {
      db.insert(schema.pinAssignments)
        .values({
          projectId: starterId,
          pinName: p.pinName,
          peripheral: p.peripheral,
          signal: p.signal,
          direction: p.direction,
          label: p.label,
          isLocked: p.isLocked,
        })
        .run();
    }

    writeProjectFilesToDisk(projectDir, starterGraph, generated);
  }
}
