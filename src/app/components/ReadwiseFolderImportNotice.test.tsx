import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

import { renderWithLocalization } from '../../shared/localization/testLocalization';

const runtime = vi.hoisted(() => ({ dismiss: vi.fn(), load: vi.fn() }));
vi.mock('../../shared/platform/runtime', () => ({ isDesktopRuntime: () => true }));
vi.mock('../../shared/platform/import/readwiseFolderImportNoticeRuntimeRepository', () => ({
  dismissReadwiseFolderImportNoticeInRuntime: runtime.dismiss,
  loadReadwiseFolderImportNoticeFromRuntime: runtime.load
}));

import { ReadwiseFolderImportNotice } from './ReadwiseFolderImportNotice';

const TITLE = 'Readwise no longer imports through an Obsidian folder';

beforeEach(() => {
  runtime.dismiss.mockReset().mockResolvedValue(undefined);
  runtime.load.mockReset().mockResolvedValue(true);
});

it('stays closed when there is nothing to announce', async () => {
  runtime.load.mockResolvedValue(false);
  renderWithLocalization(<ReadwiseFolderImportNotice onOpenReadwiseSettings={vi.fn()} />);
  await waitFor(() => expect(runtime.load).toHaveBeenCalledOnce());
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

it('records that it was read without opening settings', async () => {
  const open = vi.fn();
  renderWithLocalization(<ReadwiseFolderImportNotice onOpenReadwiseSettings={open} />);
  expect(await screen.findByRole('dialog', { name: TITLE })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Got it' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(runtime.dismiss).toHaveBeenCalledOnce();
  expect(open).not.toHaveBeenCalled();
});

it('opens the Readwise settings and does not come back', async () => {
  const open = vi.fn();
  renderWithLocalization(<ReadwiseFolderImportNotice onOpenReadwiseSettings={open} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Open Readwise settings' }));
  expect(open).toHaveBeenCalledOnce();
  expect(runtime.dismiss).toHaveBeenCalledOnce();
});
