import { describe, expect, it, vi } from 'vitest';

import { createMockEditorView, type MockEditorView } from '../../../test/codeMirrorEditorViewTestSupport';
import { serializeStructuredClipboardPayload } from '../model/anchorClipboardPayload';

import { FOLIOLE_CLIPBOARD_MIME } from './clipboardInterop';
import { handleInternalClipboardPaste, handleMarkdownCompatibleHtmlPaste } from './htmlPaste';
import { activeNodeIdFacet, pastedAnchorsFacet } from './liveMarkdownState';

const IMAGE_HASH = 'a'.repeat(64);

function createPasteView(overrides?: {
  facet?: (facet: unknown) => unknown;
  from?: number;
  to?: number;
  text?: string;
}) {
  return createMockEditorView({
    state: {
      doc: { toString: () => overrides?.text ?? 'Before important after' },
      facet: overrides?.facet ?? (() => null),
      selection: { main: { from: overrides?.from ?? 0, to: overrides?.to ?? 0 } }
    }
  });
}

function createAnchorFacet(onPastedAnchors: ReturnType<typeof vi.fn>) {
  return (facet: unknown) => {
    if (facet === activeNodeIdFacet) return 'node-1';
    if (facet === pastedAnchorsFacet) return onPastedAnchors;
    return null;
  };
}

function getDispatch(view: MockEditorView) {
  return view.dispatch;
}

function expectInsert(view: MockEditorView, changes: { from: number; insert: string; to: number }, anchor: number) {
  expect(getDispatch(view)).toHaveBeenCalledWith({
    changes,
    selection: { anchor },
    userEvent: 'input.paste'
  });
}

function runStructuredClipboardCase() {
  const onPastedAnchors = vi.fn();
  const view = createPasteView({
    facet: createAnchorFacet(onPastedAnchors),
    from: 1,
    to: 4
  });

  expect(
    handleInternalClipboardPaste(
      {
        getData: (format: string) =>
          format === FOLIOLE_CLIPBOARD_MIME
            ? serializeStructuredClipboardPayload({
                anchors: [{ from: 0, kind: 'highlight', to: 5 }],
                internalText: 'hello'
              })
            : ''
      },
      view
    )
  ).toBe(true);

  expectInsert(view, { from: 1, insert: 'hello', to: 4 }, 6);
  expect(onPastedAnchors).not.toHaveBeenCalled();
}

function runRawClipboardCase() {
  const view = createPasteView({ from: 1, to: 4 });
  const markdown = `![Cover](asset://${IMAGE_HASH}.png)`;

  expect(
    handleInternalClipboardPaste(
      {
        getData: (format: string) => (format === FOLIOLE_CLIPBOARD_MIME ? markdown : '')
      },
      view
    )
  ).toBe(true);

  expectInsert(view, { from: 1, insert: markdown, to: 4 }, 1 + markdown.length);
}

function runHtmlMarkdownCase() {
  const view = createPasteView({ from: 2, to: 5 });
  expect(
    handleMarkdownCompatibleHtmlPaste(
      { getData: (format: string) => (format === 'text/html' ? '<p><strong>Bold</strong> text</p>' : '') },
      view
    )
  ).toBe(true);
  expectInsert(view, { from: 2, insert: '**Bold** text', to: 5 }, 15);
}

function runHtmlMissingCase() {
  const view = createPasteView();
  expect(handleMarkdownCompatibleHtmlPaste({ getData: () => '' }, view)).toBe(false);
  expect(getDispatch(view)).not.toHaveBeenCalled();
}

function runHtmlDegradedCase() {
  const view = createPasteView();
  const html =
    '<table><tr><th>Name</th><th>Value</th></tr><tr><td>Alpha</td><td>Beta</td></tr></table><iframe src="https://example.com/embed"></iframe>';
  const insert = '| Name | Value |\n| --- | --- |\n| Alpha | Beta |\n\n[Embedded iframe: https://example.com/embed]';

  expect(handleMarkdownCompatibleHtmlPaste({ getData: (format: string) => (format === 'text/html' ? html : '') }, view)).toBe(
    true
  );
  expectInsert(
    view,
    {
      from: 0,
      insert,
      to: 0
    },
    insert.length
  );
}

function runVsCodeMarkdownTableCase() {
  const view = createPasteView();
  const table = '| 名称 | 描述 | 工具 |\n| --- | --- | --- |\n| readme-skill | 生成本地 AI-Native 开发者档案 | Codex |';
  const html = [
    '<div style="font-family: Cascadia Code; white-space: pre;">',
    '<span>| 名称 | 描述 | 工具 |</span>',
    '<span>| --- | --- | --- |</span>',
    '<span>| readme-skill | 生成本地 AI-Native 开发者档案 | Codex |</span>',
    '</div>'
  ].join('');

  expect(
    handleMarkdownCompatibleHtmlPaste(
      { getData: (format: string) => (format === 'text/html' ? html : format === 'text/plain' ? table : '') },
      view
    )
  ).toBe(true);
  expectInsert(view, { from: 0, insert: table, to: 0 }, table.length);
}

function runExternalMarkedTextCase() {
  const onPastedAnchors = vi.fn();
  const view = createPasteView({ facet: createAnchorFacet(onPastedAnchors) });

  expect(
    handleMarkdownCompatibleHtmlPaste(
      { getData: (format: string) => (format === 'text/plain' ? 'Before ==important== and <u>hidden</u>' : '') },
      view
    )
  ).toBe(true);

  expectInsert(view, { from: 0, insert: 'Before important and hidden', to: 0 }, 27);
  expect(onPastedAnchors).not.toHaveBeenCalled();
}

describe('handleInternalClipboardPaste', () => {
  it('restores the internal markdown payload when the custom clipboard mime exists', runStructuredClipboardCase);
  it('falls back to inserting raw internal clipboard text when no structured payload exists', runRawClipboardCase);
});

function runArxivMathCase() {
  const view = createPasteView({ from: 0, to: 0 });
  const html = '<p>Scaled by <math alttext="\\sqrt{d_k}" display="inline"><semantics><msqrt><msub><mi>d</mi><mi>k</mi></msub></msqrt>'
    + '<annotation encoding="application/x-tex">\\sqrt{d_{k}}</annotation></semantics></math>.</p>';
  expect(handleMarkdownCompatibleHtmlPaste({ getData: (format: string) => (format === 'text/html' ? html : 'Scaled by dk.') }, view)).toBe(true);
  expectInsert(view, { from: 0, insert: 'Scaled by $\\sqrt{d_{k}}$.', to: 0 }, 'Scaled by $\\sqrt{d_{k}}$.'.length);
}

async function runPresentationMathCase() {
  const view = createPasteView({ from: 0, to: 0 });
  const html = '<p>Root <math><msqrt><mi>z</mi></msqrt></math>.</p>';
  expect(handleMarkdownCompatibleHtmlPaste({ getData: (format: string) => (format === 'text/html' ? html : 'Root z.') }, view)).toBe(true);
  await vi.waitFor(() => expect(view.dispatch).toHaveBeenCalledWith(expect.objectContaining({
    changes: { from: 0, insert: 'Root $\\sqrt{z}$.', to: 0 }
  })));
}

describe('handleMarkdownCompatibleHtmlPaste', () => {
  it('converts pasted formulas without TeX once the MathML converter loads', runPresentationMathCase);
  it('keeps formulas copied from arXiv pages as TeX', runArxivMathCase);
  it('converts clipboard HTML into markdown-compatible text before insertion', runHtmlMarkdownCase);
  it('leaves plain text paste untouched when clipboard has no HTML', runHtmlMissingCase);
  it('keeps degraded HTML structures visible during rich text paste', runHtmlDegradedCase);
  it('keeps VS Code copied markdown tables as plain markdown', runVsCodeMarkdownTableCase);
  it('converts external marked text into editable plain text without recreating child anchors', runExternalMarkedTextCase);
});
