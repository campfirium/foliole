import { expect, it, vi } from 'vitest';

import type { ExternalLibraryBrowseEntry, ExternalLibraryFolder } from './externalLibraryBrowseModel';
import { buildExternalLibraryDirectoryNodes } from './externalLibraryDirectoryNodes';

const folder = { folderPath: '/library', id: 'folder-1' } as ExternalLibraryFolder;
const entry = (relativePath: string) => ({ relativePath }) as ExternalLibraryBrowseEntry;

function build(entries: ExternalLibraryBrowseEntry[]) {
  const resolveEntryDirectoryPath = vi.fn((relativePath: string) => relativePath.split('/').slice(0, -1).join('/'));
  const nodes = buildExternalLibraryDirectoryNodes(folder, entries, {
    compareNaturalName: (left, right) => left.localeCompare(right),
    normalizeDirectoryPath: (path) => path,
    resolveEntryDirectoryPath,
    resolveFolderDisplayLabel: () => 'library'
  });
  return { nodes, resolveEntryDirectoryPath };
}

it('counts the documents in each directory together with its subdirectories', () => {
  const { nodes } = build(['a/one.md', 'a/b/two.md', 'a/b/three.md', 'ab/four.md', 'root.md'].map(entry));

  expect(nodes.map((node) => [node.directoryPath, node.documentCount, node.hasChildren])).toEqual([
    ['a', 3, true], ['a/b', 2, false], ['ab', 1, false]
  ]);
});

it('reads each document path once however many directories there are', () => {
  const entries = Array.from({ length: 900 }, (_, index) => entry(`dir-${index % 300}/${index}.md`));

  const { nodes, resolveEntryDirectoryPath } = build(entries);

  expect(nodes).toHaveLength(300);
  expect(resolveEntryDirectoryPath).toHaveBeenCalledTimes(entries.length);
});
