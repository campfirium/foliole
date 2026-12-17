import { waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { setEditorDisplayMode } from '../model/editorDisplayMode';

import { CodeMirrorEditorAdapter } from './CodeMirrorEditorAdapter';

const WAIT_OPTIONS = { timeout: 15_000 };

// Imported EPUB chapters can start a list item with a quote, a formula or a sublist and put its paragraph on a later line.
const LIST_ITEMS_WITH_LATER_BODY = [
  '-',
  '  Body after an empty marker line',
  '- > Quoted first block',
  '  Paragraph after the quote',
  '- $$',
  '  x^2',
  '  $$',
  '  Paragraph after the formula',
  '1. - Nested first',
  '   Paragraph after the sublist'
].join('\n');

describe('live Markdown lists', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('renders list items whose text starts on a later line without failing', async () => {
    setEditorDisplayMode('preview');
    const host = document.createElement('div');
    document.body.append(host);
    const adapter = new CodeMirrorEditorAdapter(host, { initialContent: LIST_ITEMS_WITH_LATER_BODY });

    await waitFor(() => {
      expect(host.textContent).toContain('Paragraph after the sublist');
    }, WAIT_OPTIONS);
    expect(host.textContent).toContain('Body after an empty marker line');
    expect(host.textContent).toContain('Paragraph after the formula');

    adapter.destroy();
  });
});
