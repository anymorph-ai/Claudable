/**
 * Gemini models for the Antigravity CLI (agy)
 * https://antigravity.google/docs/models/
 */

import type { ReasoningEffort } from './reasoningEffort';

export interface GeminiModelDefinition {
  id: string;
  name: string;
  description?: string;
  /** Levels `agy models` lists for the model, none for the account default whose model is unknown */
  reasoningEfforts?: ReasoningEffort[];
}

export const GEMINI_DEFAULT_MODEL = 'gemini-default';

export const GEMINI_MODEL_DEFINITIONS: GeminiModelDefinition[] = [
  {
    id: GEMINI_DEFAULT_MODEL,
    name: 'Gemini default',
    description: 'Model selected for your account in the Antigravity CLI',
  },
  {
    id: 'gemini-4-neon',
    name: 'Gemini 4 Neon',
    description: 'Most capable Gemini model (Google AI Pro, Ultra, or Enterprise)',
    reasoningEfforts: ['low', 'medium', 'high', 'xhigh'],
  },
  {
    id: 'gemini-4-carbon',
    name: 'Gemini 4 Carbon',
    description: 'Included with Google AI Pro, Ultra, and Enterprise',
    reasoningEfforts: ['low', 'medium', 'high'],
  },
  {
    id: 'gemini-4-hydrogen',
    name: 'Gemini 4 Hydrogen',
    description: 'Faster model available on every plan',
    reasoningEfforts: ['low', 'medium', 'high', 'xhigh'],
  },
];

export function normalizeGeminiModelId(model?: string | null): string {
  const trimmed = model?.trim().toLowerCase();
  const match = GEMINI_MODEL_DEFINITIONS.find((definition) => definition.id === trimmed);
  // Retired ids such as gemini-2.5-pro use the account default because the Antigravity CLI rejects them
  return match ? match.id : GEMINI_DEFAULT_MODEL;
}

export function getGeminiModelDisplayName(id?: string | null): string {
  const normalized = normalizeGeminiModelId(id);
  return GEMINI_MODEL_DEFINITIONS.find((definition) => definition.id === normalized)?.name ?? normalized;
}
