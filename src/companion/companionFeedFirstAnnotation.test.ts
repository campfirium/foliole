import { beforeEach, expect, it, vi } from 'vitest';

import { annotateFeedPostFirst, FeedAnnotationLocateError } from './companionFeedFirstAnnotation';
import type { CompanionFeedWorkspaceSync } from './CompanionFeedTopicReader';

const mocks = vi.hoisted(() => ({
  annotate: vi.fn(async () => 'annotation-1'),
  save: vi.fn(async () => ({ nodeId: 'topic-1', status: 'created' })),
  topic: { content: '---\nsource: x\n---\n# Rivers\n\nAlpha beta.\n\n## Part\n\nbeta gamma beta.\n' } as { content: string } | null
}));
vi.mock('../shared/platform/companion/runtime/companionFeed', () => ({ saveCompanionFeedItem: mocks.save }));
vi.mock('../shared/platform/companion/runtime/iosCompanionDatabaseBootstrap', () => ({
  getIosCompanionDatabaseOwner: () => ({ readInteractiveSnapshot: async () => mocks.topic })
}));
vi.mock('../../lib/core/database/companionNodeDocumentRead', () => ({ loadCompanionNodeDocument: vi.fn() }));
vi.mock('./companionSelectionAnnotationController', () => ({ createCompanionSelectionAnnotationHandler: () => mocks.annotate }));

const post = 'Alpha beta.\n\n# Part\n\nbeta gamma beta.\n';
const refresh = vi.fn(async () => undefined);
const workspaceSync = { refreshAfterMutation: refresh } as unknown as CompanionFeedWorkspaceSync;
const payloadFor = (needle: string, nth = 0) => {
  let from = -1;
  for (let i = 0; i <= nth; i += 1) from = post.indexOf(needle, from + 1);
  return { entries: [{ range: { from, to: from + needle.length } }] } as never;
};

beforeEach(() => { mocks.annotate.mockClear(); refresh.mockClear(); mocks.topic = { content: '---\nsource: x\n---\n# Rivers\n\nAlpha beta.\n\n## Part\n\nbeta gamma beta.\n' }; });

it('saves the post, finds the selected passage in the Topic and annotates it there', async () => {
  const nodeId = await annotateFeedPostFirst({ kind: 'highlight', payload: payloadFor('gamma'), postContent: post, postId: 'p1', workspaceSync });
  expect(nodeId).toBe('annotation-1');
  expect(mocks.save).toHaveBeenCalledWith('p1');
  expect(refresh).toHaveBeenCalled();
  const [kind, payload] = mocks.annotate.mock.calls[0] as unknown as [string, { parentNodeId: string; selectionText: string; entries: Array<{ range: { from: number } }> }];
  expect(kind).toBe('highlight');
  expect(payload.parentNodeId).toBe('topic-1');
  expect(payload.selectionText).toBe('gamma');
  expect(payload.entries[0]!.range.from).toBe(mocks.topic!.content.indexOf('gamma'));
});

it('picks the same repeat of the text in the Topic', async () => {
  await annotateFeedPostFirst({ kind: 'cloze', payload: payloadFor('beta', 2), postContent: post, postId: 'p1', workspaceSync });
  const payload = (mocks.annotate.mock.calls[0] as unknown as [string, unknown])[1] as { entries: Array<{ range: { from: number } }> };
  expect(payload.entries[0]!.range.from).toBe(mocks.topic!.content.lastIndexOf('beta'));
});

it('reports a passage that cannot be found without annotating', async () => {
  mocks.topic = { content: '# Rivers\n\nunrelated\n' };
  await expect(annotateFeedPostFirst({ kind: 'highlight', payload: payloadFor('gamma'), postContent: post, postId: 'p1', workspaceSync }))
    .rejects.toBeInstanceOf(FeedAnnotationLocateError);
  expect(mocks.annotate).not.toHaveBeenCalled();
});

it('annotates a post brought back from the Trash the same way', async () => {
  mocks.save.mockResolvedValueOnce({ nodeId: 'topic-1', status: 'restored' });
  await annotateFeedPostFirst({ kind: 'note', note: 'why', payload: payloadFor('gamma'), postContent: post, postId: 'p1', workspaceSync });
  expect(mocks.annotate).toHaveBeenCalledWith('note', expect.objectContaining({ parentNodeId: 'topic-1' }), 'why');
});
