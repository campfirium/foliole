import { EditorView } from '@codemirror/view';

import {
  resolveDocumentPositionAtViewportPoint,
  resolveDocumentPositionAtViewportY,
  resolvePreferredViewportX
} from './codeMirrorEditorAdapterView';

export const READING_VIEWPORT_RATIO = 0.15;

export function resolvePrimaryVisiblePosition(view: EditorView) {
  const viewportRect = view.scrollDOM.getBoundingClientRect();
  const anchorY = viewportRect.top + viewportRect.height * READING_VIEWPORT_RATIO;
  const line = Array.from(view.contentDOM.querySelectorAll('.cm-line'))
    .map((element) => element as HTMLElement)
    .map((element) => {
      const rect = element.getBoundingClientRect();
      return {
        // A whole paragraph is one wrapped line, so measure to its edges: measuring to its middle favors short ones.
        distance: Math.max(rect.top - anchorY, anchorY - rect.bottom, 0),
        rect,
        text: element.textContent?.trim() ?? ''
      };
    })
    .filter(({ rect, text }) => text.length > 0 && rect.bottom > viewportRect.top + 2 && rect.top < viewportRect.bottom)
    .sort((left, right) => left.distance - right.distance)[0];
  if (!line) {
    return resolveDocumentPositionAtViewportY(view, anchorY);
  }
  return resolveDocumentPositionAtViewportPoint(
    view,
    resolvePreferredViewportX(line.rect),
    Math.max(line.rect.top + 1, Math.min(line.rect.bottom - 1, anchorY))
  );
}
