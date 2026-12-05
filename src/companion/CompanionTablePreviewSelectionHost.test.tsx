import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { MarkdownTablePreviewDialog } from '../features/editor/components/MarkdownTablePreviewDialog';
import { collectMarkdownTablePlans } from '../features/editor/model/markdownTablePlans';
import { renderWithLocalization } from '../shared/localization/testLocalization';

import { CompanionDraftProvider } from './CompanionDraftProvider';
import type { ImmersiveReadableArticleProps } from './CompanionReadableArticleSurface';
import { CompanionTablePreviewSelectionHost } from './CompanionTablePreviewSelectionHost';
import { useCompanionPendingReadableArticle } from './useCompanionPendingReadableArticle';

const platform = vi.hoisted(() => ({ value: 'web' }));
vi.mock('@capacitor/core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@capacitor/core')>();
  return { ...actual, Capacitor: { ...actual.Capacitor,
    isNativePlatform: () => platform.value !== 'web', getPlatform: () => platform.value } };
});

const content = '| A | B |\n| - | - |\n| same words | more words |';
const first = content.indexOf('same');
const CHARACTER = 10;
const saved = { from: first, to: first + 4, originalText: 'same' };

// jsdom has no layout. Each source character is ten pixels wide on a single row, so positions and points agree.
function installTableGeometry() {
  const span = (element: Element) => {
    const mapped = [...element.querySelectorAll('[data-md-src-from]')];
    const from = Number(mapped[0]?.getAttribute('data-md-src-from'));
    const last = mapped.at(-1);
    return [from, Number(last?.getAttribute('data-md-src-from')) + (last?.textContent?.length ?? 0)] as const;
  };
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    if (!this.classList.contains('cm-md-table-cell')) return new DOMRect(0, 0, 2000, 2000);
    const [from, to] = span(this);
    return new DOMRect(from * CHARACTER, 40, (to - from) * CHARACTER, 20);
  });
  const rectsOf = function (this: Range) {
    const from = Number(this.startContainer.parentElement?.getAttribute('data-md-src-from'));
    const width = this.startContainer === this.endContainer ? (this.endOffset - this.startOffset) * CHARACTER : CHARACTER;
    return [new DOMRect((from + this.startOffset) * CHARACTER, 40, width, 20)] as unknown as DOMRectList;
  };
  Object.defineProperty(Range.prototype, 'getClientRects', { configurable: true, value: rectsOf });
  Object.defineProperty(Range.prototype, 'getBoundingClientRect', {
    configurable: true, value: function (this: Range) { return rectsOf.call(this)[0]; }
  });
}

type Handlers = Pick<ImmersiveReadableArticleProps,
  'onCreateSelectionAnnotation' | 'onAdjustExistingHighlightRange' | 'onDeleteExistingHighlight'>;

function Preview({ handlers, highlighted, onOpenChange }: { handlers: Handlers; highlighted: boolean; onOpenChange: () => void }) {
  const [readableArticle] = useState(() => ({ nodeId: 'source',
    textAnchorDecorations: highlighted ? [{ ...saved, nodeId: 'highlight-1', kind: 'highlight' as const }] : [] }));
  const [table] = useState(() => collectMarkdownTablePlans({ activePosition: null, from: 0, text: content })[0]!);
  const pending = useCompanionPendingReadableArticle(readableArticle);
  const source = { id: 'source', kind: 'topic', content, parentNodeId: null };
  const highlight = { id: 'highlight-1', kind: 'topic', content: 'same', parentNodeId: 'source',
    anchorLink: { kind: 'highlight', locator: saved } };
  const articleProps = { ...handlers, readableArticle, onExit: () => {},
    snapshot: { nodesById: { source, ...(highlighted ? { 'highlight-1': highlight } : {}) }, trashedNodeIds: [] }
  } as unknown as ImmersiveReadableArticleProps;
  return <CompanionTablePreviewSelectionHost articleProps={articleProps} editing={false} pending={pending}>
    <MarkdownTablePreviewDialog fullscreen onOpenChange={onOpenChange} table={{ table }}
      source={{ content, decorations: pending.readableArticle.textAnchorDecorations, nodeId: 'source' }} />
  </CompanionTablePreviewSelectionHost>;
}

function openPreview(highlighted = false) {
  const handlers = {
    onCreateSelectionAnnotation: vi.fn().mockResolvedValue(null),
    onAdjustExistingHighlightRange: vi.fn().mockResolvedValue('highlight-1'),
    onDeleteExistingHighlight: vi.fn().mockResolvedValue('highlight-1')
  };
  const onOpenChange = vi.fn();
  renderWithLocalization(<CompanionDraftProvider>
    <Preview handlers={handlers} highlighted={highlighted} onOpenChange={onOpenChange} />
  </CompanionDraftProvider>);
  return { ...handlers, onOpenChange };
}

const cell = (index: number) => screen.getByRole('dialog').querySelectorAll('td')[index]!;
const textOf = (element: Element) => document.createTreeWalker(element, NodeFilter.SHOW_TEXT).nextNode()!;
const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 320)); });

async function select(from: Node, fromOffset: number, to: Node, toOffset: number) {
  act(() => {
    fireEvent.pointerDown(cell(0), { pointerId: 1, button: 0, isPrimary: true });
    window.getSelection()!.setBaseAndExtent(from, fromOffset, to, toOffset);
    fireEvent.pointerUp(cell(0), { pointerId: 1 });
    document.dispatchEvent(new Event('selectionchange'));
  });
  await settle();
}

function tapHighlight() {
  const target = screen.getByRole('dialog').querySelector('.cm-md-highlight')!;
  const point = { clientX: (first + 1) * CHARACTER, clientY: 50, pointerId: 1, button: 0, isPrimary: true };
  fireEvent.pointerDown(target, point);
  fireEvent.pointerUp(target, point);
  fireEvent.click(target, point);
}

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  installTableGeometry();
});
afterEach(() => {
  cleanup();
  platform.value = 'web';
  window.getSelection()?.removeAllRanges();
  Reflect.deleteProperty(Range.prototype, 'getClientRects');
  Reflect.deleteProperty(Range.prototype, 'getBoundingClientRect');
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('offers the article toolbar for text selected in one cell and highlights those source offsets', async () => {
  const preview = openPreview();

  await select(textOf(cell(0)), 0, textOf(cell(0)), 4);
  expect(screen.getByRole('dialog').contains(screen.getByRole('toolbar'))).toBe(true);
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Highlight' })); });

  expect(preview.onCreateSelectionAnnotation).toHaveBeenCalledWith('highlight',
    expect.objectContaining({ entries: [expect.objectContaining({ range: { from: first, to: first + 4 } })] }), undefined);
});

it('offers nothing for a selection across cells', async () => {
  openPreview();

  await select(textOf(cell(0)), 0, textOf(cell(1)), 4);

  expect(screen.queryByRole('toolbar')).toBeNull();
});

it('adjusts a tapped highlight with handles that live inside the preview', async () => {
  const preview = openPreview(true);

  tapHighlight();
  const end = await screen.findByRole('button', { name: 'Adjust anchor end' });
  expect(screen.getByRole('dialog').contains(end)).toBe(true);
  await waitFor(() => expect(end).toBeEnabled());
  await act(async () => {
    fireEvent.pointerDown(end, { pointerId: 2, clientX: saved.to * CHARACTER, clientY: 50 });
    // The finger stays on the handle, so these events travel through the dialog's own event boundary.
    fireEvent.pointerMove(end, { pointerId: 2, clientX: (first + 10) * CHARACTER - 2, clientY: 50 });
    fireEvent.pointerUp(end, { pointerId: 2 });
  });

  await waitFor(() => expect(preview.onAdjustExistingHighlightRange).toHaveBeenCalled());
  expect(preview.onAdjustExistingHighlightRange.mock.calls[0]!.slice(0, 2))
    .toEqual(['highlight-1', { from: first, to: first + 10 }]);
});

it('closes the toolbar before the preview on Escape', async () => {
  const preview = openPreview(true);

  tapHighlight();
  await screen.findByRole('button', { name: 'Adjust anchor end' });
  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });

  await waitFor(() => expect(screen.queryByRole('button', { name: 'Adjust anchor end' })).toBeNull());
  expect(preview.onOpenChange).not.toHaveBeenCalled();
  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
  expect(preview.onOpenChange).toHaveBeenCalledWith(false);
});

it('keeps a tapped highlight open through a pan and dismisses it on a plain tap', async () => {
  openPreview(true);
  tapHighlight();
  await screen.findByRole('button', { name: 'Adjust anchor end' });

  const point = { clientX: 5, clientY: 50, pointerId: 3, button: 0, isPrimary: true };
  act(() => {
    fireEvent.pointerDown(cell(1), point);
    fireEvent.pointerMove(cell(1), { ...point, clientX: 80 });
    fireEvent.pointerUp(cell(1), { ...point, clientX: 80 });
  });
  await settle();
  expect(screen.getByRole('button', { name: 'Adjust anchor end' })).toBeVisible();

  const emptySpace = screen.getByRole('dialog').querySelector('[data-markdown-table-zoom-viewport]')!;
  act(() => {
    fireEvent.pointerDown(emptySpace, point);
    fireEvent.pointerUp(emptySpace, point);
  });
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Adjust anchor end' })).toBeNull());
});

it('turns an Android long press in the preview into a range with adjustable handles', async () => {
  platform.value = 'android';
  const preview = openPreview();
  const text = textOf(cell(0));

  act(() => {
    const touches = [{ clientX: 100, clientY: 50 }];
    fireEvent.touchStart(cell(0), { touches, changedTouches: touches });
    window.getSelection()!.setBaseAndExtent(text, 0, text, 4);
    document.dispatchEvent(new Event('foliole-android-reading-touch-release'));
  });
  const end = await screen.findByRole('button', { name: 'Adjust anchor end' });
  await act(async () => {
    fireEvent.pointerDown(end, { pointerId: 4, clientX: (first + 4) * CHARACTER, clientY: 50 });
    fireEvent.pointerMove(end, { pointerId: 4, clientX: (first + 10) * CHARACTER - 2, clientY: 50 });
    fireEvent.pointerUp(end, { pointerId: 4 });
  });
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Highlight' })); });

  expect(window.getSelection()!.isCollapsed).toBe(true);
  expect(preview.onCreateSelectionAnnotation).toHaveBeenCalledWith('highlight',
    expect.objectContaining({ entries: [expect.objectContaining({ range: { from: first, to: first + 10 } })] }), undefined);
});
