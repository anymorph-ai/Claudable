/**
 * GET /api/projects/[project_id]/diff
 * Return current uncommitted working-tree diff.
 */

import { NextRequest, NextResponse } from 'next/server';
import { getProjectById } from '@/lib/services/project';
import { resolveProjectRepoPath } from '@/lib/services/checkpoints';
import { getWorkingTreeDiff } from '@/lib/services/git';

interface RouteContext {
  params: Promise<{ project_id: string }>;
}

export async function GET(_request: NextRequest, { params }: RouteContext) {
  try {
    const { project_id } = await params;
    const project = await getProjectById(project_id);
    if (!project) {
      return NextResponse.json({ success: false, error: 'Project not found' }, { status: 404 });
    }

    const repoPath = resolveProjectRepoPath(project_id, project.repoPath);
    const result = getWorkingTreeDiff(repoPath);
    const response = NextResponse.json({ success: true, ...result });
    response.headers.set('Cache-Control', 'no-store');
    return response;
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to load diff';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
