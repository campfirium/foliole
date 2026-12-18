import { expect, it } from 'vitest';

import { BUILT_IN_FOLDER_LIST_VIEWS, type FolderListViewLine } from '../../../../lib/platform/folderListViewLook';

import type { FolderListFieldData } from './folderListFields';
import { countFolderListFieldValues, filterNodesByFolderListFields } from './folderListFilters';
import { resolveFolderListLines } from './folderListLines';
import {
  canSaveFolderListLook,
  listFolderListFields,
  withFolderListField,
  withMovedFolderListField,
  withoutFolderListField
} from './folderListViewEdits';
import type { Node } from './nodeTypes';

const lines: FolderListViewLine[] = [
  [{ field: 'image' }], [{ field: 'title' }, { text: ' ' }, { field: 'dateSaved' }], [{ text: 'By ' }, { field: 'author' }]
];

it('leaves out a line whose fields have nothing to show, with the words around them', () => {
  const read = (values: Record<string, string>) => resolveFolderListLines(lines, (field) => values[field] ?? '');
  expect(JSON.stringify(read({ author: 'Mill', title: 'Liberty' }))).toContain('By Mill');
  expect(JSON.stringify(read({ title: 'Liberty' }))).not.toContain('By');
});

it('takes any field out and puts it back, and only refuses to save a view that shows nothing', () => {
  const look = BUILT_IN_FOLDER_LIST_VIEWS.list;
  const bare = listFolderListFields(look.lines).filter((field) => field !== 'image')
    .reduce((left, field) => withoutFolderListField(left, field), look.lines as FolderListViewLine[]);
  expect(canSaveFolderListLook({ ...look, imageShown: false, lines: bare })).toBe(false);
  expect(canSaveFolderListLook({ ...look, imageShown: true, lines: bare })).toBe(true);
  expect(canSaveFolderListLook({ ...look, imageShown: false, lines: withFolderListField(bare, 'title') })).toBe(true);
});

it('moves a column past another one without losing any', () => {
  const before = listFolderListFields(lines);
  const after = listFolderListFields(withMovedFolderListField(lines, 'author', 'title'));
  expect([...after].sort()).toEqual([...before].sort());
  expect(after.indexOf('author')).toBeLessThan(after.indexOf('dateSaved'));
});

const topic = (id: string): Node => ({
  content: '', createdAt: '2026-04-01T00:00:00.000Z', id, kind: 'topic', parentNodeId: 'f',
  reveal: null, review: null, title: `Title ${id}`, updatedAt: '2026-04-01T00:00:00.000Z'
});
const data: FolderListFieldData = {
  excerpts: new Map(), items: new Map(), nodeOpenStateById: {}, nodesById: {}, priorities: new Map([['a', 1], ['b', 1]]), schedule: {}
};

it('combines conditions on different columns and offers a choice for nodes without a value', () => {
  const nodes = [topic('a'), topic('b'), topic('c')];
  const keep = (filters: Parameters<typeof filterNodesByFolderListFields>[1]) => (
    filterNodesByFolderListFields(nodes, filters, data).map((node) => node.id)
  );
  expect(keep({})).toEqual(['a', 'b', 'c']);
  expect(keep({ priority: { values: [''] } })).toEqual(['c']);
  expect(keep({ priority: { values: ['1'] }, title: { contains: 'TITLE B' } })).toEqual(['b']);
  expect(countFolderListFieldValues(nodes, 'priority', data)).toEqual(new Map([['1', 2], ['', 1]]));
});
