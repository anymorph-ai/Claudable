/**
 * Agent sign-in status API Route
 * GET /api/settings/agent-auth - Whether each coding agent is signed in
 */

import { NextResponse } from 'next/server';
import { getAgentAuthStatuses } from '@/lib/services/cli/agent-auth';

export async function GET() {
  return NextResponse.json(await getAgentAuthStatuses());
}

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
