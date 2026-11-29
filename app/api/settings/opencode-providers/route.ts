/**
 * OpenCode providers API Route
 * GET /api/settings/opencode-providers - Model providers OpenCode can connect, with their sign-in methods
 */

import { NextResponse } from 'next/server';
import { listOpenCodeProviders } from '@/lib/services/cli/opencode-server';

export async function GET() {
  try {
    return NextResponse.json(await listOpenCodeProviders());
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to list OpenCode providers' },
      { status: 500 },
    );
  }
}

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
