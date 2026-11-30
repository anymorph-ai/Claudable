/**
 * Runs a coding agent CLI that prints one JSON event per line (Gemini through agy, OpenCode)
 * and mirrors its replies and tool results into the project chat.
 */

import { spawn } from 'child_process';
import readline from 'node:readline';
import path from 'path';
import fs from 'fs/promises';
import { randomUUID } from 'crypto';
import type { CreateMessageInput } from '@/types/backend';
import type { ReasoningEffort } from '@/lib/constants/reasoningEffort';
import { streamManager } from '@/lib/services/stream';
import { createMessage } from '@/lib/services/message';
import { getProjectById } from '@/lib/services/project';
import {
  markUserRequestAsRunning,
  markUserRequestAsCompleted,
  markUserRequestAsFailed,
} from '@/lib/services/user-requests';
import { serializeMessage, createRealtimeMessage } from '@/lib/serializers/chat';
import { createAutoCheckpoint } from '@/lib/services/checkpoints';
import { clearCliSessionId, saveCliSessionId } from '@/lib/services/chat-sessions';
import { activeRunRegistry } from './run-registry';

export type AgentEvent =
  | { kind: 'session'; id: string }
  | { kind: 'text'; text: string; final: boolean }
  | { kind: 'tool'; name: string; filePath?: string; command?: string; output?: string; isError: boolean }
  | { kind: 'error'; message: string };

export interface AgentCli {
  id: 'gemini' | 'opencode';
  label: string;
  executable: string;
  buildArgs(options: { prompt: string; model: string; reasoningEffort?: ReasoningEffort; resumeSessionId?: string }): string[];
  parseEvent(event: Record<string, unknown>): AgentEvent[];
  // Matches the error the CLI reports when it no longer has the conversation it was asked to resume
  sessionNotFound: RegExp;
}

export interface AgentRunRequest {
  projectId: string;
  projectPath: string;
  instruction: string;
  model: string;
  reasoningEffort?: ReasoningEffort;
  resumeSessionId?: string;
  requestId?: string;
}

type RunOutcome = { status: 'completed' } | { status: 'stopped' } | { status: 'failed'; message: string };

export const readRecord = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' ? (value as Record<string, unknown>) : {};

export const readString = (value: unknown): string | undefined =>
  typeof value === 'string' && value.trim().length > 0 ? value : undefined;

export function initialProjectPrompt(initialPrompt: string): string {
  return `Create a new Next.js 15 application with the following requirements:
${initialPrompt}

Use App Router, TypeScript, and Tailwind CSS.
Set up the basic project structure and implement the requested features.`;
}

function publishStatus(projectId: string, status: 'starting' | 'running' | 'completed', message: string, requestId?: string) {
  streamManager.publish(projectId, {
    type: 'status',
    data: { status, message, ...(requestId ? { requestId } : {}) },
  });
}

async function persistMessage(agent: AgentCli, input: Omit<CreateMessageInput, 'cliSource'>) {
  const saved = await createMessage({
    ...input,
    metadata: { cli_type: agent.id, ...(input.metadata ?? {}) },
    cliSource: agent.id,
  });
  streamManager.publish(input.projectId, {
    type: 'message',
    data: serializeMessage(saved, { isStreaming: false, isFinal: true }),
  });
}

async function resolveRepoPath(projectId: string, projectPath: string): Promise<string> {
  const project = await getProjectById(projectId);
  if (!project) {
    throw new Error(`Project not found: ${projectId}`);
  }

  const absolute = path.resolve(process.cwd(), projectPath);
  const allowedBasePath = path.resolve(process.cwd(), process.env.PROJECTS_DIR || './data/projects');
  const relativeToBase = path.relative(allowedBasePath, absolute);
  if (relativeToBase.startsWith('..') || path.isAbsolute(relativeToBase)) {
    throw new Error(`Project path must be within ${allowedBasePath}. Got: ${absolute}`);
  }
  await fs.mkdir(absolute, { recursive: true });

  // Older projects keep the app in a repo/ subfolder
  const nestedRepo = path.join(absolute, 'repo');
  const nestedStats = await fs.stat(nestedRepo).catch(() => null);
  return nestedStats?.isDirectory() ? nestedRepo : absolute;
}

async function appendProjectContext(instruction: string, repoPath: string): Promise<string> {
  const entries = await fs.readdir(repoPath);
  const visible = entries.filter((name) => !name.startsWith('.git') && name !== 'AGENTS.md').sort();
  const context =
    visible.length === 0
      ? 'This is an empty project directory. Work directly in the current folder without creating extra subdirectories.'
      : `Current files in project directory: ${visible.join(', ')}
Work directly in the current directory. Do not create subdirectories unless specifically requested.`;
  return `${instruction}

<current_project_context>
${context}
</current_project_context>`;
}

const lastLines = (text: string): string =>
  text
    .replace(/\u001b\[[0-9;]*m/g, '')
    .trim()
    .split('\n')
    .slice(-5)
    .join('\n');

async function runAttempt(
  agent: AgentCli,
  request: AgentRunRequest,
  repoPath: string,
  prompt: string,
  resumeSessionId: string | undefined,
): Promise<RunOutcome> {
  const { projectId, requestId, model, reasoningEffort } = request;
  console.log(`[${agent.label}] Spawning ${agent.executable}`, { projectId, repoPath, model, reasoningEffort, resumeSessionId, requestId });

  const child = spawn(agent.executable, agent.buildArgs({ prompt, model, reasoningEffort, resumeSessionId }), {
    cwd: repoPath,
    env: process.env,
    // stdin stays closed so the CLI does not wait for piped input
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const exited = new Promise<{ code: number | null; signal: NodeJS.Signals | null; spawnError?: Error }>((resolve) => {
    child.once('error', (spawnError) => resolve({ code: null, signal: null, spawnError }));
    child.once('close', (code, signal) => resolve({ code, signal }));
  });
  const runHandle = activeRunRegistry.register(projectId, agent.id, () => child.kill('SIGTERM'), requestId);

  let stderr = '';
  child.stderr.on('data', (chunk) => {
    stderr = (stderr + String(chunk)).slice(-8000);
  });

  let sessionId: string | undefined;
  let errorMessage: string | undefined;
  let draftId: string | undefined;
  let draftText = '';

  const streamDraft = () => {
    const content = draftText.trim();
    if (!content) {
      return;
    }
    draftId = draftId ?? randomUUID();
    streamManager.publish(projectId, {
      type: 'message',
      data: createRealtimeMessage({
        id: draftId,
        projectId,
        role: 'assistant',
        messageType: 'chat',
        content,
        metadata: { cli_type: agent.id },
        cliSource: agent.id,
        requestId,
        isStreaming: true,
        isFinal: false,
      }),
    });
  };

  const flushDraft = async () => {
    const content = draftText.trim();
    const id = draftId;
    draftText = '';
    draftId = undefined;
    if (content) {
      await persistMessage(agent, { id, projectId, role: 'assistant', messageType: 'chat', content, requestId });
    }
  };

  const handleEvent = async (event: AgentEvent) => {
    switch (event.kind) {
      case 'session':
        sessionId = sessionId ?? event.id;
        break;
      case 'text':
        draftText += event.text;
        if (event.final) {
          await flushDraft();
        } else {
          streamDraft();
        }
        break;
      case 'tool':
        await flushDraft();
        await persistMessage(agent, {
          projectId,
          role: 'tool',
          messageType: 'tool_result',
          content: event.filePath ?? event.command ?? event.name,
          requestId,
          metadata: {
            tool_name: event.name,
            toolName: event.name,
            filePath: event.filePath,
            command: event.command,
            output: event.output,
            is_error: event.isError || undefined,
          },
        });
        break;
      case 'error':
        errorMessage = errorMessage ?? event.message;
        break;
    }
  };

  try {
    for await (const line of readline.createInterface({ input: child.stdout })) {
      if (!line.trim()) {
        continue;
      }
      let record: Record<string, unknown>;
      try {
        record = readRecord(JSON.parse(line));
      } catch {
        console.warn(`[${agent.label}] Ignoring non-JSON output:`, line);
        continue;
      }
      for (const event of agent.parseEvent(record)) {
        await handleEvent(event);
      }
    }
    await flushDraft();

    const { code, signal, spawnError } = await exited;
    if (sessionId && sessionId !== resumeSessionId) {
      await saveCliSessionId(projectId, agent.id, sessionId, request.model);
    }

    if (runHandle.isAborted()) {
      return { status: 'stopped' };
    }
    if (spawnError) {
      return { status: 'failed', message: `Could not start ${agent.executable}: ${spawnError.message}` };
    }
    if (errorMessage) {
      return { status: 'failed', message: errorMessage };
    }
    if (code !== 0) {
      const exit = signal ? `signal ${signal}` : `code ${code}`;
      return { status: 'failed', message: lastLines(stderr) || `${agent.executable} exited with ${exit}` };
    }
    return { status: 'completed' };
  } finally {
    runHandle.unregister();
    if (child.exitCode === null && child.signalCode === null) {
      child.kill('SIGTERM');
    }
  }
}

export async function runAgentCli(agent: AgentCli, request: AgentRunRequest): Promise<void> {
  const { projectId, requestId } = request;
  if (requestId) {
    await markUserRequestAsRunning(requestId);
  }
  publishStatus(projectId, 'starting', `Starting ${agent.label}...`, requestId);

  let outcome: RunOutcome;
  try {
    const repoPath = await resolveRepoPath(projectId, request.projectPath);
    const prompt = await appendProjectContext(request.instruction, repoPath);
    publishStatus(projectId, 'running', `${agent.label} is working on the request...`, requestId);

    outcome = await runAttempt(agent, request, repoPath, prompt, request.resumeSessionId);
    if (outcome.status === 'failed' && request.resumeSessionId && agent.sessionNotFound.test(outcome.message)) {
      console.warn(`[${agent.label}] Saved session ${request.resumeSessionId} no longer exists, starting a new one`);
      await clearCliSessionId(projectId, agent.id, request.model);
      outcome = await runAttempt(agent, request, repoPath, prompt, undefined);
    }

    if (outcome.status === 'completed') {
      await createAutoCheckpoint({ projectId, repoPath, summary: request.instruction, cliSource: agent.id, requestId });
    }
  } catch (error) {
    outcome = { status: 'failed', message: error instanceof Error ? error.message : String(error) };
  }

  if (outcome.status === 'failed') {
    console.error(`[${agent.label}] Run failed:`, outcome.message);
    if (requestId) {
      await markUserRequestAsFailed(requestId, outcome.message);
    }
    publishStatus(projectId, 'completed', `${agent.label} failed`, requestId);
    await persistMessage(agent, {
      projectId,
      role: 'system',
      messageType: 'error',
      content: `${agent.label} failed: ${outcome.message}`,
      requestId,
    });
    return;
  }

  if (requestId) {
    await markUserRequestAsCompleted(requestId);
  }
  if (outcome.status === 'stopped') {
    publishStatus(projectId, 'completed', 'Generation stopped by user', requestId);
    await persistMessage(agent, {
      projectId,
      role: 'system',
      messageType: 'info',
      content: 'Generation stopped by user.',
      requestId,
    });
    return;
  }
  publishStatus(projectId, 'completed', `${agent.label} finished`, requestId);
}
