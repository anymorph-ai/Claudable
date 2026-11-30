/**
 * OpenCode agent through `opencode run --format json`
 * https://opencode.ai/docs/cli/commands
 */

import { OPENCODE_DEFAULT_MODEL, normalizeOpenCodeModelId } from '@/lib/constants/opencodeModels';
import type { ReasoningEffort } from '@/lib/constants/reasoningEffort';
import {
  initialProjectPrompt,
  readRecord,
  readString,
  runAgentCli,
  type AgentCli,
  type AgentEvent,
} from './runner';

function parseOpenCodeEvent(event: Record<string, unknown>): AgentEvent[] {
  const events: AgentEvent[] = [];
  const sessionId = readString(event.sessionID);
  if (sessionId) {
    events.push({ kind: 'session', id: sessionId });
  }

  const part = readRecord(event.part);
  switch (event.type) {
    case 'text':
      events.push({ kind: 'text', text: readString(part.text) ?? '', final: true });
      break;
    case 'tool_use': {
      const state = readRecord(part.state);
      const input = readRecord(state.input);
      const isError = state.status === 'error';
      events.push({
        kind: 'tool',
        name: readString(part.tool) ?? 'tool',
        // OpenCode 1.x calls the path filePath and 2.x calls it path
        filePath: readString(input.filePath) ?? readString(input.path),
        command: readString(input.command),
        output: readString(isError ? state.error : state.output),
        isError,
      });
      break;
    }
    case 'error': {
      const error = readRecord(event.error);
      // OpenCode 2.x reports error.message and 1.x reports error.data.message
      const message =
        readString(error.message) ??
        readString(readRecord(error.data).message) ??
        readString(error.name) ??
        'OpenCode reported an error';
      events.push({ kind: 'error', message });
      break;
    }
  }
  return events;
}

export const opencodeCli: AgentCli = {
  id: 'opencode',
  label: 'OpenCode',
  executable: 'opencode',
  buildArgs: ({ prompt, model, reasoningEffort, resumeSessionId }) => [
    'run',
    '--format',
    'json',
    // A headless run cannot answer permission prompts
    '--auto',
    // Without -m, OpenCode uses the model configured for the user
    ...(model === OPENCODE_DEFAULT_MODEL ? [] : ['-m', model]),
    // OpenCode calls a model's reasoning effort levels variants
    ...(reasoningEffort ? ['--variant', reasoningEffort] : []),
    ...(resumeSessionId ? ['-s', resumeSessionId] : []),
    // Keeps a prompt that starts with "-" from being read as a flag
    '--',
    prompt,
  ],
  parseEvent: parseOpenCodeEvent,
  sessionNotFound: /session not found/i,
};

export async function initializeNextJsProject(
  projectId: string,
  projectPath: string,
  initialPrompt: string,
  model: string = OPENCODE_DEFAULT_MODEL,
  requestId?: string,
  reasoningEffort?: ReasoningEffort,
): Promise<void> {
  await runAgentCli(opencodeCli, {
    projectId,
    projectPath,
    instruction: initialProjectPrompt(initialPrompt),
    model: normalizeOpenCodeModelId(model),
    reasoningEffort,
    requestId,
  });
}

export async function applyChanges(
  projectId: string,
  projectPath: string,
  instruction: string,
  model: string = OPENCODE_DEFAULT_MODEL,
  sessionId?: string,
  requestId?: string,
  reasoningEffort?: ReasoningEffort,
): Promise<void> {
  await runAgentCli(opencodeCli, {
    projectId,
    projectPath,
    instruction,
    model: normalizeOpenCodeModelId(model),
    reasoningEffort,
    resumeSessionId: sessionId,
    requestId,
  });
}
