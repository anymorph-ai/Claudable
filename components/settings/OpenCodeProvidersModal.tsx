"use client";
/**
 * Connects OpenCode to model providers by signing in or saving an API key, like OpenCode's connect dialog
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import Image from 'next/image';
import type { StartSignInOptions } from '@/hooks/useAgentAuth';
import type { AgentSignIn, OpenCodeAuthMethod, OpenCodeAuthPrompt, OpenCodeProvider } from '@/types/cli';

const API_BASE = process.env.NEXT_PUBLIC_API_BASE ?? '';
const SEARCH_RESULT_LIMIT = 50;
const PRIMARY_BUTTON =
  'px-3 py-1.5 text-xs font-medium bg-gray-900 hover:bg-gray-800 text-white rounded-full transition-colors disabled:opacity-50';
const SECONDARY_BUTTON =
  'px-3 py-1.5 text-xs font-medium border border-gray-200/50 rounded-full bg-transparent hover:bg-gray-50 hover:border-gray-300/50 text-gray-700 transition-colors';
const FIELD =
  'w-full px-3 py-1.5 text-xs border border-gray-200 rounded-full bg-transparent text-gray-700 focus:outline-none focus:border-gray-400';

interface OpenCodeProvidersModalProps {
  isOpen: boolean;
  onClose: () => void;
  signIn?: AgentSignIn | null;
  onStartSignIn: (options: StartSignInOptions) => Promise<AgentSignIn>;
  onCancelSignIn: () => Promise<void>;
  onSubmitCode: (code: string) => Promise<void>;
  onProvidersChanged: () => void;
}

const messageOf = (error: unknown, fallback: string) => (error instanceof Error ? error.message : fallback);

// Prompts to show for the chosen method and the answers to send. A prompt with "when" depends on an earlier answer,
// and a select prompt starts on its first option as in OpenCode.
function resolvePrompts(method: OpenCodeAuthMethod | undefined, inputs: Record<string, string>) {
  const shown: OpenCodeAuthPrompt[] = [];
  const answers: Record<string, string> = {};
  for (const prompt of method?.prompts ?? []) {
    if (prompt.when) {
      const matches = answers[prompt.when.key] === prompt.when.value;
      if (prompt.when.op === 'eq' ? !matches : matches) {
        continue;
      }
    }
    shown.push(prompt);
    const answer = (inputs[prompt.key] ?? prompt.options?.[0]?.value ?? '').trim();
    if (answer) {
      answers[prompt.key] = answer;
    }
  }
  return { shown, answers };
}

export default function OpenCodeProvidersModal({
  isOpen,
  onClose,
  signIn,
  onStartSignIn,
  onCancelSignIn,
  onSubmitCode,
  onProvidersChanged,
}: OpenCodeProvidersModalProps) {
  const [providers, setProviders] = useState<OpenCodeProvider[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [methodIndex, setMethodIndex] = useState(0);
  const [inputs, setInputs] = useState<Record<string, string>>({});
  const [apiKey, setApiKey] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const loadProviders = useCallback(async () => {
    setLoadError(null);
    try {
      const response = await fetch(`${API_BASE}/api/settings/opencode-providers`);
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data?.error ?? 'Failed to load OpenCode providers');
      }
      setProviders(data as OpenCodeProvider[]);
    } catch (error) {
      setLoadError(messageOf(error, 'Failed to load OpenCode providers'));
    }
  }, []);

  useEffect(() => {
    if (isOpen) {
      void loadProviders();
    }
  }, [isOpen, loadProviders]);

  // A finished provider sign-in changes which providers are connected
  const signInState = signIn?.state;
  useEffect(() => {
    if (isOpen && signInState === 'succeeded') {
      void loadProviders();
    }
  }, [isOpen, signInState, loadProviders]);

  const visibleProviders = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) {
      return (providers ?? []).filter((provider) => provider.featured || provider.connected);
    }
    return (providers ?? [])
      .filter((provider) => provider.name.toLowerCase().includes(term) || provider.id.includes(term))
      .slice(0, SEARCH_RESULT_LIMIT);
  }, [providers, query]);

  if (!isOpen) {
    return null;
  }

  const selectMethod = (index: number) => {
    setMethodIndex(index);
    setInputs({});
    setApiKey('');
    setCode('');
    setActionError(null);
  };

  const selectProvider = (providerId: string) => {
    setSelectedId(providerId === selectedId ? null : providerId);
    selectMethod(0);
  };

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setActionError(null);
    try {
      await action();
    } catch (error) {
      setActionError(messageOf(error, 'Something went wrong'));
    } finally {
      setBusy(false);
    }
  };

  const selectedProvider = providers?.find((provider) => provider.id === selectedId);
  const method = selectedProvider?.methods[methodIndex];
  const { shown: prompts, answers } = resolvePrompts(method, inputs);
  const providerSignIn = signIn && signIn.provider === selectedId ? signIn : undefined;

  const startProviderSignIn = (providerId: string) =>
    run(async () => {
      const started = await onStartSignIn({ provider: providerId, method: methodIndex, inputs: answers });
      // OpenCode only returns the sign-in page, so it is opened here
      if (started.url) {
        window.open(started.url, '_blank', 'noopener,noreferrer');
      }
    });

  const saveApiKey = (providerId: string) =>
    run(async () => {
      const response = await fetch(`${API_BASE}/api/settings/opencode-providers/${encodeURIComponent(providerId)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: apiKey, metadata: answers }),
      });
      if (!response.ok) {
        throw new Error((await response.json())?.error ?? 'Failed to save the API key');
      }
      setApiKey('');
      await loadProviders();
      onProvidersChanged();
    });

  const submitCode = () =>
    run(async () => {
      await onSubmitCode(code);
      setCode('');
    });

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-gray-900/30 backdrop-blur-[2px]" onClick={onClose} />

      <div className="relative bg-white rounded-2xl shadow-xl w-full max-w-lg max-h-[85vh] border border-gray-200 flex flex-col">
        <div className="p-5 border-b border-gray-200">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <Image src="/opencode.svg" alt="OpenCode" width={32} height={32} className="w-8 h-8" />
              <div>
                <h3 className="text-base font-semibold text-gray-900">Connect a provider</h3>
                <p className="text-sm text-gray-600">Sign in or add an API key for the models OpenCode runs</p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="text-gray-600 hover:text-gray-900 transition-colors p-1 hover:bg-gray-100 rounded-lg"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                <path d="M18 6L6 18M6 6l12 12" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              </svg>
            </button>
          </div>
        </div>

        <div className="p-5 space-y-3 overflow-y-auto">
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search all providers"
            aria-label="Search providers"
            className={FIELD}
          />
          {loadError && <p className="text-xs text-red-600">{loadError}</p>}
          {!providers && !loadError && <p className="text-xs text-gray-600">Loading providers…</p>}
          {providers && visibleProviders.length === 0 && (
            <p className="text-xs text-gray-600">No provider matches “{query.trim()}”</p>
          )}

          <div className="space-y-2">
            {visibleProviders.map((provider) => (
              <div key={provider.id} className="border border-gray-200/50 rounded-xl">
                <button
                  type="button"
                  onClick={() => selectProvider(provider.id)}
                  className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left rounded-xl hover:bg-gray-50 transition-colors"
                >
                  <span className="text-sm font-medium text-gray-900 truncate">{provider.name}</span>
                  {provider.connected ? (
                    <span className="flex items-center gap-1.5 text-xs text-gray-600 flex-shrink-0">
                      <span className="w-1.5 h-1.5 rounded-full bg-green-500" />
                      Connected
                    </span>
                  ) : (
                    <span className="text-xs text-gray-500 flex-shrink-0">Connect</span>
                  )}
                </button>

                {provider.id === selectedId && method && (
                  <div className="px-4 pb-4 space-y-3">
                    {provider.methods.length > 1 && (
                      <div className="flex flex-wrap gap-2">
                        {provider.methods.map((option, index) => (
                          <button
                            key={option.label}
                            type="button"
                            onClick={() => selectMethod(index)}
                            className={index === methodIndex ? PRIMARY_BUTTON : SECONDARY_BUTTON}
                          >
                            {option.label}
                          </button>
                        ))}
                      </div>
                    )}

                    {prompts.map((prompt) => (
                      <label key={prompt.key} className="block space-y-1">
                        <span className="text-xs text-gray-600">{prompt.message}</span>
                        {prompt.type === 'select' ? (
                          <select
                            value={answers[prompt.key] ?? ''}
                            onChange={(event) => setInputs({ ...inputs, [prompt.key]: event.target.value })}
                            className={FIELD}
                          >
                            {prompt.options?.map((option) => (
                              <option key={option.value} value={option.value}>
                                {option.label}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <input
                            value={inputs[prompt.key] ?? ''}
                            onChange={(event) => setInputs({ ...inputs, [prompt.key]: event.target.value })}
                            placeholder={prompt.placeholder}
                            className={FIELD}
                          />
                        )}
                      </label>
                    ))}

                    {method.type === 'api' && (
                      <div className="flex items-center gap-2">
                        <input
                          type="password"
                          value={apiKey}
                          onChange={(event) => setApiKey(event.target.value)}
                          placeholder="API key"
                          aria-label="API key"
                          autoComplete="off"
                          className={FIELD}
                        />
                        <button
                          type="button"
                          onClick={() => saveApiKey(provider.id)}
                          disabled={busy || !apiKey.trim()}
                          className={`flex-shrink-0 ${PRIMARY_BUTTON}`}
                        >
                          {busy ? 'Saving...' : 'Save'}
                        </button>
                      </div>
                    )}

                    {method.type === 'oauth' && providerSignIn?.state === 'waiting' && (
                      <div className="space-y-2">
                        <div className="flex items-center gap-2 text-xs text-gray-600">
                          <span className="w-3 h-3 border-2 border-gray-400 border-t-transparent rounded-full animate-spin flex-shrink-0" />
                          <span>
                            {providerSignIn.userCode
                              ? 'Enter this code on the sign-in page'
                              : providerSignIn.instructions || 'Continue in your browser'}
                          </span>
                        </div>
                        {providerSignIn.userCode && (
                          <code className="block bg-gray-100 rounded-lg px-3 py-2 text-sm text-gray-800 tracking-wider select-all">
                            {providerSignIn.userCode}
                          </code>
                        )}
                        {providerSignIn.needsCode && (
                          <div className="flex items-center gap-2">
                            <input
                              value={code}
                              onChange={(event) => setCode(event.target.value)}
                              placeholder="Code from the sign-in page"
                              aria-label="Code from the sign-in page"
                              className={FIELD}
                            />
                            <button
                              type="button"
                              onClick={submitCode}
                              disabled={busy || !code.trim()}
                              className={`flex-shrink-0 ${PRIMARY_BUTTON}`}
                            >
                              Submit
                            </button>
                          </div>
                        )}
                        <div className="flex items-center gap-3 text-xs">
                          {providerSignIn.url && (
                            <a
                              href={providerSignIn.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[#DE7356] hover:text-[#c95940] transition-colors"
                            >
                              Open sign-in page
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() => void onCancelSignIn().catch((error) => setActionError(messageOf(error, 'Failed to cancel')))}
                            className="text-gray-600 hover:text-gray-900 transition-colors"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}

                    {method.type === 'oauth' && providerSignIn?.state !== 'waiting' && (
                      <button
                        type="button"
                        onClick={() => startProviderSignIn(provider.id)}
                        disabled={busy}
                        className={PRIMARY_BUTTON}
                      >
                        {busy ? 'Opening...' : 'Sign in'}
                      </button>
                    )}

                    {providerSignIn?.state === 'failed' && <p className="text-xs text-red-600">{providerSignIn.error}</p>}
                    {actionError && <p className="text-xs text-red-600">{actionError}</p>}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>

        <div className="p-5 border-t border-gray-200 flex justify-between">
          <button
            type="button"
            onClick={() => void loadProviders()}
            className="px-4 py-2 text-sm text-gray-600 hover:text-gray-900 transition-colors"
          >
            Refresh
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm bg-gray-900 hover:bg-gray-800 text-white rounded-lg transition-colors"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
