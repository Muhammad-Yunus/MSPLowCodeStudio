import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

export const settings = sqliteTable('settings', {
  id: integer('id').primaryKey(),
  ccsPath: text('ccs_path').notNull().default(''),
  sdkPath: text('sdk_path').notNull().default(''),
  sysconfigPath: text('sysconfig_path').notNull().default(''),
  workspaceDir: text('workspace_dir').notNull(),
  defaultProbe: text('default_probe').notNull().default('jlink'),
  swdClockKhz: integer('swd_clock_khz').notNull().default(4000),
  jlinkPath: text('jlink_path').notNull().default(''),
  openocdPath: text('openocd_path').notNull().default(''),
  dslitePath: text('dslite_path').notNull().default(''),
  bslCliPath: text('bsl_cli_path').notNull().default(''),
  uartPort: text('uart_port').notNull().default(''),
  uartBaud: integer('uart_baud').notNull().default(115200),
  updatedAt: text('updated_at').notNull(),
});

export const projects = sqliteTable('projects', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  targetMcu: text('target_mcu').notNull().default('MSPM0G3507SRHB'),
  workspacePath: text('workspace_path').notNull(),
  lastOpenedAt: text('last_opened_at').notNull(),
  createdAt: text('created_at').notNull(),
});

export const schematics = sqliteTable('schematics', {
  projectId: text('project_id')
    .primaryKey()
    .references(() => projects.id, { onDelete: 'cascade' }),
  graphJson: text('graph_json').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const pinAssignments = sqliteTable('pin_assignments', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  projectId: text('project_id')
    .notNull()
    .references(() => projects.id, { onDelete: 'cascade' }),
  pinName: text('pin_name').notNull(),
  peripheral: text('peripheral').notNull(),
  signal: text('signal').notNull(),
  direction: text('direction').notNull(),
  label: text('label').notNull(),
  isLocked: integer('is_locked', { mode: 'boolean' }).notNull().default(true),
});
