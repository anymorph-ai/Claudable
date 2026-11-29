/**
 * Cursor CLI model definitions and helpers. Claudable offers Auto plus a few frontier
 * models that `cursor-agent --model` accepts; run `cursor-agent models` for the full list.
 */

export interface CursorModelDefinition {
  id: string;
  name: string;
  description?: string;
  supportsImages?: boolean;
}

export const CURSOR_DEFAULT_MODEL = 'auto';

export const CURSOR_MODEL_DEFINITIONS: CursorModelDefinition[] = [
  {
    id: 'auto',
    name: 'Auto',
    description: 'Cursor picks the model for each request, available on every plan',
  },
  {
    id: 'composer-2.5',
    name: 'Composer 2.5',
    description: "Cursor's own coding model",
  },
  {
    id: 'claude-opus-5-5',
    name: 'Claude Opus 5.5',
    description: 'Anthropic Claude Opus via Cursor Agent',
  },
  {
    id: 'claude-sonnet-5-5',
    name: 'Claude Sonnet 5.5',
    description: 'Anthropic Claude Sonnet via Cursor Agent',
  },
  {
    id: 'gpt-5.6-sol',
    name: 'GPT-5.6 Sol',
    description: 'OpenAI GPT via Cursor Agent',
  },
];

const CURSOR_MODEL_ALIASES: Record<string, string> = {
  'claude-opus-5.5': 'claude-opus-5-5',
  'claude-sonnet-5.5': 'claude-sonnet-5-5',
  // Earlier catalog ids. Cursor no longer accepts gpt-5, which was the auto-selecting default.
  'gpt-5': 'auto',
  'gpt5': 'auto',
  'gpt-5.0': 'auto',
  'sonnet-4': 'claude-sonnet-5-5',
  'sonnet4': 'claude-sonnet-5-5',
  'sonnet-4.5': 'claude-sonnet-5-5',
  'sonnet-45': 'claude-sonnet-5-5',
  'claude-sonnet-4.5': 'claude-sonnet-5-5',
  'claude-sonnet-45': 'claude-sonnet-5-5',
  'claude-sonnet-4_5': 'claude-sonnet-5-5',
  'claude-sonnet-4': 'claude-sonnet-5-5',
  'sonnet-4-thinking': 'claude-sonnet-5-5',
  'sonnet-4.0-thinking': 'claude-sonnet-5-5',
  'claude-sonnet-4-thinking': 'claude-sonnet-5-5',
  'opus-4.6': 'claude-opus-5-5',
  'opus-4.1': 'claude-opus-5-5',
  'claude-opus-4.6': 'claude-opus-5-5',
  'claude-opus-4.1': 'claude-opus-5-5',
  'claude-opus-46': 'claude-opus-5-5',
  'claude-opus-41': 'claude-opus-5-5',
  'claude-opus-4_6': 'claude-opus-5-5',
  'claude-opus-4_1': 'claude-opus-5-5',
};

const KNOWN_CURSOR_MODEL_IDS = new Set(CURSOR_MODEL_DEFINITIONS.map((model) => model.id));

export function normalizeCursorModelId(model?: string | null): string {
  if (!model || typeof model !== 'string') {
    return CURSOR_DEFAULT_MODEL;
  }

  const trimmed = model.trim();
  if (!trimmed) {
    return CURSOR_DEFAULT_MODEL;
  }

  const lowered = trimmed.toLowerCase();
  if (CURSOR_MODEL_ALIASES[lowered]) {
    return CURSOR_MODEL_ALIASES[lowered];
  }

  if (KNOWN_CURSOR_MODEL_IDS.has(lowered)) {
    return lowered;
  }

  if (KNOWN_CURSOR_MODEL_IDS.has(trimmed)) {
    return trimmed;
  }

  return CURSOR_DEFAULT_MODEL;
}

export function getCursorModelDisplayName(id?: string | null): string {
  if (!id) {
    return (
      CURSOR_MODEL_DEFINITIONS.find((model) => model.id === CURSOR_DEFAULT_MODEL)?.name ??
      CURSOR_DEFAULT_MODEL
    );
  }

  const normalized = normalizeCursorModelId(id);
  const match = CURSOR_MODEL_DEFINITIONS.find((model) => model.id === normalized);
  return match?.name ?? normalized;
}

// Catalog ids are the ids cursor-agent accepts for --model
export function resolveCursorCliModelId(modelId?: string | null): string {
  return normalizeCursorModelId(modelId);
}
