/**
 * Project Knowledge & Custom Instructions Service
 * Stores per-project instructions in Project.settings JSON and optionally reads CLAUDABLE.md / CLAUDE.md.
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { prisma } from '@/lib/db/client';
import { getProjectById } from '@/lib/services/project';
import { resolveProjectRepoPath } from '@/lib/services/checkpoints';

const MAX_KNOWLEDGE_CHARS = 16_000;
const KNOWLEDGE_FILES = ['CLAUDABLE.md', 'CLAUDE.md', 'AGENTS.md'] as const;

export interface ProjectKnowledgeData {
  customInstructions: string;
  knowledgeFile: string | null;
  knowledgeFileContent: string;
  combinedPromptContext: string;
}

function parseSettingsObject(raw: string | null | undefined): Record<string, unknown> {
  if (!raw || typeof raw !== 'string') return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

export async function getProjectKnowledge(projectId: string): Promise<ProjectKnowledgeData> {
  const project = await getProjectById(projectId);
  if (!project) {
    throw new Error('Project not found');
  }

  const settingsObj = parseSettingsObject((project as { settings?: string | null }).settings);
  const customInstructions =
    typeof settingsObj.customInstructions === 'string'
      ? settingsObj.customInstructions.trim()
      : '';

  const repoPath = resolveProjectRepoPath(projectId, project.repoPath);
  let knowledgeFile: string | null = null;
  let knowledgeFileContent = '';

  for (const candidate of KNOWLEDGE_FILES) {
    try {
      const fullPath = path.join(repoPath, candidate);
      const stat = await fs.stat(fullPath);
      if (stat.isFile() && stat.size > 0) {
        const raw = await fs.readFile(fullPath, 'utf-8');
        const trimmed = raw.trim();
        if (trimmed) {
          knowledgeFile = candidate;
          knowledgeFileContent = trimmed.slice(0, MAX_KNOWLEDGE_CHARS);
          break;
        }
      }
    } catch {
      // missing file is normal
    }
  }

  const sections: string[] = [];
  if (customInstructions) {
    sections.push(customInstructions.slice(0, MAX_KNOWLEDGE_CHARS));
  }
  if (knowledgeFile && knowledgeFileContent) {
    sections.push(`[From ${knowledgeFile}]\n${knowledgeFileContent}`);
  }

  const combinedPromptContext =
    sections.length > 0
      ? `<project_knowledge>\n${sections.join('\n\n')}\n</project_knowledge>`
      : '';

  return {
    customInstructions,
    knowledgeFile,
    knowledgeFileContent,
    combinedPromptContext,
  };
}

export async function updateProjectKnowledge(
  projectId: string,
  customInstructions: string,
): Promise<ProjectKnowledgeData> {
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { id: true, settings: true },
  });
  if (!project) {
    throw new Error('Project not found');
  }

  const normalized = customInstructions.trim().slice(0, MAX_KNOWLEDGE_CHARS);
  const settingsObj = parseSettingsObject(project.settings);
  if (normalized) {
    settingsObj.customInstructions = normalized;
  } else {
    delete settingsObj.customInstructions;
  }

  await prisma.project.update({
    where: { id: projectId },
    data: {
      settings: JSON.stringify(settingsObj),
      updatedAt: new Date(),
    },
  });

  return getProjectKnowledge(projectId);
}
