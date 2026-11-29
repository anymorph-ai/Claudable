// Run with: node scripts/check-models.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const root = path.resolve(__dirname, '..');
const cache = new Map();
function load(relative) {
  const filename = path.join(root, relative + '.ts');
  if (cache.has(filename)) return cache.get(filename);
  const exports = {};
  cache.set(filename, exports);
  const source = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  vm.runInThisContext('(function(require, exports) {' + source + '\n})', { filename })(
    name => name.startsWith('@/') ? load(name.slice(2))
      : name.startsWith('.') ? load(path.join(path.dirname(relative), name)) : require(name), exports,
  );
  return exports;
}

// First Claude Code 2.1.x patch release that supports each model (Claude Code model configuration docs).
const MIN_CLAUDE_CODE_PATCH = {
  'claude-fable-5-2': 321,
  'claude-opus-5-5': 280,
  'claude-sonnet-5-5': 284,
  'claude-haiku-5-5': 293,
};

async function main() {
  const cli = load('lib/constants/cliModels');
  const cliOptions = load('lib/utils/cliOptions');
  const catalog = name => cli.getModelDefinitionsForCli(name).map(model => model.id);
  assert.deepEqual([...cliOptions.ACTIVE_CLI_IDS], ['claude', 'codex', 'gemini', 'opencode']);
  assert.deepEqual(catalog('claude'), Object.keys(MIN_CLAUDE_CODE_PATCH));
  assert.deepEqual(catalog('codex'), ['codex-default', 'gpt-6.2-astra', 'gpt-6.2-sol', 'gpt-6.1-terra', 'gpt-6-luna']);
  assert.deepEqual(catalog('gemini'), ['gemini-default', 'gemini-4-neon', 'gemini-4-carbon', 'gemini-4-hydrogen']);
  assert.deepEqual(catalog('opencode'), ['opencode-default', 'zai-coding-plan/glm-5.4', 'alibaba/qwen4-max', 'minimax/MiniMax-M3.1-Flash']);

  const defaults = { claude: 'claude-sonnet-5-5', codex: 'codex-default', gemini: 'gemini-default', opencode: 'opencode-default' };
  for (const [name, model] of Object.entries(defaults)) {
    assert.equal(cli.getDefaultModelForCli(name), model);
    assert(catalog(name).includes(model), name + ' default is not in its catalog');
  }

  // Projects keep the model ids that earlier catalogs stored.
  const storedSelections = [
    ['claude', 'claude-opus-4-7', 'claude-opus-5-5'],
    ['claude', 'claude-opus-4-6', 'claude-opus-5-5'],
    ['claude', 'claude-sonnet-4-6', 'claude-sonnet-5-5'],
    ['claude', 'claude-haiku-4-5-20251001', 'claude-haiku-5-5'],
    ['claude', 'claude-fable-5-1', 'claude-fable-5-2'],
    ['claude', 'opus', 'claude-opus-5-5'],
    ['claude', 'unknown-model', 'claude-sonnet-5-5'],
    ['codex', 'gpt-5', 'codex-default'],
    ['codex', 'gpt-4o-mini', 'codex-default'],
    ['codex', 'GPT-6.2-Sol', 'gpt-6.2-sol'],
    ['gemini', 'gemini-2.5-pro', 'gemini-default'],
    ['gemini', 'Gemini-4-Neon', 'gemini-4-neon'],
    ['opencode', 'minimax/minimax-m3.1-flash', 'minimax/MiniMax-M3.1-Flash'],
    ['opencode', 'deepseek/deepseek-v4-pro', 'opencode-default'],
  ];
  for (const [name, stored, expected] of storedSelections) {
    assert.equal(cli.normalizeModelId(name, stored), expected, name + ' ' + stored);
  }

  // Projects and settings saved with a removed agent run on Claude Code with its default model.
  for (const removed of ['cursor', 'qwen', 'glm', 'minimax']) {
    assert.equal(cliOptions.sanitizeActiveCli(removed), 'claude', removed);
    assert.equal(cliOptions.normalizeModelForCli(removed, 'auto'), 'claude-sonnet-5-5', removed);
  }
  console.log('PASS catalogs, defaults, stored selections, and removed agents');

  // Exercise the pinned Agent SDK/CLI against a local Anthropic-compatible endpoint.
  const requests = [];
  const server = http.createServer((req, res) => {
    let data = '';
    req.on('data', chunk => { data += chunk; });
    req.on('end', () => {
      if (!req.url.startsWith('/v1/messages')) { res.writeHead(404).end(); return; }
      const body = JSON.parse(data);
      requests.push({ userAgent: req.headers['user-agent'] || '', body });
      const message = { id: 'msg_models_test', type: 'message', role: 'assistant', model: body.model, content: [{ type: 'text', text: 'OK' }], stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } };
      if (!body.stream) { res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(message)); return; }
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      for (const event of [
        { type: 'message_start', message: { ...message, content: [], stop_reason: null } },
        { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
        { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'OK' } },
        { type: 'content_block_stop', index: 0 },
        { type: 'message_delta', delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 1 } },
        { type: 'message_stop' },
      ]) res.write('event: ' + event.type + '\ndata: ' + JSON.stringify(event) + '\n\n');
      res.end();
    });
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const fixture = fs.mkdtempSync(path.join(os.tmpdir(), 'claudable-models-'));
  try {
    const { query } = await import('@anthropic-ai/claude-agent-sdk');
    for (const model of catalog('claude')) {
      const abortController = new AbortController();
      const timer = setTimeout(() => abortController.abort(), 30000);
      const start = requests.length;
      try {
        const response = query({ prompt: 'Reply OK without calling tools.', options: {
          cwd: fixture, model, settingSources: [], tools: [], maxTurns: 1,
          abortController, persistSession: false, permissionMode: 'default',
          env: {
            PATH: process.env.PATH, HOME: fixture, CLAUDE_CONFIG_DIR: fixture,
            ANTHROPIC_BASE_URL: 'http://127.0.0.1:' + server.address().port, ANTHROPIC_API_KEY: 'local-test-key',
            DISABLE_AUTOUPDATER: '1', DISABLE_TELEMETRY: '1', DISABLE_ERROR_REPORTING: '1',
          },
        } });
        for await (const message of response) {
          if (message.type === 'result') assert.equal(message.is_error, false, JSON.stringify(message));
        }
      } finally { clearTimeout(timer); }
      const sent = requests.slice(start).filter(request => request.body.stream);
      assert(sent.length > 0, 'No streaming request for ' + model);
      for (const { userAgent, body } of sent) {
        assert.equal(body.model, model);
        assert.notEqual(body.thinking?.type, 'enabled', model + ' must use adaptive thinking');
        const minimumPatch = MIN_CLAUDE_CODE_PATCH[model];
        if (minimumPatch) {
          const version = /claude-cli\/2\.1\.(\d+)/.exec(userAgent);
          assert(version && Number(version[1]) >= minimumPatch, model + ' needs Claude Code 2.1.' + minimumPatch + ' or later, got ' + userAgent);
        }
      }
      console.log('PASS real SDK wire ' + JSON.stringify({ model, userAgent: sent[0].userAgent, thinking: sent[sent.length - 1].body.thinking }));
    }
  } finally {
    await new Promise(resolve => server.close(resolve));
    fs.rmSync(fixture, { recursive: true, force: true });
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
