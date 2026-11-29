/**
 * POST /api/projects/[project_id]/history/restore
 * Non-destructively restore project files to a previous git checkpoint commit.
 */

import { NextRequest, NextResponse } from 'next/server';
import { restoreProjectCheckpoint } from '@/lib/services/checkpoints';

interface RouteContext {
  params: Promise<{ project_id: string }>;
}

export async function POST(request: NextRequest, { params }: RouteContext) {
  try {
    const { project_id } = await params;
    const body = await request.json().catch(() => ({}));
    const sha = typeof body?.sha === 'string' ? body.sha.trim() : '';

    if (!sha || !/^[0-9a-f]{7,40}$/i.test(sha)) {
      return NextResponse.json(
        { success: false, error: 'A valid commit SHA is required' },
        { status: 400 },
      );
    }

    const result = await restoreProjectCheckpoint(project_id, sha);
    return NextResponse.json({
      success: true,
      ...result,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to restore checkpoint';
    const status = message === 'Project not found' ? 404 : 400;
    return NextResponse.json({ success: false, error: message }, { status });
  }
}

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
