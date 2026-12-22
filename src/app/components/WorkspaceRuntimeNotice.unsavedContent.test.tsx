import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { clearAppRuntimeNotice, showAppRuntimeNotice } from '../../shared/ui/AppRuntimeNotice';
import { markContentSaveFailed, markContentSaveSettled } from '../../store/unsavedContentStatus';
import { retryUnsavedContentNow } from '../../store/workspaceStoreContentRuntimePersist';

import { WorkspaceRuntimeNotice } from './WorkspaceRuntimeNotice';

vi.mock('../../store/workspaceStoreContentRuntimePersist', () => ({ retryUnsavedContentNow: vi.fn() }));

const MESSAGE = 'Your latest changes aren’t saved yet. Retrying automatically.';

beforeEach(() => vi.useFakeTimers());

afterEach(() => {
  act(() => markContentSaveSettled('topic'));
  vi.useRealTimers();
});

function failFor(ms: number) {
  act(() => {
    markContentSaveFailed('topic');
    vi.advanceTimersByTime(ms);
    markContentSaveFailed('topic');
  });
}

it('stays quiet while the first retries may still store the content', () => {
  render(<WorkspaceRuntimeNotice />);
  failFor(1_000);
  expect(screen.queryByText(MESSAGE)).not.toBeInTheDocument();
});

it('stays until the content is stored and offers a retry', () => {
  render(<WorkspaceRuntimeNotice />);
  failFor(3_000);
  act(() => vi.advanceTimersByTime(120_000));
  expect(screen.getByText(MESSAGE)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Retry now' }));
  expect(retryUnsavedContentNow).toHaveBeenCalledOnce();
  expect(screen.getByText(MESSAGE)).toBeInTheDocument();
  act(() => markContentSaveSettled('topic'));
  expect(screen.queryByText(MESSAGE)).not.toBeInTheDocument();
});

it('returns after another notice has used its place', () => {
  render(<WorkspaceRuntimeNotice />);
  failFor(3_000);
  let id: number | null = null;
  act(() => { id = showAppRuntimeNotice('Copied', 'success'); });
  expect(screen.queryByText(MESSAGE)).not.toBeInTheDocument();
  act(() => clearAppRuntimeNotice(id!));
  expect(screen.getByText(MESSAGE)).toBeInTheDocument();
});
