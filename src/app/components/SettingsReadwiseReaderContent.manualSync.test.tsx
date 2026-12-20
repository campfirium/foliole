import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

import type { NativeReadwiseImportRunResult } from '../../../lib/platform/nativeImportContract';
import { renderWithLocalization } from '../../shared/localization/testLocalization';
import { useWorkspaceStore } from '../../store/workspaceStore';

import { createReadwiseImportSources } from './importSourceWorkspaceModel';
import {
  createDeferredReadwiseImportRunResult,
  createEnabledReadwiseConfig,
  createReadwiseImportPreview,
  createReadwiseImportRunResult
} from './readwiseReaderSettingsTestSupport';
import { SettingsReadwiseReaderContent } from './SettingsReadwiseReaderContent';
import type { ReadwiseSetupPayload } from './useReadwiseSetupController';

const { inspectReadwiseReaderSetup, onReadwiseReaderImportProgress, onWorkspaceContentChanged } = vi.hoisted(() => ({
  inspectReadwiseReaderSetup: vi.fn(),
  onReadwiseReaderImportProgress: vi.fn(),
  onWorkspaceContentChanged: vi.fn()
}));

vi.mock('./readwiseReaderSetupInspection', () => ({
  inspectReadwiseReaderSetup
}));

vi.mock('../../shared/platform/runtimeShellEvents', () => ({
  onReadwiseReaderImportProgress,
  onWorkspaceContentChanged
}));

beforeEach(() => {
  inspectReadwiseReaderSetup.mockReset();
  onReadwiseReaderImportProgress.mockReset();
  onReadwiseReaderImportProgress.mockResolvedValue(null);
  onWorkspaceContentChanged.mockReset();
  onWorkspaceContentChanged.mockResolvedValue(null);
  vi.restoreAllMocks();
});

type RunSync = (input: ReadwiseSetupPayload) => Promise<NativeReadwiseImportRunResult | null>;

function renderManualSyncHarness(onRunSync: RunSync) {
  renderWithLocalization(
    <SettingsReadwiseReaderContent
      config={createEnabledReadwiseConfig()}
      onPreviewSync={vi.fn().mockResolvedValue(createReadwiseImportPreview())}
      onRunSync={onRunSync}
      onSave={vi.fn()}
      readwiseRootPath="/Readwise"
      readwiseSources={createReadwiseImportSources('/Readwise')}
    />
  );
}

it('keeps manual Readwise sync status compact while running', async () => {
  const runResult = createDeferredReadwiseImportRunResult();
  const rehydrate = vi.spyOn(useWorkspaceStore.persist, 'rehydrate').mockResolvedValue();
  renderManualSyncHarness(() => runResult.promise);

  fireEvent.click(screen.getByRole('button', { name: 'Sync now' }));
  await waitFor(() => {
    expect(screen.getByRole('button', { name: 'Syncing…' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Syncing…' })).toHaveAttribute('aria-busy', 'true');
  });
  expect(screen.getByRole('status')).toHaveTextContent('Syncing Readwise sources...');
  expect(onReadwiseReaderImportProgress).toHaveBeenCalled();
  expect(screen.getByRole('status')).not.toHaveTextContent(/pending|Sample source topic|\d+\/\d+/u);

  runResult.resolve(createReadwiseImportRunResult());
  await waitFor(() => {
    expect(screen.getByText('Readwise sync completed.')).toBeInTheDocument();
  });
  expect(rehydrate).toHaveBeenCalledTimes(1);
});

it('uses the shared fixed action size for folder sync without cleanup', () => {
  renderManualSyncHarness(vi.fn());

  expect(screen.getByRole('button', { name: 'Sync now' })).toHaveClass('min-w-36', 'min-h-8');
  expect(screen.queryByRole('button', { name: 'Clean up...' })).not.toBeInTheDocument();
});

it('shows failed Readwise source details after manual sync', async () => {
  const onRunSync: RunSync = async () => ({
    completed_at: '2026-05-11T00:01:00.000Z',
    entry_count: 1,
    failed_count: 1,
    failed_sources: [
      {
        reason: 'permission denied',
        source_kind: 'tweets',
        source_path: '/Readwise/Full Document Contents/Tweets'
      }
    ],
    imported_count: 1,
    source_count: 4,
    skipped_count: 0,
    status: 'failed'
  });
  renderManualSyncHarness(onRunSync);

  fireEvent.click(screen.getByRole('button', { name: 'Sync now' }));

  await waitFor(() => {
    expect(screen.getByText('Some Readwise sources could not be synced.')).toBeInTheDocument();
  });
  expect(
    screen.getByText('/Readwise/Full Document Contents/Tweets: permission denied')
  ).toBeInTheDocument();
});

it('does not present unchanged scanned Readwise sources as synced topics', async () => {
  const rehydrate = vi.spyOn(useWorkspaceStore.persist, 'rehydrate').mockResolvedValue();
  const onRunSync: RunSync = async () => ({
    completed_at: '2026-05-11T00:01:00.000Z',
    entry_count: 30,
    failed_count: 0,
    imported_count: 0,
    source_count: 30,
    skipped_count: 30,
    status: 'completed'
  });
  renderManualSyncHarness(onRunSync);

  fireEvent.click(screen.getByRole('button', { name: 'Sync now' }));

  await waitFor(() => {
    expect(screen.getByText('No new or changed Readwise sources.')).toBeInTheDocument();
  });
  expect(screen.queryByText('Synced 30 Readwise source topics.')).not.toBeInTheDocument();
  expect(rehydrate).not.toHaveBeenCalled();
});
