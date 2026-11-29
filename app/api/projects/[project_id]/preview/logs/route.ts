/**
 * GET /api/projects/[project_id]/preview/logs - Read live preview dev server logs & last error
 * DELETE /api/projects/[project_id]/preview/logs - Clear preview logs & error state
 */

import { NextRequest, NextResponse } from 'next/server';
import { previewManager } from '@/lib/services/preview';

interface RouteContext {
  params: Promise<{ project_id: string }>;
}

export async function GET(_request: NextRequest, { params }: RouteContext) {
  try {
    const { project_id } = await params;
    const info = previewManager.getStatus(project_id);
    const response = NextResponse.json({
      success: true,
      status: info.status,
      url: info.url,
      port: info.port,
      logs: info.logs,
      lastError: info.lastError ?? null,
    });
    response.headers.set('Cache-Control', 'no-store');
    return response;
  } catch (error) {
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to fetch preview logs',
      },
      { status: 500 },
    );
  }
}

export async function DELETE(_request: NextRequest, { params }: RouteContext) {
  try {
    const { project_id } = await params;
    previewManager.clearLogs(project_id);
    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to clear preview logs',
      },
      { status: 500 },
    );
  }
}

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
