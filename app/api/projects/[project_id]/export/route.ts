/**
 * GET /api/projects/[project_id]/export
 * Download project source code as a standard ZIP archive (excluding node_modules/.next/.git).
 */

import { NextRequest, NextResponse } from 'next/server';
import fs from 'node:fs/promises';
import { getProjectById } from '@/lib/services/project';
import { resolveProjectRepoPath } from '@/lib/services/checkpoints';
import { createProjectZipBuffer } from '@/lib/utils/zip';

interface RouteContext {
  params: Promise<{ project_id: string }>;
}

function toSafeFilename(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'claudable-project';
}

export async function GET(_request: NextRequest, { params }: RouteContext) {
  try {
    const { project_id } = await params;
    const project = await getProjectById(project_id);
    if (!project) {
      return NextResponse.json({ success: false, error: 'Project not found' }, { status: 404 });
    }

    const repoPath = resolveProjectRepoPath(project_id, project.repoPath);
    try {
      await fs.access(repoPath);
    } catch {
      return NextResponse.json(
        { success: false, error: 'Project directory not found' },
        { status: 404 },
      );
    }

    const { buffer, fileCount } = await createProjectZipBuffer(repoPath);
    const filename = `${toSafeFilename(project.name)}.zip`;

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        'Content-Type': 'application/zip',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Content-Length': String(buffer.length),
        'X-Export-File-Count': String(fileCount),
        'Cache-Control': 'no-store',
      },
    });
  } catch (error) {
    console.error('[API] Failed to export project ZIP:', error);
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to export project',
      },
      { status: 500 },
    );
  }
}

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
