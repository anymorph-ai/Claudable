// Run with: node scripts/check-agent-auth.cjs
// Signs in through fake claude, codex, agy and opencode commands that print what the real CLIs print
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { load } = require('./load-ts.cjs');

const CODEX_URL = 'https://auth.openai.com/oauth/authorize?response_type=code&client_id=app_test&redirect_uri=http%3A%2F%2F127.0.0.1%3A1455%2Fauth%2Fcallback&state=test';
// codex login writes this to stderr, starting with its local callback server
const CODEX_LOGIN_OUTPUT = 'Starting local login server on http://localhost:1455.\nIf your browser did not open, navigate to this URL to authenticate:\n\n' + CODEX_URL + '\n\nOn a remote or headless machine? Use codex login --device-auth instead.\n';
// claude auth login prints a short link to a sign-in page that ends with a code to paste back
const CLAUDE_URL = 'https://claude.ai/oauth/authorize?test-short-link-token';
// claude auth login writes this to stdout and keeps waiting for the browser or a pasted code
const CLAUDE_LOGIN_OUTPUT = "Opening browser to sign in…\nIf the browser didn't open, visit:\n" + CLAUDE_URL + '\nPaste code here if prompted > ';

const bin = fs.mkdtempSync(path.join(os.tmpdir(), 'claudable-agent-auth-'));
process.env.PATH = bin + path.delimiter + process.env.PATH;
process.env.FAKE_AGENT_DIR = bin;

function writeFakeCli(name, lines) {
  fs.writeFileSync(path.join(bin, name), ['#!/usr/bin/env node', ...lines].join('\n') + '\n', { mode: 0o755 });
}

writeFakeCli('claude', [
  "const args = process.argv.slice(2).join(' ');",
  "if (args === 'auth status --json') {",
  "  console.log(JSON.stringify({ loggedIn: true, authMethod: 'claude.ai', email: 'dev@example.com' }));",
  '  process.exit(0);',
  '}',
  "if (args !== 'auth login --claudeai') process.exit(2);",
  'process.stdout.write(' + JSON.stringify(CLAUDE_LOGIN_OUTPUT) + ');',
  "if (process.env.FAKE_CLAUDE_LOGIN === 'paste') {",
  "  require('readline').createInterface({ input: process.stdin }).once('line', (code) => {",
  "    if (code === 'good-code#state') {",
  "      console.log('Login successful.');",
  '      process.exit(0);',
  '    }',
  "    console.error(\"Couldn't log in: That code wasn't accepted.\");",
  '    process.exit(1);',
  '  });',
  '} else {',
  '  setTimeout(() => {',
  "    if (process.env.FAKE_CLAUDE_LOGIN === 'fail') {",
  "      console.error('Login failed: fake failure');",
  '      process.exit(1);',
  '    }',
  "    console.log('Login successful.');",
  '    process.exit(0);',
  '  }, 300);',
  '}',
]);

writeFakeCli('codex', [
  "const fs = require('fs');",
  "const path = require('path');",
  "const args = process.argv.slice(2).join(' ');",
  "if (args === 'login status') {",
  "  console.log('Logged in using ChatGPT');",
  '  process.exit(0);',
  '}',
  "if (args !== 'login') process.exit(2);",
  'process.stderr.write(' + JSON.stringify(CODEX_LOGIN_OUTPUT) + ');',
  "fs.writeFileSync(path.join(process.env.FAKE_AGENT_DIR, 'codex.pid'), String(process.pid));",
  'setInterval(() => {}, 1000);',
]);

writeFakeCli('agy', [
  "const fs = require('fs');",
  "const path = require('path');",
  "const readline = require('readline');",
  "const args = process.argv.slice(2).join(' ');",
  "if (args === 'models') {",
  "  console.error('Error: Please sign in to view available models. Launch the CLI without arguments to sign in.');",
  '  process.exit(1);',
  '}',
  "if (args !== 'acp') process.exit(2);",
  "console.log('agy acp ready');",
  "const reply = (message) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...message }) + '\\n');",
  "readline.createInterface({ input: process.stdin }).on('line', (line) => {",
  '  const message = JSON.parse(line);',
  "  if (message.method === 'initialize') {",
  "    reply({ id: message.id, result: { protocolVersion: 1, authMethods: [{ id: 'oauth-personal', name: 'Log in with Google' }] } });",
  '  }',
  "  if (message.method === 'authenticate') {",
  "    fs.writeFileSync(path.join(process.env.FAKE_AGENT_DIR, 'agy-method'), message.params.methodId);",
  "    const failed = process.env.FAKE_AGY_LOGIN === 'fail';",
  "    setTimeout(() => reply(failed ? { id: message.id, error: { code: -32800, message: 'Sign-in was cancelled.' } } : { id: message.id, result: {} }), 200);",
  '  }',
  '});',
]);

writeFakeCli('opencode', [
  "const fs = require('fs');",
  "const http = require('http');",
  "const path = require('path');",
  "if (process.argv.slice(2).join(' ') !== 'serve --hostname 127.0.0.1 --port 0') process.exit(2);",
  'const dir = process.env.FAKE_AGENT_DIR;',
  "const expected = 'Basic ' + Buffer.from('opencode:' + process.env.OPENCODE_SERVER_PASSWORD).toString('base64');",
  'const providers = [',
  "  { id: 'zz-local', name: 'A Local' }, { id: 'minimax', name: 'MiniMax' }, { id: 'openai', name: 'OpenAI' },",
  "  { id: 'opencode', name: 'OpenCode Zen' }, { id: 'github-copilot', name: 'GitHub Copilot' }, { id: 'xai', name: 'xAI' },",
  "  { id: 'zai-coding-plan', name: 'Z.AI Coding Plan' }, { id: 'alibaba', name: 'Alibaba' }, { id: 'fake-code', name: 'Fake Code' },",
  '];',
  'const methods = {',
  "  openai: [{ type: 'oauth', label: 'ChatGPT Pro/Plus (browser)' }, { type: 'api', label: 'Manually enter API Key' }],",
  "  'github-copilot': [{ type: 'oauth', label: 'Login with GitHub Copilot' }],",
  "  xai: [{ type: 'oauth', label: 'SuperGrok Subscription' }],",
  "  'fake-code': [{ type: 'oauth', label: 'Paste a code' }],",
  '};',
  'const authorizations = {',
  "  'github-copilot': { url: 'https://github.com/login/device', method: 'auto', instructions: 'Enter code: TEST-1234' },",
  "  xai: { url: 'https://accounts.x.ai/oauth2/device?user_code=WAIT-5678', method: 'auto', instructions: 'Open https://accounts.x.ai/oauth2/device on any device and enter code: WAIT-5678' },",
  "  'fake-code': { url: 'https://example.com/authorize', method: 'code', instructions: 'Paste the code from the page' },",
  '};',
  "const connected = new Set(['opencode']);",
  'const saved = new Set();',
  'const server = http.createServer((req, res) => {',
  "  let body = '';",
  "  req.on('data', (chunk) => { body += chunk; });",
  "  req.on('end', () => {",
  '    if (req.headers.authorization !== expected) return res.writeHead(401).end();',
  '    const data = body ? JSON.parse(body) : undefined;',
  "    fs.appendFileSync(path.join(dir, 'opencode.log'), JSON.stringify({ method: req.method, url: req.url, body: data }) + '\\n');",
  "    const send = (value) => res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(value));",
  '    const [, providerId, action] = /^\\/provider\\/([^/]+)\\/oauth\\/(authorize|callback)$/.exec(req.url) || [];',
  "    if (req.url === '/provider') return send({ all: providers, connected: [...connected], default: {} });",
  "    if (req.url === '/provider/auth') return send(methods);",
  "    if (req.method === 'PUT' && req.url.startsWith('/auth/')) {",
  "      saved.add(req.url.slice('/auth/'.length));",
  '      return send(true);',
  '    }',
  "    if (req.url === '/instance/dispose') {",
  '      saved.forEach((id) => connected.add(id));',
  '      return send(true);',
  '    }',
  "    if (action === 'authorize') return send(authorizations[providerId]);",
  "    if (action === 'callback' && providerId === 'github-copilot') {",
  '      saved.add(providerId);',
  '      return setTimeout(() => send(true), 300);',
  '    }',
  "    if (action === 'callback' && providerId === 'fake-code') return send(data.code === 'abc');",
  '    // The xai sign-in never finishes, like one nobody completes',
  "    if (action === 'callback') return;",
  '    res.writeHead(404).end();',
  '  });',
  '});',
  "server.listen(0, '127.0.0.1', () => {",
  "  fs.writeFileSync(path.join(dir, 'opencode.pid'), String(process.pid));",
  "  console.log('opencode server listening on http://127.0.0.1:' + server.address().port);",
  '});',
]);

const plain = (value) => JSON.parse(JSON.stringify(value));
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const readFake = (name) => fs.readFileSync(path.join(bin, name), 'utf8');
function isRunning(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}
async function waitFor(check, label) {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const value = check();
    if (value) return value;
    await sleep(50);
  }
  throw new Error('Timed out waiting for ' + label);
}

async function main() {
  const auth = load('lib/services/cli/agent-auth');
  const opencode = load('lib/services/cli/opencode-server');

  assert.equal(auth.findSignInUrl(CODEX_LOGIN_OUTPUT), CODEX_URL);
  assert.equal(auth.findSignInUrl(CLAUDE_LOGIN_OUTPUT), CLAUDE_URL);
  assert.equal(auth.findSignInUrl('Starting local login server on http://localhost:1455.\n'), undefined);
  // A URL cut off at the end of a chunk is not taken until the rest arrives
  assert.equal(auth.findSignInUrl('visit:\nhttps://claude.ai/oauth/auth'), undefined);
  assert.equal(auth.findUserCode('Enter code: A77E-6152'), 'A77E-6152');
  assert.equal(auth.findUserCode('Open https://accounts.x.ai/oauth2/device on any device and enter code: YJE2-67ZY'), 'YJE2-67ZY');
  assert.equal(auth.findUserCode('Complete authorization in your browser. This window will close automatically.'), undefined);
  assert.deepEqual(plain(auth.parseClaudeAuthStatus('{"loggedIn":false,"authMethod":"none","apiProvider":"firstParty"}')), { signedIn: false });
  assert.deepEqual(plain(auth.parseClaudeAuthStatus('{"loggedIn":true,"authMethod":"api_key","apiKeySource":"ANTHROPIC_API_KEY"}')), { signedIn: true, detail: 'API key' });
  assert.deepEqual(plain(auth.parseCodexAuthStatus(1, 'Not logged in')), { signedIn: false });
  assert.deepEqual(plain(auth.parseCodexAuthStatus(0, 'Logged in using an API key - sk-proj-***ABCD')), { signedIn: true, detail: 'API key' });
  assert.equal(opencode.parseOpenCodeListeningUrl('opencode server listening on http://127.0.0.1:4096\n'), 'http://127.0.0.1:4096');
  console.log('PASS sign-in pages, device codes and status output');

  assert.deepEqual(plain(await auth.getAgentAuthStatuses()), {
    claude: { signedIn: true, detail: 'dev@example.com' },
    codex: { signedIn: true, detail: 'ChatGPT' },
    gemini: { signedIn: false },
    opencode: { signedIn: true, detail: 'OpenCode Zen' },
  });
  console.log('PASS sign-in status of all four agents');

  assert.equal((await auth.startAgentSignIn('codex')).state, 'waiting');
  await waitFor(() => auth.getAgentSignIn('codex').url, 'the Codex sign-in page');
  assert.equal(auth.getAgentSignIn('codex').url, CODEX_URL);
  const codexPid = Number(await waitFor(() => fs.existsSync(path.join(bin, 'codex.pid')) && readFake('codex.pid'), 'codex login to start'));
  assert.equal(auth.cancelAgentSignIn('codex').state, 'cancelled');
  await waitFor(() => !isRunning(codexPid), 'Cancel to stop codex login');
  console.log('PASS Codex sign-in shows its sign-in page and Cancel stops codex login');

  assert.equal((await auth.startAgentSignIn('claude')).needsCode, true);
  await waitFor(() => auth.getAgentSignIn('claude').state !== 'waiting', 'Claude sign-in to finish');
  assert.deepEqual(plain(auth.getAgentSignIn('claude')), { agent: 'claude', state: 'succeeded', needsCode: true, url: CLAUDE_URL });
  process.env.FAKE_CLAUDE_LOGIN = 'fail';
  await auth.startAgentSignIn('claude');
  await waitFor(() => auth.getAgentSignIn('claude').state !== 'waiting', 'Claude sign-in to fail');
  assert.equal(auth.getAgentSignIn('claude').state, 'failed');
  assert.equal(auth.getAgentSignIn('claude').error, 'Login failed: fake failure');
  console.log('PASS Claude sign-in reports success and the CLI error');

  process.env.FAKE_CLAUDE_LOGIN = 'paste';
  await auth.startAgentSignIn('claude');
  await auth.submitAgentSignInCode('claude', ' wrong-code ');
  await waitFor(() => auth.getAgentSignIn('claude').state !== 'waiting', 'a wrong Claude code to fail');
  assert.equal(auth.getAgentSignIn('claude').error, "Couldn't log in: That code wasn't accepted.");
  await auth.startAgentSignIn('claude');
  await auth.submitAgentSignInCode('claude', 'good-code#state');
  await waitFor(() => auth.getAgentSignIn('claude').state !== 'waiting', 'a pasted Claude code to sign in');
  assert.equal(auth.getAgentSignIn('claude').state, 'succeeded');
  console.log('PASS Claude sign-in takes the code its sign-in page shows');

  await auth.startAgentSignIn('gemini');
  await waitFor(() => auth.getAgentSignIn('gemini').state !== 'waiting', 'Gemini sign-in to finish');
  assert.equal(auth.getAgentSignIn('gemini').state, 'succeeded');
  assert.equal(readFake('agy-method'), 'oauth-personal');
  process.env.FAKE_AGY_LOGIN = 'fail';
  await auth.startAgentSignIn('gemini');
  await waitFor(() => auth.getAgentSignIn('gemini').state !== 'waiting', 'Gemini sign-in to fail');
  assert.deepEqual(plain(auth.getAgentSignIn('gemini')), { agent: 'gemini', state: 'failed', error: 'Sign-in was cancelled.' });
  console.log('PASS Gemini sign-in through the Antigravity CLI ACP server');

  const providers = await opencode.listOpenCodeProviders();
  assert.deepEqual(providers.map((provider) => provider.id), ['opencode', 'openai', 'github-copilot', 'zai-coding-plan', 'alibaba', 'minimax', 'zz-local', 'fake-code', 'xai']);
  assert.deepEqual(plain(providers.find((provider) => provider.id === 'zai-coding-plan')), {
    id: 'zai-coding-plan', name: 'Z.AI Coding Plan', connected: false, featured: true, methods: [{ type: 'api', label: 'API key' }],
  });
  await opencode.saveOpenCodeApiKey('zai-coding-plan', 'test-key');
  const lastRequests = readFake('opencode.log').trim().split('\n').map((line) => JSON.parse(line)).slice(-2);
  assert.deepEqual(lastRequests, [
    { method: 'PUT', url: '/auth/zai-coding-plan', body: { type: 'api', key: 'test-key' } },
    { method: 'POST', url: '/instance/dispose' },
  ]);
  assert.equal((await opencode.listOpenCodeProviders()).find((provider) => provider.id === 'zai-coding-plan').connected, true);
  console.log('PASS OpenCode providers are ordered like its connect dialog and an API key connects one');

  const deviceSignIn = await auth.startAgentSignIn('opencode', { provider: 'github-copilot', method: 0 });
  assert.deepEqual(plain(deviceSignIn), {
    agent: 'opencode', state: 'waiting', provider: 'github-copilot', url: 'https://github.com/login/device',
    userCode: 'TEST-1234', instructions: 'Enter code: TEST-1234', needsCode: false,
  });
  await waitFor(() => auth.getAgentSignIn('opencode').state !== 'waiting', 'GitHub Copilot to connect');
  assert.equal(auth.getAgentSignIn('opencode').state, 'succeeded');
  assert.equal((await opencode.listOpenCodeProviders()).find((provider) => provider.id === 'github-copilot').connected, true);

  assert.equal((await auth.startAgentSignIn('opencode', { provider: 'fake-code', method: 0 })).needsCode, true);
  assert.equal((await auth.submitAgentSignInCode('opencode', ' abc ')).state, 'succeeded');

  await auth.startAgentSignIn('opencode', { provider: 'xai', method: 0 });
  const serverPid = Number(readFake('opencode.pid'));
  assert.equal(auth.cancelAgentSignIn('opencode').state, 'cancelled');
  await waitFor(() => !isRunning(serverPid), 'Cancel to stop the OpenCode server');
  console.log('PASS OpenCode provider sign-in with a device code, a pasted code, and Cancel');
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => {
    load('lib/services/cli/opencode-server').stopOpenCodeServer();
    fs.rmSync(bin, { recursive: true, force: true });
  });

