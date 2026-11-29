export type GLMModelId = 'glm-5.4' | 'glm-5.3' | 'glm-5.3-flash';

export interface GLMModelDefinition {
  id: GLMModelId;
  name: string;
  description?: string;
  supportsImages?: boolean;
  aliases: string[];
}

export const GLM_MODEL_DEFINITIONS: GLMModelDefinition[] = [
  {
    id: 'glm-5.4',
    name: 'GLM-5.4',
    description: 'Latest GLM model, included in every GLM Coding Plan',
    supportsImages: true,
    aliases: [
      'glm54',
      'glm-54',
      'glm_54',
      'glm 5.4',
      'glm-5_4',
      'glm5.4',
      'glm',
      'glm-latest',
      // Earlier catalog ids
      'glm-4.6',
      'glm46',
      'glm-46',
      'glm_46',
      'glm 4.6',
      'glm-4_6',
      'glm4.6',
      'glm4',
    ],
  },
  {
    id: 'glm-5.3',
    name: 'GLM-5.3',
    description: 'Previous GLM model, included in every GLM Coding Plan',
    aliases: ['glm53', 'glm-53', 'glm_53', 'glm 5.3', 'glm-5_3', 'glm5.3'],
  },
  {
    id: 'glm-5.3-flash',
    name: 'GLM-5.3-Flash',
    description: 'Faster multimodal GLM model with lower quota use',
    supportsImages: true,
    aliases: ['glm 5.3 flash', 'glm-5.3 flash', 'glm5.3-flash', 'glm-flash'],
  },
];

export const GLM_DEFAULT_MODEL: GLMModelId = 'glm-5.4';

const GLM_MODEL_ALIAS_MAP: Record<string, GLMModelId> = GLM_MODEL_DEFINITIONS.reduce(
  (acc, definition) => {
    acc[definition.id.toLowerCase()] = definition.id;
    for (const alias of definition.aliases) {
      acc[alias.toLowerCase()] = definition.id;
    }
    return acc;
  },
  {} as Record<string, GLMModelId>,
);

export function normalizeGLMModelId(model?: string | null): GLMModelId {
  if (!model) {
    return GLM_DEFAULT_MODEL;
  }
  const normalized = model.trim().toLowerCase();
  if (!normalized) {
    return GLM_DEFAULT_MODEL;
  }
  return GLM_MODEL_ALIAS_MAP[normalized] ?? GLM_DEFAULT_MODEL;
}

export function getGLMModelDefinition(id: string): GLMModelDefinition | undefined {
  return (
    GLM_MODEL_DEFINITIONS.find((definition) => definition.id === id) ??
    GLM_MODEL_DEFINITIONS.find((definition) =>
      definition.aliases.some((alias) => alias.toLowerCase() === id.toLowerCase()),
    )
  );
}

export function getGLMModelDisplayName(id?: string | null): string {
  if (!id) {
    return getGLMModelDefinition(GLM_DEFAULT_MODEL)?.name ?? GLM_DEFAULT_MODEL;
  }
  const normalized = normalizeGLMModelId(id);
  return getGLMModelDefinition(normalized)?.name ?? normalized;
}
