import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { GeneratedFiles, SchematicGraph } from '../shared/types.ts';

export const DEFAULT_WORKSPACE_FOLDER_NAME = 'MSP Low-Code Studio Workspace';

export function isPathInsideDir(targetPath: string, parentDir: string): boolean {
  const norm = (p: string) =>
    process.platform === 'win32' ? path.resolve(p).toLowerCase() : path.resolve(p);
  const resolvedTarget = norm(targetPath);
  const resolvedParent = norm(parentDir);
  return resolvedTarget === resolvedParent || resolvedTarget.startsWith(resolvedParent + path.sep);
}

export function getDefaultWorkspaceDir(appDir: string = process.cwd()): string {
  const envOverride = process.env.MLC_WORKSPACE_DIR?.trim();
  if (envOverride && !isPathInsideDir(envOverride, appDir)) {
    return path.resolve(envOverride);
  }
  const homeCandidate = path.join(os.homedir(), DEFAULT_WORKSPACE_FOLDER_NAME);
  if (!isPathInsideDir(homeCandidate, appDir)) {
    return path.resolve(homeCandidate);
  }
  return path.resolve(path.dirname(path.resolve(appDir)), DEFAULT_WORKSPACE_FOLDER_NAME);
}

export function assertWorkspaceOutsideApp(candidateDir: string, appDir: string = process.cwd()): string {
  const resolved = path.resolve(candidateDir);
  if (isPathInsideDir(resolved, appDir)) {
    throw new Error(
      `Project workspace directory must be outside the application folder (${path.resolve(appDir)}). Choose a folder such as ${getDefaultWorkspaceDir(appDir)}.`
    );
  }
  return resolved;
}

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
