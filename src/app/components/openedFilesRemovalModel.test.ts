import { describe, expect, it } from 'vitest';

import type { ExternalLibraryBrowseEntry } from '../../shared/platform/externalLibraryBrowseRepository';

import { OPENED_FILES_FOLDER_ID as folderId, resolveOpenedRowRemoval } from './openedFilesRemovalModel';

function entry(absolutePath: string): ExternalLibraryBrowseEntry {
  return {
    absolutePath, extension: 'md', fileName: absolutePath.split('/').at(-1)!, folderId,
    folderPath: 'Local', modifiedAt: '2026-12-16T00:00:00Z', openingText: null, relativePath: absolutePath, title: absolutePath
  };
}

const entries = {
  [folderId]: [entry('/Users/a/Downloads/one.md'), entry('/Users/a/Downloads/deep/two.md'), entry('/Users/a/Downloads2/three.md')]
};

describe('resolveOpenedRowRemoval', () => {
  it('clears the whole list from the Opened row', () => {
    expect(resolveOpenedRowRemoval({ selection: { folderId, kind: 'folder' } }, entries)).toEqual({ paths: null });
  });

  it('removes only the files under a directory row, including nested ones', () => {
    expect(resolveOpenedRowRemoval({ selection: { directoryPath: 'Users/a/Downloads', folderId, kind: 'directory' } }, entries))
      .toEqual({ paths: ['/Users/a/Downloads/one.md', '/Users/a/Downloads/deep/two.md'] });
  });

  it('offers nothing on rows of other folders', () => {
    expect(resolveOpenedRowRemoval({ selection: { folderId: 'books', kind: 'folder' } }, entries)).toBeUndefined();
    expect(resolveOpenedRowRemoval({ selection: { directoryPath: 'x', folderId: 'books', kind: 'directory' } }, entries)).toBeUndefined();
  });
});
