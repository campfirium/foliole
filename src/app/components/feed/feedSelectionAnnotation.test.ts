import { describe, expect, it, vi } from 'vitest';

import { formatFeedTopicContent } from '../../../../lib/core/feed/feedLibrarySave';

import { resolveFeedSaveButtonState } from './feedArticleActions';
import { formatFeedReaderMarkdown } from './FeedArticleReader';
import { locateFeedSelectionInTopic, requestActiveFeedSelectionAnnotation } from './feedSelectionAnnotation';

const item = {
  author: 'Ann', content: 'Alpha beta.\n\nThe cat sat. The cat ran.\n\n## Part\n\nEnd.', imageUrl: null,
  publishedAt: '2026-01-02T00:00:00Z', siteName: 'Site', summary: null, title: 'The cat', url: 'https://a.example/p'
};

describe('locateFeedSelectionInTopic', () => {
  it('selects the same occurrence of the text in the saved Topic, past its header', () => {
    const reader = formatFeedReaderMarkdown(item);
    const topic = formatFeedTopicContent(item);
    const second = reader.indexOf('The cat ran');
    const range = locateFeedSelectionInTopic(reader, { from: second, to: second + 'The cat'.length }, topic, item);
    expect(range).not.toBeNull();
    expect(topic.slice(range!.from, range!.to)).toBe('The cat');
    expect(topic.slice(range!.from)).toMatch(/^The cat ran/);
  });

  it('finds text whose heading level changed on save', () => {
    const reader = formatFeedReaderMarkdown(item);
    const topic = formatFeedTopicContent(item);
    const from = reader.indexOf('End.');
    const range = locateFeedSelectionInTopic(reader, { from, to: from + 4 }, topic, item);
    expect(topic.slice(range!.from, range!.to)).toBe('End.');
  });

  it('keeps the range when the reader already shows the saved Topic', () => {
    const topic = formatFeedTopicContent(item);
    const second = topic.indexOf('The cat ran');
    expect(locateFeedSelectionInTopic(topic, { from: second, to: second + 7 }, topic, item)).toEqual({ from: second, to: second + 7 });
  });

  it('gives up when the text is not in the Topic', () => {
    const reader = formatFeedReaderMarkdown(item);
    const from = reader.indexOf('Alpha');
    expect(locateFeedSelectionInTopic(reader, { from, to: from + 5 }, '# Other\n\nNothing here', item)).toBeNull();
  });
});

describe('requestActiveFeedSelectionAnnotation', () => {
  it('falls through when no Feed reader holds a selection', () => {
    const annotate = vi.fn();
    expect(requestActiveFeedSelectionAnnotation({ annotate, editor: () => null }, 'highlight')).toBe(false);
    expect(annotate).not.toHaveBeenCalled();
  });
});

describe('resolveFeedSaveButtonState', () => {
  const base = { ...item, readwiseNodeId: null } as never as Parameters<typeof resolveFeedSaveButtonState>[0];
  it.each([
    [{ libraryState: 'none', readwiseNodeId: null }, 'save'],
    [{ libraryState: 'saved', readwiseNodeId: null }, 'saved'],
    [{ libraryState: 'trash', readwiseNodeId: 'node-r' }, 'restore'],
    [{ libraryState: 'none', readwiseNodeId: 'node-r' }, 'in_library']
  ] as const)('%o shows %s', (state, expected) => {
    expect(resolveFeedSaveButtonState({ ...base, ...state })).toBe(expected);
  });
});
