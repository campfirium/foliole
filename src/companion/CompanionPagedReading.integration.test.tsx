import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { chooseMode, mountPagedArticle, openReadingMode, pointer, tap } from './companionPagedReading.test-support';
import { CompanionPageTapSetting } from './CompanionPageTapSetting';
import { loadCompanionPageTapLayout, loadCompanionReadingMode } from './companionReadingMode';

vi.mock('@/features/editor/components/MarkdownEditor', () => ({ MarkdownEditor: () => <div>
  <p>Reading body</p><a href="#topic">Link</a><mark className="cm-md-highlight">Highlight</mark>
</div> }));

beforeEach(() => window.localStorage.clear());
afterEach(() => { window.localStorage.clear(); vi.restoreAllMocks(); vi.useRealTimers(); });

it('defaults to paged scrolling and keeps an explicit continuous choice made through Appearance', () => {
  const view = mountPagedArticle();
  expect(loadCompanionReadingMode()).toBe('paged');
  expect(view.surface.style.overflowY).toBe('hidden');
  view.surface.scrollTop = 180;
  chooseMode('Continuous scroll');
  expect(view.surface.style.overflowY).not.toBe('hidden');
  expect(view.surface.scrollTop).toBe(180);
  expect(loadCompanionReadingMode()).toBe('continuous');
  view.unmount();
  const remounted = mountPagedArticle();
  expect(remounted.surface.style.overflowY).not.toBe('hidden');
  openReadingMode();
  expect(screen.getByRole('button', { name: 'Continuous scroll' })).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByRole('button', { name: 'Paged scroll' })).toHaveTextContent('Paged scroll');
  expect(screen.queryByText(/Tap the left edge for the previous page/)).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Paged scroll' }));
  expect(remounted.surface.style.overflowY).toBe('hidden');
  expect(loadCompanionReadingMode()).toBe('paged');
});

it('turns once per side touch or mouse click and lets center taps toggle both toolbars without moving', () => {
  const { surface, body, exit } = mountPagedArticle();
  chooseMode('Paged scroll');
  tap(body, 185);
  expect(screen.queryByRole('button', { name: 'More reading actions' })).not.toBeInTheDocument();
  tap(body, 355);
  const page = surface.scrollTop;
  // Without measurable lines a page is exactly the visible body: no repeated line.
  expect(page).toBe(676);
  expect(screen.queryByRole('button', { name: 'More reading actions' })).not.toBeInTheDocument();
  tap(body, 185);
  expect(screen.getByRole('button', { name: 'Exit' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'More reading actions' })).toBeInTheDocument();
  expect(surface.scrollTop).toBe(page);
  fireEvent.pointerDown(body, { pointerType: 'mouse' });
  fireEvent.click(body, { detail: 1, clientX: 355, clientY: 300 });
  expect(surface.scrollTop).toBe(page * 2);
  tap(body, 20, 100);
  expect(surface.scrollTop).toBe(page);
  tap(body, 20, 100);
  tap(body, 20, 100);
  expect(surface.scrollTop).toBe(0);
  for (let i = 0; i < 12; i++) tap(body, 355);
  expect(surface.scrollTop).toBe(4000 - 812);
  expect(exit).not.toHaveBeenCalled();
});

it('defaults to upper and lower zones, where either edge turns forward below the top third', () => {
  expect(loadCompanionPageTapLayout()).toBe('top-bottom');
  const { surface, body } = mountPagedArticle();
  chooseMode('Paged scroll');
  tap(body, 20, 600);
  const page = surface.scrollTop;
  expect(page).toBeGreaterThan(0);
  tap(body, 355, 271);
  expect(surface.scrollTop).toBe(page * 2);
  tap(body, 355, 270);
  expect(surface.scrollTop).toBe(page);
  tap(body, 20, 100);
  expect(surface.scrollTop).toBe(0);
});

it('goes back on the left edge at any height once left and right zones are chosen in settings', () => {
  const settings = render(<CompanionPageTapSetting />);
  expect(screen.getByRole('button', { name: 'Upper / Lower' })).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(screen.getByRole('button', { name: 'Left / Right' }));
  expect(loadCompanionPageTapLayout()).toBe('sides');
  settings.unmount();
  const { surface, body } = mountPagedArticle();
  chooseMode('Paged scroll');
  tap(body, 355, 100);
  expect(surface.scrollTop).toBeGreaterThan(0);
  tap(body, 20, 600);
  expect(surface.scrollTop).toBe(0);
});

it('uses the current viewport after resize and never skips short documents', () => {
  const { surface, body } = mountPagedArticle();
  chooseMode('Paged scroll');
  Object.defineProperty(surface, 'clientHeight', { value: 600 });
  tap(body, 355);
  expect(surface.scrollTop).toBe(464);
  Object.defineProperty(surface, 'scrollHeight', { value: 580 });
  tap(body, 355);
  expect(surface.scrollTop).toBe(0);
});

it('pages vertically once per swipe and wheel burst, ignoring diagonal, cancelled and multi-touch gestures', () => {
  const { surface, body } = mountPagedArticle();
  chooseMode('Paged scroll');
  pointer(body, 'pointerdown', 185, 500);
  pointer(body, 'pointermove', 185, 350);
  pointer(body, 'pointerup', 185, 300);
  fireEvent.click(body, { detail: 1, clientX: 185 });
  const page = surface.scrollTop;
  expect(page).toBeGreaterThan(0);
  pointer(body, 'pointerdown', 185, 300);
  pointer(body, 'pointermove', 185, 450);
  pointer(body, 'pointerup', 185, 500);
  expect(surface.scrollTop).toBe(0);
  pointer(body, 'pointerdown', 185, 500);
  pointer(body, 'pointerup', 300, 420);
  pointer(body, 'pointerdown', 185, 500);
  pointer(body, 'pointercancel', 185, 350);
  pointer(body, 'pointerup', 185, 300);
  pointer(body, 'pointerdown', 185, 500);
  pointer(body, 'pointerdown', 200, 480, 2);
  pointer(body, 'pointerup', 185, 300);
  expect(surface.scrollTop).toBe(0);
  vi.useFakeTimers();
  fireEvent.wheel(body, { deltaY: 120 });
  fireEvent.wheel(body, { deltaY: 80 });
  expect(surface.scrollTop).toBe(page);
  act(() => { vi.advanceTimersByTime(200); });
  fireEvent.wheel(body, { deltaY: -120 });
  expect(surface.scrollTop).toBe(0);
});

it('leaves links, highlights and long presses alone', () => {
  const { surface, body } = mountPagedArticle();
  chooseMode('Paged scroll');
  for (const label of ['Link', 'Highlight']) tap(screen.getByText(label), 355);
  expect(surface.scrollTop).toBe(0);
  const now = vi.spyOn(Date, 'now').mockReturnValue(1000);
  pointer(body, 'pointerdown', 355);
  now.mockReturnValue(1600);
  pointer(body, 'pointerup', 355);
  fireEvent.click(body, { detail: 1, clientX: 355 });
  expect(surface.scrollTop).toBe(0);
});

it('keeps normal editor scrolling while editing and restores pagination after finishing', async () => {
  const { surface, body } = mountPagedArticle();
  chooseMode('Paged scroll');
  fireEvent.click(screen.getByRole('button', { name: 'Edit content' }));
  expect(surface.style.overflowY).not.toBe('hidden');
  tap(body, 355);
  fireEvent.wheel(body, { deltaY: 120 });
  expect(surface.scrollTop).toBe(0);
  fireEvent.click(screen.getByRole('button', { name: 'Done' }));
  await act(async () => undefined);
  expect(surface.style.overflowY).toBe('hidden');
});

it('retains the last confirmed mode on a real storage quota failure and allows retry', () => {
  const { surface } = mountPagedArticle();
  openReadingMode();
  const storage = window.localStorage;
  let used = 0;
  for (let i = 0; i < storage.length; i++) { const key = storage.key(i)!; used += key.length + storage.getItem(key)!.length; }
  storage.setItem('quota', 'x'.repeat(5_000_000 - used - 'quota'.length));
  fireEvent.click(screen.getByRole('button', { name: 'Continuous scroll' }));
  expect(screen.getByRole('alert')).toHaveTextContent('Could not save reading settings');
  expect(loadCompanionReadingMode()).toBe('paged');
  expect(surface.style.overflowY).toBe('hidden');
  storage.removeItem('quota');
  fireEvent.click(screen.getByRole('button', { name: 'Continuous scroll' }));
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect(surface.style.overflowY).not.toBe('hidden');
});
