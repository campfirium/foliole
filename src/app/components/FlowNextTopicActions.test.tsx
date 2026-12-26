import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import type { EditorAdapter, EditorScrollMetrics } from '../../features/editor/adapters/EditorAdapter';
import { renderWithLocalization } from '../../shared/localization/testLocalization';
import { useWorkspaceStore, type WorkspaceState } from '../../store/workspaceStore';
import { createQaNode } from '../../store/workspaceStoreReviewActions.test-support';

import { FlowNextTopicActions } from './FlowNextTopicActions';

const now = '2026-11-06T08:00:00.000Z';
const initial = useWorkspaceStore.getState();
const END = { clientHeight: 500, contentPaddingBottom: 200, scrollHeight: 1200, scrollTop: 700 };
const topic = (id: string, parentNodeId: string | null) => ({ ...createQaNode(id, now), kind: 'topic' as const,
  parentNodeId, reveal: null, review: null });

function createEditor(start: EditorScrollMetrics) {
  let metrics = start;
  let notify = () => {};
  return { adapter: { getScrollMetrics: () => metrics, onScroll: (listener: () => void) => { notify = listener; return () => {}; } } as unknown as EditorAdapter,
    scrollTo: (scrollTop: number) => act(() => { metrics = { ...metrics, scrollTop }; notify(); }) };
}

const readReviewTopic = vi.fn<WorkspaceState['readReviewTopic']>(async () => true);
const dismissReviewTopic = vi.fn<WorkspaceState['dismissReviewTopic']>(async () => true);
beforeEach(() => {
  vi.clearAllMocks();
  useWorkspaceStore.setState({ activeNodeId: 'one', readReviewTopic, dismissReviewTopic, trashedNodeIds: [],
    nodeOrder: ['book', 'one', 'two'], reviewSessionMode: 'recommended',
    nodesById: { book: { ...createQaNode('book', now), kind: 'folder', review: null, reveal: null,
      sequentialReadingEnabled: true, manualChildOrder: ['one', 'two'] }, one: topic('one', 'book'), two: topic('two', 'book') },
    reviewSession: { currentNodeId: 'one', queueNodeIds: [], totalNodeCount: 1, isAnswerRevealed: false,
      daily: { scope: 'a', dayKey: 'day', revision: 1 } } });
});
afterEach(() => act(() => useWorkspaceStore.setState(initial, true)));
const show = (adapter: EditorAdapter | null, nodeId = 'one') =>
  renderWithLocalization(<FlowNextTopicActions editorAdapterRef={{ current: adapter }} nodeId={nodeId} />);

it('appears once the text has ended and hides again above it', () => {
  const editor = createEditor({ ...END, scrollTop: 300 });
  show(editor.adapter);
  expect(screen.queryByRole('button')).not.toBeInTheDocument();
  editor.scrollTo(700);
  expect(screen.getAllByRole('button').map(button => button.textContent)).toEqual(['Read & Next Topic', 'Dismiss & Next Topic']);
  editor.scrollTo(520);
  expect(screen.queryByRole('button')).not.toBeInTheDocument();
});

it('is there at once for a text shorter than the page, even when the editor mounts later', async () => {
  const ref = { current: null as EditorAdapter | null };
  renderWithLocalization(<FlowNextTopicActions editorAdapterRef={ref} nodeId="one" />);
  ref.current = createEditor({ clientHeight: 500, contentPaddingBottom: 200, scrollHeight: 500, scrollTop: 0 }).adapter;
  expect(await screen.findAllByRole('button')).toHaveLength(2);
});

it('passes the next topic to the chosen action', async () => {
  show(createEditor(END).adapter);
  fireEvent.click(screen.getByRole('button', { name: 'Read & Next Topic' }));
  await waitFor(() => expect(readReviewTopic).toHaveBeenCalledWith(expect.any(String), { nextTopicId: 'two' }));
  await waitFor(() => expect(screen.getByRole('button', { name: 'Dismiss & Next Topic' })).toBeEnabled());
  fireEvent.click(screen.getByRole('button', { name: 'Dismiss & Next Topic' }));
  await waitFor(() => expect(dismissReviewTopic).toHaveBeenCalledWith(expect.any(String), { nextTopicId: 'two' }));
});

it.each<[string, () => void]>([
  ['the last section', () => useWorkspaceStore.setState({ trashedNodeIds: ['two'] })],
  ['a Dive', () => useWorkspaceStore.setState(state => ({ reviewSession: { ...state.reviewSession, dive: { id: 'd', topicIds: [],
    mode: 'recommended', phase: 'initial', position: 0, limit: 1, hasWork: true, stop: null } } }))],
  ['items-only mode', () => useWorkspaceStore.setState({ reviewSessionMode: 'review-first' })]
])('stays hidden for %s', (_name, arrange) => {
  arrange();
  show(createEditor(END).adapter);
  expect(screen.queryByRole('button')).not.toBeInTheDocument();
});
