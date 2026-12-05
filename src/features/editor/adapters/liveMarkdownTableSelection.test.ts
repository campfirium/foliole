import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { resolveCompanionSelectionCommandPayload } from '../../../companion/companionSelectionCommandPayload';
import { APP_SETTINGS_STORAGE_KEYS } from '../../../shared/config/appSettings';
import { getSelectionCommandPayload } from '../../../shared/selectionCommandPayload';
import { setEditorDisplayMode } from '../model/editorDisplayMode';

import { CodeMirrorEditorAdapter } from './CodeMirrorEditorAdapter';

const CONTENT = [
  'Intro',
  '',
  '| Name | State |',
  '| --- | --- |',
  '| Alpha engine | pending |',
  '| Beta **bold** and [site](https://example.com) | pending[^1] |',
  '',
  'Outro'
].join('\n');

let adapter: CodeMirrorEditorAdapter;
let host: HTMLElement;

beforeEach(() => {
  window.localStorage.setItem(APP_SETTINGS_STORAGE_KEYS.markdownSyntaxVisibility, 'hidden');
  setEditorDisplayMode('preview');
  host = document.createElement('div');
  document.body.append(host);
  adapter = new CodeMirrorEditorAdapter(host, { initialContent: CONTENT });
});

afterEach(() => {
  adapter.destroy();
  document.body.innerHTML = '';
});

function textNode(cellIndex: number, text: string) {
  const cell = host.querySelectorAll('.cm-md-table-cell')[cellIndex]!;
  const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const offset = (node as Text).data.indexOf(text);
    if (offset >= 0) return { node, offset };
  }
  throw new Error(`missing ${text}`);
}

function select(start: [number, string], end: [number, string] = start) {
  const from = textNode(...start);
  const to = textNode(...end);
  window.getSelection()!.setBaseAndExtent(from.node, from.offset, to.node, to.offset + end[1].length);
}

// One line per cell, ten pixels per character.
function mockCharacterRects() {
  Range.prototype.getClientRects = function getClientRects(this: Range) {
    const row = this.startContainer.parentElement!.closest('.cm-md-table-cell')!;
    const walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
    let before = 0;
    for (let node = walker.nextNode(); node && node !== this.startContainer; node = walker.nextNode()) {
      before += (node as Text).length;
    }
    const left = (before + this.startOffset) * 10;
    return [new DOMRect(left, 0, (this.endOffset - this.startOffset) * 10, 20)] as unknown as DOMRectList;
  };
}

const entryRange = (payload: ReturnType<typeof getSelectionCommandPayload>) => payload?.entries[0]?.range;

describe('selecting text inside a rendered table', () => {
  it('places repeated cell text at the selected occurrence on desktop and phone', () => {
    const second = CONTENT.lastIndexOf('pending');
    select([5, 'pending']);

    expect(entryRange(getSelectionCommandPayload('node', adapter))).toEqual({ from: second, to: second + 7 });
    expect(entryRange(resolveCompanionSelectionCommandPayload('node', adapter))).toEqual({ from: second, to: second + 7 });
    expect(entryRange(resolveCompanionSelectionCommandPayload('node', adapter, null, 'off'))).toEqual({ from: second, to: second + 7 });
  });

  it('maps formatted and linked cell text back to the source', () => {
    select([4, 'bold']);
    expect(getSelectionCommandPayload('node', adapter)?.selectionText).toBe('bold');

    select([4, 'sit']);
    expect(entryRange(getSelectionCommandPayload('node', adapter))?.from).toBe(CONTENT.indexOf('site'));
  });

  it('offers nothing when the selection spans cells', () => {
    select([2, 'engine'], [3, 'pend']);

    expect(getSelectionCommandPayload('node', adapter)).toBeNull();
    expect(resolveCompanionSelectionCommandPayload('node', adapter)).toBeNull();
    expect(resolveCompanionSelectionCommandPayload('node', adapter, null, 'off')).toBeNull();
  });

  it('colors only the anchored characters and redraws when the anchor moves', () => {
    const from = CONTENT.indexOf('engine');
    adapter.setTextAnchorDecorations([{ from, kind: 'highlight', to: from + 6 }]);

    expect([...host.querySelectorAll('.cm-md-table-cell .cm-md-highlight')].map((node) => node.textContent)).toEqual(['engine']);
    expect(host.querySelector('.cm-md-table-cell.cm-md-highlight')).toBeNull();

    adapter.setTextAnchorDecorations([{ from: from - 6, kind: 'highlight', to: from - 1 }]);
    expect([...host.querySelectorAll('.cm-md-table-cell .cm-md-highlight')].map((node) => node.textContent)).toEqual(['Alpha']);
  });

});

describe('adjusting a range inside a rendered table', () => {
  it('places a touch at the character under it and draws handles there', () => {
    const from = CONTENT.indexOf('engine');
    mockCharacterRects();
    const cell = host.querySelectorAll('.cm-md-table-cell')[2]!;
    cell.getBoundingClientRect = () => new DOMRect(0, 0, 200, 20);

    // "Alpha engine" in 10px characters: the left half of the eighth character, then its right half.
    expect(adapter.getDocumentPositionAtClientPoint(72, 10)).toBe(from + 1);
    expect(adapter.getDocumentPositionAtClientPoint(78, 10)).toBe(from + 2);
    // Past the text but still inside the cell stays at the end of the cell.
    expect(adapter.getDocumentPositionAtClientPoint(190, 10)).toBe(from + 6);
    expect(adapter.getPositionClientRect(from)?.left).toBe(60);
  });

  it('lets a handle move within one cell or ordinary text only', () => {
    const from = CONTENT.indexOf('engine');

    expect(adapter.canSelectSourceRange({ from: from - 6, to: from + 6 })).toBe(true);
    expect(adapter.canSelectSourceRange({ from, to: CONTENT.indexOf('pending') + 3 })).toBe(false);
    expect(adapter.canSelectSourceRange({ from: 0, to: from + 6 })).toBe(false);
    expect(adapter.canSelectSourceRange({ from: 0, to: CONTENT.length })).toBe(true);
  });

  it('paints the phone reading selection inside the table and clears it', () => {
    const registry = new Map<string, Range[]>();
    vi.stubGlobal('CSS', { highlights: registry });
    vi.stubGlobal('Highlight', class extends Array<Range> {});
    const from = CONTENT.indexOf('engine');

    adapter.setReadingSelection({ from, to: from + 6 });
    expect(registry.get('foliole-reading-selection')?.map(String)).toEqual(['engine']);

    adapter.setReadingSelection(null);
    expect(registry.size).toBe(0);
    vi.unstubAllGlobals();
  });

  it('keeps the table selection when the editor updates while its toolbar is open', () => {
    host.querySelector<HTMLElement>('.cm-content')!.focus();
    // What a mouse press in the table does natively: focus moves to the nearest focusable ancestor.
    host.querySelector<HTMLElement>('.cm-md-table-widget')!.focus();
    select([5, 'pending']);

    adapter.setSearchDecorations(null);
    adapter.setParagraphMarker(null);

    expect(window.getSelection()!.toString()).toBe('pending');
  });
});
