/**
 * GET /api/projects/[project_id]/history - List git checkpoints
 * POST /api/projects/[project_id]/history - Create manual checkpoint snapshot
 */

import { NextRequest, NextResponse } from 'next/server';
import { getProjectById } from '@/lib/services/project';
import {
  createAutoCheckpoint,
  listProjectCheckpoints,
  resolveProjectRepoPath,
} from '@/lib/services/checkpoints';

interface RouteContext {
  params: Promise<{ project_id: string }>;
}

export async function GET(request: NextRequest, { params }: RouteContext) {
  try {
    const { project_id } = await params;
    const { searchParams } = new URL(request.url);
    const limit = Math.min(Math.max(parseInt(searchParams.get('limit') || '30', 10) || 30, 1), 100);

    const history = await listProjectCheckpoints(project_id, limit);
    const response = NextResponse.json({
      success: true,
      ...history,
    });
    response.headers.set('Cache-Control', 'no-store');
    return response;
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to load history';
    const status = message === 'Project not found' ? 404 : 500;
    return NextResponse.json({ success: false, error: message }, { status });
  }
}

export async function POST(request: NextRequest, { params }: RouteContext) {
  try {
    const { project_id } = await params;
    const project = await getProjectById(project_id);
    if (!project) {
      return NextResponse.json({ success: false, error: 'Project not found' }, { status: 404 });
    }

    const body = await request.json().catch(() => ({}));
    const summary =
      typeof body?.message === 'string' && body.message.trim().length > 0
        ? body.message.trim()
        : 'Manual checkpoint';

    const repoPath = resolveProjectRepoPath(project_id, project.repoPath);
    const checkpoint = await createAutoCheckpoint({
      projectId: project_id,
      repoPath,
      summary,
      cliSource: 'manual',
    });

    return NextResponse.json({
      success: true,
      created: Boolean(checkpoint),
      checkpoint,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to create checkpoint';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
