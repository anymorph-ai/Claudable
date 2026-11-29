/**
 * GET /api/projects/[project_id]/history/[sha]/diff
 * Return unified diff and changed file list for a checkpoint commit.
 */

import { NextRequest, NextResponse } from 'next/server';
import { getProjectById } from '@/lib/services/project';
import { resolveProjectRepoPath } from '@/lib/services/checkpoints';
import { getCommitUnifiedDiff } from '@/lib/services/git';

interface RouteContext {
  params: Promise<{ project_id: string; sha: string }>;
}

export async function GET(_request: NextRequest, { params }: RouteContext) {
  try {
    const { project_id, sha } = await params;
    if (!sha || !/^[0-9a-f]{7,40}$/i.test(sha)) {
      return NextResponse.json(
        { success: false, error: 'Invalid commit SHA' },
        { status: 400 },
      );
    }

    const project = await getProjectById(project_id);
    if (!project) {
      return NextResponse.json({ success: false, error: 'Project not found' }, { status: 404 });
    }

    const repoPath = resolveProjectRepoPath(project_id, project.repoPath);
    const result = getCommitUnifiedDiff(repoPath, sha);
    const response = NextResponse.json({ success: true, ...result });
    response.headers.set('Cache-Control', 'no-store');
    return response;
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to load commit diff';
    return NextResponse.json({ success: false, error: message }, { status: 400 });
  }
}

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
