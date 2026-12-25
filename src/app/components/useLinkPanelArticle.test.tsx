import { act, fireEvent, render, screen } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import type { LinkPanelWebviewTag } from './linkPanelWebview';

const mocks = vi.hoisted(() => ({ read: vi.fn() }));
vi.mock('../../shared/platform/external/linkPanelArticle', () => ({ readLinkPanelArticle: mocks.read }));

const { useLinkPanelArticle } = await import('./useLinkPanelArticle');

function Scene() {
  const ref = useRef<LinkPanelWebviewTag | null>(null);
  const article = useLinkPanelArticle(ref);
  return (
    <>
      <div data-testid="web" ref={(node) => { ref.current = node && Object.assign(node, { getWebContentsId: () => 7 }) as unknown as LinkPanelWebviewTag; }} />
      <output>{`${article.view}:${article.content ?? ''}`}</output>
      <button onClick={article.toggle}>toggle</button>
    </>
  );
}

const shown = () => screen.getByRole('status').textContent;
const found = (content: string) => ({ content, kind: 'article' });

async function emit(name: string, detail: Record<string, unknown> = {}) {
  await act(async () => { fireEvent(screen.getByTestId('web'), Object.assign(new Event(name), detail)); });
}

beforeEach(() => {
  vi.useFakeTimers();
  mocks.read.mockReset().mockResolvedValue({ kind: 'none' });
  render(<Scene />);
});
afterEach(() => vi.useRealTimers());

it('shows the article as soon as the page holds one, then only a clearly fuller one', async () => {
  await emit('did-navigate', { url: 'https://a.example/post' });
  expect(shown()).toBe('waiting:');
  mocks.read.mockResolvedValue(found('1234567890'));
  await emit('dom-ready');
  expect(shown()).toBe('article:1234567890');
  mocks.read.mockResolvedValue(found('12345678901'));
  await emit('did-stop-loading');
  expect(shown()).toBe('article:1234567890');
});

it('shows the page once it loaded without an article', async () => {
  await emit('did-navigate', { url: 'https://a.example/app' });
  await emit('dom-ready');
  expect(shown()).toBe('waiting:');
  await emit('did-stop-loading');
  expect(shown()).toBe('page:');
});

it('shows a video or front page without waiting for it to finish loading', async () => {
  mocks.read.mockResolvedValue({ kind: 'page' });
  await emit('did-navigate', { url: 'https://a.example/' });
  await emit('dom-ready');
  expect(shown()).toBe('page:');
});

it('shows a slow page as it is and does not swap it away when the article arrives', async () => {
  await emit('did-navigate', { url: 'https://a.example/slow' });
  act(() => { vi.advanceTimersByTime(4_000); });
  expect(shown()).toBe('page:');
  mocks.read.mockResolvedValue(found('late'));
  await emit('did-stop-loading');
  expect(shown()).toBe('page:late');
});

it('shows the page when it fails to load, but not for a blocked frame inside it', async () => {
  await emit('did-fail-load', { errorCode: -105, isMainFrame: false });
  expect(shown()).toBe('waiting:');
  await emit('did-fail-load', { errorCode: -105, isMainFrame: true });
  expect(shown()).toBe('page:');
});

it('keeps the web page for the next links once the reader chose it', async () => {
  mocks.read.mockResolvedValue(found('one'));
  await emit('did-navigate', { url: 'https://a.example/one' });
  await emit('dom-ready');
  fireEvent.click(screen.getByRole('button'));
  expect(shown()).toBe('page:one');
  mocks.read.mockResolvedValue(found('two'));
  await emit('did-navigate', { url: 'https://a.example/two' });
  await emit('dom-ready');
  expect(shown()).toBe('page:two');
  fireEvent.click(screen.getByRole('button'));
  expect(shown()).toBe('article:two');
});

it('drops the article of a page that was left while it was being read', async () => {
  let answer: (value: unknown) => void = () => undefined;
  mocks.read.mockReturnValueOnce(new Promise((resolve) => { answer = resolve; }));
  await emit('did-navigate', { url: 'https://a.example/one' });
  await emit('dom-ready');
  await emit('did-navigate', { url: 'https://a.example/two' });
  await act(async () => answer(found('one')));
  expect(shown()).toBe('waiting:');
});

it('reads again when the site swaps its content in place, but not for a place on the same page', async () => {
  mocks.read.mockResolvedValue(found('one'));
  await emit('did-navigate', { url: 'https://a.example/one' });
  await emit('dom-ready');
  mocks.read.mockClear().mockResolvedValue(found('two'));
  await emit('did-navigate-in-page', { isMainFrame: true, url: 'https://a.example/one#part' });
  await act(async () => { await vi.advanceTimersByTimeAsync(1_000); });
  expect(mocks.read).not.toHaveBeenCalled();
  await emit('did-navigate-in-page', { isMainFrame: true, url: 'https://a.example/two' });
  await act(async () => { await vi.advanceTimersByTimeAsync(1_000); });
  expect(shown()).toBe('article:two');
});
