import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';

import type { RuntimeTextImportResult } from '../../shared/platform/importExecutionRuntimeRepository';
import { toRuntimeTextImportResult } from '../../shared/platform/importRuntimePayloads';
import { notifyFormalImportSkippedImages } from '../hooks/formalImportSkippedImagesNotice';

import { FormalImportSkippedImagesDialog } from './FormalImportSkippedImagesDialog';

function importResult(suggestPackage: boolean): RuntimeTextImportResult {
  return toRuntimeTextImportResult({
    content_fingerprint: 'c', degraded_reason: 'degraded', duplicate_semantic: 'new', failure_reason: null,
    import_id: 'i', imported_at: '2026-11-30T00:00:00.000Z', node_id: 'n', provider: 'desktop_text_file',
    result_status: 'degraded', source_fingerprint: 's', source_kind: 'markdown', source_locator: '/b/one.md',
    source_name: 'one.md',
    skipped_images: [
      { source_name: 'one.md', suggest_package: suggestPackage, images: [{ path: 'images/a.png', reason: 'missing' }] },
      { source_name: 'two.md', suggest_package: false, images: [{ path: 'b.svg', reason: 'unsupported' }] }
    ]
  })!;
}

afterEach(cleanup);

it('lists the images each document lacks, with the zip advice only when it helps', async () => {
  render(<FormalImportSkippedImagesDialog />);
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.queryByText('Some images were not imported')).toBeNull();

  act(() => notifyFormalImportSkippedImages(importResult(true)));
  expect(await screen.findByText('Some images were not imported')).toBeTruthy();
  expect(screen.getByText('one.md')).toBeTruthy();
  expect(screen.getByText('images/a.png — not found')).toBeTruthy();
  expect(screen.getByText('b.svg — unsupported format or too large')).toBeTruthy();
  expect(screen.getByText(/in one \.zip/)).toBeTruthy();

  fireEvent.click(screen.getByRole('button', { name: 'Close' }));
  expect(screen.queryByText('one.md')).toBeNull();

  act(() => notifyFormalImportSkippedImages(importResult(false)));
  expect(await screen.findByText('two.md')).toBeTruthy();
  expect(screen.queryByText(/in one \.zip/)).toBeNull();
});
