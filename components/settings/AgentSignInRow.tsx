"use client";
/**
 * Sign-in line on an agent card in Settings → AI Agents
 */
import { useState } from 'react';
import type { AgentAuthStatus, AgentSignIn } from '@/types/cli';

const LABELS = {
  account: {
    checking: 'Checking sign-in…',
    signedIn: 'Signed in',
    signedOut: 'Not signed in',
    start: 'Sign in',
    change: 'Switch account',
  },
  providers: {
    checking: 'Checking providers…',
    signedIn: 'Connected',
    signedOut: 'No provider connected',
    start: 'Connect',
    change: 'Manage',
  },
};

type Labels = (typeof LABELS)[keyof typeof LABELS];

interface AgentSignInRowProps {
  // account signs the agent in, providers connects OpenCode's model providers
  kind: keyof typeof LABELS;
  status?: AgentAuthStatus;
  signIn?: AgentSignIn | null;
  checking: boolean;
  onSignIn: () => void;
  onCancel?: () => void;
  onSubmitCode?: (code: string) => Promise<void>;
}

function describeStatus(labels: Labels, status: AgentAuthStatus | undefined, checking: boolean): string {
  if (checking) {
    return labels.checking;
  }
  if (status?.signedIn) {
    return status.detail ? `${labels.signedIn} · ${status.detail}` : labels.signedIn;
  }
  return status?.error ? 'Sign-in status unavailable' : labels.signedOut;
}

export default function AgentSignInRow({
  kind,
  status,
  signIn,
  checking,
  onSignIn,
  onCancel,
  onSubmitCode,
}: AgentSignInRowProps) {
  const labels = LABELS[kind];
  const [code, setCode] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const submitCode = async () => {
    setSubmitting(true);
    try {
      await onSubmitCode?.(code.trim());
      setCode('');
    } finally {
      setSubmitting(false);
    }
  };

  if (signIn?.state === 'waiting') {
    return (
      <div className="space-y-1.5">
        <div className="flex items-center gap-2 text-xs text-gray-600">
          <span className="w-3 h-3 border-2 border-gray-400 border-t-transparent rounded-full animate-spin flex-shrink-0" />
          <span className="truncate">Continue in your browser</span>
        </div>
        {signIn.needsCode && onSubmitCode && (
          <div className="flex items-center gap-2">
            <input
              value={code}
              onChange={(event) => setCode(event.target.value)}
              placeholder="Paste code if shown"
              aria-label="Code from the sign-in page"
              autoComplete="off"
              className="w-full min-w-0 px-3 py-1 text-xs border border-gray-200 rounded-full bg-transparent text-gray-700 focus:outline-none focus:border-gray-400"
            />
            <button
              type="button"
              onClick={submitCode}
              disabled={submitting || !code.trim()}
              className="flex-shrink-0 px-3 py-1 text-xs font-medium bg-gray-900 hover:bg-gray-800 text-white rounded-full transition-colors disabled:opacity-50"
            >
              Submit
            </button>
          </div>
        )}
        <div className="flex items-center gap-3 text-xs">
          {signIn.url && (
            <a
              href={signIn.url}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#DE7356] hover:text-[#c95940] transition-colors"
            >
              Open sign-in page
            </a>
          )}
          <button type="button" onClick={onCancel} className="text-gray-600 hover:text-gray-900 transition-colors">
            Cancel
          </button>
        </div>
      </div>
    );
  }

  const signedIn = status?.signedIn === true;
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0 text-xs text-gray-600">
          <span className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${signedIn ? 'bg-green-500' : 'bg-gray-300'}`} />
          <span className="truncate" title={status?.error ?? status?.detail}>
            {describeStatus(labels, status, checking)}
          </span>
        </div>
        {signedIn ? (
          <button
            type="button"
            onClick={onSignIn}
            className="flex-shrink-0 px-3 py-1 text-xs font-medium border border-gray-200/50 rounded-full bg-transparent hover:bg-gray-50 hover:border-gray-300/50 text-gray-700 transition-colors"
          >
            {labels.change}
          </button>
        ) : (
          <button
            type="button"
            onClick={onSignIn}
            className="flex-shrink-0 px-3 py-1 text-xs font-medium bg-gray-900 hover:bg-gray-800 text-white rounded-full transition-colors"
          >
            {labels.start}
          </button>
        )}
      </div>
      {signIn?.state === 'failed' && (
        <p className="text-xs text-red-600 line-clamp-2" title={signIn.error}>
          {signIn.error}
        </p>
      )}
    </div>
  );
}
