// @vitest-environment node
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ configDir: '', confirm: vi.fn(), importPage: vi.fn() }));
vi.mock('electron', () => ({ app: {}, dialog: {} }));
vi.mock('../ipc/paths.js', () => ({ resolveAppPaths: () => ({ app_config_dir: mocks.configDir }) }));
vi.mock('../import/managedInboxEvents.js', () => ({ notifyManagedInboxUpdated: vi.fn() }));
vi.mock('./clipperPageImport.js', () => ({ importClippedPage: mocks.importPage }));
vi.mock('./clipperConnectionDialog.js', async (load) => ({
  ...await load<typeof import('./clipperConnectionDialog.js')>(), confirmClipperConnection: mocks.confirm
}));

import {
  CLIPPER_PORTS, loadBrowserClipperState, removeBrowserClipperConnection, setBrowserClipperEnabled, startClipperIfEnabled, stopClipper
} from './clipperRuntime.js';

const OFFICIAL = 'chrome-extension://jejhdoffbnpiifbcpjifbnhmogbjegdp';
const OTHER = 'chrome-extension://ponmlkjihgfedcbaponmlkjihgfedcba';
const shippedPorts = [...CLIPPER_PORTS];

async function freePort() {
  const server = http.createServer();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  await new Promise((resolve) => server.close(resolve));
  return port;
}

async function post(name: string, body: object = {}, headers: Record<string, string> = {}, port = CLIPPER_PORTS[0]) {
  const response = await fetch(`http://127.0.0.1:${port}/clipper/v1/${name}`, {
    body: JSON.stringify(body), headers: { Origin: OFFICIAL, ...headers }, method: 'POST'
  });
  return { body: await response.json() as Record<string, string>, status: response.status };
}

async function connect() {
  mocks.confirm.mockResolvedValueOnce(true);
  const { body } = await post('connections');
  return (await post('connections', { request_id: body.request_id })).body.key!;
}

const PAGE = { html: '<p>Text</p>', url: 'https://example.com/a' };

beforeEach(async () => {
  mocks.configDir = mkdtempSync(path.join(os.tmpdir(), 'foliole-clipper-settings-'));
  mocks.confirm.mockReset();
  mocks.importPage.mockReset().mockResolvedValue({ node_id: 'node-1', status: 'saved' });
  CLIPPER_PORTS.splice(0, CLIPPER_PORTS.length, await freePort(), await freePort());
});

afterEach(() => {
  stopClipper();
  rmSync(mocks.configDir, { force: true, recursive: true });
});

it('listens only after the setting is turned on, and stops when it is turned off', async () => {
  await startClipperIfEnabled(async () => null);
  await expect(post('status')).rejects.toThrow();

  expect(await setBrowserClipperEnabled(true)).toMatchObject({ enabled: true, listening: true });
  expect((await post('status')).body.app).toBe('foliole');

  expect(await setBrowserClipperEnabled(false)).toMatchObject({ enabled: false, listening: false });
  await expect(post('status')).rejects.toThrow();
});

it('takes the next port when another Foliole holds the first, and says so when none is free', async () => {
  const others = await Promise.all(CLIPPER_PORTS.map(async (port) => {
    const server = http.createServer();
    await new Promise<void>((resolve) => server.listen(port, '127.0.0.1', resolve));
    return server;
  }));
  expect(await setBrowserClipperEnabled(true)).toMatchObject({ enabled: true, listening: false });
  await new Promise((resolve) => others[1]!.close(resolve));
  expect(await setBrowserClipperEnabled(true)).toMatchObject({ listening: true });
  expect((await post('status', {}, {}, CLIPPER_PORTS[1])).status).toBe(200);
  await new Promise((resolve) => others[0]!.close(resolve));
});

it('asks once and hands the key over whenever the extension comes back for it', async () => {
  await setBrowserClipperEnabled(true);
  let allow: (value: boolean) => void = () => undefined;
  mocks.confirm.mockReturnValue(new Promise<boolean>((resolve) => { allow = resolve; }));

  const first = await post('connections');
  const again = await post('connections', { request_id: first.body.request_id });
  const other = await post('connections', {}, { Origin: OTHER });
  expect([first.body.status, again.body, other.body.status]).toEqual(['pending', first.body, 'busy']);
  expect(mocks.confirm).toHaveBeenCalledOnce();

  allow(true);
  await vi.waitFor(() => expect(loadBrowserClipperState().connections).toHaveLength(1));
  const { key } = (await post('connections', { request_id: first.body.request_id })).body;
  expect((await post('pages', PAGE, { Authorization: `Bearer ${key}` })).body.status).toBe('saved');
  // Another extension cannot use the key, or fetch it with the request number.
  expect((await post('pages', PAGE, { Authorization: `Bearer ${key}`, Origin: OTHER })).status).toBe(401);
  mocks.confirm.mockResolvedValue(false);
  expect((await post('connections', { request_id: first.body.request_id }, { Origin: OTHER })).body.key).toBeUndefined();
  expect(readFileSync(path.join(mocks.configDir, 'browser-extension.json'), 'utf8')).not.toContain(key);
});

it('does not ask about a refused extension again until the setting is turned off and on', async () => {
  await setBrowserClipperEnabled(true);
  mocks.confirm.mockResolvedValue(false);
  await post('connections');
  await vi.waitFor(async () => expect((await post('connections')).body.status).toBe('denied'));
  expect(mocks.confirm).toHaveBeenCalledOnce();

  await setBrowserClipperEnabled(false);
  await setBrowserClipperEnabled(true);
  expect((await post('connections')).body.status).toBe('pending');
});

it('keeps a connection across restarts until the user removes it', async () => {
  await setBrowserClipperEnabled(true);
  const key = await connect();
  const { instance } = (await post('status')).body;
  stopClipper();
  await startClipperIfEnabled(async () => null);
  expect((await post('status')).body.instance).toBe(instance);
  expect((await post('pages', PAGE, { Authorization: `Bearer ${key}` })).status).toBe(200);

  const [connection] = loadBrowserClipperState().connections;
  expect(connection).toMatchObject({ browser: 'Chrome', official: true });
  expect(removeBrowserClipperConnection(connection!.id).connections).toEqual([]);
  expect((await post('pages', PAGE, { Authorization: `Bearer ${key}` })).status).toBe(401);
});

it('turns web pages away without asking the user', async () => {
  await setBrowserClipperEnabled(true);
  const answers = await Promise.all(['status', 'connections', 'pages'].map((name) => post(name, PAGE, { Origin: 'https://evil.example' })));
  expect(answers.map(({ status }) => status)).toEqual([403, 403, 403]);
  expect(mocks.confirm).not.toHaveBeenCalled();
});

it('has the extension look at the ports Foliole takes', () => {
  const extension = readFileSync(path.resolve('extension/foliole.js'), 'utf8');
  expect(JSON.parse(/const PORTS = (\[[^\]]*\])/.exec(extension)![1]!)).toEqual(shippedPorts);
});
