/* global process */

import { execFile } from 'node:child_process';
import { mkdtemp, rm, symlink } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const execFileAsync = promisify(execFile);
const agentDir = path.resolve('scripts', 'agent-control');
const agentScript = path.join(agentDir, 'foliole-agent.mjs');

let tempRoot;

beforeEach(async () => {
  tempRoot = await mkdtemp(path.join(os.tmpdir(), 'foliole-agent-entry-'));
});

afterEach(async () => {
  await rm(tempRoot, { force: true, recursive: true });
});

async function runCli(script, args) {
  try {
    const { stderr, stdout } = await execFileAsync(process.execPath, [script, ...args], { env: { ...process.env } });
    return { code: 0, stderr, stdout };
  } catch (error) {
    return { code: error.code, stderr: error.stderr, stdout: error.stdout };
  }
}

describe('foliole agent cli entry', () => {
  it('runs commands when started through a linked directory like a package manager current link', async () => {
    const linkedDir = path.join(tempRoot, 'current');
    await symlink(agentDir, linkedDir, 'junction');

    for (const args of [['--version'], ['--help']]) {
      const direct = await runCli(agentScript, args);
      const linked = await runCli(path.join(linkedDir, 'foliole-agent.mjs'), args);

      expect(direct.stdout.trim()).not.toBe('');
      expect(linked).toEqual(direct);
    }
  });

  it('runs commands when started through a linked script file', async () => {
    const linkedScript = path.join(tempRoot, 'foliole-agent.mjs');
    await symlink(agentScript, linkedScript, 'file');

    const direct = await runCli(agentScript, ['--version']);
    const linked = await runCli(linkedScript, ['--version']);

    expect(JSON.parse(direct.stdout)).toMatchObject({ name: 'foliole' });
    expect(linked).toEqual(direct);
  });
});
