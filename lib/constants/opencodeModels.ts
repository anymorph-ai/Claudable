/**
 * OpenCode models, written as provider/model ids
 * https://opencode.ai/docs/models/
 */

import type { ReasoningEffort } from './reasoningEffort';

export interface OpenCodeModelDefinition {
  id: string;
  name: string;
  description?: string;
  /** Variants from `opencode models <provider> --verbose`, none for the configured default whose model is unknown */
  reasoningEfforts?: ReasoningEffort[];
}

export const OPENCODE_DEFAULT_MODEL = 'opencode-default';

export const OPENCODE_MODEL_DEFINITIONS: OpenCodeModelDefinition[] = [
  {
    id: OPENCODE_DEFAULT_MODEL,
    name: 'OpenCode default',
    description: 'Model configured in your OpenCode setup',
  },
  {
    id: 'zai-coding-plan/glm-5.4',
    name: 'GLM-5.4',
    description: 'Z.AI Coding Plan provider (ZHIPU_API_KEY)',
    reasoningEfforts: ['low', 'high', 'max'],
  },
  {
    id: 'alibaba/qwen4-max',
    name: 'Qwen4 Max',
    description: 'Alibaba Cloud Model Studio provider (DASHSCOPE_API_KEY)',
    reasoningEfforts: ['none', 'low', 'high', 'xhigh'],
  },
  {
    id: 'minimax/MiniMax-M3.1-Flash',
    name: 'MiniMax M3.1 Flash',
    description: 'MiniMax provider (MINIMAX_API_KEY)',
    reasoningEfforts: ['low', 'medium', 'high', 'xhigh', 'max'],
  },
];

export function normalizeOpenCodeModelId(model?: string | null): string {
  const trimmed = model?.trim().toLowerCase();
  const match = OPENCODE_MODEL_DEFINITIONS.find((definition) => definition.id.toLowerCase() === trimmed);
  return match ? match.id : OPENCODE_DEFAULT_MODEL;
}

export function getOpenCodeModelDisplayName(id?: string | null): string {
  const normalized = normalizeOpenCodeModelId(id);
  return OPENCODE_MODEL_DEFINITIONS.find((definition) => definition.id === normalized)?.name ?? normalized;
}
