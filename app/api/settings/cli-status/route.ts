/**
 * CLI Status API Route
 * GET /api/settings/cli-status - Check CLI installation status
 */

import { NextRequest, NextResponse } from 'next/server';
import { exec } from 'child_process';
import { promisify } from 'util';
import type { CLIStatus } from '@/types/backend';
import { CODEX_MODEL_DEFINITIONS } from '@/lib/constants/codexModels';
import { GEMINI_MODEL_DEFINITIONS } from '@/lib/constants/geminiModels';
import { OPENCODE_MODEL_DEFINITIONS } from '@/lib/constants/opencodeModels';

const execAsync = promisify(exec);
const CLI_CHECK_TIMEOUT_MS = 5_000;
const CLI_STATUS_CACHE_TTL_MS = 30_000;

interface CliStatusCache {
  value: CLIStatus | null;
  expiresAt: number;
  inflight: Promise<CLIStatus> | null;
}

const globalCliCache = globalThis as unknown as {
  __claudable_cli_status_cache__?: CliStatusCache;
};

const cliStatusCache: CliStatusCache =
  globalCliCache.__claudable_cli_status_cache__ ??
  (globalCliCache.__claudable_cli_status_cache__ = {
    value: null,
    expiresAt: 0,
    inflight: null,
  });

/**
 * Check that a CLI is installed by running `<executable> --version`
 */
async function checkCliVersion(executable: string): Promise<{
  installed: boolean;
  version?: string;
  error?: string;
}> {
  try {
    const { stdout } = await execAsync(`${executable} --version`, { timeout: CLI_CHECK_TIMEOUT_MS });
    return {
      installed: true,
      version: stdout.trim() || 'installed',
    };
  } catch (error) {
    return {
      installed: false,
      error: error instanceof Error ? error.message : `Failed to check ${executable}`,
    };
  }
}

async function probeAllCliStatuses(): Promise<CLIStatus> {
  // Check all CLI installations in parallel
  const [claude, codex, gemini, opencode] = await Promise.all([
    checkCliVersion('claude'),
    checkCliVersion(process.platform === 'win32' ? 'codex.cmd' : 'codex'),
    checkCliVersion('agy'),
    checkCliVersion('opencode'),
  ]);

  return {
    claude: { ...claude, checking: false },
    codex: { ...codex, checking: false, models: CODEX_MODEL_DEFINITIONS.map((model) => model.id) },
    gemini: { ...gemini, checking: false, models: GEMINI_MODEL_DEFINITIONS.map((model) => model.id) },
    opencode: { ...opencode, checking: false, models: OPENCODE_MODEL_DEFINITIONS.map((model) => model.id) },
  };
}

/**
 * GET /api/settings/cli-status
 * Check CLI installation status (with 30s TTL cache & concurrent probe deduplication; pass ?refresh=1 to force re-probe)
 */
export async function GET(request: NextRequest) {
  try {
    const forceRefresh = request.nextUrl.searchParams.get('refresh') === '1';
    const now = Date.now();

    if (!forceRefresh && cliStatusCache.value && now < cliStatusCache.expiresAt) {
      const response = NextResponse.json(cliStatusCache.value);
      response.headers.set('X-CLI-Status-Cache', 'HIT');
      return response;
    }

    if (!cliStatusCache.inflight || forceRefresh) {
      cliStatusCache.inflight = probeAllCliStatuses()
        .then((result) => {
          cliStatusCache.value = result;
          cliStatusCache.expiresAt = Date.now() + CLI_STATUS_CACHE_TTL_MS;
          return result;
        })
        .finally(() => {
          cliStatusCache.inflight = null;
        });
    }

    const status = await cliStatusCache.inflight;
    const response = NextResponse.json(status);
    response.headers.set('X-CLI-Status-Cache', 'MISS');
    return response;
  } catch (error) {
    console.error('[API] Failed to check CLI status:', error);
    return NextResponse.json(
      {
        error: 'Failed to check CLI status',
        message: error instanceof Error ? error.message : 'Unknown error',
      },
      { status: 500 }
    );
  }
}

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
