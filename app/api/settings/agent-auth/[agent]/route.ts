/**
 * Agent sign-in API Route
 * GET    /api/settings/agent-auth/[agent] - Current sign-in
 * POST   /api/settings/agent-auth/[agent] - Start signing in; OpenCode takes { provider, method, inputs }
 * PATCH  /api/settings/agent-auth/[agent] - Send the code the provider showed after sign-in: { code }
 * DELETE /api/settings/agent-auth/[agent] - Cancel signing in
 */

import { NextRequest, NextResponse } from 'next/server';
import { isActiveCliId, type ActiveCliId } from '@/lib/utils/cliOptions';
import {
  cancelAgentSignIn,
  getAgentSignIn,
  startAgentSignIn,
  submitAgentSignInCode,
} from '@/lib/services/cli/agent-auth';
import { readPromptAnswers } from '@/lib/services/cli/opencode-server';

interface RouteContext {
  params: Promise<{ agent: string }>;
}

async function readAgent({ params }: RouteContext): Promise<ActiveCliId | null> {
  const { agent } = await params;
  return isActiveCliId(agent) ? agent : null;
}

async function readBody(request: NextRequest): Promise<Record<string, unknown>> {
  return ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>;
}

const unknownAgent = () => NextResponse.json({ error: 'Unknown agent' }, { status: 404 });

const signInFailed = (error: unknown) =>
  NextResponse.json({ error: error instanceof Error ? error.message : 'Sign-in failed' }, { status: 500 });

export async function GET(_request: NextRequest, context: RouteContext) {
  const agent = await readAgent(context);
  return agent ? NextResponse.json(getAgentSignIn(agent)) : unknownAgent();
}

export async function POST(request: NextRequest, context: RouteContext) {
  const agent = await readAgent(context);
  if (!agent) {
    return unknownAgent();
  }
  const body = await readBody(request);
  try {
    const signIn = await startAgentSignIn(agent, {
      provider: typeof body.provider === 'string' ? body.provider : undefined,
      method: typeof body.method === 'number' ? body.method : undefined,
      inputs: readPromptAnswers(body.inputs),
    });
    return NextResponse.json(signIn);
  } catch (error) {
    return signInFailed(error);
  }
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  const agent = await readAgent(context);
  if (!agent) {
    return unknownAgent();
  }
  const body = await readBody(request);
  try {
    return NextResponse.json(await submitAgentSignInCode(agent, typeof body.code === 'string' ? body.code : ''));
  } catch (error) {
    return signInFailed(error);
  }
}

export async function DELETE(_request: NextRequest, context: RouteContext) {
  const agent = await readAgent(context);
  return agent ? NextResponse.json(cancelAgentSignIn(agent)) : unknownAgent();
}

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
