import fs from 'fs';
import path from 'path';
import { spawnSync } from 'child_process';

class GitError extends Error {
  constructor(message: string, readonly output?: string) {
    super(message);
    this.name = 'GitError';
  }
}

const DEFAULT_GITIGNORE_ENTRIES = [
  '# Dependencies',
  'node_modules/',
  '',
  '# Next.js build output',
  '.next/',
  'out/',
  '',
  '# Build artifacts',
  'dist/',
  'build/',
  '.turbo/',
  '',
  '# Environment files',
  '.env',
  '.env.*',
  '',
  '# Misc',
  '.DS_Store',
  '.git-backup-*',
  '.vercel/',
  'npm-debug.log*',
  'yarn-debug.log*',
  'yarn-error.log*',
  'pnpm-debug.log*',
];

function ensureGitignore(repoPath: string) {
  const gitignorePath = path.join(repoPath, '.gitignore');
  if (!fs.existsSync(repoPath)) {
    fs.mkdirSync(repoPath, { recursive: true });
  }

  if (!fs.existsSync(gitignorePath)) {
    fs.writeFileSync(gitignorePath, `${DEFAULT_GITIGNORE_ENTRIES.join('\n')}\n`, 'utf8');
    return;
  }

  const existing = fs.readFileSync(gitignorePath, 'utf8');
  const existingLines = existing.split(/\r?\n/);
  const normalized = new Set(existingLines.map((line) => line.trim()));

  const additions = DEFAULT_GITIGNORE_ENTRIES.filter((entry) => {
    const trimmed = entry.trim();
    if (trimmed.length === 0) {
      // always allow blank lines to keep grouping but avoid duplicating consecutive blanks
      return (
        existingLines.length === 0 ||
        existingLines[existingLines.length - 1].trim().length !== 0
      );
    }
    return !normalized.has(trimmed);
  });

  if (additions.length === 0) {
    return;
  }

  const trimmedExisting = existing.replace(/\s+$/u, '');
  const separator = trimmedExisting.length > 0 ? '\n\n' : '';
  const nextContents = `${trimmedExisting}${separator}${additions.join('\n')}\n`;
  fs.writeFileSync(gitignorePath, nextContents, 'utf8');
}

function sanitizeGitText(text: string): string {
  return text.replace(/(https?:\/\/)([^@\s/]+)@/gi, '$1***@');
}

function runGit(args: string[], cwd: string): string {
  const result = spawnSync('git', args, {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    maxBuffer: 1024 * 1024 * 20, // allow larger git output before hitting ENOBUFS
  });

  if (result.error) {
    const rawOutput = result.stderr || result.stdout || undefined;
    throw new GitError(
      `Git command failed: ${sanitizeGitText(result.error.message)}`,
      rawOutput ? sanitizeGitText(rawOutput) : undefined,
    );
  }

  if (result.status !== 0) {
    const rawOutput =
      (typeof result.stderr === 'string' && result.stderr.trim().length > 0
        ? result.stderr
        : typeof result.stdout === 'string'
        ? result.stdout
        : undefined);
    const safeArgs = args.map(sanitizeGitText).join(' ');
    throw new GitError(
      `Git command failed: git ${safeArgs}`,
      rawOutput ? sanitizeGitText(rawOutput) : undefined,
    );
  }

  return result.stdout.trim();
}

function untrackIgnoredPaths(repoPath: string) {
  const pathsToUntrack = ['node_modules', '.next', 'dist', 'build', 'out', '.turbo', '.vercel'];
  for (const entry of pathsToUntrack) {
    runGit(['rm', '-r', '--cached', '--ignore-unmatch', entry], repoPath);
  }
}

export function ensureGitConfig(repoPath: string, name: string, email: string) {
  runGit(['config', '--local', 'user.name', name], repoPath);
  runGit(['config', '--local', 'user.email', email], repoPath);
}

export function initializeMainBranch(repoPath: string) {
  try {
    runGit(['rev-parse', 'HEAD'], repoPath);
  } catch {
    try {
      runGit(['commit', '--allow-empty', '-m', 'Initial commit'], repoPath);
    } catch (error) {
      throw error;
    }
  }

  try {
    const currentBranch = runGit(['branch', '--show-current'], repoPath);
    if (currentBranch !== 'main') {
      runGit(['branch', '-M', 'main'], repoPath);
    }
  } catch {
    try {
      runGit(['checkout', '-b', 'main'], repoPath);
    } catch {
      // ignore
    }
  }
}

export function addOrUpdateRemote(repoPath: string, remoteName: string, remoteUrl: string) {
  try {
    const existing = runGit(['remote', 'get-url', remoteName], repoPath);
    if (existing !== remoteUrl) {
      runGit(['remote', 'set-url', remoteName, remoteUrl], repoPath);
    }
  } catch {
    runGit(['remote', 'add', remoteName, remoteUrl], repoPath);
  }
}

export function commitAll(repoPath: string, message: string) {
  try {
    untrackIgnoredPaths(repoPath);
    runGit(['add', '-A'], repoPath);
    runGit(['commit', '-m', message], repoPath);
    return true;
  } catch (error) {
    if (error instanceof GitError && error.output && error.output.includes('nothing to commit')) {
      return false;
    }
    throw error;
  }
}

export function pushToRemote(
  repoPath: string,
  remoteName = 'origin',
  branch = 'main',
  remoteUrl?: string,
) {
  const remote = remoteUrl || remoteName;
  try {
    runGit(['push', '-u', remote, branch], repoPath);
  } catch (error) {
    if (error instanceof GitError) {
      runGit(['push', '-u', '--force', remote, branch], repoPath);
    } else {
      throw error;
    }
  }
}

export function ensureGitRepository(repoPath: string) {
  if (!fs.existsSync(repoPath)) {
    fs.mkdirSync(repoPath, { recursive: true });
  }
  if (!fs.existsSync(path.join(repoPath, '.git'))) {
    runGit(['init'], repoPath);
  }
  ensureGitignore(repoPath);
}

export function ensureDefaultGitIdentity(repoPath: string) {
  let hasName = false;
  let hasEmail = false;
  try {
    hasName = runGit(['config', 'user.name'], repoPath).length > 0;
  } catch {
    hasName = false;
  }
  try {
    hasEmail = runGit(['config', 'user.email'], repoPath).length > 0;
  } catch {
    hasEmail = false;
  }
  if (!hasName) {
    runGit(['config', '--local', 'user.name', 'Claudable'], repoPath);
  }
  if (!hasEmail) {
    runGit(['config', '--local', 'user.email', 'claudable@local'], repoPath);
  }
}

export function getHeadSha(repoPath: string): string | null {
  try {
    const sha = runGit(['rev-parse', 'HEAD'], repoPath);
    return sha || null;
  } catch {
    return null;
  }
}

export function hasWorkingTreeChanges(repoPath: string): boolean {
  try {
    const status = runGit(['status', '--porcelain'], repoPath);
    return status.length > 0;
  } catch {
    return false;
  }
}

export interface GitCommitSummary {
  sha: string;
  shortSha: string;
  message: string;
  authorName: string;
  authorEmail: string;
  committedAt: string;
  filesChanged: string[];
}

export function getCommitChangedFiles(repoPath: string, sha: string): string[] {
  if (!/^[0-9a-f]{7,40}$/i.test(sha)) {
    return [];
  }
  try {
    const output = runGit(
      ['diff-tree', '--no-commit-id', '--name-only', '-r', '--root', sha],
      repoPath,
    );
    if (!output) return [];
    return output
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .slice(0, 50);
  } catch {
    return [];
  }
}

export function listGitCommits(repoPath: string, limit = 30): GitCommitSummary[] {
  if (!fs.existsSync(path.join(repoPath, '.git'))) {
    return [];
  }
  const boundedLimit = Math.min(Math.max(limit, 1), 100);
  try {
    const output = runGit(
      ['log', `-n`, String(boundedLimit), '--format=%H%x1f%h%x1f%s%x1f%an%x1f%ae%x1f%aI'],
      repoPath,
    );
    if (!output) return [];

    return output
      .split(/\r?\n/)
      .filter((line) => line.trim().length > 0)
      .map((line) => {
        const [sha, shortSha, message, authorName, authorEmail, committedAt] = line.split('\x1f');
        return {
          sha: sha || '',
          shortSha: shortSha || (sha ? sha.slice(0, 7) : ''),
          message: message || 'Checkpoint',
          authorName: authorName || 'Claudable',
          authorEmail: authorEmail || 'claudable@local',
          committedAt: committedAt || new Date().toISOString(),
          filesChanged: sha ? getCommitChangedFiles(repoPath, sha) : [],
        };
      })
      .filter((entry) => entry.sha.length > 0);
  } catch {
    return [];
  }
}

export function restoreToCommit(
  repoPath: string,
  targetSha: string,
): {
  restoredSha: string;
  shortSha: string;
  newHeadSha: string;
  safetyCommitSha: string | null;
} {
  if (!/^[0-9a-f]{7,40}$/i.test(targetSha)) {
    throw new GitError('Invalid commit SHA format');
  }

  ensureGitRepository(repoPath);
  ensureDefaultGitIdentity(repoPath);

  const resolvedTarget = runGit(['rev-parse', '--verify', `${targetSha}^{commit}`], repoPath);
  const shortSha = resolvedTarget.slice(0, 7);

  // Save any uncommitted local edits first so restore is completely non-destructive
  let safetyCommitSha: string | null = null;
  if (hasWorkingTreeChanges(repoPath)) {
    const committed = commitAll(repoPath, `Auto-save before restoring ${shortSha}`);
    if (committed) {
      safetyCommitSha = getHeadSha(repoPath);
    }
  }

  const headBeforeRestore = getHeadSha(repoPath);

  // Remove files that were created after targetSha so restored tree matches targetSha cleanly
  if (headBeforeRestore && headBeforeRestore !== resolvedTarget) {
    const addedAfterTarget = runGit(
      ['diff', '--name-only', '--diff-filter=A', resolvedTarget, headBeforeRestore],
      repoPath,
    );
    const filesToRemove = addedAfterTarget
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);

    for (const relPath of filesToRemove) {
      try {
        runGit(['rm', '-f', '--ignore-unmatch', '--', relPath], repoPath);
      } catch {
        const abs = path.resolve(repoPath, relPath);
        if (abs.startsWith(path.resolve(repoPath) + path.sep) && fs.existsSync(abs)) {
          fs.rmSync(abs, { force: true });
        }
      }
    }
  }

  // Restore all files from the target checkpoint commit
  runGit(['checkout', resolvedTarget, '--', '.'], repoPath);

  // Record restore as a new forward commit (linear, undoable history like Lovable)
  const committedRestore = commitAll(repoPath, `Restore checkpoint ${shortSha}`);
  const newHeadSha = getHeadSha(repoPath) ?? resolvedTarget;

  // If tree was identical to HEAD, still succeed cleanly
  if (!committedRestore && headBeforeRestore) {
    return {
      restoredSha: resolvedTarget,
      shortSha,
      newHeadSha: headBeforeRestore,
      safetyCommitSha,
    };
  }

  return {
    restoredSha: resolvedTarget,
    shortSha,
    newHeadSha,
    safetyCommitSha,
  };
}

export function getCommitUnifiedDiff(
  repoPath: string,
  sha: string,
  maxChars = 40_000,
): { sha: string; shortSha: string; diff: string; truncated: boolean; filesChanged: string[] } {
  if (!/^[0-9a-f]{7,40}$/i.test(sha)) {
    throw new GitError('Invalid commit SHA format');
  }
  const resolved = runGit(['rev-parse', '--verify', `${sha}^{commit}`], repoPath);
  const filesChanged = getCommitChangedFiles(repoPath, resolved);
  const rawDiff = runGit(
    ['show', '--format=', '--patch', '--unified=3', '--no-color', resolved],
    repoPath,
  );
  const truncated = rawDiff.length > maxChars;
  return {
    sha: resolved,
    shortSha: resolved.slice(0, 7),
    diff: truncated ? rawDiff.slice(0, maxChars) : rawDiff,
    truncated,
    filesChanged,
  };
}

export function getWorkingTreeDiff(
  repoPath: string,
  maxChars = 40_000,
): { hasChanges: boolean; diff: string; truncated: boolean; changedFiles: string[] } {
  if (!fs.existsSync(path.join(repoPath, '.git'))) {
    return { hasChanges: false, diff: '', truncated: false, changedFiles: [] };
  }
  const status = runGit(['status', '--porcelain'], repoPath);
  if (!status) {
    return { hasChanges: false, diff: '', truncated: false, changedFiles: [] };
  }
  const changedFiles = status
    .split(/\r?\n/)
    .map((line) => line.slice(3).trim())
    .filter(Boolean);

  let rawDiff = '';
  try {
    rawDiff = runGit(['diff', 'HEAD', '--unified=3', '--no-color'], repoPath);
  } catch {
    rawDiff = runGit(['diff', '--unified=3', '--no-color'], repoPath);
  }
  const truncated = rawDiff.length > maxChars;
  return {
    hasChanges: true,
    diff: truncated ? rawDiff.slice(0, maxChars) : rawDiff,
    truncated,
    changedFiles,
  };
}
