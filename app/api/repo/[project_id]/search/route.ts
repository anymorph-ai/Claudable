/**
 * GET /api/repo/[project_id]/search?q=...
 * Fast project file & content search (respecting ignore rules and symlink boundaries).
 */

import { NextRequest, NextResponse } from 'next/server';
import { searchProjectFiles, FileBrowserError } from '@/lib/services/file-browser';

interface RouteContext {
  params: Promise<{ project_id: string }>;
}

export async function GET(request: NextRequest, { params }: RouteContext) {
  try {
    const { project_id } = await params;
    const { searchParams } = new URL(request.url);
    const query = searchParams.get('q') ?? '';
    const limit = parseInt(searchParams.get('limit') || '50', 10) || 50;

    if (!query.trim()) {
      return NextResponse.json({ success: true, matches: [] });
    }

    const matches = await searchProjectFiles(project_id, query, limit);
    const response = NextResponse.json({ success: true, matches });
    response.headers.set('Cache-Control', 'no-store');
    return response;
  } catch (error) {
    if (error instanceof FileBrowserError) {
      return NextResponse.json({ success: false, error: error.message }, { status: error.status });
    }
    console.error('[API] Failed to search project files:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to search project files' },
      { status: 500 },
    );
  }
}

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
