/**
 * Gemini agent through Google's Antigravity CLI (agy) in headless mode
 * https://antigravity.google/docs/cli/headless/
 */

import { GEMINI_DEFAULT_MODEL, normalizeGeminiModelId } from '@/lib/constants/geminiModels';
import type { ReasoningEffort } from '@/lib/constants/reasoningEffort';
import {
  initialProjectPrompt,
  readRecord,
  readString,
  runAgentCli,
  type AgentCli,
  type AgentEvent,
} from './runner';

function parseGeminiEvent(event: Record<string, unknown>): AgentEvent[] {
  switch (event.event) {
    case 'init': {
      const id = readString(event.conversation_id);
      return id ? [{ kind: 'session', id }] : [];
    }
    case 'step_update': {
      const step = readRecord(event.step_update);
      if (step.step_type === 'agent_response') {
        return [{ kind: 'text', text: readString(step.text_delta) ?? '', final: step.state === 'DONE' }];
      }
      if (step.step_type === 'tool' && step.state === 'DONE') {
        const tool = readRecord(step.tool_info);
        const parameters = readRecord(tool.parameters);
        const error = readRecord(tool.error);
        return [
          {
            kind: 'tool',
            name: readString(tool.name) ?? readString(step.tool_name) ?? 'tool',
            // read_file, write_file and edit_file pass Path, write_to_file and replace_file_content pass TargetFile, view_file passes AbsolutePath
            filePath: readString(parameters.Path) ?? readString(parameters.TargetFile) ?? readString(parameters.AbsolutePath),
            command: readString(parameters.CommandLine),
            output: readString(error.message) ?? readString(tool.output),
            isError: Boolean(tool.error),
          },
        ];
      }
      return [];
    }
    case 'result': {
      const result = readRecord(event.result);
      if (result.status === 'SUCCESS') {
        return [];
      }
      const error = readString(result.error) ?? readString(readRecord(result.error).message);
      // The first line carries the reason; an unknown model also lists every available model below it
      const message = error?.split('\n')[0] ?? `Gemini run ended with status ${String(result.status)}`;
      return [{ kind: 'error', message }];
    }
    default:
      return [];
  }
}

export const geminiCli: AgentCli = {
  id: 'gemini',
  label: 'Gemini',
  executable: 'agy',
  buildArgs: ({ prompt, model, reasoningEffort, resumeSessionId }) => [
    '-p',
    prompt,
    '--output-format',
    'stream-json',
    // A headless run cannot answer permission prompts
    '--dangerously-skip-permissions',
    // Without --model, agy uses the model selected for the account
    ...(model === GEMINI_DEFAULT_MODEL ? [] : ['--model', model]),
    // Without --effort, agy uses the model's default level
    ...(reasoningEffort ? ['--effort', reasoningEffort] : []),
    ...(resumeSessionId ? ['--conversation', resumeSessionId] : []),
  ],
  parseEvent: parseGeminiEvent,
  sessionNotFound: /conversation "[^"]*" not found/i,
};

export async function initializeNextJsProject(
  projectId: string,
  projectPath: string,
  initialPrompt: string,
  model: string = GEMINI_DEFAULT_MODEL,
  requestId?: string,
  reasoningEffort?: ReasoningEffort,
): Promise<void> {
  await runAgentCli(geminiCli, {
    projectId,
    projectPath,
    instruction: initialProjectPrompt(initialPrompt),
    model: normalizeGeminiModelId(model),
    reasoningEffort,
    requestId,
  });
}

export async function applyChanges(
  projectId: string,
  projectPath: string,
  instruction: string,
  model: string = GEMINI_DEFAULT_MODEL,
  sessionId?: string,
  requestId?: string,
  reasoningEffort?: ReasoningEffort,
): Promise<void> {
  await runAgentCli(geminiCli, {
    projectId,
    projectPath,
    instruction,
    model: normalizeGeminiModelId(model),
    reasoningEffort,
    resumeSessionId: sessionId,
    requestId,
  });
}
