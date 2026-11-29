/**
 * POST /api/projects/[project_id]/duplicate
 * Remix / fork an existing project (copies source files + git history + settings/knowledge
 * into a new independent project, skipping node_modules/.next/.turbo/.vercel).
 */

import { NextRequest, NextResponse } from 'next/server';
import fs from 'node:fs/promises';
import path from 'node:path';
import { prisma } from '@/lib/db/client';
import { getProjectById } from '@/lib/services/project';
import { resolveProjectRepoPath } from '@/lib/services/checkpoints';
import { generateProjectId } from '@/lib/utils';

interface RouteContext {
  params: Promise<{ project_id: string }>;
}

const SKIP_COPY_DIRS = new Set(['node_modules', '.next', '.turbo', '.cache', '.vercel']);
const SKIP_COPY_FILES = new Set(['.DS_Store']);

async function copyProjectTree(sourceDir: string, destDir: string): Promise<number> {
  await fs.mkdir(destDir, { recursive: true });
  const entries = await fs.readdir(sourceDir, { withFileTypes: true });
  let copiedFiles = 0;

  for (const entry of entries) {
    if (entry.isSymbolicLink()) continue;

    const src = path.join(sourceDir, entry.name);
    const dst = path.join(destDir, entry.name);

    if (entry.isDirectory()) {
      if (SKIP_COPY_DIRS.has(entry.name)) continue;
      copiedFiles += await copyProjectTree(src, dst);
      continue;
    }

    if (!entry.isFile() || SKIP_COPY_FILES.has(entry.name)) continue;
    await fs.copyFile(src, dst);
    copiedFiles += 1;
  }

  return copiedFiles;
}

export async function POST(request: NextRequest, { params }: RouteContext) {
  try {
    const { project_id } = await params;
    const source = await getProjectById(project_id);
    if (!source) {
      return NextResponse.json({ success: false, error: 'Project not found' }, { status: 404 });
    }

    const body = await request.json().catch(() => ({}));
    const newName =
      typeof body?.name === 'string' && body.name.trim().length > 0
        ? body.name.trim()
        : `${source.name} (Copy)`;

    const newProjectId = generateProjectId();
    const sourceRepoPath = resolveProjectRepoPath(project_id, source.repoPath);
    const destRepoPath = resolveProjectRepoPath(newProjectId, null);

    let copiedFiles = 0;
    try {
      await fs.access(sourceRepoPath);
      copiedFiles = await copyProjectTree(sourceRepoPath, destRepoPath);
    } catch {
      await fs.mkdir(destRepoPath, { recursive: true });
    }

    const created = await prisma.project.create({
      data: {
        id: newProjectId,
        name: newName,
        description: source.description,
        initialPrompt: source.initialPrompt,
        repoPath: destRepoPath,
        preferredCli: source.preferredCli || 'claude',
        selectedModel: source.selectedModel,
        fallbackEnabled: source.fallbackEnabled ?? false,
        settings: (source as { settings?: string | null }).settings ?? null,
        templateType: source.templateType ?? 'nextjs',
        status: 'idle',
        lastActiveAt: new Date(),
      },
    });

    return NextResponse.json(
      {
        success: true,
        data: created,
        copiedFiles,
      },
      { status: 201 },
    );
  } catch (error) {
    console.error('[API] Failed to duplicate project:', error);
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to duplicate project',
      },
      { status: 500 },
    );
  }
}

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
