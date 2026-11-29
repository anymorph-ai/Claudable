/**
 * POST /api/chat/[project_id]/stop
 * Stop / cancel any in-flight AI generation for the project.
 */

import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db/client';
import { activeRunRegistry } from '@/lib/services/cli/run-registry';
import { streamManager } from '@/lib/services/stream';

interface RouteContext {
  params: Promise<{ project_id: string }>;
}

export async function POST(_request: NextRequest, { params }: RouteContext) {
  try {
    const { project_id } = await params;

    const result = activeRunRegistry.stop(project_id);

    // Ensure any stale pending/processing/running DB requests are cleared immediately
    await prisma.userRequest.updateMany({
      where: {
        projectId: project_id,
        status: { in: ['pending', 'processing', 'running'] },
      },
      data: {
        status: 'completed',
        errorMessage: 'Stopped by user',
        completedAt: new Date(),
      },
    });

    streamManager.publish(project_id, {
      type: 'status',
      data: {
        status: 'completed',
        message: 'Generation stopped by user',
        ...(result.requestId ? { requestId: result.requestId } : {}),
      },
    });

    return NextResponse.json({
      success: true,
      stopped: result.stopped,
      requestId: result.requestId ?? null,
      provider: result.provider ?? null,
    });
  } catch (error) {
    console.error('[API] Failed to stop AI generation:', error);
    return NextResponse.json(
      {
        success: false,
        error: 'Failed to stop generation',
        message: error instanceof Error ? error.message : 'Unknown error',
      },
      { status: 500 },
    );
  }
}

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
