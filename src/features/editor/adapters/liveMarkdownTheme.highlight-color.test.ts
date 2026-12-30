import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { afterEach, expect, it } from 'vitest';

import { liveMarkdownTheme } from './liveMarkdownTheme';

let view: EditorView | null = null;

afterEach(() => {
  view?.destroy();
  view = null;
  document.body.innerHTML = '';
});

it('uses dedicated selection, highlight, and cloze color tokens', () => {
  const host = document.createElement('div');
  document.body.append(host);

  view = new EditorView({
    parent: host,
    state: EditorState.create({
      doc: 'Sample text',
      extensions: [liveMarkdownTheme]
    })
  });

  const cssText = Array.from(document.querySelectorAll('style'))
    .map((style) => style.textContent ?? '')
    .join('\n');

  expect(cssText).toContain('cm-md-highlight');
  expect(cssText).toContain('cm-md-cloze');
  expect(cssText).toContain('cm-paragraph-marker-line');
  expect(cssText).toContain('data-paragraph-marker-active');
  expect(cssText).toContain('var(--role-selection-surface)');
  expect(cssText).toContain('.cm-content ::selection');
  expect(cssText).toContain('var(--role-text-selection-bg)');
  expect(cssText).toContain('background-color: var(--role-text-selection-bg);');
  expect(cssText).toContain('-webkit-text-fill-color: var(--role-text-selection-ink);');
  expect(cssText).toContain('var(--role-highlight-surface)');
  expect(cssText).toContain('cursor: pointer;');
  expect(cssText).toContain('.cm-md-highlight-active');
  expect(cssText).toContain('var(--role-cloze-surface)');
  expect(cssText).toContain('var(--role-cloze)');
  expect(cssText).toContain('font-weight: 600;');
  expect(cssText).toContain('letter-spacing: 0.08em;');
  expect(cssText).toContain('padding-inline: 0.08em;');
  expect(cssText).toContain('var(--app-diff-added-surface-color)');
  expect(cssText).toContain('var(--app-diff-removed-surface-color)');
  expect(cssText).toContain('var(--role-accent)');
  expect(cssText).toContain('.cm-md-source-highlight');
  expect(cssText).toContain('.cm-md-strong');
  expect(cssText).toContain('font-weight: 600;');
  expect(cssText).toContain('.cm-md-strikethrough');
  expect(cssText).toContain('text-decoration: line-through;');
  expect(cssText).toContain('.cm-cursor');
  expect(cssText).toContain('var(--content-panel-text-color, var(--role-text))');
  expect(cssText).toContain('border-left-color: var(--role-text);');
  expect(cssText).toContain('caret-color: var(--role-text);');
  expect(cssText).not.toContain('scrollbar-gutter: stable both-edges;');
  expect(cssText).toContain(
    'padding: var(--editor-content-padding-top, 0.25rem) var(--document-content-inline-padding, 1.5rem) var(--editor-content-padding-bottom, 0.6rem);'
  );
});

it('offsets the paragraph marker by the content font size on zero-font block lines', () => {
  view = new EditorView({
    parent: document.body,
    state: EditorState.create({ extensions: [liveMarkdownTheme] })
  });

  const cssText = Array.from(document.querySelectorAll('style'))
    .map((style) => style.textContent ?? '')
    .join('\n');

  const rule = cssText.split('\n').find((line) => line.includes('left: calc(-1.2 * var(--content-panel-font-size, 1.0625rem))')) ?? '';
  const scope = /^(\S+) /.exec(rule)?.[1];
  expect(rule).toContain('.cm-paragraph-marker-line:not(.cm-line-image-with-text):has(.cm-md-image-widget-block)::before');
  for (const block of ['table-widget', 'thematic-break', 'math-widget-block', 'mermaid-widget']) {
    expect(rule).toContain(`${scope} .cm-paragraph-marker-line:has(.cm-md-${block})::before`);
  }
});
