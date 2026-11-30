/**
 * Reasoning effort chosen for each agent and model.
 * The choice stays with the model across projects, the way OpenCode keeps a variant per model.
 */
import { useCallback, useEffect, useState } from 'react';
import { getReasoningEffortsForModel, normalizeModelId } from '@/lib/constants/cliModels';
import type { ReasoningEffort } from '@/lib/constants/reasoningEffort';

const STORAGE_KEY = 'claudable:reasoning-effort';

function readStoredEfforts(): Record<string, string> {
  try {
    const stored = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? '{}');
    return stored && typeof stored === 'object' ? stored : {};
  } catch {
    return {};
  }
}

export function useReasoningEffort(cli: string, model: string) {
  const [storedEfforts, setStoredEfforts] = useState<Record<string, string>>({});

  useEffect(() => {
    setStoredEfforts(readStoredEfforts());
  }, []);

  const levels = getReasoningEffortsForModel(cli, model);
  const key = `${cli}:${normalizeModelId(cli, model)}`;
  // A level saved for a model that no longer offers it falls back to the agent's default
  const effort = levels.find((level) => level === storedEfforts[key]);

  const setEffort = useCallback(
    (next: ReasoningEffort | undefined) => {
      const updated = readStoredEfforts();
      if (next) {
        updated[key] = next;
      } else {
        delete updated[key];
      }
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
      setStoredEfforts(updated);
    },
    [key],
  );

  return { effort, levels, setEffort };
}
