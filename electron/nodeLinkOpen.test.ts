import { EventEmitter } from 'node:events';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ app: null as unknown as EventEmitter, ipcMain: null as unknown as EventEmitter }));

vi.mock('electron', async () => {
  const { EventEmitter: Emitter } = await import('node:events');
  mocks.app = new Emitter();
  mocks.ipcMain = new Emitter();
  return { app: mocks.app, ipcMain: mocks.ipcMain };
});

import { installNodeLinkOpenLifecycle, openNodeInWorkspace } from './nodeLinkOpen.js';

const originalArgv = process.argv;

class FakeContents extends EventEmitter {
  destroyed = false;
  send = vi.fn();
  isDestroyed() { return this.destroyed; }
}

const listen = (sender: FakeContents, listening = true) =>
  mocks.ipcMain.emit('foliole:node-link-listening', { sender }, listening);
const openUrl = (url: string) => {
  const event = { preventDefault: vi.fn() };
  mocks.app.emit('open-url', event, url);
  return event;
};
const openedIds = (contents: FakeContents) => contents.send.mock.calls.map(([, payload]) => payload.nodeId);

beforeEach(() => {
  mocks.app.removeAllListeners();
  mocks.ipcMain.removeAllListeners();
});
afterEach(() => { process.argv = originalArgv; });

it('keeps only the last link clicked before the workspace is ready', () => {
  const openMainWindow = vi.fn().mockResolvedValue(null);
  const lifecycle = installNodeLinkOpenLifecycle(openMainWindow);
  expect(openUrl('foliole://node/first').preventDefault).toHaveBeenCalled();
  openUrl('foliole://node/second');
  expect(openMainWindow).not.toHaveBeenCalled();

  lifecycle.markStarted();
  const contents = new FakeContents();
  listen(contents);

  expect(openMainWindow).toHaveBeenCalledTimes(1);
  expect(openedIds(contents)).toEqual(['second']);
  listen(contents);
  expect(openedIds(contents)).toEqual(['second']);
});

it('opens content for a request that did not arrive as a link', () => {
  const openMainWindow = vi.fn().mockResolvedValue(null);
  installNodeLinkOpenLifecycle(openMainWindow).markStarted();
  const contents = new FakeContents();
  openNodeInWorkspace('clipped');
  listen(contents);
  expect([openMainWindow.mock.calls.length, openedIds(contents)]).toEqual([1, ['clipped']]);
});

it('takes a link from the launch arguments and from a second instance', () => {
  process.argv = ['Foliole.exe', 'foliole://node/launch'];
  const lifecycle = installNodeLinkOpenLifecycle(vi.fn().mockResolvedValue(null));
  const contents = new FakeContents();
  listen(contents);

  expect(lifecycle.receiveArgv(['Foliole.exe', '--flag', 'foliole://node/again'])).toBe(true);
  expect(lifecycle.receiveArgv(['Foliole.exe', '/tmp/read.md'])).toBe(false);
  expect(openedIds(contents)).toEqual(['launch', 'again']);
});

it('waits for the new window when the app runs without one, and creates only one', async () => {
  let finishOpening = () => {};
  const openMainWindow = vi.fn(() => new Promise<null>((resolve) => { finishOpening = () => resolve(null); }));
  const lifecycle = installNodeLinkOpenLifecycle(openMainWindow);
  lifecycle.markStarted();
  const closed = new FakeContents();
  listen(closed);
  closed.destroyed = true;

  openUrl('foliole://node/first');
  openUrl('foliole://node/second');
  expect(openMainWindow).toHaveBeenCalledTimes(1);
  expect(closed.send).not.toHaveBeenCalled();

  const reopened = new FakeContents();
  listen(reopened);
  finishOpening();
  expect(openedIds(reopened)).toEqual(['second']);
});

it('holds a link while the workspace reloads', () => {
  installNodeLinkOpenLifecycle(vi.fn().mockResolvedValue(null)).markStarted();
  const contents = new FakeContents();
  listen(contents);
  contents.emit('did-start-navigation', { isMainFrame: true, isSameDocument: true });
  openUrl('foliole://node/same-page');
  contents.emit('did-start-navigation', { isMainFrame: true, isSameDocument: false });
  openUrl('foliole://node/reloading');
  expect(openedIds(contents)).toEqual(['same-page']);

  listen(contents);
  expect(openedIds(contents)).toEqual(['same-page', 'reloading']);
});

it('passes a broken link on as nothing found', () => {
  installNodeLinkOpenLifecycle(vi.fn().mockResolvedValue(null)).markStarted();
  const contents = new FakeContents();
  listen(contents);
  openUrl('foliole://elsewhere/x');
  expect(openedIds(contents)).toEqual(['']);
});

it('only brings the window up for a link that names no content', () => {
  const openMainWindow = vi.fn().mockResolvedValue(null);
  installNodeLinkOpenLifecycle(openMainWindow).markStarted();
  const contents = new FakeContents();
  listen(contents);
  openUrl('foliole://open');
  expect(openMainWindow).toHaveBeenCalledOnce();
  expect(contents.send).not.toHaveBeenCalled();
});
