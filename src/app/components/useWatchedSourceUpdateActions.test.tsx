import { act, renderHook } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

import { clearRuntimeWatchedSourceUpdate } from '../../shared/platform/nodeSourceRuntimeRepository';

import { useWatchedSourceUpdateActions } from './useWatchedSourceUpdateActions';

vi.mock('../../shared/platform/nodeSourceRuntimeRepository', () => ({ clearRuntimeWatchedSourceUpdate: vi.fn() }));

type Options = { frontmatter?: string; historySave?: { submit: (persist: () => Promise<boolean>) => void } };

function render(args: { saved?: boolean; draft?: string; updated?: string; signature?: string | null }) {
  const clearPanel = vi.fn();
  const onNodeContentChange = vi.fn((_nodeId: string, _content: string, options?: Options) => {
    options?.historySave?.submit(async () => args.saved ?? true);
  });
  const hook = renderHook(() => useWatchedSourceUpdateActions({
    clearPanel,
    props: { onNodeContentChange } as never,
    sourceUpdateDraftRef: { current: { baseContent: 'Old', content: args.draft ?? 'Old', nodeId: 'topic-1' } },
    sourceUpdatePreview: { value: { sourceNodeId: 'topic-1', updatedContent: args.updated ?? 'From file',
      ...(args.signature === null ? {} : { sourceSignature: 'v2' }) } } as never
  }));
  return { actions: () => hook.result.current!, clearPanel, hook, onNodeContentChange };
}

beforeEach(() => { vi.mocked(clearRuntimeWatchedSourceUpdate).mockClear(); });

it('writes the file text, then clears the notice for that version', async () => {
  const view = render({ updated: '---\ntags: a\n---\nFrom file' });
  await act(() => view.actions().accept());
  expect(view.onNodeContentChange).toHaveBeenCalledWith('topic-1', 'From file',
    expect.objectContaining({ frontmatter: '---\ntags: a\n---\n' }));
  expect(clearRuntimeWatchedSourceUpdate).toHaveBeenCalledWith('topic-1', 'v2');
  expect(view.clearPanel).toHaveBeenCalled();
});

it('keeps the panel and the notice when the body does not save', async () => {
  const view = render({ saved: false });
  await act(() => view.actions().accept());
  expect(clearRuntimeWatchedSourceUpdate).not.toHaveBeenCalled();
  expect(view.clearPanel).not.toHaveBeenCalled();
});

it('dismisses without taking the file text but keeps the user\'s own edits', async () => {
  const view = render({ draft: 'Old plus my note' });
  await act(() => view.actions().dismiss());
  expect(view.onNodeContentChange).toHaveBeenCalledWith('topic-1', 'Old plus my note');
  expect(clearRuntimeWatchedSourceUpdate).toHaveBeenCalledWith('topic-1', 'v2');
  expect(view.clearPanel).toHaveBeenCalled();
});

it('offers nothing for updates that are not from a watched folder', () => {
  expect(render({ signature: null }).hook.result.current).toBeNull();
});
