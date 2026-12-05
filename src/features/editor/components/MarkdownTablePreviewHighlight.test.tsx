import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { renderWithLocalization } from '../../../shared/localization/testLocalization';
import type { EditorTextAnchorDecoration } from '../adapters/EditorAdapter';
import { collectMarkdownTablePlans } from '../model/markdownTablePlans';

import { MarkdownTableHighlightHostContext } from './markdownTableHighlightHost';
import { MarkdownTablePreviewDialog } from './MarkdownTablePreviewDialog';

const content = '| A | B |\n| - | - |\n| same words | same words |';
const second = content.lastIndexOf('same');
const saved: EditorTextAnchorDecoration = { from: second, kind: 'highlight', nodeId: 'highlight-1', to: second + 4 };

function renderPreview(options: { content?: string; decorations?: EditorTextAnchorDecoration[]; fullscreen?: boolean } = {}) {
  const table = collectMarkdownTablePlans({ activePosition: null, from: 0, text: content })[0]!;
  const host = { createHighlight: vi.fn().mockResolvedValue(true), nodeId: 'node-1', removeHighlight: vi.fn().mockResolvedValue(true) };
  renderWithLocalization(<MarkdownTableHighlightHostContext.Provider value={host}>
    <MarkdownTablePreviewDialog fullscreen={options.fullscreen ?? false} onOpenChange={vi.fn()} table={{ table }}
      source={{ content: options.content ?? content, decorations: options.decorations ?? [], nodeId: 'node-1' }} />
  </MarkdownTableHighlightHostContext.Provider>);
  return host;
}

const cells = () => Array.from(screen.getByRole('dialog').querySelectorAll('td'));
const textOf = (cell: Element) => document.createTreeWalker(cell, NodeFilter.SHOW_TEXT).nextNode()!;

function select(from: Node, fromOffset: number, to: Node, toOffset: number) {
  act(() => {
    window.getSelection()!.setBaseAndExtent(from, fromOffset, to, toOffset);
    document.dispatchEvent(new Event('selectionchange'));
  });
}

beforeEach(() => { vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} }); });
afterEach(() => {
  window.getSelection()?.removeAllRanges();
  vi.unstubAllGlobals();
});

describe('MarkdownTablePreviewDialog highlighting', () => {
  it('colors only the highlighted characters', () => {
    renderPreview({ decorations: [saved] });

    const marked = Array.from(screen.getByRole('dialog').querySelectorAll('.cm-md-highlight'));
    expect(marked.map((piece) => piece.textContent)).toEqual(['same']);
    expect(cells()[1]!.contains(marked[0]!)).toBe(true);
  });

  it.each([false, true])('highlights the selected cell text at its own source offsets (fullscreen %s)', async (fullscreen) => {
    const host = renderPreview({ fullscreen });
    const text = textOf(cells()[1]!);

    select(text, 0, text, 4);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Highlight' })); });

    expect(host.createHighlight).toHaveBeenCalledWith(expect.objectContaining({ from: second, to: second + 4 }), content);
  });

  it('offers nothing for a selection across cells', () => {
    renderPreview();

    select(textOf(cells()[0]!), 0, textOf(cells()[1]!), 4);

    expect(screen.queryByRole('button', { name: 'Highlight' })).toBeNull();
  });

  it('offers nothing once the content no longer matches the previewed table', () => {
    renderPreview({ content: `changed\n${content}` });
    const text = textOf(cells()[0]!);

    select(text, 0, text, 4);

    expect(screen.queryByRole('button', { name: 'Highlight' })).toBeNull();
  });

  it('removes a saved highlight after a tap on it', async () => {
    const host = renderPreview({ decorations: [saved] });

    fireEvent.click(screen.getByRole('dialog').querySelector('.cm-md-highlight')!);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Close Highlight' })); });

    expect(host.removeHighlight).toHaveBeenCalledWith('highlight-1');
  });
});
