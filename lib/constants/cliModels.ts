import { CLAUDE_DEFAULT_MODEL, CLAUDE_MODEL_DEFINITIONS, getClaudeModelDisplayName, normalizeClaudeModelId } from './claudeModels';
import { CODEX_DEFAULT_MODEL, CODEX_MODEL_DEFINITIONS, getCodexModelDisplayName, normalizeCodexModelId } from './codexModels';
import { GEMINI_DEFAULT_MODEL, GEMINI_MODEL_DEFINITIONS, getGeminiModelDisplayName, normalizeGeminiModelId } from './geminiModels';
import { OPENCODE_DEFAULT_MODEL, OPENCODE_MODEL_DEFINITIONS, getOpenCodeModelDisplayName, normalizeOpenCodeModelId } from './opencodeModels';
import type { ReasoningEffort } from './reasoningEffort';
import type { CLAUDE_MODEL_DEFINITIONS as _Guard } from './claudeModels'; // Ensure module side effects preserved

type CLIKey = 'claude' | 'codex' | 'gemini' | 'opencode';

type ModelDefinition = {
  id: string;
  name: string;
  description?: string;
  supportsImages?: boolean;
  reasoningEfforts?: ReasoningEffort[];
};

const DEFAULT_MODELS: Record<CLIKey, string> = {
  claude: CLAUDE_DEFAULT_MODEL,
  codex: CODEX_DEFAULT_MODEL,
  gemini: GEMINI_DEFAULT_MODEL,
  opencode: OPENCODE_DEFAULT_MODEL,
};

const MODEL_DEFINITIONS: Record<CLIKey, ModelDefinition[]> = {
  claude: CLAUDE_MODEL_DEFINITIONS,
  codex: CODEX_MODEL_DEFINITIONS,
  gemini: GEMINI_MODEL_DEFINITIONS,
  opencode: OPENCODE_MODEL_DEFINITIONS,
};

export function getDefaultModelForCli(cli: string | null | undefined): string {
  if (!cli) {
    return CLAUDE_DEFAULT_MODEL;
  }
  const normalized = cli.toLowerCase() as CLIKey;
  return DEFAULT_MODELS[normalized] ?? CLAUDE_DEFAULT_MODEL;
}

export function normalizeModelId(cli: string | null | undefined, model?: string | null): string {
  if (!cli) {
    return normalizeClaudeModelId(model);
  }
  switch (cli.toLowerCase()) {
    case 'codex':
      return normalizeCodexModelId(model);
    case 'gemini':
      return normalizeGeminiModelId(model);
    case 'opencode':
      return normalizeOpenCodeModelId(model);
    case 'claude':
    default:
      return normalizeClaudeModelId(model);
  }
}

export function getModelDisplayName(cli: string | null | undefined, modelId?: string | null): string {
  if (!cli) {
    return getClaudeModelDisplayName(normalizeClaudeModelId(modelId));
  }

  switch (cli.toLowerCase()) {
    case 'codex':
      return getCodexModelDisplayName(modelId);
    case 'gemini':
      return getGeminiModelDisplayName(modelId);
    case 'opencode':
      return getOpenCodeModelDisplayName(modelId);
    case 'claude':
    default:
      return getClaudeModelDisplayName(normalizeClaudeModelId(modelId));
  }
}

export function getModelDefinitionsForCli(cli: string | null | undefined): ModelDefinition[] {
  if (!cli) {
    return MODEL_DEFINITIONS.claude;
  }
  const normalized = cli.toLowerCase() as CLIKey;
  return MODEL_DEFINITIONS[normalized] ?? MODEL_DEFINITIONS.claude;
}

/**
 * Reasoning effort levels the model accepts, from least to most reasoning.
 * Empty when the agent picks the model, so only its default effort applies.
 */
export function getReasoningEffortsForModel(cli: string | null | undefined, model?: string | null): ReasoningEffort[] {
  const modelId = normalizeModelId(cli, model);
  return getModelDefinitionsForCli(cli).find(definition => definition.id === modelId)?.reasoningEfforts ?? [];
}
