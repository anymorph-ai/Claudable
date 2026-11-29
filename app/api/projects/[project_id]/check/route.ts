/**
 * POST /api/projects/[project_id]/check
 * Runs TypeScript type-check (`tsc --noEmit --pretty false`) inside the project repo
 * and returns structured diagnostics for 1-click jump-to-file and Fix with AI.
 */

import { NextRequest, NextResponse } from 'next/server';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { getProjectById } from '@/lib/services/project';
import { resolveProjectRepoPath } from '@/lib/services/checkpoints';

interface RouteContext {
  params: Promise<{ project_id: string }>;
}

export interface TypeCheckDiagnostic {
  file: string;
  line: number;
  column: number;
  code: string;
  message: string;
}

const TSC_LINE_REGEX = /^(.+?)\((\d+),(\d+)\):\s+error\s+(TS\d+):\s+(.+)$/;

function parseTscOutput(output: string): TypeCheckDiagnostic[] {
  const diagnostics: TypeCheckDiagnostic[] = [];
  for (const rawLine of output.split(/\r?\n/)) {
    const line = rawLine.trim();
    const match = line.match(TSC_LINE_REGEX);
    if (match) {
      diagnostics.push({
        file: match[1].replace(/\\/g, '/'),
        line: Number.parseInt(match[2], 10) || 1,
        column: Number.parseInt(match[3], 10) || 1,
        code: match[4],
        message: match[5],
      });
    }
  }
  return diagnostics;
}

async function resolveTscBinary(repoPath: string): Promise<{ cmd: string; args: string[] }> {
  const binName = process.platform === 'win32' ? 'tsc.cmd' : 'tsc';
  const candidates = [
    path.join(repoPath, 'node_modules', '.bin', binName),
    path.join(process.cwd(), 'node_modules', '.bin', binName),
  ];

  for (const candidate of candidates) {
    try {
      await fs.access(candidate);
      return { cmd: candidate, args: ['--noEmit', '--pretty', 'false'] };
    } catch {
      // try next
    }
  }

  return {
    cmd: process.platform === 'win32' ? 'npx.cmd' : 'npx',
    args: ['--no-install', 'tsc', '--noEmit', '--pretty', 'false'],
  };
}

export async function POST(_request: NextRequest, { params }: RouteContext) {
  const startedAt = Date.now();
  try {
    const { project_id } = await params;
    const project = await getProjectById(project_id);
    if (!project) {
      return NextResponse.json({ success: false, error: 'Project not found' }, { status: 404 });
    }

    const repoPath = resolveProjectRepoPath(project_id, project.repoPath);
    try {
      await fs.access(path.join(repoPath, 'tsconfig.json'));
    } catch {
      return NextResponse.json(
        {
          success: false,
          error: 'No tsconfig.json found in project directory',
        },
        { status: 400 },
      );
    }

    const { cmd, args } = await resolveTscBinary(repoPath);

    const runResult = await new Promise<{ exitCode: number | null; output: string; timedOut: boolean }>(
      (resolve) => {
        const child = spawn(cmd, args, {
          cwd: repoPath,
          shell: process.platform === 'win32',
          stdio: ['ignore', 'pipe', 'pipe'],
        });

        let stdout = '';
        let stderr = '';
        let timedOut = false;

        const timer = setTimeout(() => {
          timedOut = true;
          try {
            child.kill('SIGTERM');
          } catch {
            // ignore
          }
        }, 25_000);

        child.stdout?.on('data', (chunk) => {
          if (stdout.length < 100_000) stdout += String(chunk);
        });
        child.stderr?.on('data', (chunk) => {
          if (stderr.length < 100_000) stderr += String(chunk);
        });
        child.on('error', (error) => {
          clearTimeout(timer);
          resolve({ exitCode: -1, output: error.message, timedOut: false });
        });
        child.on('close', (code) => {
          clearTimeout(timer);
          const combined = [stdout.trim(), stderr.trim()].filter(Boolean).join('\n');
          resolve({ exitCode: code, output: combined, timedOut });
        });
      },
    );

    const errors = parseTscOutput(runResult.output);
    const ok = runResult.exitCode === 0 && !runResult.timedOut;

    return NextResponse.json({
      success: true,
      ok,
      timedOut: runResult.timedOut,
      errorCount: errors.length,
      errors: errors.slice(0, 100),
      rawOutput: runResult.output.slice(0, 16_000),
      durationMs: Date.now() - startedAt,
    });
  } catch (error) {
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : 'Type check failed',
      },
      { status: 500 },
    );
  }
}

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
