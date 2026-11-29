/**
 * Starts `opencode serve` when Settings needs it, to list OpenCode's model providers and connect them
 * the way OpenCode's own connect dialog does
 * https://opencode.ai/docs/server/
 */

import { randomBytes } from 'crypto';
import http from 'node:http';
import type { ChildProcessWithoutNullStreams } from 'child_process';
import { OPENCODE_MODEL_DEFINITIONS } from '@/lib/constants/opencodeModels';
import type { OpenCodeAuthMethod, OpenCodeProvider } from '@/types/cli';
import { lastLine, spawnCommand, stopCommand } from './process';

const START_TIMEOUT_MS = 30_000;
// Stops the server once Settings has not used it for a while
const IDLE_TIMEOUT_MS = 2 * 60_000;

// OpenCode's connect dialog lists its first providers in this order. Claudable's GLM, Qwen and MiniMax models run on the providers after them.
const FEATURED_PROVIDERS = [
  'opencode',
  'opencode-go',
  'openai',
  'github-copilot',
  'anthropic',
  'google',
  ...OPENCODE_MODEL_DEFINITIONS.filter((model) => model.id.includes('/')).map((model) => model.id.split('/')[0]),
];

export interface OpenCodeAuthorization {
  url: string;
  // auto finishes by itself once the person signs in, code needs the code the provider shows
  method: 'auto' | 'code';
  instructions: string;
}

interface RunningServer {
  url: string;
  authorization: string;
}

interface ServerState {
  child: ChildProcessWithoutNullStreams | null;
  ready: Promise<RunningServer> | null;
  activeRequests: number;
  idleTimer?: NodeJS.Timeout;
}

const globalServer = globalThis as unknown as { __claudable_opencode_server__?: ServerState };
const serverState: ServerState = (globalServer.__claudable_opencode_server__ ??= {
  child: null,
  ready: null,
  activeRequests: 0,
});

// Waits for whitespace after the URL so a line split across output chunks is not read half-way
export function parseOpenCodeListeningUrl(output: string): string | undefined {
  return /listening on (http:\/\/\S+)(?=\s)/.exec(output)?.[1];
}

function startServer(): Promise<RunningServer> {
  const password = randomBytes(24).toString('hex');
  const child = spawnCommand('opencode', ['serve', '--hostname', '127.0.0.1', '--port', '0'], {
    ...process.env,
    // The server can run commands, so it only answers requests that carry this password
    OPENCODE_SERVER_PASSWORD: password,
  });
  serverState.child = child;

  return new Promise((resolve, reject) => {
    let output = '';
    const timer = setTimeout(() => {
      stopCommand(child);
      reject(new Error('The OpenCode server did not start within 30 seconds'));
    }, START_TIMEOUT_MS);
    // Output keeps being read after startup so the server never blocks on a full pipe
    const collect = (chunk: Buffer) => {
      output = (output + chunk.toString()).slice(-8_000);
      const url = parseOpenCodeListeningUrl(output);
      if (url) {
        clearTimeout(timer);
        resolve({ url, authorization: `Basic ${Buffer.from(`opencode:${password}`).toString('base64')}` });
      }
    };
    child.stdout.on('data', collect);
    child.stderr.on('data', collect);
    child.on('error', (error) => {
      clearTimeout(timer);
      if (serverState.child === child) {
        serverState.child = null;
      }
      reject(error);
    });
    child.on('exit', (code) => {
      clearTimeout(timer);
      if (serverState.child === child) {
        serverState.child = null;
        serverState.ready = null;
      }
      reject(new Error(lastLine(output) ?? `The OpenCode server exited with code ${code}`));
    });
  });
}

function getServer(): Promise<RunningServer> {
  serverState.ready ??= startServer().catch((error: unknown) => {
    serverState.ready = null;
    throw error;
  });
  return serverState.ready;
}

export function stopOpenCodeServer(): void {
  clearTimeout(serverState.idleTimer);
  if (serverState.child) {
    stopCommand(serverState.child);
  }
  serverState.child = null;
  serverState.ready = null;
}

function scheduleIdleStop(): void {
  clearTimeout(serverState.idleTimer);
  if (serverState.activeRequests === 0) {
    serverState.idleTimer = setTimeout(stopOpenCodeServer, IDLE_TIMEOUT_MS);
    serverState.idleTimer.unref();
  }
}

async function request<T>(method: string, path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  const server = await getServer();
  serverState.activeRequests += 1;
  clearTimeout(serverState.idleTimer);
  try {
    return await send<T>(server, method, path, body, signal);
  } finally {
    serverState.activeRequests -= 1;
    scheduleIdleStop();
  }
}

// fetch gives up after 5 minutes without a response, but an OAuth callback answers only once the person has signed in
function send<T>(server: RunningServer, method: string, path: string, body: unknown, signal?: AbortSignal): Promise<T> {
  const payload = body === undefined ? undefined : JSON.stringify(body);
  return new Promise((resolve, reject) => {
    const outgoing = http.request(
      new URL(path, server.url),
      {
        method,
        signal,
        headers: {
          authorization: server.authorization,
          ...(payload === undefined ? {} : { 'content-type': 'application/json' }),
        },
      },
      (response) => {
        let text = '';
        response.setEncoding('utf8');
        response.on('data', (chunk: string) => {
          text += chunk;
        });
        response.on('end', () => {
          const data = parseJson(text);
          if (response.statusCode !== undefined && response.statusCode < 300) {
            resolve(data as T);
          } else {
            reject(new Error(readErrorMessage(data) ?? `OpenCode answered ${method} ${path} with HTTP ${response.statusCode}`));
          }
        });
      },
    );
    outgoing.on('error', reject);
    outgoing.end(payload);
  });
}

function parseJson(text: string): unknown {
  try {
    return text ? JSON.parse(text) : undefined;
  } catch {
    return text;
  }
}

// OpenCode reports errors as { name, data: { message } } or { message }
function readErrorMessage(data: unknown): string | undefined {
  if (typeof data === 'string') {
    return data || undefined;
  }
  const error = (data ?? {}) as { message?: unknown; data?: { message?: unknown } };
  const message = error.data?.message ?? error.message;
  return typeof message === 'string' ? message : undefined;
}

// Answers to a sign-in method's prompts, taken from a request body
export function readPromptAnswers(value: unknown): Record<string, string> {
  if (!value || typeof value !== 'object') {
    return {};
  }
  return Object.fromEntries(
    Object.entries(value).filter((entry): entry is [string, string] => typeof entry[1] === 'string'),
  );
}

interface ProviderList {
  all: { id: string; name: string }[];
  connected: string[];
}

export async function listOpenCodeProviders(): Promise<OpenCodeProvider[]> {
  const [providers, authMethods] = await Promise.all([
    request<ProviderList>('GET', '/provider'),
    request<Record<string, OpenCodeAuthMethod[]>>('GET', '/provider/auth'),
  ]);
  const connected = new Set(providers.connected);
  const rank = (id: string) => {
    const index = FEATURED_PROVIDERS.indexOf(id);
    return index === -1 ? FEATURED_PROVIDERS.length : index;
  };
  return providers.all
    .map((provider): OpenCodeProvider => ({
      id: provider.id,
      name: provider.name,
      connected: connected.has(provider.id),
      featured: FEATURED_PROVIDERS.includes(provider.id),
      // Providers without a sign-in plugin take an API key, as in OpenCode's connect dialog
      methods: authMethods[provider.id] ?? [{ type: 'api', label: 'API key' }],
    }))
    .sort((a, b) => rank(a.id) - rank(b.id) || a.name.localeCompare(b.name));
}

// OpenCode picks up changed credentials when its instance is disposed, as its connect dialog does after saving
function reloadCredentials(): Promise<unknown> {
  return request('POST', '/instance/dispose');
}

export async function saveOpenCodeApiKey(
  provider: string,
  key: string,
  metadata: Record<string, string> = {},
): Promise<void> {
  await request('PUT', `/auth/${encodeURIComponent(provider)}`, {
    type: 'api',
    key,
    ...(Object.keys(metadata).length > 0 ? { metadata } : {}),
  });
  await reloadCredentials();
}

export function authorizeOpenCodeProvider(
  provider: string,
  method: number,
  inputs: Record<string, string> = {},
): Promise<OpenCodeAuthorization> {
  return request('POST', `/provider/${encodeURIComponent(provider)}/oauth/authorize`, {
    method,
    ...(Object.keys(inputs).length > 0 ? { inputs } : {}),
  });
}

// Resolves once the provider sign-in finishes; code is what a provider with the code method showed
export async function finishOpenCodeAuthorization(
  provider: string,
  method: number,
  code: string | undefined,
  signal: AbortSignal,
): Promise<boolean> {
  const connected = await request<boolean>(
    'POST',
    `/provider/${encodeURIComponent(provider)}/oauth/callback`,
    { method, ...(code ? { code } : {}) },
    signal,
  );
  if (connected) {
    await reloadCredentials();
  }
  return connected;
}

