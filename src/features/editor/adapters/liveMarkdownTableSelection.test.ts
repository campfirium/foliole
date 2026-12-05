import { afterEach, beforeEach, describe, expect, it } from 'vitest';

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

  it('resolves a tap on a table highlight to a position inside it', () => {
    const from = CONTENT.indexOf('engine');
    adapter.setTextAnchorDecorations([{ from, kind: 'highlight', to: from + 6 }]);
    const highlight = host.querySelector('.cm-md-table-cell .cm-md-highlight')!;
    document.elementFromPoint = () => highlight;

    expect(adapter.getDocumentPositionAtClientPoint(1, 1)).toBe(from);
    expect(adapter.isPositionInRenderedTable(from)).toBe(true);
    expect(adapter.isPositionInRenderedTable(CONTENT.indexOf('Outro'))).toBe(false);
    delete (document as { elementFromPoint?: unknown }).elementFromPoint;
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
