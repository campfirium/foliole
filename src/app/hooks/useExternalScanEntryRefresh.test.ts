import { act, renderHook, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';

import type { RuntimeExternalFolderScans } from '../../shared/platform/external/externalFolderScanRepository';
import type { ExternalLibraryBrowseEntry } from '../../shared/platform/externalLibraryBrowseRepository';

import { useExternalScanEntryRefresh } from './useExternalScanEntryRefresh';

const mocks = vi.hoisted(() => ({
  listener: null as null | ((scans: unknown) => void),
  load: vi.fn()
}));

vi.mock('../../shared/platform/external/externalFolderScanRepository', () => ({
  subscribeRuntimeExternalFolderScans: (listener: (scans: unknown) => void) => {
    mocks.listener = listener;
    return () => { mocks.listener = null; };
  }
}));
vi.mock('../../shared/platform/externalLibraryBrowseRepository', () => ({ loadExternalLibraryBrowseEntries: mocks.load }));

const entries = (count: number) => Array.from({ length: count }, (_, index) =>
  ({ absolutePath: `/docs/${index}.md` }) as ExternalLibraryBrowseEntry);

function renderList(initial: ExternalLibraryBrowseEntry[]) {
  return renderHook(() => {
    const [byFolder, setByFolder] = useState<Record<string, ExternalLibraryBrowseEntry[] | undefined>>({ docs: initial });
    useExternalScanEntryRefresh(byFolder, setByFolder);
    return byFolder;
  });
}

async function report(completed: number) {
  const scans: RuntimeExternalFolderScans = new Map([['docs', { completed, stage: 'read', total: 3000 }]]);
  await act(async () => { mocks.listener?.(scans); });
}

beforeEach(() => { mocks.load.mockReset(); });

it('fills an empty folder while it is first scanned, reloading less often as it grows', async () => {
  mocks.load.mockResolvedValueOnce(entries(50)).mockResolvedValueOnce(entries(100));
  const view = renderList([]);

  await report(20);
  expect(mocks.load).not.toHaveBeenCalled();
  await report(60);
  await waitFor(() => expect(view.result.current.docs).toHaveLength(50));
  await report(100);
  expect(mocks.load).toHaveBeenCalledTimes(1);
  await report(130);
  await waitFor(() => expect(view.result.current.docs).toHaveLength(100));
});

it('leaves a fully listed folder alone while it is reread', async () => {
  renderList(entries(3000));

  await report(1500);

  expect(mocks.load).not.toHaveBeenCalled();
});
