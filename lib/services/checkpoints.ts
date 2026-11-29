/**
 * Project Checkpoint & Version History Service
 * Automatically creates git snapshots after AI turns and supports non-destructive 1-click restore.
 */

import path from 'node:path';
import fs from 'node:fs/promises';
import { prisma } from '@/lib/db/client';
import { getProjectById } from '@/lib/services/project';
import { createMessage } from '@/lib/services/message';
import { streamManager } from '@/lib/services/stream';
import { previewManager } from '@/lib/services/preview';
import { serializeMessage } from '@/lib/serializers/chat';
import {
  commitAll,
  ensureDefaultGitIdentity,
  ensureGitRepository,
  getCommitChangedFiles,
  getHeadSha,
  hasWorkingTreeChanges,
  initializeMainBranch,
  listGitCommits,
  restoreToCommit,
  type GitCommitSummary,
} from '@/lib/services/git';

const PROJECTS_DIR = process.env.PROJECTS_DIR || './data/projects';
const PROJECTS_DIR_ABSOLUTE = path.isAbsolute(PROJECTS_DIR)
  ? PROJECTS_DIR
  : path.resolve(process.cwd(), PROJECTS_DIR);

export function resolveProjectRepoPath(projectId: string, repoPath?: string | null): string {
  if (repoPath) {
    return path.isAbsolute(repoPath) ? repoPath : path.resolve(process.cwd(), repoPath);
  }
  return path.join(PROJECTS_DIR_ABSOLUTE, projectId);
}

function sanitizeCheckpointSummary(summary: string): string {
  const singleLine = summary
    .replace(/\r?\n+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!singleLine) {
    return 'AI checkpoint';
  }
  return singleLine.length > 100 ? `${singleLine.slice(0, 97)}...` : singleLine;
}

export interface CheckpointResult {
  sha: string;
  shortSha: string;
  message: string;
  filesChanged: string[];
}

export async function createAutoCheckpoint(params: {
  projectId: string;
  repoPath: string;
  summary: string;
  cliSource?: string;
  requestId?: string;
}): Promise<CheckpointResult | null> {
  const { projectId, repoPath, summary, cliSource, requestId } = params;

  try {
    await fs.access(repoPath);
  } catch {
    return null;
  }

  try {
    ensureGitRepository(repoPath);
    ensureDefaultGitIdentity(repoPath);

    const existingHead = getHeadSha(repoPath);
    if (!existingHead) {
      // Create initial baseline commit if repo is brand new
      const hadChanges = hasWorkingTreeChanges(repoPath);
      if (hadChanges) {
        commitAll(repoPath, `Initial checkpoint: ${sanitizeCheckpointSummary(summary)}`);
      } else {
        initializeMainBranch(repoPath);
        return null;
      }
    } else {
      if (!hasWorkingTreeChanges(repoPath)) {
        return null;
      }
      const message = sanitizeCheckpointSummary(summary);
      const committed = commitAll(repoPath, message);
      if (!committed) {
        return null;
      }
    }

    const sha = getHeadSha(repoPath);
    if (!sha) {
      return null;
    }

    const shortSha = sha.slice(0, 7);
    const commitMessage = sanitizeCheckpointSummary(summary);
    const filesChanged = getCommitChangedFiles(repoPath, sha);

    await prisma.commit
      .create({
        data: {
          projectId,
          sha,
          message: commitMessage,
          authorName: cliSource ? `Claudable (${cliSource})` : 'Claudable',
          authorEmail: 'claudable@local',
          committedAt: new Date(),
        },
      })
      .catch((error) => {
        console.warn('[Checkpoints] Failed to record commit in DB:', error);
      });

    streamManager.publish(projectId, {
      type: 'status',
      data: {
        status: 'checkpoint_created',
        message: commitMessage,
        ...(requestId ? { requestId } : {}),
        metadata: {
          sha,
          shortSha,
          filesChangedCount: filesChanged.length,
          cliSource,
        },
      },
    });

    // Auto-install new npm packages if AI modified package.json during this turn
    if (filesChanged.includes('package.json')) {
      previewManager.syncDependenciesIfNeeded(projectId).catch((error) => {
        console.warn('[Checkpoints] Auto dependency sync failed:', error);
      });
    }

    return {
      sha,
      shortSha,
      message: commitMessage,
      filesChanged,
    };
  } catch (error) {
    console.warn('[Checkpoints] Failed to create auto checkpoint:', error);
    return null;
  }
}

export async function listProjectCheckpoints(
  projectId: string,
  limit = 30,
): Promise<{
  headSha: string | null;
  hasUncommittedChanges: boolean;
  checkpoints: GitCommitSummary[];
}> {
  const project = await getProjectById(projectId);
  if (!project) {
    throw new Error('Project not found');
  }

  const repoPath = resolveProjectRepoPath(projectId, project.repoPath);
  try {
    await fs.access(repoPath);
  } catch {
    return { headSha: null, hasUncommittedChanges: false, checkpoints: [] };
  }

  const headSha = getHeadSha(repoPath);
  const checkpoints = listGitCommits(repoPath, limit);
  const hasUncommittedChanges = hasWorkingTreeChanges(repoPath);

  return {
    headSha,
    hasUncommittedChanges,
    checkpoints,
  };
}

export async function restoreProjectCheckpoint(
  projectId: string,
  targetSha: string,
): Promise<{
  restoredSha: string;
  shortSha: string;
  newHeadSha: string;
  safetyCommitSha: string | null;
}> {
  const project = await getProjectById(projectId);
  if (!project) {
    throw new Error('Project not found');
  }

  const repoPath = resolveProjectRepoPath(projectId, project.repoPath);
  const result = restoreToCommit(repoPath, targetSha);

  await prisma.commit
    .create({
      data: {
        projectId,
        sha: result.newHeadSha,
        message: `Restore checkpoint ${result.shortSha}`,
        authorName: 'Claudable',
        authorEmail: 'claudable@local',
        committedAt: new Date(),
      },
    })
    .catch((error) => {
      console.warn('[Checkpoints] Failed to persist restore commit record:', error);
    });

  try {
    const infoMsg = await createMessage({
      projectId,
      role: 'system',
      messageType: 'info',
      content: `Restored project to checkpoint ${result.shortSha}`,
      commitSha: result.newHeadSha,
      metadata: {
        restoredSha: result.restoredSha,
        newHeadSha: result.newHeadSha,
        safetyCommitSha: result.safetyCommitSha,
      },
    });

    streamManager.publish(projectId, {
      type: 'message',
      data: serializeMessage(infoMsg),
    });
  } catch (error) {
    console.warn('[Checkpoints] Failed to create restore system message:', error);
  }

  streamManager.publish(projectId, {
    type: 'status',
    data: {
      status: 'checkpoint_restored',
      message: `Restored to checkpoint ${result.shortSha}`,
      metadata: {
        restoredSha: result.restoredSha,
        shortSha: result.shortSha,
        newHeadSha: result.newHeadSha,
      },
    },
  });

  return result;
}
