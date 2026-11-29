/**
 * Signs the coding agents in from Settings. Claude Code, Codex and the Antigravity CLI run their own
 * browser sign-in, and OpenCode connects a model provider through its local server.
 */

import readline from 'node:readline';
import type { AgentAuthStatus, AgentSignIn, AgentSignInState, CLIType } from '@/types/cli';
import { lastLine, runCommand, spawnCommand, stopCommand } from './process';
import {
  authorizeOpenCodeProvider,
  finishOpenCodeAuthorization,
  listOpenCodeProviders,
  stopOpenCodeServer,
} from './opencode-server';

// agy models takes a few seconds because it asks Google for the account's models
const STATUS_TIMEOUT_MS = 20_000;
const SIGN_IN_TIMEOUT_MS = 10 * 60_000;
const ACP_INITIALIZE_ID = 1;
const ACP_AUTHENTICATE_ID = 2;

export interface SignInRequest {
  // OpenCode provider to connect and the index of its sign-in method
  provider?: string;
  method?: number;
  // Answers to the sign-in method's prompts
  inputs?: Record<string, string>;
}

interface SignInRecord {
  session: AgentSignIn;
  stop: () => void;
  timer: NodeJS.Timeout;
  submitCode?: (code: string) => Promise<void>;
}

const globalSignIns = globalThis as unknown as { __claudable_agent_sign_ins__?: Map<CLIType, SignInRecord> };
const signIns = globalSignIns.__claudable_agent_sign_ins__ ?? createSignInRegistry();

function createSignInRegistry(): Map<CLIType, SignInRecord> {
  const registry = new Map<CLIType, SignInRecord>();
  globalSignIns.__claudable_agent_sign_ins__ = registry;
  // Sign-in CLIs and the OpenCode server would otherwise keep running after Claudable exits
  process.once('exit', () => {
    for (const record of registry.values()) {
      finishSignIn(record, 'cancelled');
    }
    stopOpenCodeServer();
  });
  return registry;
}

const errorMessage = (error: unknown) => (error instanceof Error ? error.message : String(error));

// The sign-in page is the first https URL a CLI prints, since codex login prints its local http callback server first.
// It waits for whitespace after the URL so a line split across output chunks is not read half-way.
export function findSignInUrl(output: string): string | undefined {
  return /https:\/\/\S+(?=\s)/.exec(output)?.[0];
}

// Device sign-in asks for a code, such as "Enter code: A77E-6152"
export function findUserCode(instructions: string): string | undefined {
  return /enter code:\s*([A-Z0-9][A-Z0-9-]*[A-Z0-9])/i.exec(instructions)?.[1];
}

export function parseClaudeAuthStatus(stdout: string): AgentAuthStatus {
  const status = JSON.parse(stdout) as { loggedIn?: boolean; authMethod?: string; email?: string };
  if (status.loggedIn !== true) {
    return { signedIn: false };
  }
  if (status.email) {
    return { signedIn: true, detail: status.email };
  }
  return status.authMethod === 'api_key' ? { signedIn: true, detail: 'API key' } : { signedIn: true };
}

export function parseCodexAuthStatus(exitCode: number | null, output: string): AgentAuthStatus {
  if (exitCode !== 0) {
    return { signedIn: false };
  }
  if (output.includes('ChatGPT')) {
    return { signedIn: true, detail: 'ChatGPT' };
  }
  return /API key/i.test(output) ? { signedIn: true, detail: 'API key' } : { signedIn: true };
}

async function checkClaude(): Promise<AgentAuthStatus> {
  // Prints JSON either way and exits with 1 while signed out
  const result = await runCommand('claude', ['auth', 'status', '--json'], STATUS_TIMEOUT_MS);
  try {
    return parseClaudeAuthStatus(result.stdout);
  } catch {
    return { signedIn: false, error: lastLine(result.stderr) ?? 'Could not read the Claude Code sign-in status' };
  }
}

async function checkCodex(): Promise<AgentAuthStatus> {
  const result = await runCommand('codex', ['login', 'status'], STATUS_TIMEOUT_MS);
  if (result.exitCode === null) {
    return { signedIn: false, error: lastLine(result.stderr) };
  }
  return parseCodexAuthStatus(result.exitCode, result.stdout + result.stderr);
}

async function checkGemini(): Promise<AgentAuthStatus> {
  // agy has no status command, and listing models needs a signed-in account
  const result = await runCommand('agy', ['models'], STATUS_TIMEOUT_MS);
  const output = result.stdout + result.stderr;
  if (result.exitCode === 0) {
    return { signedIn: true };
  }
  return /sign in/i.test(output) ? { signedIn: false } : { signedIn: false, error: lastLine(output) };
}

async function checkOpenCode(): Promise<AgentAuthStatus> {
  try {
    const connected = (await listOpenCodeProviders()).filter((provider) => provider.connected);
    if (connected.length === 0) {
      return { signedIn: false };
    }
    return { signedIn: true, detail: connected.map((provider) => provider.name).join(', ') };
  } catch (error) {
    return { signedIn: false, error: errorMessage(error) };
  }
}

export async function getAgentAuthStatuses(): Promise<Record<CLIType, AgentAuthStatus>> {
  const [claude, codex, gemini, opencode] = await Promise.all([
    checkClaude(),
    checkCodex(),
    checkGemini(),
    checkOpenCode(),
  ]);
  return { claude, codex, gemini, opencode };
}

function finishSignIn(record: SignInRecord, state: Exclude<AgentSignInState, 'waiting'>, error?: string): void {
  if (record.session.state !== 'waiting') {
    return;
  }
  record.session = { ...record.session, state, ...(error ? { error } : {}) };
  clearTimeout(record.timer);
  record.stop();
}

function beginSignIn(agent: CLIType, stop: () => void): SignInRecord {
  const record: SignInRecord = {
    session: { agent, state: 'waiting' },
    stop,
    timer: setTimeout(() => finishSignIn(record, 'failed', 'Sign-in timed out after 10 minutes'), SIGN_IN_TIMEOUT_MS),
  };
  record.timer.unref();
  signIns.set(agent, record);
  return record;
}

// The CLI opens the sign-in page in the browser itself and exits once sign-in finishes.
// Claude Code also prints a sign-in page that ends with a code to paste back, for when its browser sign-in cannot finish.
function startCommandSignIn(agent: CLIType, command: string, args: string[], acceptsCode = false): SignInRecord {
  const child = spawnCommand(command, args);
  const record = beginSignIn(agent, () => stopCommand(child));
  // A code written after the CLI has exited fails, and the exit handler below reports that
  child.stdin.on('error', () => undefined);
  if (acceptsCode) {
    // Claude Code reads the code from stdin at its "Paste code here if prompted" prompt
    record.session.needsCode = true;
    record.submitCode = async (code) => {
      child.stdin.write(`${code}\n`);
    };
  }
  const output = { stdout: '', stderr: '' };
  for (const stream of ['stdout', 'stderr'] as const) {
    child[stream].on('data', (chunk: Buffer) => {
      output[stream] = (output[stream] + chunk.toString()).slice(-8_000);
      record.session.url ??= findSignInUrl(output[stream]);
    });
  }
  child.on('error', (error) => finishSignIn(record, 'failed', error.message));
  child.on('exit', (code) => {
    if (code === 0) {
      finishSignIn(record, 'succeeded');
    } else {
      // Claude Code leaves its paste-code prompt without a line break, so an error on stdout would run into it
      const error = lastLine(output.stderr) ?? lastLine(output.stdout) ?? `${command} exited with code ${code}`;
      finishSignIn(record, 'failed', error);
    }
  });
  return record;
}

interface JsonRpcResponse {
  id?: unknown;
  error?: { message?: string };
}

function parseJsonRpcLine(line: string): JsonRpcResponse | undefined {
  try {
    return JSON.parse(line) as JsonRpcResponse;
  } catch {
    return undefined;
  }
}

// The Antigravity CLI has no login command, so this signs in through its Agent Client Protocol server as an editor would.
// agy opens Google sign-in in the browser and answers authenticate once it finishes.
// https://agentclientprotocol.com/protocol/initialization
function startGeminiSignIn(): SignInRecord {
  const child = spawnCommand('agy', ['acp']);
  const record = beginSignIn('gemini', () => stopCommand(child));
  const send = (message: Record<string, unknown>) => {
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`);
  };
  // A write after agy has exited fails, and the exit handler below reports that
  child.stdin.on('error', () => undefined);
  let stderr = '';
  child.stderr.on('data', (chunk: Buffer) => {
    stderr = (stderr + chunk.toString()).slice(-8_000);
  });
  readline.createInterface({ input: child.stdout }).on('line', (line) => {
    const message = parseJsonRpcLine(line);
    if (!message || (message.id !== ACP_INITIALIZE_ID && message.id !== ACP_AUTHENTICATE_ID)) {
      return;
    }
    if (message.error) {
      finishSignIn(record, 'failed', message.error.message ?? 'The Antigravity CLI could not sign in');
    } else if (message.id === ACP_INITIALIZE_ID) {
      send({ id: ACP_AUTHENTICATE_ID, method: 'authenticate', params: { methodId: 'oauth-personal' } });
    } else {
      finishSignIn(record, 'succeeded');
    }
  });
  child.on('error', (error) => finishSignIn(record, 'failed', error.message));
  child.on('exit', () =>
    finishSignIn(record, 'failed', lastLine(stderr) ?? 'The Antigravity CLI stopped before sign-in finished'),
  );
  send({
    id: ACP_INITIALIZE_ID,
    method: 'initialize',
    params: {
      protocolVersion: 1,
      clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false },
    },
  });
  return record;
}

async function startOpenCodeSignIn({ provider, method = 0, inputs }: SignInRequest): Promise<SignInRecord> {
  if (!provider) {
    throw new Error('Choose the OpenCode provider to connect');
  }
  const authorization = await authorizeOpenCodeProvider(provider, method, inputs);
  const abort = new AbortController();
  const record = beginSignIn('opencode', () => {
    abort.abort();
    // Stopping the server also closes the local callback server some providers' sign-in opens
    if (record.session.state !== 'succeeded') {
      stopOpenCodeServer();
    }
  });
  record.session = {
    ...record.session,
    provider,
    url: authorization.url,
    userCode: findUserCode(authorization.instructions),
    instructions: authorization.instructions,
    needsCode: authorization.method === 'code',
  };
  const finish = async (code?: string) => {
    try {
      const connected = await finishOpenCodeAuthorization(provider, method, code, abort.signal);
      if (connected) {
        finishSignIn(record, 'succeeded');
      } else {
        finishSignIn(record, 'failed', 'OpenCode could not connect the provider');
      }
    } catch (error) {
      finishSignIn(record, 'failed', errorMessage(error));
    }
  };
  if (authorization.method === 'code') {
    record.submitCode = finish;
  } else {
    void finish();
  }
  return record;
}

export async function startAgentSignIn(agent: CLIType, request: SignInRequest = {}): Promise<AgentSignIn> {
  cancelAgentSignIn(agent);
  switch (agent) {
    case 'claude':
      // Claude subscription sign-in; Anthropic Console accounts can run `claude auth login --console` instead
      return startCommandSignIn('claude', 'claude', ['auth', 'login', '--claudeai'], true).session;
    case 'codex':
      return startCommandSignIn('codex', 'codex', ['login']).session;
    case 'gemini':
      return startGeminiSignIn().session;
    case 'opencode':
      return (await startOpenCodeSignIn(request)).session;
  }
}

export function getAgentSignIn(agent: CLIType): AgentSignIn | null {
  return signIns.get(agent)?.session ?? null;
}

export function cancelAgentSignIn(agent: CLIType): AgentSignIn | null {
  const record = signIns.get(agent);
  if (!record) {
    return null;
  }
  finishSignIn(record, 'cancelled');
  return record.session;
}

export async function submitAgentSignInCode(agent: CLIType, code: string): Promise<AgentSignIn> {
  const record = signIns.get(agent);
  if (!record?.submitCode || record.session.state !== 'waiting') {
    throw new Error('This sign-in is not waiting for a code');
  }
  await record.submitCode(code.trim());
  return record.session;
}

