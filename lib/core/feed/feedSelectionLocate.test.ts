import { describe, expect, it } from 'vitest';

import { locateFeedSelectionInTopicText } from './feedSelectionLocate.js';

const TOPIC = '---\nsource: x\n---\n# Title\n\nAlpha beta.\n\n## Part\n\nbeta gamma beta.\n';

describe('locateFeedSelectionInTopicText', () => {
  it('maps a reader selection onto the Topic body, skipping frontmatter and title', () => {
    const reader = 'Alpha beta.\n\n# Part\n\nbeta gamma beta.\n';
    const from = reader.indexOf('gamma');
    const range = locateFeedSelectionInTopicText(reader, { from, to: from + 5 }, TOPIC, 0);
    expect(range && TOPIC.slice(range.from, range.to)).toBe('gamma');
  });

  it('picks the same occurrence of repeated text', () => {
    const reader = 'Alpha beta.\n\n# Part\n\nbeta gamma beta.\n';
    const from = reader.lastIndexOf('beta');
    const range = locateFeedSelectionInTopicText(reader, { from, to: from + 4 }, TOPIC, 0);
    expect(range?.from).toBe(TOPIC.lastIndexOf('beta'));
  });

  it('rejects selections inside the reader header and missing text', () => {
    const reader = '# Title\n\nAlpha beta.\n';
    expect(locateFeedSelectionInTopicText(reader, { from: 2, to: 7 }, TOPIC, 9)).toBeNull();
    expect(locateFeedSelectionInTopicText('zzz', { from: 0, to: 3 }, TOPIC, 0)).toBeNull();
  });
});
