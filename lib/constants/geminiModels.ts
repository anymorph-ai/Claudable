/**
 * Gemini models for the Antigravity CLI (agy)
 * https://antigravity.google/docs/models/
 */

export interface GeminiModelDefinition {
  id: string;
  name: string;
  description?: string;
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
  },
  {
    id: 'gemini-4-carbon',
    name: 'Gemini 4 Carbon',
    description: 'Included with Google AI Pro, Ultra, and Enterprise',
  },
  {
    id: 'gemini-4-hydrogen',
    name: 'Gemini 4 Hydrogen',
    description: 'Faster model available on every plan',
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
