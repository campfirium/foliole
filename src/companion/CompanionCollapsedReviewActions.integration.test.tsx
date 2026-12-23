import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

import { ImmersiveReadableArticle } from './CompanionReadableArticleSurface';
import { saveCompanionReadingDisplay } from './companionReadingDisplay';

vi.mock('@/features/editor/components/MarkdownEditor', () => ({ MarkdownEditor: () => <p>Reading body</p> }));

afterEach(() => { localStorage.clear(); vi.restoreAllMocks(); });

function mount(collapsibleFooter = true) {
  const view = render(<ImmersiveReadableArticle flow collapsibleFooter={collapsibleFooter} onExit={() => undefined} snapshot={null}
    readableArticle={{ content: 'Reading body', hideTitleHeading: false, nodeId: 'long-topic',
      persistedNodeViewState: null, pdfAttachmentId: null, textAnchorDecorations: [], title: 'Long topic' }} />);
  const surface = view.container.querySelector('section')!;
  const article = view.container.querySelector<HTMLElement>('[data-companion-article-document]')!;
  // The surface grows by the 64px band while the actions are collapsed.
  Object.defineProperty(surface, 'clientHeight', { configurable: true,
    get: () => surface.dataset.reviewActionsCollapsed ? 864 : 800 });
  Object.defineProperty(article, 'scrollHeight', { configurable: true, value: 8000 });
  vi.spyOn(surface, 'getBoundingClientRect').mockReturnValue({ top: 0 } as DOMRect);
  vi.spyOn(article, 'getBoundingClientRect').mockImplementation(() => ({ top: -surface.scrollTop }) as DOMRect);
  const scrollTo = (scrollTop: number) => { surface.scrollTop = scrollTop; fireEvent.scroll(surface); };
  const collapsed = () => surface.dataset.reviewActionsCollapsed === 'true';
  return { ...view, surface, scrollTo, collapsed };
}

it('collapses the actions from the third screen and restores them near the start', async () => {
  const { scrollTo, collapsed } = mount();
  scrollTo(800);
  expect(collapsed()).toBe(false);
  scrollTo(1500);
  expect(collapsed()).toBe(true);
  scrollTo(1500);
  expect(collapsed()).toBe(true);
  scrollTo(800);
  expect(collapsed()).toBe(false);
  await act(async () => undefined);
});

it('brings the actions back with the reading toolbar and hides them with it', async () => {
  const { scrollTo, collapsed } = mount();
  scrollTo(2000);
  fireEvent.click(screen.getByText('Reading body'), { detail: 0 });
  expect(collapsed()).toBe(false);
  fireEvent.click(screen.getByText('Reading body'), { detail: 0 });
  expect(collapsed()).toBe(true);
  await act(async () => undefined);
});

it('keeps the actions once the end of the article has been reached', async () => {
  const { surface, scrollTo, collapsed } = mount();
  fireEvent.wheel(surface);
  scrollTo(7200);
  expect(collapsed()).toBe(false);
  scrollTo(3000);
  expect(collapsed()).toBe(false);
  await act(async () => undefined);
});

it('keeps the actions steady at the end when the page was turned from outside the surface', async () => {
  const { scrollTo, collapsed } = mount();
  scrollTo(3000);
  expect(collapsed()).toBe(true);
  fireEvent.pointerDown(document.body);
  // Within reach of the end only while the collapsed bar leaves the surface taller.
  scrollTo(7000);
  expect(collapsed()).toBe(true);
  scrollTo(7060);
  expect(collapsed()).toBe(false);
  scrollTo(7030);
  expect(collapsed()).toBe(false);
  await act(async () => undefined);
});

it('does not keep the actions for an end that was only seen while the article was still laying out', async () => {
  const { surface, scrollTo, collapsed } = mount();
  const article = surface.querySelector<HTMLElement>('[data-companion-article-document]')!;
  Object.defineProperty(article, 'scrollHeight', { configurable: true, value: 2200 });
  scrollTo(1600);
  expect(collapsed()).toBe(false);
  Object.defineProperty(article, 'scrollHeight', { configurable: true, value: 8000 });
  scrollTo(1590);
  expect(collapsed()).toBe(true);
  await act(async () => undefined);
});

it('never collapses when always shown or for cards that are not reading cards', async () => {
  const plain = mount(false);
  plain.scrollTo(3000);
  expect(plain.collapsed()).toBe(false);
  plain.unmount();
  const view = mount();
  view.scrollTo(3000);
  act(() => { saveCompanionReadingDisplay({ alwaysShowReviewActions: true }); });
  expect(view.collapsed()).toBe(false);
  await act(async () => undefined);
});
