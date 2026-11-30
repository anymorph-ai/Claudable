// Run with: node scripts/check-agent-runs.cjs
// Runs one Claude turn against a local Anthropic-compatible endpoint and four Codex turns through a fake codex
// command on a scratch database, then checks the answer rows and the request status each run leaves
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'claudable-agent-runs-'));
const projectsDir = path.join(scratch, 'projects');
const bin = path.join(scratch, 'bin');
fs.mkdirSync(bin);
Object.assign(process.env, {
  DATABASE_URL: 'file:' + path.join(scratch, 'check.db'),
  PROJECTS_DIR: projectsDir,
  PATH: bin + path.delimiter + process.env.PATH,
  CLAUDE_CONFIG_DIR: path.join(scratch, 'claude'),
  ANTHROPIC_API_KEY: 'local-test-key',
});
execFileSync(path.join(root, 'node_modules/.bin/prisma'), ['db', 'push', '--skip-generate'], { cwd: root, stdio: 'ignore' });
const { load } = require('./load-ts.cjs');

// Like codex exec --json, prints its events and exits right away. The commands before the answer leave lines
// to handle after the process has exited, as in a run that did some work. A prompt about a flaky network gets
// the error line codex prints before it retries a dropped stream, and a prompt about a missing model fails the
// turn and exits with 1. A prompt about a long task keeps running until it is stopped.
fs.writeFileSync(path.join(bin, 'codex'), [
  '#!/usr/bin/env node',
  "const emit = (event) => process.stdout.write(JSON.stringify(event) + '\\n');",
  'const prompt = process.argv[process.argv.length - 1];',
  "emit({ type: 'thread.started', thread_id: 'check-thread' });",
  "emit({ type: 'turn.started' });",
  "if (prompt.includes('long task')) {",
  "  emit({ type: 'item.started', item: { id: 'cmd_0', type: 'command_execution', command: 'npm run build', status: 'in_progress' } });",
  '  setInterval(() => {}, 1000);',
  "} else if (prompt.includes('missing model')) {",
  "  emit({ type: 'error', message: 'The model does not exist' });",
  "  emit({ type: 'turn.failed', error: { message: 'The model does not exist' } });",
  '  process.exitCode = 1;',
  '} else {',
  "  if (prompt.includes('flaky network')) {",
  "    emit({ type: 'error', message: 'Reconnecting... 1/5 (stream disconnected before completion)' });",
  '  }',
  '  for (let i = 0; i < 20; i += 1) {',
  "    emit({ type: 'item.started', item: { id: 'cmd_' + i, type: 'command_execution', command: 'ls', status: 'in_progress' } });",
  "    emit({ type: 'item.completed', item: { id: 'cmd_' + i, type: 'command_execution', command: 'ls', aggregated_output: '', exit_code: 0, status: 'completed' } });",
  '  }',
  "  emit({ type: 'item.completed', item: { id: 'item_0', type: 'agent_message', text: 'Added the footer.' } });",
  "  emit({ type: 'turn.completed', usage: { input_tokens: 1, cached_input_tokens: 0, output_tokens: 1 } });",
  '}',
].join('\n') + '\n', { mode: 0o755 });

// Streams one text answer for every Messages request
const server = http.createServer((req, res) => {
  let data = '';
  req.on('data', chunk => { data += chunk; });
  req.on('end', () => {
    if (!req.url.startsWith('/v1/messages')) { res.writeHead(404).end(); return; }
    const body = JSON.parse(data);
    const message = { id: 'msg_' + Date.now(), type: 'message', role: 'assistant', model: body.model, content: [{ type: 'text', text: 'Added the header.' }], stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } };
    if (!body.stream) { res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(message)); return; }
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    for (const event of [
      { type: 'message_start', message: { ...message, content: [], stop_reason: null } },
      { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
      { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'Added the ' } },
      { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'header.' } },
      { type: 'content_block_stop', index: 0 },
      { type: 'message_delta', delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 1 } },
      { type: 'message_stop' },
    ]) res.write('event: ' + event.type + '\ndata: ' + JSON.stringify(event) + '\n\n');
    res.end();
  });
});

async function runTurn(prisma, cli, name, run) {
  const { upsertUserRequest } = load('lib/services/user-requests');
  const projectId = 'check-' + name;
  const repoPath = path.join(projectsDir, projectId);
  fs.mkdirSync(repoPath, { recursive: true });
  await prisma.project.create({ data: { id: projectId, name: projectId, repoPath, preferredCli: cli } });
  const requestId = 'request-' + name;
  await upsertUserRequest({ id: requestId, projectId, instruction: 'Add a section', cliPreference: cli });
  await run(projectId, repoPath, requestId);
  // Work that outlives the run, such as a process close handler and its retries, finishes within this wait
  await new Promise(resolve => setTimeout(resolve, 3000));
  const request = await prisma.userRequest.findUnique({ where: { id: requestId } });
  const answers = await prisma.message.findMany({ where: { projectId, role: 'assistant', messageType: 'chat' }, orderBy: { createdAt: 'asc' } });
  return { request, answers: answers.map(message => message.content) };
}

async function main() {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  process.env.ANTHROPIC_BASE_URL = 'http://127.0.0.1:' + server.address().port;
  const { prisma } = load('lib/db/client');
  try {
    const claude = load('lib/services/cli/claude');
    const claudeRun = await runTurn(prisma, 'claude', 'claude', (projectId, repoPath, requestId) =>
      claude.applyChanges(projectId, repoPath, 'Add a header', 'claude-sonnet-5-5', undefined, requestId));
    assert.deepEqual(claudeRun.answers, ['Added the header.']);
    assert.equal(claudeRun.request.status, 'completed', claudeRun.request.errorMessage ?? '');
    console.log('PASS a streamed Claude answer is stored once');

    const codex = load('lib/services/cli/codex');
    const runCodex = (name, instruction) => runTurn(prisma, 'codex', name, (projectId, repoPath, requestId) =>
      codex.applyChanges(projectId, repoPath, instruction, 'gpt-6.2-sol', undefined, requestId));

    const codexRun = await runCodex('codex', 'Add a footer');
    assert.deepEqual(codexRun.answers, ['Added the footer.']);
    assert.equal(codexRun.request.status, 'completed', codexRun.request.errorMessage ?? '');
    console.log('PASS a Codex run that exits right after its last event completes');

    const retriedRun = await runCodex('codex-retry', 'Add a footer over a flaky network');
    assert.deepEqual(retriedRun.answers, ['Added the footer.']);
    assert.equal(retriedRun.request.status, 'completed', retriedRun.request.errorMessage ?? '');
    console.log('PASS a Codex run that retried a dropped stream completes');

    const failedRun = await runCodex('codex-failed', 'Use a missing model');
    assert.deepEqual(failedRun.answers, []);
    assert.equal(failedRun.request.status, 'failed');
    assert.equal(failedRun.request.errorMessage, 'The model does not exist');
    console.log('PASS a failed Codex turn is recorded with its error');

    const { activeRunRegistry } = load('lib/services/cli/run-registry');
    const stoppedRun = await runTurn(prisma, 'codex', 'codex-stopped', async (projectId, repoPath, requestId) => {
      const run = codex.applyChanges(projectId, repoPath, 'Run a long task', 'gpt-6.2-sol', undefined, requestId);
      await new Promise(resolve => setTimeout(resolve, 2000));
      assert.equal(activeRunRegistry.stop(projectId).stopped, true);
      await run;
    });
    assert.equal(stoppedRun.request.status, 'completed', stoppedRun.request.errorMessage ?? '');
    console.log('PASS a stopped Codex run is recorded as completed');
  } finally {
    await new Promise(resolve => server.close(resolve));
    await prisma.$disconnect();
    fs.rmSync(scratch, { recursive: true, force: true });
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
