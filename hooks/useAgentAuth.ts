/**
 * Agent sign-in for Settings: whether each agent is signed in, and the browser sign-ins started from there
 */
import { useCallback, useEffect, useState } from 'react';
import { ACTIVE_CLI_IDS } from '@/lib/utils/cliOptions';
import type { AgentAuthStatus, AgentSignIn, CLIType } from '@/types/cli';

const API_BASE = process.env.NEXT_PUBLIC_API_BASE ?? '';
const POLL_INTERVAL_MS = 1_500;

export interface StartSignInOptions {
  provider?: string;
  method?: number;
  inputs?: Record<string, string>;
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, init);
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data?.error ?? `Request failed with HTTP ${response.status}`);
  }
  return data as T;
}

const jsonRequest = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

export function useAgentAuth(enabled: boolean) {
  const [statuses, setStatuses] = useState<Partial<Record<CLIType, AgentAuthStatus>>>({});
  const [checking, setChecking] = useState(false);
  const [signIns, setSignIns] = useState<Partial<Record<CLIType, AgentSignIn | null>>>({});

  const refreshStatuses = useCallback(async () => {
    setChecking(true);
    try {
      setStatuses(await requestJson<Record<CLIType, AgentAuthStatus>>('/api/settings/agent-auth'));
    } catch (error) {
      console.error('Failed to check agent sign-in:', error);
    } finally {
      setChecking(false);
    }
  }, []);

  const setSignIn = useCallback((agent: CLIType, signIn: AgentSignIn | null) => {
    setSignIns((current) => ({ ...current, [agent]: signIn }));
  }, []);

  const startSignIn = useCallback(
    async (agent: CLIType, options: StartSignInOptions = {}) => {
      const signIn = await requestJson<AgentSignIn>(`/api/settings/agent-auth/${agent}`, jsonRequest('POST', options));
      setSignIn(agent, signIn);
      return signIn;
    },
    [setSignIn],
  );

  const cancelSignIn = useCallback(
    async (agent: CLIType) => {
      setSignIn(agent, await requestJson<AgentSignIn | null>(`/api/settings/agent-auth/${agent}`, { method: 'DELETE' }));
    },
    [setSignIn],
  );

  const submitCode = useCallback(
    async (agent: CLIType, code: string) => {
      setSignIn(agent, await requestJson<AgentSignIn>(`/api/settings/agent-auth/${agent}`, jsonRequest('PATCH', { code })));
    },
    [setSignIn],
  );

  // Reads the statuses, and picks up sign-ins still waiting from before Settings was closed
  useEffect(() => {
    if (!enabled) {
      return;
    }
    void refreshStatuses();
    for (const agent of ACTIVE_CLI_IDS) {
      requestJson<AgentSignIn | null>(`/api/settings/agent-auth/${agent}`)
        .then((signIn) => {
          if (signIn?.state === 'waiting') {
            setSignIn(agent, signIn);
          }
        })
        .catch((error) => console.error('Failed to read agent sign-in:', error));
    }
  }, [enabled, refreshStatuses, setSignIn]);

  // Polls waiting sign-ins and reads the statuses again once one finishes
  const waitingAgents = ACTIVE_CLI_IDS.filter((agent) => signIns[agent]?.state === 'waiting').join(',');
  useEffect(() => {
    if (!waitingAgents) {
      return;
    }
    const timer = setInterval(() => {
      for (const agent of waitingAgents.split(',') as CLIType[]) {
        requestJson<AgentSignIn | null>(`/api/settings/agent-auth/${agent}`)
          .then((signIn) => {
            setSignIn(agent, signIn);
            if (signIn?.state !== 'waiting') {
              void refreshStatuses();
            }
          })
          .catch((error) => console.error('Failed to read agent sign-in:', error));
      }
    }, POLL_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [waitingAgents, refreshStatuses, setSignIn]);

  return { statuses, checking, signIns, refreshStatuses, startSignIn, cancelSignIn, submitCode };
}
