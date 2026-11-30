// Run with: node scripts/check-preview-stop.cjs
// Stops a fake preview whose last process holds a port, the way npm runs scripts/run-dev.js and run-dev.js runs next dev
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { load } = require('./load-ts.cjs');

const { stopProcessTree } = load('lib/services/preview');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'claudable-preview-stop-'));
// Like run-dev.js, each script starts the next one and does not pass signals on
fs.writeFileSync(path.join(dir, 'npm.js'), "require('child_process').spawn(process.execPath, [__dirname + '/run-dev.js'], { stdio: 'inherit' });\n");
fs.writeFileSync(path.join(dir, 'run-dev.js'), "require('child_process').spawn(process.execPath, [__dirname + '/next-dev.js'], { stdio: 'inherit' });\n");
fs.writeFileSync(path.join(dir, 'next-dev.js'), "require('net').createServer().listen(0, () => console.log('listening ' + process.pid));\n");

function isRunning(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

async function main() {
  const preview = spawn(process.execPath, [path.join(dir, 'npm.js')], { stdio: ['ignore', 'pipe', 'pipe'] });
  const serverPid = await new Promise((resolve, reject) => {
    preview.stdout.on('data', (chunk) => {
      const match = /listening (\d+)/.exec(chunk.toString());
      if (match) resolve(Number(match[1]));
    });
    setTimeout(() => reject(new Error('The fake dev server did not start')), 5000);
  });

  try {
    stopProcessTree(preview);
    const deadline = Date.now() + 3000;
    while (isRunning(serverPid) && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    assert.equal(isRunning(serverPid), false, 'the dev server under npm and run-dev.js is still running');
    console.log('PASS stopping a preview also stops the dev server under it');
  } finally {
    if (isRunning(serverPid)) process.kill(serverPid, 'SIGTERM');
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error('FAIL', error.message);
  process.exit(1);
});
