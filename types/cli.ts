import { CLAUDE_MODEL_DEFINITIONS } from '@/lib/constants/claudeModels';
import { CODEX_MODEL_DEFINITIONS } from '@/lib/constants/codexModels';
import { GEMINI_MODEL_DEFINITIONS } from '@/lib/constants/geminiModels';
import { OPENCODE_MODEL_DEFINITIONS } from '@/lib/constants/opencodeModels';

/**
 * Frontend CLI Type Definitions (claude-only variant)
 */

export type CLIType = 'claude' | 'codex' | 'gemini' | 'opencode';

export interface CLIModel {
  id: string;
  name: string;
  description?: string;
  supportsImages?: boolean;
}

export interface CLIOption {
  id: CLIType;
  name: string;
  description: string;
  icon?: string;
  available: boolean;
  configured: boolean;
  enabled?: boolean;
  models?: CLIModel[];
  color?: string;
  brandColor?: string;
  downloadUrl?: string;
  installCommand?: string;
  features?: string[];
}

export type CLIStatusEntry = {
  installed: boolean;
  checking: boolean;
  version?: string;
  error?: string;
  available?: boolean;
  configured?: boolean;
  models?: string[];
};

export type CLIStatus = Record<string, CLIStatusEntry>;

export interface CLIPreference {
  preferredCli: CLIType;
  fallbackEnabled: boolean;
  selectedModel?: string;
}

export const CLI_OPTIONS: CLIOption[] = [
  {
    id: 'claude',
    name: 'Claude Code',
    description: 'Anthropic Claude with advanced reasoning',
    icon: '/claude.png',
    available: true,
    configured: true,
    enabled: true,
    color: 'from-orange-500 to-red-600',
    brandColor: '#DE7356',
    downloadUrl: 'https://docs.anthropic.com/en/docs/claude-code/overview',
    installCommand: 'npm install -g @anthropic-ai/claude-code',
    features: ['Advanced reasoning', 'Code generation', '1M context window'],
    models: CLAUDE_MODEL_DEFINITIONS.map(({ id, name, description, supportsImages }) => ({
      id,
      name,
      description,
      supportsImages,
    })),
  },
  {
    id: 'codex',
    name: 'Codex CLI',
    description: 'OpenAI Codex agent with GPT models',
    icon: '/oai.png',
    available: true,
    configured: true,
    enabled: true,
    color: 'from-slate-900 to-gray-700',
    brandColor: '#000000',
    downloadUrl: 'https://github.com/openai/codex',
    installCommand: 'npm install -g @openai/codex',
    features: ['Autonomous agent', 'OpenAI model router', 'apply_patch support'],
    models: CODEX_MODEL_DEFINITIONS.map(({ id, name, description, supportsImages }) => ({
      id,
      name,
      description,
      supportsImages,
    })),
  },
  {
    id: 'gemini',
    name: 'Gemini',
    description: 'Google Gemini agent through the Antigravity CLI',
    icon: '/gemini.png',
    available: true,
    configured: true,
    enabled: true,
    color: 'from-blue-400 to-purple-600',
    brandColor: '#4285F4',
    downloadUrl: 'https://antigravity.google/docs/getting-started?tab=cli',
    installCommand: 'curl -fsSL https://antigravity.google/cli/install.sh | bash',
    features: ['Autonomous agent', 'Google account sign-in', 'Conversation resume'],
    models: GEMINI_MODEL_DEFINITIONS.map(({ id, name, description }) => ({
      id,
      name,
      description,
    })),
  },
  {
    id: 'opencode',
    name: 'OpenCode',
    description: 'Open-source coding agent for models from many providers',
    icon: '/opencode.svg',
    available: true,
    configured: true,
    enabled: true,
    color: 'from-neutral-800 to-neutral-500',
    brandColor: '#1F1F1F',
    downloadUrl: 'https://opencode.ai/docs/',
    installCommand: 'curl -fsSL https://opencode.ai/v2/install | bash',
    features: ['Autonomous agent', 'Multi-provider models', 'Session resume'],
    models: OPENCODE_MODEL_DEFINITIONS.map(({ id, name, description }) => ({
      id,
      name,
      description,
    })),
  },
];
