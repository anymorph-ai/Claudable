/**
 * /api/repo/[project_id]/file
 * Retrieve and update file content
 */

import { NextRequest, NextResponse } from 'next/server';
import {
  readProjectFileContent,
  writeProjectFileContent,
  createProjectFile,
  createProjectDirectory,
  renameProjectEntry,
  deleteProjectEntry,
  FileBrowserError,
} from '@/lib/services/file-browser';

interface RouteContext {
  params: Promise<{ project_id: string }>;
}

export async function GET(request: NextRequest, { params }: RouteContext) {
  try {
    const { project_id } = await params;
    const { searchParams } = new URL(request.url);
    const path = searchParams.get('path');

    if (!path) {
      return NextResponse.json(
        { error: 'path query parameter is required' },
        { status: 400 }
      );
    }

    const file = await readProjectFileContent(project_id, path);
    const response = NextResponse.json(file);
    response.headers.set('Cache-Control', 'no-store');
    return response;
  } catch (error) {
    if (error instanceof FileBrowserError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status }
      );
    }

    console.error('[API] Failed to read file:', error);
    return NextResponse.json(
      { error: 'Failed to read file' },
      { status: 500 }
    );
  }
}

export async function PUT(request: NextRequest, { params }: RouteContext) {
  try {
    const { project_id } = await params;
    const body = await request.json();
    const path = body?.path;
    const content = body?.content;

    if (!path || typeof path !== 'string') {
      return NextResponse.json(
        { error: 'path is required' },
        { status: 400 }
      );
    }

    if (typeof content !== 'string') {
      return NextResponse.json(
        { error: 'content must be a string' },
        { status: 400 }
      );
    }

    await writeProjectFileContent(project_id, path, content);
    return NextResponse.json({ success: true, path });
  } catch (error) {
    if (error instanceof FileBrowserError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status }
      );
    }

    console.error('[API] Failed to write file:', error);
    return NextResponse.json(
      { error: 'Failed to write file' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest, { params }: RouteContext) {
  try {
    const { project_id } = await params;
    const body = await request.json().catch(() => ({}));
    const entryPath = body?.path;
    const entryType = body?.type === 'dir' || body?.type === 'directory' ? 'dir' : 'file';
    const content = typeof body?.content === 'string' ? body.content : '';

    if (!entryPath || typeof entryPath !== 'string') {
      return NextResponse.json({ error: 'path is required' }, { status: 400 });
    }

    const created =
      entryType === 'dir'
        ? await createProjectDirectory(project_id, entryPath)
        : await createProjectFile(project_id, entryPath, content);

    return NextResponse.json({ success: true, type: entryType, ...created }, { status: 201 });
  } catch (error) {
    if (error instanceof FileBrowserError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error('[API] Failed to create file/directory:', error);
    return NextResponse.json({ error: 'Failed to create entry' }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest, { params }: RouteContext) {
  try {
    const { project_id } = await params;
    const body = await request.json().catch(() => ({}));
    const oldPath = body?.oldPath;
    const newPath = body?.newPath;

    if (!oldPath || typeof oldPath !== 'string' || !newPath || typeof newPath !== 'string') {
      return NextResponse.json({ error: 'oldPath and newPath are required' }, { status: 400 });
    }

    const result = await renameProjectEntry(project_id, oldPath, newPath);
    return NextResponse.json({ success: true, ...result });
  } catch (error) {
    if (error instanceof FileBrowserError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error('[API] Failed to rename entry:', error);
    return NextResponse.json({ error: 'Failed to rename entry' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest, { params }: RouteContext) {
  try {
    const { project_id } = await params;
    const { searchParams } = new URL(request.url);
    let targetPath = searchParams.get('path');
    if (!targetPath) {
      const body = await request.json().catch(() => ({}));
      if (typeof body?.path === 'string') {
        targetPath = body.path;
      }
    }

    if (!targetPath) {
      return NextResponse.json({ error: 'path is required' }, { status: 400 });
    }

    const result = await deleteProjectEntry(project_id, targetPath);
    return NextResponse.json({ success: true, ...result });
  } catch (error) {
    if (error instanceof FileBrowserError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error('[API] Failed to delete entry:', error);
    return NextResponse.json({ error: 'Failed to delete entry' }, { status: 500 });
  }
}

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
