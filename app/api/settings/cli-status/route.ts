/**
 * CLI Status API Route
 * GET /api/settings/cli-status - Check CLI installation status
 */

import { NextRequest, NextResponse } from 'next/server';
import { exec } from 'child_process';
import { promisify } from 'util';
import type { CLIStatus } from '@/types/backend';
import { CODEX_MODEL_DEFINITIONS } from '@/lib/constants/codexModels';
import { QWEN_MODEL_DEFINITIONS } from '@/lib/constants/qwenModels';
import { GLM_MODEL_DEFINITIONS } from '@/lib/constants/glmModels';
import { MINIMAX_MODEL_DEFINITIONS } from '@/lib/constants/minimaxModels';
import { CURSOR_MODEL_DEFINITIONS } from '@/lib/constants/cursorModels';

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
 * Check Claude Code CLI installation
 */
async function checkClaudeCodeCLI(): Promise<{
  installed: boolean;
  version?: string;
  error?: string;
}> {
  try {
    const { stdout } = await execAsync('claude --version', { timeout: CLI_CHECK_TIMEOUT_MS });
    const version = stdout.trim();
    return {
      installed: true,
      version,
    };
  } catch (error) {
    return {
      installed: false,
      error: error instanceof Error ? error.message : 'Failed to check CLI',
    };
  }
}

async function checkCodexCLI(): Promise<{
  installed: boolean;
  version?: string;
  error?: string;
}> {
  const executable = process.platform === 'win32' ? 'codex.cmd' : 'codex';
  try {
    const { stdout } = await execAsync(`${executable} --version`, { timeout: CLI_CHECK_TIMEOUT_MS });
    const version = stdout.trim();
    return {
      installed: true,
      version: version || 'installed',
    };
  } catch (error) {
    return {
      installed: false,
      error: error instanceof Error ? error.message : 'Failed to check Codex CLI',
    };
  }
}

async function checkCursorCLI(): Promise<{
  installed: boolean;
  version?: string;
  error?: string;
}> {
  const executable = process.platform === 'win32' ? 'cursor-agent.cmd' : 'cursor-agent';
  try {
    const { stdout, stderr } = await execAsync(`${executable} --version`, { timeout: CLI_CHECK_TIMEOUT_MS });
    const output = `${stdout.trim()} ${stderr.trim()}`.trim();
    const version = output.length > 0 ? output : 'installed';
    return {
      installed: true,
      version,
    };
  } catch (error) {
    return {
      installed: false,
      error: error instanceof Error ? error.message : 'Failed to check Cursor CLI',
    };
  }
}

async function checkQwenCLI(): Promise<{
  installed: boolean;
  version?: string;
  error?: string;
}> {
  const executable = process.platform === 'win32' ? 'qwen.cmd' : 'qwen';
  try {
    const { stdout } = await execAsync(`${executable} --version`, { timeout: CLI_CHECK_TIMEOUT_MS });
    const version = stdout.trim();
    return {
      installed: true,
      version: version || 'installed',
    };
  } catch (error) {
    return {
      installed: false,
      error: error instanceof Error ? error.message : 'Failed to check Qwen CLI',
    };
  }
}

async function probeAllCliStatuses(): Promise<CLIStatus> {
  const status: CLIStatus = {
    claude: { installed: false, checking: false },
    cursor: { installed: false, checking: false },
    codex: { installed: false, checking: false },
    gemini: { installed: false, checking: false },
    qwen: { installed: false, checking: false },
    glm: { installed: false, checking: false },
    minimax: { installed: false, checking: false },
  };

  // Check all CLI installations in parallel
  const [claudeStatus, codexStatus, cursorStatus, qwenStatus] = await Promise.all([
    checkClaudeCodeCLI(),
    checkCodexCLI(),
    checkCursorCLI(),
    checkQwenCLI(),
  ]);

  status.claude = {
    installed: claudeStatus.installed,
    version: claudeStatus.version,
    checking: false,
    error: claudeStatus.error,
  };

  status.codex = {
    installed: codexStatus.installed,
    version: codexStatus.version,
    checking: false,
    error: codexStatus.error,
    models: CODEX_MODEL_DEFINITIONS.map(model => model.id),
  };

  status.cursor = {
    installed: cursorStatus.installed,
    version: cursorStatus.version,
    checking: false,
    error: cursorStatus.error,
    models: CURSOR_MODEL_DEFINITIONS.map((model) => model.id),
  };

  status.qwen = {
    installed: qwenStatus.installed,
    version: qwenStatus.version,
    checking: false,
    error: qwenStatus.error,
    models: QWEN_MODEL_DEFINITIONS.map((model) => model.id),
  };

  status.glm = {
    installed: claudeStatus.installed,
    version: claudeStatus.version,
    checking: false,
    error: claudeStatus.error,
    models: GLM_MODEL_DEFINITIONS.map((model) => model.id),
  };

  // MiniMax reuses the Claude Code runtime (Anthropic-compatible endpoint)
  status.minimax = {
    installed: claudeStatus.installed,
    version: claudeStatus.version,
    checking: false,
    error: claudeStatus.error,
    models: MINIMAX_MODEL_DEFINITIONS.map((model) => model.id),
  };

  return status;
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
