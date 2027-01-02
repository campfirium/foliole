// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const PAGE = { html: '<p>Text</p>', title: 'Post', url: 'https://example.com/post' };
const TAB = { id: 7 };
let canWrite;
let clickMenu;
let notices;
let requested;
let sent;
let receive;

const event = (use = () => undefined) => ({ addListener: use });
const reply = (status, answer) => ({ json: async () => answer, status });

beforeEach(async () => {
  [canWrite, notices, requested, sent] = [false, [], [], []];
  vi.resetModules();
  vi.stubGlobal('OffscreenCanvas', class { getContext() { return new Proxy({}, { get: () => () => undefined, set: () => true }); } });
  vi.stubGlobal('Path2D', class {});
  vi.stubGlobal('chrome', {
    action: { onClicked: event(), setIcon: async () => undefined, setTitle: async () => undefined },
    contextMenus: { onClicked: event((listener) => { clickMenu = listener; }) },
    i18n: { getMessage: (key) => key },
    permissions: {
      // The user refuses the clipboard, while Foliole was allowed with the installation.
      contains: async () => true,
      request: async (wanted) => { requested.push(wanted); return !wanted.permissions; }
    },
    runtime: { getManifest: () => ({ action: {} }), onInstalled: event(), onMessage: event((listener) => { receive = listener; }) },
    scripting: {
      executeScript: async ({ args, files, func }) => {
        if (files) return [{ result: PAGE }];
        if (func.name === 'writeClipboard') return [{ result: canWrite }];
        notices.push(args[0]);
        return [{}];
      }
    },
    storage: { local: { get: async () => ({ 'foliole:one': { key: 'key' } }), set: async () => undefined } }
  });
  vi.stubGlobal('fetch', async (url, { body }) => {
    if (url.endsWith('/status')) return reply(200, { app: 'foliole', instance: 'one' });
    sent.push([url.split('/v1/')[1], JSON.parse(body)]);
    return reply(200, { status: 'copied', text: '# Post' });
  });
  await import('../../extension/background.js');
});
afterEach(() => vi.unstubAllGlobals());

it('copies with one more click when the user keeps the clipboard from the extension', async () => {
  clickMenu({ menuItemId: 'copy' }, TAB);
  await vi.waitFor(() => expect(notices.at(-1).text).toBe('copy_ready'));

  expect(requested).toEqual([{ origins: ['http://127.0.0.1/*'], permissions: ['clipboardWrite'] }]);
  expect(sent).toEqual([['copies', { html: PAGE.html, url: PAGE.url }]]);

  canWrite = true;
  receive(notices.at(-1).actions[0].message, { tab: TAB });
  await vi.waitFor(() => expect(notices.at(-1).text).toBe('copy_copied'));
});

it('does not ask for the clipboard to fix a page', async () => {
  clickMenu({ menuItemId: 'repair' }, TAB);
  await vi.waitFor(() => expect(sent).toHaveLength(1));

  expect(requested).toEqual([{ origins: ['http://127.0.0.1/*'] }]);
  expect(sent[0][0]).toBe('repairs');
});
