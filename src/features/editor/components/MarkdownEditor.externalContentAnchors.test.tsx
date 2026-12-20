import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { LocalizationProvider } from '../../../shared/localization/LocalizationProvider';
import { MouseGestureSettingsProvider } from '../../settings/context/MouseGestureSettingsProvider';
import type { EditorTextAnchorDecoration } from '../adapters/EditorAdapter';

import { MarkdownEditor } from './MarkdownEditor';

const decorations: readonly EditorTextAnchorDecoration[] = [
  { from: 0, kind: 'highlight', nodeId: 'first', to: 5 },
  { from: 6, kind: 'highlight', nodeId: 'second', to: 10 }
];

function editor(value: string) {
  return (
    <LocalizationProvider>
      <MouseGestureSettingsProvider>
        <MarkdownEditor nodeId="topic" onChange={() => {}} textAnchorDecorations={decorations} value={value} />
      </MouseGestureSettingsProvider>
    </LocalizationProvider>
  );
}

function highlightedText(root: HTMLElement) {
  return Array.from(root.querySelectorAll('.cm-md-highlight'), (node) => node.textContent);
}

describe('MarkdownEditor marks after the body is replaced', () => {
  it('keeps highlights whose ranges did not move', () => {
    const view = render(editor('alpha beta gamma'));
    expect(highlightedText(view.container)).toEqual(['alpha', 'beta']);

    view.rerender(editor('alpha beta gamma, edited'));

    expect(view.container.textContent).toContain('edited');
    expect(highlightedText(view.container)).toEqual(['alpha', 'beta']);
  });
});
