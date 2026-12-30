import fs from 'node:fs';
import path from 'node:path';
import type { GeneratedFiles, SchematicGraph } from '../shared/types.ts';

export function sanitizeSlug(input: string): string {
  const base = input
    .toLowerCase()
    .replace(/\.mlc$/i, '')
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return base || 'mspm0_project';
}

export function resolveSafeSubpath(baseDir: string, childName: string): string {
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(resolvedBase, childName);
  if (resolvedTarget !== resolvedBase && !resolvedTarget.startsWith(resolvedBase + path.sep)) {
    throw new Error('Resolved path escapes configured workspace directory.');
  }
  return resolvedTarget;
}

export function ensureDir(dirPath: string): void {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
}

export function writeProjectFilesToDisk(
  projectDir: string,
  schematic: SchematicGraph,
  generated: GeneratedFiles
): void {
  ensureDir(projectDir);
  ensureDir(path.join(projectDir, 'build'));
  fs.writeFileSync(path.join(projectDir, 'schematic.mlc.json'), JSON.stringify(schematic, null, 2), 'utf8');
  fs.writeFileSync(path.join(projectDir, 'project.syscfg'), generated.syscfg, 'utf8');
  fs.writeFileSync(path.join(projectDir, 'ti_msp_dl_config.h'), generated.configH, 'utf8');
  fs.writeFileSync(path.join(projectDir, 'ti_msp_dl_config.c'), generated.configC, 'utf8');
  fs.writeFileSync(path.join(projectDir, 'main.c'), generated.mainC, 'utf8');
}

export function removeProjectFolderSafe(workspaceDir: string, projectDir: string): void {
  const resolvedBase = path.resolve(workspaceDir);
  const resolvedTarget = path.resolve(projectDir);
  if (resolvedTarget.startsWith(resolvedBase + path.sep) && fs.existsSync(resolvedTarget)) {
    fs.rmSync(resolvedTarget, { recursive: true, force: true });
  }
}
