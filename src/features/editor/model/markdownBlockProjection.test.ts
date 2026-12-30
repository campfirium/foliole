import { describe, expect, it, vi } from 'vitest';

import { folioleMarkdownParser } from './folioleMarkdownParser';
import {
  collectMarkdownLineClassRanges,
  collectMarkdownLineClassRangesFromTree,
  collectMarkdownPrefixRanges,
  collectMarkdownPrefixRangesFromTree,
  collectMarkdownThematicBreakRanges,
  collectMarkdownThematicBreakRangesFromTree
} from './markdownBlockProjection';

describe('markdownBlockProjection', () => {
  it('collects GFM thematic break ranges from parser nodes', () => {
    const text = 'Before\n\n---\n\nAfter';

    expect(collectMarkdownThematicBreakRanges(text)).toEqual([
      { from: text.indexOf('---'), kind: 'thematicBreak', to: text.indexOf('---') + 3 }
    ]);
  });

  it('treats legacy setext underline markers as thematic breaks instead of headings', () => {
    const text = 'Title\n---\nBody';

    expect(collectMarkdownThematicBreakRanges(text)).toEqual([
      { from: text.indexOf('---'), kind: 'thematicBreak', to: text.indexOf('---') + 3 }
    ]);
  });

  it('collects parser-backed line classes for common markdown blocks', () => {
    const text = '# Title\nSetext\n---\n> Quote\n- Item\n- [x] Done\n1. Ordered\n#tag/sample';

    expect(collectMarkdownLineClassRanges(text).map(({ className, from }) => ({ className, from }))).toEqual([
      { className: 'cm-line-h1', from: 0 },
      { className: 'cm-line-paragraph', from: 8 },
      { className: 'cm-line-quote', from: 19 },
      { className: 'cm-line-list-unordered', from: 27 },
      { className: 'cm-line-list-unordered cm-line-task-list', from: 34 },
      { className: 'cm-line-list', from: 45 },
      { className: 'cm-line-paragraph', from: 56 }
    ]);
  });

  it('collects parser-backed prefix ranges for common markdown blocks', () => {
    const text = '# Title\nSetext\n---\n> Quote\n- Item\n- [x] Done\n1. Ordered';

    expect(collectMarkdownPrefixRanges(text).map(({ checked, from, kind, lineFrom, markerText, to }) => ({
      checked,
      from,
      kind,
      lineFrom,
      markerText,
      to
    }))).toEqual([
      { checked: undefined, from: 0, kind: 'heading', lineFrom: 0, markerText: '', to: 2 },
      { checked: undefined, from: 19, kind: 'quote', lineFrom: 19, markerText: '', to: 21 },
      { checked: undefined, from: 27, kind: 'unordered-list', lineFrom: 27, markerText: '•', to: 29 },
      { checked: true, from: 34, kind: 'task-list', lineFrom: 34, markerText: '', to: 40 },
      { checked: undefined, from: 45, kind: 'ordered-list', lineFrom: 45, markerText: '1.', to: 48 }
    ]);
  });

  it('collects line classes and hidden syntax ranges for strong-wrapped ATX compatibility headings', () => {
    const text = '**# Article Title**\n**## Deep dive**';

    expect(collectMarkdownLineClassRanges(text).map(({ className, from }) => ({ className, from }))).toEqual([
      { className: 'cm-line-h1', from: 0 },
      { className: 'cm-line-h2', from: 20 }
    ]);
    expect(collectMarkdownPrefixRanges(text).map(({ hiddenRanges, kind, lineFrom }) => ({ hiddenRanges, kind, lineFrom }))).toEqual([
      { hiddenRanges: [{ from: 0, to: 4 }, { from: 17, to: 19 }], kind: 'heading', lineFrom: 0 },
      { hiddenRanges: [{ from: 20, to: 25 }, { from: 34, to: 36 }], kind: 'heading', lineFrom: 20 }
    ]);
  });
});

describe('markdown blockquote line classes', () => {
  it('projects the quote gutter onto every line in a blockquote', () => {
    const text = '> - First\n> - Second\n> - Third\n\n> Quoted\nlazy continuation';

    expect(
      collectMarkdownLineClassRanges(text)
        .filter(({ className }) => className === 'cm-line-quote')
        .map(({ from }) => from)
    ).toEqual([0, 10, 21, 32, 41]);
  });
});

describe('markdownBlockProjection shared tree reuse', () => {
  it('collects offset block projections from a shared tree without reparsing', () => {
    const text = '# Title\nSetext\n---\n> Quote\n- Item\n- [x] Done\n1. Ordered';
    const tree = folioleMarkdownParser.parse(text);
    const parseSpy = vi.spyOn(folioleMarkdownParser, 'parse');
    parseSpy.mockClear();

    expect(collectMarkdownThematicBreakRangesFromTree(tree, text, 10)).toEqual(
      collectMarkdownThematicBreakRanges(text, 10)
    );
    expect(collectMarkdownLineClassRangesFromTree(tree, text, 10)).toEqual(
      collectMarkdownLineClassRanges(text, 10)
    );
    expect(collectMarkdownPrefixRangesFromTree(tree, text, 10)).toEqual(
      collectMarkdownPrefixRanges(text, 10)
    );
    expect(parseSpy).toHaveBeenCalledTimes(3);
    parseSpy.mockRestore();
  });
});

describe('markdownBlockProjection list markers', () => {
  it('keeps list marker prefixes on the marker line when the item body starts on a later line', () => {
    for (const text of ['-\n  Body text', '1.\n   Body text', '- \n\n  Body text', '- > Quote\n  Body text', '- $$\n  x\n  $$\n  Body text', '1. - Nested\n   Body text']) {
      for (const range of collectMarkdownPrefixRanges(text)) {
        expect(text.slice(range.from, range.to)).not.toContain('\n');
      }
    }
  });
});

describe('nested list line classes', () => {
  it('marks indented nested items as list lines, not as paragraphs with their own spacing', () => {
    const text = '- One\n  - Two\n    1. Three\n  - [ ] Four\n- Five';

    expect(collectMarkdownLineClassRanges(text).map(({ className, from }) => ({ className, from }))).toEqual([
      { className: 'cm-line-list-unordered', from: 0 },
      { className: 'cm-line-list-unordered', from: text.indexOf('  - Two') },
      { className: 'cm-line-list', from: text.indexOf('    1.') },
      { className: 'cm-line-list-unordered cm-line-task-list', from: text.indexOf('  - [ ]') },
      { className: 'cm-line-list-unordered', from: text.indexOf('- Five') }
    ]);
  });
});
