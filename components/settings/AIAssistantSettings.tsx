/**
 * AI Assistant Settings Component
 * Display current AI CLI and model (read-only)
 */
import React from 'react';
import { useCLI } from '@/hooks/useCLI';

interface AIAssistantSettingsProps {
  projectId: string;
}

export function AIAssistantSettings({ projectId }: AIAssistantSettingsProps) {
  const { cliOptions, preference } = useCLI({ projectId });

  const selectedCLIOption = cliOptions.find(opt => opt.id === preference?.preferredCli);
  
  // Get the actual model name from preference data
  const getModelDisplayName = () => {
    if (!preference?.selectedModel) return 'Default Model';
    
    // Find the model name from the CLI options
    const currentCLI = selectedCLIOption;
    if (currentCLI?.models) {
      const model = currentCLI.models.find(m => m.id === preference.selectedModel);
      return model?.name || preference.selectedModel;
    }
    
    return preference.selectedModel;
  };
  
  const modelDisplayName = getModelDisplayName();

  return (
    <div className="p-6">
      <div className="divide-y divide-gray-200 rounded-xl border border-gray-200 bg-white">
        <div className="flex items-center justify-between gap-4 px-4 py-3">
          <span className="text-sm text-gray-500">Agent</span>
          <span className="flex items-center gap-2 text-sm font-medium text-gray-900">
            {selectedCLIOption?.name || preference?.preferredCli || 'Not configured'}
            {!selectedCLIOption?.configured && (
              <span className="text-xs font-normal text-amber-700">Not configured</span>
            )}
          </span>
        </div>
        <div className="flex items-center justify-between gap-4 px-4 py-3">
          <span className="text-sm text-gray-500">Model</span>
          <span className="text-sm font-medium text-gray-900">{modelDisplayName}</span>
        </div>
      </div>
      <p className="mt-3 text-xs text-gray-500">Change the agent and model from the menu in the chat input.</p>
    </div>
  );
}
