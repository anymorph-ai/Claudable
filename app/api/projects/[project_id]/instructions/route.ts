/**
 * GET /api/projects/[project_id]/instructions - Read project knowledge & custom instructions
 * PUT /api/projects/[project_id]/instructions - Save custom instructions
 */

import { NextRequest, NextResponse } from 'next/server';
import {
  getProjectKnowledge,
  updateProjectKnowledge,
} from '@/lib/services/project-knowledge';

interface RouteContext {
  params: Promise<{ project_id: string }>;
}

export async function GET(_request: NextRequest, { params }: RouteContext) {
  try {
    const { project_id } = await params;
    const knowledge = await getProjectKnowledge(project_id);
    const response = NextResponse.json({ success: true, ...knowledge });
    response.headers.set('Cache-Control', 'no-store');
    return response;
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to load instructions';
    const status = message === 'Project not found' ? 404 : 500;
    return NextResponse.json({ success: false, error: message }, { status });
  }
}

export async function PUT(request: NextRequest, { params }: RouteContext) {
  try {
    const { project_id } = await params;
    const body = await request.json().catch(() => ({}));
    const customInstructions =
      typeof body?.customInstructions === 'string'
        ? body.customInstructions
        : typeof body?.instructions === 'string'
        ? body.instructions
        : '';

    const knowledge = await updateProjectKnowledge(project_id, customInstructions);
    return NextResponse.json({ success: true, ...knowledge });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to save instructions';
    const status = message === 'Project not found' ? 404 : 500;
    return NextResponse.json({ success: false, error: message }, { status });
  }
}

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
