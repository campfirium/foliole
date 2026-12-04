import { expect, it } from 'vitest';

import type { NativeReadwiseSyncPreviewEntry } from '../../../lib/platform/nativeImportContract';
import { renderWithLocalization } from '../../shared/localization/testLocalization';

import { createReadwiseImportPreview } from './readwiseReaderSettingsTestSupport';
import { ReadwiseSyncPreviewDialog } from './ReadwiseSyncPreviewDialog';

it('does not rebuild a large preview list for each import progress update', () => {
  let rowReads = 0;
  const preview = createReadwiseImportPreview();
  preview.entries = Array.from({ length: 300 }, (_, index): NativeReadwiseSyncPreviewEntry => ({
    destination: 'inbox', detail: null, detected_highlight_count: 0, highlight_type: 'with_highlights',
    open_path: null, source_kind: 'articles', status: 'new',
    get source_path() {
      rowReads += 1;
      return `Article ${index}.md`;
    }
  }));
  const dialog = (processedCount: number) => <ReadwiseSyncPreviewDialog
    error={null} isCancelling={false} isPreviewing={false} isStarting notice={null} open
    onCancel={() => undefined} onStart={() => undefined} preview={preview}
    progress={{ processedCount, status: 'running', totalCount: 300 }}
  />;

  const view = renderWithLocalization(dialog(1));
  expect(rowReads).toBeGreaterThan(0);
  rowReads = 0;
  view.rerender(dialog(2));
  view.rerender(dialog(3));
  expect(rowReads).toBe(0);
});
