import { describe, expect, it } from 'vitest';

import {
  hasVisibleTitleHeading,
  shouldReserveNodeTitleSlot
} from './nodeTitleSlot';

const node = { id: 'node-1', kind: 'topic', parentNodeId: null };

describe('nodeTitleSlot', () => {
  it('treats a body H1 as the visible title', () => {
    expect(hasVisibleTitleHeading('# Article title\n\nBody')).toBe(true);
  });

  it('does not reserve title space when a visible H1 exists', () => {
    expect(shouldReserveNodeTitleSlot({
      content: '# Article title\n\nBody',
      node,
      nodesById: { [node.id]: node }
    })).toBe(false);
  });

  it.each([
    ['a blank line', '\n# Article title\n\nBody'],
    ['Windows blank lines', '\r\n \r\n# Article title\r\n\r\nBody']
  ])('does not reserve title space when only %s stands above the H1', (_name, content) => {
    expect(shouldReserveNodeTitleSlot({
      content,
      node,
      nodesById: { [node.id]: node }
    })).toBe(false);
  });

  it('reserves title space when the body has no H1', () => {
    expect(shouldReserveNodeTitleSlot({
      content: 'Body only',
      node,
      nodesById: { [node.id]: node }
    })).toBe(true);
  });
});
