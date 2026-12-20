import { describe, expect, it, vi } from 'vitest';

import { usesMacShortcutProjection } from '../../../shared/platform/runtime/operatingSystem';
import { collectHiddenMarkerRuns, collectInlineMarkSpans } from '../model/inlineMarkSpans';

import { open, press, shown, type, view } from './markCaret.testSupport';
import { resolveMarkCaretTail } from './markCaretTail';

describe('other hidden markers', () => {
  it.each([['*', '斜体'], ['_', '斜体'], ['~~', '删除'], ['==', '高亮'], ['__', '加粗']])('gives %s the same two sides', (marker, text) => {
    open(`${marker}${text}|${marker}`);
    expect(resolveMarkCaretTail(view!.state)).toBe('left');
    expect(press('ArrowRight')).toBe(`${marker}${text}${marker}|`);
    expect(resolveMarkCaretTail(view!.state)).toBe('right');
    expect(press('Enter')).toBe(`${marker}${text}${marker}\n|`);
    press('Backspace');
    expect(press('Backspace')).toBe(`${marker}${text[0]}|${marker}`);
    expect(type('字')).toBe(`${marker}${text[0]}字|${marker}`);
  });
});

describe('stacked markers', () => {
  it('cross as one edge', () => {
    open('***加粗|***后');
    expect(press('ArrowRight')).toBe('***加粗***|后');
    expect(press('ArrowLeft')).toBe('***加粗|***后');
    view!.destroy();
    open('前|***加粗***');
    expect(press('ArrowRight')).toBe('前***|加粗***');
  });

  it('keeps plain text reachable between two touching spans', () => {
    open('*a|***b**');
    expect(press('ArrowRight')).toBe('*a*|**b**');
    expect(press('ArrowRight')).toBe('*a***|b**');
  });

  it.each([
    ['Enter', '***加|粗***', '***加***\n***|粗***'],
    ['Enter', '**a *b|***', '**a *b***\n|'],
    ['Backspace', '***加粗***|', '***加|***'],
    ['Backspace', '前***粗***|后', '前|后'],
    ['Backspace', '**a *b***|', '**a |**'],
    ['Backspace', '**a *b|c* d**e|f', '**a *b|***f'],
    ['Delete', '|***加粗***', '***|粗***']
  ])('keeps markers paired on %s in %s', (key, before, after) => {
    open(before);
    expect(press(key)).toBe(after);
  });
});

describe('the italic shortcut', () => {
  it.each([
    ['nests in bold text', '**a |b| c**', '**a *|b|* c**'],
    ['stacks on bold text', '|**ab**|', '*|**ab**|*'],
    ['removes italics around the caret', '*a|b*', 'a|b'],
    ['switches sides at an edge', '*ab|*', '*ab*|'],
    ['leaves only bold at a stacked edge', '***ab|***', '***ab***|'],
    ['covers a partly selected bold span', 'a |b **c| d**', 'a *|b **c| d***']
  ])('%s', (_name, before, after) => {
    open(before);
    expect(press('i', usesMacShortcutProjection() ? { metaKey: true } : { ctrlKey: true })).toBe(after);
  });
});

describe('spaces at the end of styled text', () => {
  it.each(['*', '~~', '=='])('stay outside %s while typing continues the text', (marker) => {
    open(`前${marker}ab|${marker}后`);
    expect(type(' ')).toBe(`前${marker}ab${marker} |后`);
    expect(resolveMarkCaretTail(view!.state)).toBe('left');
    expect(type(' ')).toBe(`前${marker}ab${marker}  |后`);
    expect(press('Backspace')).toBe(`前${marker}ab${marker} |后`);
    expect(type('c')).toBe(`前${marker}ab c|${marker}后`);
    type(' ');
    expect(press('Backspace')).toBe(`前${marker}ab c|${marker}后`);
  });

  it('continue after deleting the last word', () => {
    open('*hello |world|*');
    expect(press('Backspace')).toBe('*hello* |');
    expect(type('there')).toBe('*hello there|*');
  });

  it('end the style once the caret moves or the shortcut turns it off', () => {
    open('*ab|* c');
    type(' ');
    press('ArrowRight');
    press('ArrowLeft');
    expect(type('x')).toBe('*ab* x| c');
    view!.destroy();
    open('*ab|*');
    type(' ');
    press('i', usesMacShortcutProjection() ? { metaKey: true } : { ctrlKey: true });
    expect(type('x')).toBe('*ab* x|');
  });

  it('stay before the text when typed at its start', () => {
    open('*|ab*');
    expect(type(' ')).toBe(' *|ab*');
  });
});

describe('input method text after a space at the end of styled text', () => {
  it('joins once committed when typing goes on at once', () => {
    vi.useFakeTimers();
    open('*ab|*');
    type(' ');
    view!.dispatch({ changes: { from: 5, insert: '字' }, selection: { anchor: 6 }, userEvent: 'input.type.compose' });
    type('x');
    vi.advanceTimersByTime(100);
    expect(shown()).toBe('*ab 字x|*');
    vi.useRealTimers();
  });

  it('joins only after it is committed', () => {
    vi.useFakeTimers();
    open('*ab|*');
    type(' ');
    const compose = (from: number, to: number, insert: string) => view!.dispatch({
      changes: { from, insert, to }, selection: { anchor: from + insert.length }, userEvent: 'input.type.compose'
    });
    const composing = vi.spyOn(view!, 'composing', 'get').mockReturnValue(true);
    compose(5, 5, 'zi');
    compose(5, 7, '字');
    vi.runAllTimers();
    expect(shown()).toBe('*ab* 字|');
    composing.mockReturnValue(false);
    view!.contentDOM.dispatchEvent(new Event('compositionend'));
    vi.runAllTimers();
    expect(shown()).toBe('*ab 字|*');
    vi.useRealTimers();
  });
});

/** Every visible character with its styles; fails the comparison when a marker turns visible. */
function styled() {
  const { doc } = view!.state;
  return Array.from({ length: doc.lines }, (_, index) => {
    const { from, text } = doc.line(index + 1);
    const spans = collectInlineMarkSpans(text, from);
    const runs = collectHiddenMarkerRuns(spans);
    return [...text].flatMap((character, offset) => {
      const position = from + offset;
      if (runs.some((run) => run.from <= position && position < run.to)) return [];
      return [`${character}:${spans.filter((span) => span.from <= position && position < span.to).map((span) => span.kind).sort().join()}`];
    });
  }).flat();
}

/** Markdown itself does not recognize `~~**b**~~` or `==**b**==` glued to a word. */
const GLUED_STACK_PATTERN = /\w(?:~~|==)\*\*|\*\*(?:~~|==)\w/;

it('changes nothing but the selected characters wherever a deletion or line break lands', () => {
  const samples = ['x *ab* y **cd** z', 'x ***abc*** y', 'x **a *bc* d** y', 'x *a **bc** d* y', 'x ~~a **bc**~~ ==de== y', 'x **a ~~bc~~** y ==**de** f== z'];
  const failures: string[] = [];
  open('|');
  for (const sample of samples) {
    for (let from = 0; from < sample.length; from += 1) {
      for (let to = from + 1; to <= sample.length; to += 1) {
        for (const key of ['Backspace', 'Enter']) {
          view!.dispatch({ changes: { from: 0, insert: sample, to: view!.state.doc.length }, selection: { anchor: from, head: to } });
          const all = styled();
          const { main } = view!.state.selection;
          const runs = collectHiddenMarkerRuns(collectInlineMarkSpans(sample, 0));
          const visible = [...sample].map((_, position) => position).filter((position) => !runs.some((run) => run.from <= position && position < run.to));
          const expected = all.filter((_, index) => visible[index]! < main.from || visible[index]! >= main.to);
          const result = press(key);
          const strip = (items: string[]) => items.filter((item) => !item.startsWith(' :')).join(' ');
          if (!GLUED_STACK_PATTERN.test(result.replaceAll('|', '')) && strip(styled()) !== strip(expected)) failures.push(`${key} ${from}-${to} ${sample} => ${result}`);
        }
      }
    }
  }
  expect(failures).toEqual([]);
});
