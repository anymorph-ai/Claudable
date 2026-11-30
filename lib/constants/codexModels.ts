/**
 * Codex CLI model definitions and helpers
 */

import type { ReasoningEffort } from './reasoningEffort';

export interface CodexModelDefinition {
  id: string;
  name: string;
  description?: string;
  supportsImages?: boolean;
  /** Levels from `codex debug models`, none for the account default whose model is unknown */
  reasoningEfforts?: ReasoningEffort[];
}

export const CODEX_DEFAULT_MODEL = 'codex-default';

export const CODEX_MODEL_DEFINITIONS: CodexModelDefinition[] = [
  {
    id: CODEX_DEFAULT_MODEL,
    name: 'Codex default',
    description: 'Model configured for your Codex CLI account',
  },
  {
    id: 'gpt-6.2-astra',
    name: 'GPT-6.2 Astra',
    description: 'For demanding work across code, apps, and research',
    reasoningEfforts: ['low', 'medium', 'high', 'xhigh', 'max', 'ultra'],
  },
  {
    id: 'gpt-6.2-sol',
    name: 'GPT-6.2 Sol',
    description: 'For everyday coding at a lower usage cost',
    reasoningEfforts: ['low', 'medium', 'high', 'xhigh', 'max', 'ultra'],
  },
  {
    id: 'gpt-6.1-terra',
    name: 'GPT-6.1 Terra',
    description: 'Fast, efficient model for writing and visual work (Codex CLI 0.159.0 or later)',
    reasoningEfforts: ['low', 'medium', 'high', 'xhigh', 'max', 'ultra'],
  },
  {
    id: 'gpt-6-luna',
    name: 'GPT-6 Luna',
    description: 'Most efficient model for focused, repeatable tasks',
    reasoningEfforts: ['low', 'medium', 'high', 'xhigh', 'max'],
  },
];

const KNOWN_IDS = new Set(CODEX_MODEL_DEFINITIONS.map((model) => model.id));

export function normalizeCodexModelId(model?: string | null): string {
  if (!model || typeof model !== 'string') {
    return CODEX_DEFAULT_MODEL;
  }

  const trimmed = model.trim();
  if (!trimmed) {
    return CODEX_DEFAULT_MODEL;
  }

  const lower = trimmed.toLowerCase();
  if (KNOWN_IDS.has(lower)) {
    return lower;
  }

  // If the exact casing exists, allow it
  if (KNOWN_IDS.has(trimmed)) {
    return trimmed;
  }

  // Retired ids such as gpt-5 or gpt-4o use the account default because ChatGPT sign-in rejects them
  return CODEX_DEFAULT_MODEL;
}

export function getCodexModelDisplayName(id?: string | null): string {
  if (!id) {
    return CODEX_MODEL_DEFINITIONS.find((model) => model.id === CODEX_DEFAULT_MODEL)?.name ?? CODEX_DEFAULT_MODEL;
  }

  const normalized = normalizeCodexModelId(id);
  const match = CODEX_MODEL_DEFINITIONS.find((model) => model.id === normalized);
  return match?.name ?? normalized;
}
