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
  withSwitchedFolderListLayout,
  withUpdatedFolderListField,
  withoutFolderListField
} from './folderListViewEdits';
import type { Node } from './nodeTypes';

const lines: FolderListViewLine[] = [
  [{ field: 'image' }],
  [{ align: 'left', field: 'title', maxLines: 1, style: 'primary' }, { align: 'right', field: 'dateSaved', maxLines: 1, style: 'muted' }],
  [{ text: 'By ' }, { align: 'left', field: 'author', maxLines: 1, style: 'muted' }]
];

it('splits left and right pieces solely by each field align property and hides empty fields with their text', () => {
  const read = (values: Record<string, string>) => resolveFolderListLines(lines, (field) => values[field] ?? '');
  const full = read({ author: 'Mill', dateSaved: '2026-05-01', title: 'Liberty' });
  expect(full[1]).toMatchObject({
    kind: 'row',
    left: [{ field: 'title', style: 'primary', text: 'Liberty' }],
    right: [{ field: 'dateSaved', style: 'muted', text: '2026-05-01' }]
  });
  expect(full[2]).toMatchObject({
    kind: 'row',
    left: [{ kind: 'text', text: 'By ' }, { field: 'author', text: 'Mill' }],
    right: []
  });
  expect(read({ title: 'Liberty' })).toHaveLength(2);
});

it('keeps date beside title on the left when its align is changed to left', () => {
  const leftAligned = withUpdatedFolderListField(lines, 'dateSaved', { align: 'left' });
  const resolved = resolveFolderListLines(leftAligned, (field) => (field === 'title' ? 'Liberty' : field === 'dateSaved' ? '2026-05-01' : ''));
  expect(resolved[1]).toMatchObject({
    kind: 'row',
    left: [{ field: 'title', text: 'Liberty' }, { field: 'dateSaved', text: '2026-05-01' }],
    right: []
  });
});

it('treats image as an equal atomic field and refuses to save an empty view', () => {
  const look = BUILT_IN_FOLDER_LIST_VIEWS.default;
  const bare = listFolderListFields(look.lines).reduce((left, field) => withoutFolderListField(left, field), look.lines);
  expect(canSaveFolderListLook({ lines: bare })).toBe(false);
  expect(canSaveFolderListLook({ lines: withFolderListField(bare, 'image') })).toBe(true);
  expect(canSaveFolderListLook({ lines: withFolderListField(bare, 'title') })).toBe(true);
});

it('moves any field including image past another one while preserving field settings', () => {
  const moved = withMovedFolderListField(lines, 'author', 'image');
  expect(listFolderListFields(moved)).toEqual(['author', 'image', 'title', 'dateSaved']);
  expect(moved.flat().find((part) => 'field' in part && part.field === 'dateSaved')).toMatchObject({ align: 'right' });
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

it('preserves reserved empty slots and never emits double separators when middle fields are empty', () => {
  const cardLines: FolderListViewLine[] = [
    [{ align: 'left', field: 'author', maxLines: 1, reserveSpace: true, style: 'muted' }],
    [
      { align: 'left', field: 'dateSaved', maxLines: 1, reserveSpace: true, style: 'muted' },
      { text: ' · ' },
      { align: 'left', field: 'excerpts', maxLines: 1, style: 'muted' },
      { text: ' · ' },
      { align: 'left', field: 'items', maxLines: 1, style: 'muted' },
      { text: ' · ' },
      { align: 'left', field: 'state', maxLines: 1, style: 'muted' }
    ]
  ];
  const resolved = resolveFolderListLines(cardLines, (field) => (
    field === 'dateSaved' ? '2026-11-24' : field === 'state' ? 'Shelved' : ''
  ));
  expect(resolved[0]).toMatchObject({
    kind: 'row',
    left: [{ field: 'author', reserveSpace: true, text: '' }]
  });
  expect(resolved[1]).toMatchObject({
    kind: 'row',
    left: [
      { field: 'dateSaved', text: '2026-11-24' },
      { kind: 'text', text: ' · ' },
      { field: 'state', text: 'Shelved' }
    ]
  });
});

it('switches untouched layout presets to tailored Cards/Table fields while preserving custom fields', () => {
  const defaultList = BUILT_IN_FOLDER_LIST_VIEWS.default;
  const asCards = { ...defaultList, ...withSwitchedFolderListLayout(defaultList, 'cards') };
  expect(asCards.imageShown).toBe(false);
  expect(listFolderListFields(asCards.lines)).toEqual([
    'title', 'author', 'location', 'opening', 'virtuals', 'dives', 'excerpts', 'items', 'dateSaved', 'state'
  ]);

  const asTable = { ...asCards, ...withSwitchedFolderListLayout(asCards, 'table') };
  expect(asTable.imageShown).toBe(false);
  expect(listFolderListFields(asTable.lines)).toEqual(['title', 'author', 'location', 'excerpts', 'items', 'dateSaved']);

  const custom = { ...asTable, lines: withoutFolderListField(asTable.lines, 'author') };
  const customAsList = { ...custom, ...withSwitchedFolderListLayout(custom, 'list') };
  expect(listFolderListFields(customAsList.lines)).toEqual(['title', 'location', 'excerpts', 'items', 'dateSaved']);
});
