// @vitest-environment node
import { readFileSync } from 'node:fs';

import { expect, it } from 'vitest';

import { ignoreDeveloperEnvironmentWhenPackaged } from './packagedDeveloperEnvironment.js';

const developer = { ELECTRON_RENDERER_URL: 'http://127.0.0.1:24600', FOLIOLE_REMOTE_DEBUGGING_PORT: '9333', PATH: '/bin' };

it('ignores an outside renderer address and debugging port in a packaged app', () => {
  const env: NodeJS.ProcessEnv = { ...developer };
  ignoreDeveloperEnvironmentWhenPackaged(true, env);
  expect(env).toEqual({ PATH: '/bin' });
});

it('keeps the debugging port for isolated acceptance of an installed app', () => {
  const env: NodeJS.ProcessEnv = { ...developer, FOLIOLE_ELECTRON_TEST_STATE_ROOT: '/state' };
  ignoreDeveloperEnvironmentWhenPackaged(true, env);
  expect(env).toEqual({ FOLIOLE_ELECTRON_TEST_STATE_ROOT: '/state', FOLIOLE_REMOTE_DEBUGGING_PORT: '9333', PATH: '/bin' });
});

it('leaves development runs unchanged', () => {
  const env: NodeJS.ProcessEnv = { ...developer };
  ignoreDeveloperEnvironmentWhenPackaged(false, env);
  expect(env).toEqual(developer);
});

it('runs before the main process reads either variable', () => {
  const source = readFileSync(new URL('./main.ts', import.meta.url), 'utf8');
  const call = source.indexOf('ignoreDeveloperEnvironmentWhenPackaged(app.isPackaged)');
  expect(call).toBeGreaterThan(0);
  expect(call).toBeLessThan(source.indexOf('process.env.'));
});
