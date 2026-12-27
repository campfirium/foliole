// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { sendPage } from '../../extension/foliole.js';

const reply = (status, answer) => ({ json: async () => answer, status });
let stored;

beforeEach(() => {
  stored = {};
  vi.stubGlobal('chrome', {
    storage: {
      local: {
        get: async (name) => (name === null ? stored : { [name]: stored[name] }),
        set: async (values) => Object.assign(stored, values)
      }
    }
  });
});
afterEach(() => vi.unstubAllGlobals());

it('says that Foliole is too old, not missing, when it does not know the request', async () => {
  stored['foliole:one'] = { key: 'key' };
  vi.stubGlobal('fetch', async (url) => (
    url.endsWith('/status') ? reply(200, { app: 'foliole', instance: 'one' }) : reply(404, { error: 'not_found' })
  ));

  expect(await sendPage('opens', { node_id: 'node-1' }, () => undefined)).toEqual({ status: 'outdated' });
});

it('tells a Foliole that is closed from one this browser never reached', async () => {
  vi.stubGlobal('fetch', async () => { throw new TypeError('Failed to fetch'); });

  expect(await sendPage('pages', {}, () => undefined)).toEqual({ status: 'not_found' });
  stored['foliole:one'] = { key: 'key' };
  expect(await sendPage('pages', {}, () => undefined)).toEqual({ status: 'closed' });
});
