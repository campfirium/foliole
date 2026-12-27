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
vi.mock('./clipperConnectionDialog.js', () => ({ confirmClipperConnection: mocks.confirm }));

import { CLIPPER_PORTS, startClipper, stopClipper } from './clipperRuntime.js';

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
  vi.unstubAllEnvs();
  stopClipper();
  rmSync(mocks.configDir, { force: true, recursive: true });
});

const start = () => startClipper(async () => null);

it('takes the next port when another Foliole holds the first', async () => {
  const other = http.createServer();
  await new Promise<void>((resolve) => other.listen(CLIPPER_PORTS[0], '127.0.0.1', resolve));
  await start();
  expect((await post('status', {}, {}, CLIPPER_PORTS[1])).body.app).toBe('foliole');
  await new Promise((resolve) => other.close(resolve));
});

it('leaves the ports alone in an automated test window', async () => {
  vi.stubEnv('FOLIOLE_ELECTRON_NATIVE_HIDDEN', '1');
  await start();
  await expect(post('status')).rejects.toThrow();
});

it('asks once and hands the key over whenever the extension comes back for it', async () => {
  await start();
  let allow: (value: boolean) => void = () => undefined;
  mocks.confirm.mockReturnValue(new Promise<boolean>((resolve) => { allow = resolve; }));

  const first = await post('connections');
  const again = await post('connections', { request_id: first.body.request_id });
  const other = await post('connections', {}, { Origin: OTHER });
  expect([first.body.status, again.body, other.body.status]).toEqual(['pending', first.body, 'busy']);
  expect(mocks.confirm).toHaveBeenCalledOnce();

  allow(true);
  const { key, status } = (await post('connections', { request_id: first.body.request_id })).body;
  expect(status).toBe('approved');
  expect((await post('pages', PAGE, { Authorization: `Bearer ${key}` })).body.status).toBe('saved');
  // Another extension cannot use the key, or fetch it with the request number.
  expect((await post('pages', PAGE, { Authorization: `Bearer ${key}`, Origin: OTHER })).status).toBe(401);
  mocks.confirm.mockResolvedValue(false);
  expect((await post('connections', { request_id: first.body.request_id }, { Origin: OTHER })).body.key).toBeUndefined();
  expect(readFileSync(path.join(mocks.configDir, 'browser-extension.json'), 'utf8')).not.toContain(key);
});

it('saves nothing after a refusal, and asks again on the next request', async () => {
  await start();
  mocks.confirm.mockResolvedValue(false);
  const { request_id: refused } = (await post('connections')).body;
  expect((await post('connections', { request_id: refused })).body).toEqual({ status: 'denied' });
  expect(mocks.confirm).toHaveBeenCalledOnce();
  expect((await post('pages', PAGE)).status).toBe(401);

  expect((await post('connections')).body.status).toBe('pending');
  expect(mocks.confirm).toHaveBeenCalledTimes(2);
});

it('does not ask again after a restart', async () => {
  await start();
  const key = await connect();
  const { instance } = (await post('status')).body;
  stopClipper();
  await start();
  expect((await post('status')).body.instance).toBe(instance);
  expect((await post('pages', PAGE, { Authorization: `Bearer ${key}` })).status).toBe(200);
});

it('answers the extension in Firefox, which has an address of another kind', async () => {
  await start();
  const { body, status } = await post('status', {}, { Origin: 'moz-extension://0c5a1f52-7d0b-4a53-9c1e-2f7f5a1b3c4d' });
  expect([body.app, status]).toEqual(['foliole', 200]);
});

it('turns web pages away without asking the user', async () => {
  await start();
  const answers = await Promise.all(['status', 'connections', 'pages'].map((name) => post(name, PAGE, { Origin: 'https://evil.example' })));
  expect(answers.map(({ status }) => status)).toEqual([403, 403, 403]);
  expect(mocks.confirm).not.toHaveBeenCalled();
});

it('updates an article only when the extension says so', async () => {
  await start();
  const key = await connect();
  await post('pages', PAGE, { Authorization: `Bearer ${key}` });
  await post('pages', { ...PAGE, update: true }, { Authorization: `Bearer ${key}` });
  expect(mocks.importPage.mock.calls.map(([page]) => (page as { update: boolean }).update)).toEqual([false, true]);
});

it('has the extension look at the ports Foliole takes', () => {
  const extension = readFileSync(path.resolve('extension/foliole.js'), 'utf8');
  expect(JSON.parse(/const PORTS = (\[[^\]]*\])/.exec(extension)![1]!)).toEqual(shippedPorts);
});
