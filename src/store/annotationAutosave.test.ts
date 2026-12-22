import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { createAnnotationAutosave, UNPLACED_ANNOTATION } from './annotationAutosave';
import { savePendingAnnotations } from './pendingAnnotationSaves';
import { createInitialWorkspaceState, useWorkspaceStore } from './workspaceStore';

const STAMP = '2026-12-22T00:00:00.000Z';
const updateNodeContent = vi.fn(async (nodeId: string, content: string) => {
  useWorkspaceStore.setState((state) => ({ nodesById: { ...state.nodesById, [nodeId]: { ...state.nodesById[nodeId]!, content } } }));
  return true;
});

function node(id: string, content: string, parentNodeId: string | null = null) {
  return { anchorLink: null, content, createdAt: STAMP, id, kind: 'topic', parentNodeId, reveal: null, review: null, title: id, updatedAt: STAMP };
}

/** A store-like create: the highlight exists once the returned promise settles. */
const create = vi.fn(async (note: string): Promise<string | null> => {
  useWorkspaceStore.setState((state) => ({ nodesById: { ...state.nodesById, made: node('made', `Text\n※ ${note}`, 'topic') } }) as never);
  return 'made';
});
const content = (id = 'made') => useWorkspaceStore.getState().nodesById[id]?.content;

beforeEach(() => {
  vi.useFakeTimers();
  create.mockClear();
  updateNodeContent.mockClear();
  useWorkspaceStore.setState({
    ...createInitialWorkspaceState(new Date(STAMP)),
    nodesById: { old: node('old', 'Text\n※ Before', 'topic'), topic: node('topic', 'Text') } as never,
    updateNodeContent
  });
});

afterEach(async () => {
  await savePendingAnnotations();
  vi.useRealTimers();
});

it('makes one highlight from the first words and keeps writing into it', async () => {
  const autosave = createAnnotationAutosave({ parentNodeId: 'topic' });
  autosave.change('M', create);
  autosave.change('My', create);
  autosave.change('My note', create);
  await vi.advanceTimersByTimeAsync(1000);
  expect(create).toHaveBeenCalledExactlyOnceWith('M');
  expect(content()).toBe('Text\n※ My note');
});

it('takes the note away and keeps the highlight when its text is emptied', async () => {
  const autosave = createAnnotationAutosave({ nodeId: 'old', note: 'Before' });
  autosave.change('', create);
  await autosave.flush();
  expect(content('old')).toBe('Text');
  expect(create).not.toHaveBeenCalled();
});

it('changes only the note of an image excerpt', async () => {
  const image = '![Cover](asset://cover.png)';
  useWorkspaceStore.setState({ nodesById: { image: node('image', `${image}\n※ First thought`, 'topic') } as never });
  const autosave = createAnnotationAutosave({ nodeId: 'image', note: 'First thought' });
  autosave.change('Revised thought', create);
  await autosave.flush();
  expect(updateNodeContent).toHaveBeenCalledExactlyOnceWith('image', `${image}\n※ Revised thought`, { preserveTitle: true });
});

it('makes nothing from blank text and writes nothing when the text is back where it was', async () => {
  const blank = createAnnotationAutosave({ parentNodeId: 'topic' });
  blank.change('  ', create);
  await blank.flush();
  const same = createAnnotationAutosave({ nodeId: 'old', note: 'Before' });
  same.change('Before!', create);
  same.change('Before', create);
  await vi.advanceTimersByTimeAsync(1000);
  expect(create).not.toHaveBeenCalled();
  expect(updateNodeContent).not.toHaveBeenCalled();
});

it('tries again with the newest text and reports the wait to whoever is closing the app', async () => {
  create.mockResolvedValueOnce(null).mockResolvedValueOnce(null);
  const autosave = createAnnotationAutosave({ parentNodeId: 'topic' });
  autosave.change('First', create);
  await vi.advanceTimersByTimeAsync(0);
  expect(await savePendingAnnotations()).toBe(false);
  autosave.change('First and more', create);
  expect(create).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(5000);
  expect(create).toHaveBeenLastCalledWith('First and more');
  expect(content()).toBe('Text\n※ First and more');
  expect(await savePendingAnnotations()).toBe(true);
  expect(create).toHaveBeenCalledTimes(3);
});

it('stops trying once the passage cannot be marked or its topic is gone', async () => {
  const unplaced = vi.fn(() => UNPLACED_ANNOTATION);
  createAnnotationAutosave({ parentNodeId: 'topic' }).change('Lost place', unplaced);
  const refused = vi.fn(async () => null);
  createAnnotationAutosave({ parentNodeId: 'topic' }).change('Topic goes', refused);
  await vi.advanceTimersByTimeAsync(0);
  useWorkspaceStore.setState({ nodesById: {} });
  await vi.advanceTimersByTimeAsync(120_000);
  expect(unplaced).toHaveBeenCalledOnce();
  expect(refused).toHaveBeenCalledTimes(2);
});
