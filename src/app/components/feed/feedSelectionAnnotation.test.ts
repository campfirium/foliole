import { describe, expect, it, vi } from 'vitest';

import { formatFeedTopicContent } from '../../../../lib/core/feed/feedLibrarySave';

import { resolveFeedSaveButtonState } from './feedArticleActions';
import { formatFeedReaderMarkdown } from './FeedArticleReader';
import { formatFeedModeMarkdown } from './FeedModeDocument';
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

describe('locateFeedSelectionInTopic in the Feed reader (title, meta line, post)', () => {
  const post = { ...item, summary: 'The cat in brief', title: 'The cat' };
  const meta = 'author: Ann';
  const reader = formatFeedModeMarkdown(post as never);
  const readerBodyStart = formatFeedModeMarkdown({ ...post, content: '' } as never).length;
  const topic = formatFeedTopicContent(post);

  it('counts occurrences in the post only, not in the title or meta line the Topic does not repeat', () => {
    // "The cat" is in the title, the meta line, the summary frontmatter and the body twice.
    const second = reader.indexOf('The cat ran');
    const range = locateFeedSelectionInTopic(reader, { from: second, to: second + 7 }, topic, post, { readerBodyStart });
    expect(topic.slice(range!.from)).toMatch(/^The cat ran/);
    const first = reader.indexOf('The cat sat');
    const firstRange = locateFeedSelectionInTopic(reader, { from: first, to: first + 7 }, topic, post, { readerBodyStart });
    expect(topic.slice(firstRange!.from)).toMatch(/^The cat sat/);
  });

  it('starts after the Topic frontmatter and title, where a summary may repeat the same words', () => {
    const body = reader.indexOf('Alpha beta');
    const range = locateFeedSelectionInTopic(reader, { from: body, to: body + 10 }, topic, post, { readerBodyStart });
    expect(topic.slice(range!.from, range!.to)).toBe('Alpha beta');
    expect(range!.from).toBeGreaterThan(topic.indexOf('# The cat'));
  });

  it('maps a selection across a heading whose level changed on save', () => {
    const from = reader.indexOf('ran.');
    const to = reader.indexOf('End.') + 4;
    const range = locateFeedSelectionInTopic(reader, { from, to }, topic, post, { readerBodyStart });
    expect(topic.slice(range!.from, range!.to)).toBe('ran.\n\n## Part\n\nEnd.');
  });

  it('gives up on a selection that starts in the title or meta line', () => {
    const inMeta = reader.indexOf(meta);
    // A Topic whose text differs from the reader's (images saved locally) is mapped by the post text only.
    expect(locateFeedSelectionInTopic(reader, { from: inMeta, to: inMeta + 7 }, `${topic}\n`, post, { readerBodyStart })).toBeNull();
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
