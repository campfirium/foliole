import type { EditorView } from '@codemirror/view';

import { decideClipboardPasteSource } from '../../../../lib/clipboard/clipboardPasteSource';
import { convertHtmlToMarkdownCompatible } from '../../../../lib/core/import/htmlToMarkdownCompatible';
import {
  loadPresentationMathConverter,
  needsPresentationMathConverter,
  type PresentationMathConverter
} from '../../../../lib/core/import/presentationMathConverter';
import {
  extractMarkedTextAnchorRanges,
  parseStructuredClipboardPayload
} from '../model/anchorClipboardPayload';

import { FOLIOLE_CLIPBOARD_MIME } from './clipboardInterop';

export { handleClipboardImagePaste } from './clipboardImagePaste';

interface ClipboardLike {
  getData: (format: string) => string;
}

function dispatchInsertedText(view: EditorView, content: string) {
  const { from, to } = view.state.selection.main;
  view.dispatch({
    changes: { from, insert: content, to },
    selection: { anchor: from + content.length },
    userEvent: 'input.paste'
  });
  return from;
}

function resolveClipboardTextAnchors(content: string) {
  return extractMarkedTextAnchorRanges(content);
}

export function handleInternalClipboardPaste(clipboard: ClipboardLike | null, view: EditorView) {
  if (!clipboard) {
    return false;
  }

  const rawPayload = clipboard.getData(FOLIOLE_CLIPBOARD_MIME);
  if (!rawPayload) {
    return false;
  }

  const parsed = parseStructuredClipboardPayload(rawPayload);
  if (parsed) {
    dispatchInsertedText(view, parsed.internalText);
    return true;
  }

  dispatchInsertedText(view, rawPayload);
  return true;
}

export function handleMarkdownCompatibleHtmlPaste(clipboard: ClipboardLike | null, view: EditorView) {
  if (!clipboard) {
    return false;
  }

  const plainText = clipboard.getData('text/plain');
  const markedText = resolveClipboardTextAnchors(plainText);
  if (markedText) {
    dispatchInsertedText(view, markedText.text);
    return true;
  }

  const html = clipboard.getData('text/html');
  const source = decideClipboardPasteSource({ html, plainText });
  if (!source || (source.kind !== 'plain-markdown' && source.kind !== 'rich-html')) {
    return false;
  }
  if (source.kind === 'plain-markdown') {
    dispatchInsertedText(view, source.content);
    return true;
  }

  if (needsPresentationMathConverter(source.content)) {
    void pasteWithMathConverter(view, source.content, plainText);
    return true;
  }
  return insertConvertedHtml(view, source.content);
}

function insertConvertedHtml(view: EditorView, html: string, mathConverter?: PresentationMathConverter) {
  const converted = convertHtmlToMarkdownCompatible(html, { compactLists: true, mathConverter }).content;
  if (!converted) {
    return false;
  }
  dispatchInsertedText(view, resolveClipboardTextAnchors(converted)?.text ?? converted);
  return true;
}

/** Formulas without TeX need the MathML converter, loaded on first such paste; the text lands where the paste began. */
async function pasteWithMathConverter(view: EditorView, html: string, plainText: string) {
  const doc = view.state.doc;
  const { from, to } = view.state.selection.main;
  const mathConverter = await loadPresentationMathConverter().catch(() => undefined);
  if (view.state.doc === doc) view.dispatch({ selection: { anchor: from, head: to } });
  if (!insertConvertedHtml(view, html, mathConverter) && plainText) dispatchInsertedText(view, plainText);
}
