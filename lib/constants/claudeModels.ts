import type { ReasoningEffort } from './reasoningEffort';

export type ClaudeModelId =
  | 'claude-fable-5-2'
  | 'claude-opus-5-5'
  | 'claude-sonnet-5-5'
  | 'claude-haiku-5-5';

export interface ClaudeModelDefinition {
  id: ClaudeModelId;
  /** Human friendly display name */
  name: string;
  /** Optional longer description */
  description?: string;
  /** Whether the model can accept images */
  supportsImages?: boolean;
  /** Reasoning effort levels the model accepts */
  reasoningEfforts: ReasoningEffort[];
  /** Acceptable alias strings that should resolve to this model id */
  aliases: string[];
}

// Levels the Claude Agent SDK lists for every model in supportedModels()
const CLAUDE_REASONING_EFFORTS: ReasoningEffort[] = ['low', 'medium', 'high', 'xhigh', 'max'];

export const CLAUDE_MODEL_DEFINITIONS: ClaudeModelDefinition[] = [
  {
    id: 'claude-fable-5-2',
    name: 'Claude Fable 5.2',
    description: 'For demanding reasoning and long-horizon agentic work',
    supportsImages: true,
    reasoningEfforts: CLAUDE_REASONING_EFFORTS,
    aliases: [
      'claude-fable-5-2',
      'claude-fable-5.2',
      'claude-fable',
      'fable-5-2',
      'fable-5.2',
      'fable',
      // Earlier versions
      'claude-fable-5-1',
      'claude-fable-5.1',
      'claude-fable-5',
      'fable-5-1',
      'fable-5.1',
      'fable-5',
    ],
  },
  {
    id: 'claude-opus-5-5',
    name: 'Claude Opus 5.5',
    description: 'For long-running agentic coding and knowledge work',
    supportsImages: true,
    reasoningEfforts: CLAUDE_REASONING_EFFORTS,
    aliases: [
      'claude-opus-5-5',
      'claude-opus-5.5',
      'claude-opus',
      'opus-5-5',
      'opus-5.5',
      'opus',
      // Earlier versions
      'claude-opus-5',
      'claude-opus-4-8',
      'claude-opus-4.8',
      'claude-opus-4-7',
      'claude-opus-4.7',
      'claude-opus-4-6',
      'claude-opus-4.6',
      'claude-opus-4-5-20251101',
      'claude-opus-4-5',
      'claude-opus-4.5',
      'claude-opus-4-1-20250805',
      'claude-opus-4-1',
      'claude-opus-4.1',
      'claude-opus-4',
      'opus-5',
      'opus-4-7',
      'opus-4.7',
      'opus-4-6',
      'opus-4.6',
      'opus-4',
      'claude-3-opus',
      'claude-3-opus-20240229',
      'claude-3-opus-latest',
    ],
  },
  {
    id: 'claude-sonnet-5-5',
    name: 'Claude Sonnet 5.5',
    description: 'The best combination of speed and intelligence',
    supportsImages: true,
    reasoningEfforts: CLAUDE_REASONING_EFFORTS,
    aliases: [
      'claude-sonnet-5-5',
      'claude-sonnet-5.5',
      'claude-sonnet',
      'sonnet-5-5',
      'sonnet-5.5',
      'sonnet',
      // Earlier versions
      'claude-sonnet-5',
      'claude-sonnet-4-6',
      'claude-sonnet-4.6',
      'claude-sonnet-4-5-20250929',
      'claude-sonnet-4-5',
      'claude-sonnet-4.5',
      'claude-sonnet-4',
      'sonnet-5',
      'sonnet-4-6',
      'sonnet-4.6',
      'sonnet-4',
      'claude-3.5-sonnet',
      'claude-3-5-sonnet',
      'claude-3-5-sonnet-20241022',
      'claude-3-5-sonnet-latest',
    ],
  },
  {
    id: 'claude-haiku-5-5',
    name: 'Claude Haiku 5.5',
    description: 'For high-volume, latency-sensitive tasks',
    supportsImages: true,
    reasoningEfforts: CLAUDE_REASONING_EFFORTS,
    aliases: [
      'claude-haiku-5-5',
      'claude-haiku-5.5',
      'claude-haiku',
      'haiku-5-5',
      'haiku-5.5',
      'haiku',
      // Earlier versions
      'claude-haiku-4-5-20251001',
      'claude-haiku-4-5',
      'claude-haiku-4.5',
      'claude-haiku-4',
      'haiku-4-5-20251001',
      'haiku-4-5',
      'haiku-4.5',
      'haiku-4',
      'claude-3-haiku',
      'claude-3-haiku-20240307',
      'claude-3-haiku-latest',
      'claude-haiku-3.5',
    ],
  },
];

export const CLAUDE_DEFAULT_MODEL: ClaudeModelId = 'claude-sonnet-5-5';

const CLAUDE_MODEL_ALIAS_MAP: Record<string, ClaudeModelId> = CLAUDE_MODEL_DEFINITIONS.reduce(
  (map, definition) => {
    definition.aliases.forEach(alias => {
      const key = alias.trim().toLowerCase().replace(/[\s_]+/g, '-');
      map[key] = definition.id;
    });
    map[definition.id.toLowerCase()] = definition.id;
    return map;
  },
  {} as Record<string, ClaudeModelId>
);

export function normalizeClaudeModelId(model?: string | null): ClaudeModelId {
  if (!model) return CLAUDE_DEFAULT_MODEL;
  const normalized = model.trim().toLowerCase().replace(/[\s_]+/g, '-');
  return CLAUDE_MODEL_ALIAS_MAP[normalized] ?? CLAUDE_DEFAULT_MODEL;
}

export function getClaudeModelDefinition(id: string): ClaudeModelDefinition | undefined {
  return (
    CLAUDE_MODEL_DEFINITIONS.find(def => def.id === id) ??
    CLAUDE_MODEL_DEFINITIONS.find(def =>
      def.aliases.some(alias => alias.toLowerCase() === id.toLowerCase())
    )
  );
}

export function getClaudeModelDisplayName(id: string): string {
  return getClaudeModelDefinition(id)?.name ?? id;
}
