/**
 * Modal-specific Types for Client
 */

export interface CLIConfig {
  enabled?: boolean;
  model?: string;
}

export interface GlobalSettings {
  apiKeys?: {
    anthropic?: string;
    github?: string;
    vercel?: string;
    supabase?: string;
  };
  preferences?: {
    theme?: 'light' | 'dark' | 'system';
    autoSave?: boolean;
  };
  cli_settings?: {
    [cliId: string]: CLIConfig;
  };
  default_cli?: string;
  fallback_enabled?: boolean;
}
