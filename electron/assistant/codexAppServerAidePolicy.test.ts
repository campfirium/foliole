// @vitest-environment node

import { expect, it } from 'vitest';

import {
  createAideThreadRequest,
  createAideThreadStartParams,
  createAideTurnStartParams
} from './codexAppServerAidePolicy.js';

it('uses the app-server sandbox policy wire values', () => {
  expect(createAideThreadStartParams('/runtime', 'Aide rules', ['materials.read'])).toMatchObject({
    cwd: '/runtime',
    developerInstructions: 'Aide rules',
    dynamicTools: [expect.objectContaining({ name: 'foliole' })],
    sandbox: 'read-only'
  });
  expect(createAideTurnStartParams('/widgets', 'thread-1', 'Hello')).toMatchObject({
    sandboxPolicy: { networkAccess: 'restricted', type: 'externalSandbox' }
  });
  expect(createAideTurnStartParams('/widgets', 'thread-1', 'Describe this', ['/widgets/image.png']).input)
    .toEqual([
      { text: 'Describe this', type: 'text' },
      { path: '/widgets/image.png', type: 'localImage' }
    ]);
  expect(createAideTurnStartParams('/widgets', 'thread-1', 'Configured', [], {
    effort: 'high', model: 'gpt-test', serviceTier: 'fast'
  })).toMatchObject({ effort: 'high', model: 'gpt-test', serviceTier: 'fast' });
});

it('starts a thread with the skill actions even when no material actions are available', () => {
  expect(createAideThreadRequest(1, '/runtime', 'Aide rules', undefined, [], new Set(), true)).toMatchObject({
    method: 'thread/start',
    params: { dynamicTools: [{ name: 'foliole', tools: [expect.objectContaining({ name: 'search_help' }), expect.objectContaining({ name: 'read_skill' }), expect.objectContaining({ name: 'save_skill' }), expect.objectContaining({ name: 'manage_skill' })] }] }
  });
});

it('applies managed developer instructions when resuming a thread', () => {
  expect(createAideThreadRequest(7, '/runtime', 'Current Aide rules', 'thread-1')).toEqual({
    id: 7,
    method: 'thread/resume',
    params: {
      cwd: '/runtime',
      developerInstructions: 'Current Aide rules',
      threadId: 'thread-1'
    }
  });
});
