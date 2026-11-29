/**
 * OpenCode provider API Route
 * PUT /api/settings/opencode-providers/[provider] - Save an API key: { key, metadata }
 */

import { NextRequest, NextResponse } from 'next/server';
import { readPromptAnswers, saveOpenCodeApiKey } from '@/lib/services/cli/opencode-server';

interface RouteContext {
  params: Promise<{ provider: string }>;
}

export async function PUT(request: NextRequest, { params }: RouteContext) {
  const { provider } = await params;
  const body = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>;
  const key = typeof body.key === 'string' ? body.key.trim() : '';
  if (!key) {
    return NextResponse.json({ error: 'Enter an API key' }, { status: 400 });
  }
  try {
    await saveOpenCodeApiKey(provider, key, readPromptAnswers(body.metadata));
    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to save the API key' },
      { status: 500 },
    );
  }
}

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
