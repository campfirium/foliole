// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';

import type { DatabaseDriver } from '../../lib/core/database/driver.js';

import { alignCreatedTextAnchor } from './createNodeAnchorCheck.js';

const body = vi.hoisted(() => ({ content: '' }));

vi.mock('../../lib/core/database/nodeBodyResolution.js', () => ({
  loadNodeBodyResolution: () => ({ status: 'resolved', content: body.content })
}));

function align(originalText: string, from: number) {
  return alignCreatedTextAnchor({} as DatabaseDriver, 'parent', {
    id: 'anchor', kind: 'cloze', locator: { from, originalText, to: from + originalText.length }
  });
}

describe('alignCreatedTextAnchor on a CRLF parent', () => {
  it('stores the occurrence the editor selected, not a nearer copy in stored offsets', () => {
    body.content = 'a\r\nb\r\nc\r\nd\r\nword\r\nword';
    const editorText = body.content.replaceAll('\r\n', '\n');
    const from = body.content.lastIndexOf('word');

    expect(align('word', editorText.lastIndexOf('word'))?.locator)
      .toEqual({ from, originalText: 'word', to: from + 4 });
  });

  it('accepts a selection that spans lines', () => {
    body.content = 'first line\r\nsecond line';

    expect(align('line\nsecond', 6)?.locator)
      .toEqual({ from: 6, originalText: 'line\r\nsecond', to: 18 });
  });
});
