import { describe, expect, it } from 'vitest';

import { createPreparedDesktopTextImport } from '../../lib/core/import/fingerprint';
import { extractUniqueLevelOneHeading, resolveImportedNodeTitle } from '../../lib/core/import/importedNodeTitle';

describe('importedNodeTitle', () => {
  it('uses the unique level-one heading even when the file-name strategy is selected', () => {
    expect(
      resolveImportedNodeTitle({
        content: '# Imported title\n\nBody',
        sourceName: 'Daily/note.md',
        titleStrategy: 'file_name'
      })
    ).toBe('Imported title');
  });

  it('falls back to the source name without extension when there is no unique h1', () => {
    expect(
      resolveImportedNodeTitle({
        content: 'Body only',
        sourceName: 'Daily/note.md',
        titleStrategy: 'file_name'
      })
    ).toBe('Daily/note');
  });

  it('falls back to the file name when there are multiple level-one headings', () => {
    expect(extractUniqueLevelOneHeading('# One\n\n# Two')).toBeNull();
    expect(
      resolveImportedNodeTitle({
        content: '# One\n\n# Two',
        sourceName: 'note.md',
        titleStrategy: 'heading'
      })
    ).toBe('note');
  });

  it.each([
    ['clipboard://text/now', 'Version 1.5 is out'],
    ['capture://text/now', 'https://example.com'],
    ['clipboard://text/now', 'A long preview that was cut...']
  ])('keeps the whole text preview from %s as the title', (filePath, sourceName) => {
    const record = createPreparedDesktopTextImport({
      content: 'Body without a heading',
      fileName: sourceName,
      filePath,
      importedAt: '2026-12-26T00:00:00.000Z',
      kind: 'text',
      titleStrategy: 'heading'
    });
    expect(record.nodeTitle).toBe(sourceName);
  });
});
