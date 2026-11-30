// Run with: node scripts/check-effort.cjs
// Checks the reasoning effort levels each model offers and how each agent receives the chosen level
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');

// The agent services open the app database when they load
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'claudable-effort-'));
process.env.DATABASE_URL = 'file:' + path.join(scratch, 'check.db');
const { load } = require('./load-ts.cjs');

// Levels each CLI listed on 2026-11-30: the Claude Agent SDK's supportedModels(), codex debug models,
// agy models, and the variants in opencode models <provider> --verbose
const CLAUDE_LEVELS = ['low', 'medium', 'high', 'xhigh', 'max'];
const EXPECTED_LEVELS = {
  claude: {
    'claude-fable-5-2': CLAUDE_LEVELS,
    'claude-opus-5-5': CLAUDE_LEVELS,
    'claude-sonnet-5-5': CLAUDE_LEVELS,
    'claude-haiku-5-5': CLAUDE_LEVELS,
  },
  codex: {
    'codex-default': [],
    'gpt-6.2-astra': ['low', 'medium', 'high', 'xhigh', 'max', 'ultra'],
    'gpt-6.2-sol': ['low', 'medium', 'high', 'xhigh', 'max', 'ultra'],
    'gpt-6.1-terra': ['low', 'medium', 'high', 'xhigh', 'max', 'ultra'],
    'gpt-6-luna': ['low', 'medium', 'high', 'xhigh', 'max'],
  },
  gemini: {
    'gemini-default': [],
    'gemini-4-neon': ['low', 'medium', 'high', 'xhigh'],
    'gemini-4-carbon': ['low', 'medium', 'high'],
    'gemini-4-hydrogen': ['low', 'medium', 'high', 'xhigh'],
  },
  opencode: {
    'opencode-default': [],
    'zai-coding-plan/glm-5.4': ['low', 'high', 'max'],
    'alibaba/qwen4-max': ['none', 'low', 'high', 'xhigh'],
    'minimax/MiniMax-M3.1-Flash': ['low', 'medium', 'high', 'xhigh', 'max'],
  },
};

const hasFlag = (args, flag, value) => args.some((arg, index) => arg === flag && args[index + 1] === value);

async function main() {
  const cli = load('lib/constants/cliModels');
  for (const [name, models] of Object.entries(EXPECTED_LEVELS)) {
    // Every model in the picker declares its levels, none for the account default
    assert.deepEqual(cli.getModelDefinitionsForCli(name).map(model => model.id), Object.keys(models), name);
    for (const [model, levels] of Object.entries(models)) {
      assert.deepEqual([...cli.getReasoningEffortsForModel(name, model)], levels, name + ' ' + model);
    }
  }
  // Ids that earlier catalogs stored get the levels of the model they now resolve to
  assert.deepEqual([...cli.getReasoningEffortsForModel('claude', 'claude-opus-4-7')], CLAUDE_LEVELS);
  assert.deepEqual([...cli.getReasoningEffortsForModel('codex', 'gpt-5')], []);
  console.log('PASS levels for every model');

  const { buildCodexArgs } = load('lib/services/cli/codex');
  const { geminiCli } = load('lib/services/cli/gemini');
  const { opencodeCli } = load('lib/services/cli/opencode');

  const codexArgs = buildCodexArgs('/repo', 'Add a footer', 'gpt-6.2-sol', 'xhigh');
  assert(hasFlag(codexArgs, '-c', 'model_reasoning_effort=xhigh'), codexArgs.join(' '));
  assert(hasFlag(codexArgs, '--model', 'gpt-6.2-sol'));
  assert.equal(codexArgs.at(-1), 'Add a footer');
  assert(!buildCodexArgs('/repo', 'Add a footer', 'gpt-6.2-sol').some(arg => arg.startsWith('model_reasoning_effort')));

  const geminiArgs = geminiCli.buildArgs({ prompt: 'Add a footer', model: 'gemini-4-carbon', reasoningEffort: 'high' });
  assert(hasFlag(geminiArgs, '--model', 'gemini-4-carbon'), geminiArgs.join(' '));
  assert(hasFlag(geminiArgs, '--effort', 'high'), geminiArgs.join(' '));
  assert(!geminiCli.buildArgs({ prompt: 'Add a footer', model: 'gemini-4-carbon' }).includes('--effort'));

  const opencodeArgs = opencodeCli.buildArgs({ prompt: '-Add a footer', model: 'alibaba/qwen4-max', reasoningEffort: 'none' });
  assert(hasFlag(opencodeArgs, '--variant', 'none'), opencodeArgs.join(' '));
  // The prompt stays after "--" so a leading dash is not read as a flag
  assert.deepEqual(opencodeArgs.slice(-2), ['--', '-Add a footer']);
  assert(!opencodeCli.buildArgs({ prompt: 'Add a footer', model: 'alibaba/qwen4-max' }).includes('--variant'));
  console.log('PASS Codex, agy and OpenCode arguments');

  // Every Claude level the picker offers reaches the Messages request through the pinned Agent SDK
  const requests = [];
  const server = http.createServer((req, res) => {
    let data = '';
    req.on('data', chunk => { data += chunk; });
    req.on('end', () => {
      if (!req.url.startsWith('/v1/messages')) { res.writeHead(404).end(); return; }
      const body = JSON.parse(data);
      requests.push(body);
      const message = { id: 'msg_effort_test', type: 'message', role: 'assistant', model: body.model, content: [{ type: 'text', text: 'OK' }], stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } };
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
  try {
    const { query } = await import('@anthropic-ai/claude-agent-sdk');
    const prompt = 'Reply OK without calling tools.';
    for (const [model, levels] of Object.entries(EXPECTED_LEVELS.claude)) {
      for (const effort of levels) {
        const start = requests.length;
        const response = query({ prompt, options: {
          cwd: scratch, model, effort, thinking: { type: 'adaptive' }, settingSources: [], tools: [], maxTurns: 1,
          persistSession: false, permissionMode: 'default',
          env: {
            PATH: process.env.PATH, HOME: scratch, CLAUDE_CONFIG_DIR: scratch,
            ANTHROPIC_BASE_URL: 'http://127.0.0.1:' + server.address().port, ANTHROPIC_API_KEY: 'local-test-key',
            DISABLE_AUTOUPDATER: '1', DISABLE_TELEMETRY: '1', DISABLE_ERROR_REPORTING: '1',
          },
        } });
        for await (const message of response) {
          if (message.type === 'result') assert.equal(message.is_error, false, JSON.stringify(message));
        }
        // The SDK also sends a session title request at its own effort, so only the turn that carries the prompt counts
        const turns = requests.slice(start).filter(body => body.messages?.[0]?.content?.[0]?.text === prompt);
        assert(turns.length > 0, 'No request with the prompt for ' + model + ' ' + effort);
        for (const body of turns) assert.equal(body.output_config?.effort, effort, model + ' ' + effort);
      }
      console.log('PASS real SDK wire ' + model + ' ' + levels.join(','));
    }
  } finally {
    await new Promise(resolve => server.close(resolve));
    await load('lib/db/client').prisma.$disconnect();
    fs.rmSync(scratch, { recursive: true, force: true });
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
