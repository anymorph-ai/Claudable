/**
 * File Browser Service - Project file browsing utility
 */

import fs from 'fs/promises';
import path from 'path';
import { getProjectById } from '@/lib/services/project';
import type { ProjectFileEntry } from '@/types/backend';
import type { Project } from '@/types/backend';

const EXCLUDED_DIRECTORIES = new Set([
  'node_modules',
  '.git',
  '.next',
  '.turbo',
  '.cache',
  '.vercel',
  '.idea',
  '.vscode',
]);

const EXCLUDED_FILES = new Set(['.DS_Store']);

export class FileBrowserError extends Error {
  status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.name = 'FileBrowserError';
    this.status = status;
  }
}

function resolveRepoRoot(project: Project): string {
  const repoPath =
    project.repoPath || path.join('data', 'projects', project.id);
  const absolutePath = path.isAbsolute(repoPath)
    ? repoPath
    : path.resolve(process.cwd(), repoPath);
  return absolutePath;
}

async function resolveSafePath(base: string, target: string): Promise<string> {
  const normalizedBase = path.resolve(base);
  const resolvedTarget = path.resolve(normalizedBase, target);

  // Validate base path exists and resolve realpath to guard against symlink escapes
  let realBase: string;
  try {
    realBase = await fs.realpath(normalizedBase);
  } catch {
    throw new FileBrowserError('Base path does not exist', 400);
  }

  // Validate lexical path is within base directory
  if (
    resolvedTarget !== normalizedBase &&
    !resolvedTarget.startsWith(normalizedBase + path.sep)
  ) {
    throw new FileBrowserError('Path traversal not allowed', 400);
  }

  // If the target exists, verify its realpath also stays within realBase.
  // If it does not exist yet (e.g. create/rename target), verify the nearest existing ancestor stays within realBase.
  try {
    const realTarget = await fs.realpath(resolvedTarget);
    if (realTarget !== realBase && !realTarget.startsWith(realBase + path.sep)) {
      throw new FileBrowserError('Path traversal not allowed', 400);
    }
  } catch (error) {
    if (error instanceof FileBrowserError) {
      throw error;
    }
    let ancestor = path.dirname(resolvedTarget);
    while (ancestor && ancestor !== normalizedBase && ancestor.startsWith(normalizedBase + path.sep)) {
      try {
        const realAncestor = await fs.realpath(ancestor);
        if (realAncestor !== realBase && !realAncestor.startsWith(realBase + path.sep)) {
          throw new FileBrowserError('Path traversal not allowed', 400);
        }
        break;
      } catch (ancestorError) {
        if (ancestorError instanceof FileBrowserError) {
          throw ancestorError;
        }
        ancestor = path.dirname(ancestor);
      }
    }
  }

  return resolvedTarget;
}

function normalizeRelativePath(dir: string): string {
  const cleaned = dir
    .replace(/\\/g, '/')
    .replace(/^\.?\//, '')
    .replace(/\/+$/, '');
  if (cleaned === '') {
    return '.';
  }
  return cleaned;
}

function joinRelativePath(parent: string, child: string): string {
  if (parent === '.' || parent === '') {
    return child;
  }
  return `${parent.replace(/\\/g, '/')}/${child}`;
}

async function directoryHasVisibleChildren(
  absolutePath: string
): Promise<boolean> {
  try {
    const entries = await fs.readdir(absolutePath, { withFileTypes: true });
    return entries.some((entry) => {
      if (entry.isSymbolicLink()) return false;
      if (entry.isDirectory()) {
        return !EXCLUDED_DIRECTORIES.has(entry.name);
      }
      return !EXCLUDED_FILES.has(entry.name);
    });
  } catch {
    return false;
  }
}

export async function listProjectDirectory(
  projectId: string,
  dir = '.'
): Promise<ProjectFileEntry[]> {
  const project = await getProjectById(projectId);
  if (!project) {
    throw new FileBrowserError('Project not found', 404);
  }

  const repoRoot = resolveRepoRoot(project);
  const targetDir = normalizeRelativePath(dir);
  const absoluteDir = await resolveSafePath(repoRoot, targetDir === '.' ? '.' : targetDir);

  let stats;
  try {
    stats = await fs.stat(absoluteDir);
  } catch (error) {
    throw new FileBrowserError('Directory not found', 404);
  }

  if (!stats.isDirectory()) {
    throw new FileBrowserError('Not a directory', 400);
  }

  let dirEntries;
  try {
    dirEntries = await fs.readdir(absoluteDir, { withFileTypes: true });
  } catch (error) {
    throw new FileBrowserError('Failed to read directory', 500);
  }

  const entries: ProjectFileEntry[] = [];

  for (const entry of dirEntries) {
    if (entry.isSymbolicLink()) {
      continue;
    }
    if (entry.isDirectory() && EXCLUDED_DIRECTORIES.has(entry.name)) {
      continue;
    }
    if (!entry.isDirectory() && EXCLUDED_FILES.has(entry.name)) {
      continue;
    }

    const relativePath = joinRelativePath(targetDir, entry.name);
    const absolutePath = await resolveSafePath(repoRoot, relativePath);

    if (entry.isDirectory()) {
      const hasChildren = await directoryHasVisibleChildren(absolutePath);
      entries.push({
        name: entry.name,
        path: relativePath.replace(/\\/g, '/'),
        type: 'directory',
        hasChildren,
      });
    } else {
      const fileStats = await fs.stat(absolutePath);
      entries.push({
        name: entry.name,
        path: relativePath.replace(/\\/g, '/'),
        type: 'file',
        size: fileStats.size,
        hasChildren: false,
      });
    }
  }

  entries.sort((a, b) => {
    if (a.type !== b.type) {
      return a.type === 'directory' ? -1 : 1;
    }
    return a.name.localeCompare(b.name);
  });

  return entries;
}

const MAX_FILE_BYTES = 500_000; // 500KB safeguard

export async function readProjectFileContent(
  projectId: string,
  filePath: string
): Promise<{ path: string; content: string }> {
  const project = await getProjectById(projectId);
  if (!project) {
    throw new FileBrowserError('Project not found', 404);
  }

  const repoRoot = resolveRepoRoot(project);
  const normalizedPath = normalizeRelativePath(filePath);
  const absolutePath = await resolveSafePath(
    repoRoot,
    normalizedPath === '.' ? '.' : normalizedPath
  );

  let stats;
  try {
    stats = await fs.stat(absolutePath);
  } catch (error) {
    throw new FileBrowserError('File not found', 404);
  }

  if (!stats.isFile()) {
    throw new FileBrowserError('Not a file', 400);
  }

  if (stats.size > MAX_FILE_BYTES) {
    throw new FileBrowserError('File too large to display', 400);
  }

  try {
    const content = await fs.readFile(absolutePath, 'utf-8');
    return {
      path: normalizedPath.replace(/\\/g, '/'),
      content,
    };
  } catch (error) {
    throw new FileBrowserError('Failed to read file', 500);
  }
}

const MAX_WRITE_BYTES = 1_000_000; // 1MB safeguard

export async function writeProjectFileContent(
  projectId: string,
  filePath: string,
  content: string
): Promise<void> {
  const project = await getProjectById(projectId);
  if (!project) {
    throw new FileBrowserError('Project not found', 404);
  }

  if (typeof content !== 'string') {
    throw new FileBrowserError('Invalid file content', 400);
  }

  const repoRoot = resolveRepoRoot(project);
  const normalizedPath = normalizeRelativePath(filePath);
  const absolutePath = await resolveSafePath(
    repoRoot,
    normalizedPath === '.' ? '.' : normalizedPath
  );

  let stats;
  try {
    stats = await fs.stat(absolutePath);
  } catch (error) {
    throw new FileBrowserError('File not found', 404);
  }

  if (!stats.isFile()) {
    throw new FileBrowserError('Not a file', 400);
  }

  if (content.length > MAX_WRITE_BYTES) {
    throw new FileBrowserError('File content too large', 400);
  }

  try {
    await fs.writeFile(absolutePath, content, 'utf-8');
  } catch (error) {
    throw new FileBrowserError('Failed to write file', 500);
  }
}

export async function listProjectDirectoryTree(
  projectId: string,
  dir = '.',
  maxDepth = 2
): Promise<{
  entries: ProjectFileEntry[];
  folders: Record<string, ProjectFileEntry[]>;
}> {
  const depth = Math.min(Math.max(maxDepth, 1), 4);
  const rootEntries = await listProjectDirectory(projectId, dir);
  const folders: Record<string, ProjectFileEntry[]> = {};

  async function expandLevel(entries: ProjectFileEntry[], currentDepth: number): Promise<void> {
    if (currentDepth >= depth) return;
    const dirs = entries.filter((entry) => entry.type === 'directory');
    await Promise.all(
      dirs.map(async (entry) => {
        try {
          const children = await listProjectDirectory(projectId, entry.path);
          folders[entry.path] = children;
          if (currentDepth + 1 < depth) {
            await expandLevel(children, currentDepth + 1);
          }
        } catch {
          folders[entry.path] = [];
        }
      }),
    );
  }

  await expandLevel(rootEntries, 1);
  return { entries: rootEntries, folders };
}

function assertValidEntryPath(normalizedPath: string): void {
  if (!normalizedPath || normalizedPath === '.' || normalizedPath.includes('\0')) {
    throw new FileBrowserError('Invalid path', 400);
  }
  const segments = normalizedPath.split('/');
  for (const seg of segments) {
    if (!seg || seg === '.' || seg === '..' || seg === '.git') {
      throw new FileBrowserError('Invalid path segment', 400);
    }
  }
}

export async function createProjectFile(
  projectId: string,
  filePath: string,
  content = ''
): Promise<{ path: string }> {
  const project = await getProjectById(projectId);
  if (!project) {
    throw new FileBrowserError('Project not found', 404);
  }

  if (typeof content !== 'string' || content.length > MAX_WRITE_BYTES) {
    throw new FileBrowserError('Invalid or oversized file content', 400);
  }

  const repoRoot = resolveRepoRoot(project);
  const normalizedPath = normalizeRelativePath(filePath);
  assertValidEntryPath(normalizedPath);
  const absolutePath = await resolveSafePath(repoRoot, normalizedPath);

  try {
    await fs.access(absolutePath);
    throw new FileBrowserError('File already exists', 409);
  } catch (error) {
    if (error instanceof FileBrowserError) {
      throw error;
    }
  }

  await fs.mkdir(path.dirname(absolutePath), { recursive: true });
  // Re-verify realpath after parent directories are created
  await resolveSafePath(repoRoot, normalizedPath);
  await fs.writeFile(absolutePath, content, 'utf-8');
  return { path: normalizedPath };
}

export async function createProjectDirectory(
  projectId: string,
  dirPath: string
): Promise<{ path: string }> {
  const project = await getProjectById(projectId);
  if (!project) {
    throw new FileBrowserError('Project not found', 404);
  }

  const repoRoot = resolveRepoRoot(project);
  const normalizedPath = normalizeRelativePath(dirPath);
  assertValidEntryPath(normalizedPath);
  const absolutePath = await resolveSafePath(repoRoot, normalizedPath);

  await fs.mkdir(absolutePath, { recursive: true });
  return { path: normalizedPath };
}

export async function renameProjectEntry(
  projectId: string,
  oldPath: string,
  newPath: string
): Promise<{ oldPath: string; newPath: string }> {
  const project = await getProjectById(projectId);
  if (!project) {
    throw new FileBrowserError('Project not found', 404);
  }

  const repoRoot = resolveRepoRoot(project);
  const normalizedOld = normalizeRelativePath(oldPath);
  const normalizedNew = normalizeRelativePath(newPath);
  assertValidEntryPath(normalizedOld);
  assertValidEntryPath(normalizedNew);

  const absOld = await resolveSafePath(repoRoot, normalizedOld);
  const absNew = await resolveSafePath(repoRoot, normalizedNew);

  try {
    await fs.stat(absOld);
  } catch {
    throw new FileBrowserError('Source path not found', 404);
  }

  try {
    await fs.access(absNew);
    throw new FileBrowserError('Target path already exists', 409);
  } catch (error) {
    if (error instanceof FileBrowserError) {
      throw error;
    }
  }

  await fs.mkdir(path.dirname(absNew), { recursive: true });
  await fs.rename(absOld, absNew);
  return { oldPath: normalizedOld, newPath: normalizedNew };
}

export async function deleteProjectEntry(
  projectId: string,
  entryPath: string
): Promise<{ path: string }> {
  const project = await getProjectById(projectId);
  if (!project) {
    throw new FileBrowserError('Project not found', 404);
  }

  const repoRoot = resolveRepoRoot(project);
  const normalizedPath = normalizeRelativePath(entryPath);
  assertValidEntryPath(normalizedPath);
  const absolutePath = await resolveSafePath(repoRoot, normalizedPath);

  try {
    await fs.lstat(absolutePath);
  } catch {
    throw new FileBrowserError('Path not found', 404);
  }

  await fs.rm(absolutePath, { recursive: true, force: false });
  return { path: normalizedPath };
}

export interface FileSearchMatch {
  path: string;
  matchType: 'path' | 'content';
  lineNumber?: number;
  preview?: string;
}

const BINARY_EXTENSIONS = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.webp', '.ico', '.pdf', '.zip',
  '.gz', '.tar', '.woff', '.woff2', '.ttf', '.eot', '.mp4', '.mp3', '.mov',
]);

export async function searchProjectFiles(
  projectId: string,
  rawQuery: string,
  maxResults = 50
): Promise<FileSearchMatch[]> {
  const project = await getProjectById(projectId);
  if (!project) {
    throw new FileBrowserError('Project not found', 404);
  }

  const query = rawQuery.trim();
  if (!query) {
    return [];
  }

  const needle = query.toLowerCase();
  const limit = Math.min(Math.max(maxResults, 1), 100);
  const repoRoot = resolveRepoRoot(project);
  const realRoot = await fs.realpath(repoRoot);
  const matches: FileSearchMatch[] = [];

  async function walk(currentDir: string, relPrefix: string): Promise<void> {
    if (matches.length >= limit) return;
    let entries;
    try {
      entries = await fs.readdir(currentDir, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      if (matches.length >= limit) return;
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) {
        if (EXCLUDED_DIRECTORIES.has(entry.name)) continue;
        const nextRel = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
        await walk(path.join(currentDir, entry.name), nextRel);
        continue;
      }

      if (!entry.isFile() || EXCLUDED_FILES.has(entry.name)) continue;
      const relPath = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
      const absPath = path.join(currentDir, entry.name);

      try {
        const realFile = await fs.realpath(absPath);
        if (!realFile.startsWith(realRoot + path.sep)) continue;
      } catch {
        continue;
      }

      if (relPath.toLowerCase().includes(needle)) {
        matches.push({ path: relPath, matchType: 'path' });
        if (matches.length >= limit) return;
      }

      const ext = path.extname(entry.name).toLowerCase();
      if (BINARY_EXTENSIONS.has(ext)) continue;

      try {
        const stat = await fs.stat(absPath);
        if (stat.size > 200_000) continue;
        const content = await fs.readFile(absPath, 'utf-8');
        if (content.includes('\0')) continue;

        const lines = content.split(/\r?\n/);
        for (let i = 0; i < lines.length; i += 1) {
          if (lines[i].toLowerCase().includes(needle)) {
            matches.push({
              path: relPath,
              matchType: 'content',
              lineNumber: i + 1,
              preview: lines[i].trim().slice(0, 140),
            });
            break; // one content preview per file keeps results scannable
          }
        }
      } catch {
        // skip unreadable files
      }
    }
  }

  await walk(realRoot, '');
  return matches;
}
