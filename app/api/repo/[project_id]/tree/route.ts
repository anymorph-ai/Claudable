/**
 * GET /api/repo/[project_id]/tree
 * Retrieve project file tree
 */

import { NextRequest, NextResponse } from 'next/server';
import {
  listProjectDirectory,
  listProjectDirectoryTree,
  FileBrowserError,
} from '@/lib/services/file-browser';

interface RouteContext {
  params: Promise<{ project_id: string }>;
}

const mapEntry = (entry: { path: string; type: 'file' | 'directory'; size?: number; hasChildren?: boolean }) => ({
  path: entry.path,
  type: entry.type === 'directory' ? 'dir' : 'file',
  size: entry.size ?? undefined,
  hasChildren: Boolean(entry.hasChildren),
});

export async function GET(request: NextRequest, { params }: RouteContext) {
  try {
    const { project_id } = await params;
    const { searchParams } = new URL(request.url);
    const dir = searchParams.get('dir') ?? '.';
    const depthParam = searchParams.get('depth');

    if (depthParam) {
      const depth = parseInt(depthParam, 10) || 2;
      const result = await listProjectDirectoryTree(project_id, dir, depth);
      const folders: Record<string, ReturnType<typeof mapEntry>[]> = {};
      for (const [folderPath, children] of Object.entries(result.folders)) {
        folders[folderPath] = children.map(mapEntry);
      }
      const response = NextResponse.json({
        entries: result.entries.map(mapEntry),
        folders,
      });
      response.headers.set('Cache-Control', 'no-store');
      return response;
    }

    const entries = await listProjectDirectory(project_id, dir);
    const payload = entries.map(mapEntry);

    const response = NextResponse.json(payload);
    response.headers.set('Cache-Control', 'no-store');
    return response;
  } catch (error) {
    if (error instanceof FileBrowserError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status }
      );
    }

    console.error('[API] Failed to list repo tree:', error);
    return NextResponse.json(
      { error: 'Failed to load repository tree' },
      { status: 500 }
    );
  }
}

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
