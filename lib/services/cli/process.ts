/**
 * Runs the agent CLIs for sign-in, sign-in status checks and the OpenCode server
 */

import { execFile, spawn, type ChildProcessWithoutNullStreams } from 'child_process';

const IS_WINDOWS = process.platform === 'win32';

export interface CommandResult {
  // null when the command could not start or ran past its timeout
  exitCode: number | null;
  stdout: string;
  stderr: string;
}

export function runCommand(command: string, args: string[], timeoutMs: number): Promise<CommandResult> {
  return new Promise((resolve) => {
    // Windows finds npm-installed CLIs, which are .cmd shims, only through the shell
    execFile(command, args, { timeout: timeoutMs, shell: IS_WINDOWS, windowsHide: true }, (error, stdout, stderr) => {
      if (!error) {
        resolve({ exitCode: 0, stdout, stderr });
        return;
      }
      const exitCode = typeof error.code === 'number' ? error.code : null;
      resolve({ exitCode, stdout, stderr: stderr || error.message });
    });
  });
}

export function spawnCommand(
  command: string,
  args: string[],
  env: NodeJS.ProcessEnv = process.env,
): ChildProcessWithoutNullStreams {
  return spawn(command, args, { env, shell: IS_WINDOWS, windowsHide: true });
}

export function stopCommand(child: ChildProcessWithoutNullStreams): void {
  if (child.exitCode !== null || child.signalCode !== null) {
    return;
  }
  if (IS_WINDOWS && child.pid !== undefined) {
    // The child is the shell, so stop the CLI it started along with it
    spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
    return;
  }
  child.kill('SIGTERM');
}

// Last non-empty line of CLI output without color codes, used as the error to show
export function lastLine(output: string): string | undefined {
  return output
    .replace(/\u001b\[[0-9;]*m/g, '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .pop();
}

