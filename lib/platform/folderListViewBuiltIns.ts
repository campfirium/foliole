import type {
  FolderListField,
  FolderListFieldPart,
  FolderListViewLook
} from './folderListViewLook.js';

export const CARDS_PER_ROW_OPTIONS = [2, 3, 4, 5] as const;
export const DEFAULT_CARDS_PER_ROW = 4;
export const DEFAULT_FOLDER_LIST_IMAGE_RATIO: [number, number] = [3, 4];

export function defaultFolderListFieldPart(field: FolderListField): FolderListFieldPart {
  if (field === 'image') return { field };
  if (field === 'title') return { align: 'left', field, maxLines: 1, style: 'primary' };
  if (field === 'opening') return { align: 'left', field, maxLines: 4, style: 'body' };
  return { align: 'left', field, maxLines: 1, style: 'muted' };
}

export const DEFAULT_FOLDER_LIST_VIEW_ID = 'default';
export const BUILT_IN_FOLDER_LIST_VIEW_IDS = [DEFAULT_FOLDER_LIST_VIEW_ID, 'table', 'cards'] as const;
export type BuiltInFolderListViewId = (typeof BUILT_IN_FOLDER_LIST_VIEW_IDS)[number];

const p = (field: FolderListField, patch?: Partial<Omit<FolderListFieldPart, 'field'>>): FolderListFieldPart => ({
  ...defaultFolderListFieldPart(field),
  ...patch
});

export const BUILT_IN_FOLDER_LIST_VIEWS: Record<BuiltInFolderListViewId, FolderListViewLook> = {
  default: {
    cardsPerRow: DEFAULT_CARDS_PER_ROW,
    columnWidths: {},
    density: 'relaxed',
    imageFit: 'contain',
    imageRatio: DEFAULT_FOLDER_LIST_IMAGE_RATIO,
    imageReserveSpace: true,
    imageShown: false,
    imageSide: 'right',
    imageSource: 'body',
    layout: 'list',
    lines: [
      [p('title'), p('dateImported', { align: 'right' })],
      [p('author'), { text: ' · ' }, p('location')],
      [p('opening')],
      [p('virtuals'), { text: ' · ' }, p('dives'), { text: ' · ' }, p('excerpts'), { text: ' · ' }, p('items'), p('state', { align: 'right' })]
    ],
    name: '',
    sort: null
  },
  table: {
    cardsPerRow: DEFAULT_CARDS_PER_ROW,
    columnWidths: {},
    density: 'normal',
    imageFit: 'contain',
    imageRatio: DEFAULT_FOLDER_LIST_IMAGE_RATIO,
    imageReserveSpace: true,
    imageShown: false,
    imageSide: 'right',
    imageSource: 'body',
    layout: 'table',
    lines: [
      [p('title', { maxLines: 2 })],
      [p('author')],
      [p('location')],
      [p('excerpts', { align: 'right' })],
      [p('items', { align: 'right' })],
      [p('dateSaved', { align: 'right' })]
    ],
    name: '',
    sort: null
  },
  cards: {
    cardsPerRow: 3,
    columnWidths: {},
    density: 'normal',
    imageFit: 'contain',
    imageRatio: [4, 3],
    imageReserveSpace: true,
    imageShown: false,
    imageSide: 'right',
    imageSource: 'body',
    layout: 'cards',
    lines: [
      [p('title', { maxLines: 2, reserveSpace: true })],
      [p('author', { reserveSpace: true })],
      [p('location', { reserveSpace: true })],
      [p('opening', { maxLines: 4, reserveSpace: true })],
      [p('virtuals', { reserveSpace: true }), { text: ' · ' }, p('dives')],
      [p('excerpts', { reserveSpace: true }), { text: ' · ' }, p('items')],
      [p('dateSaved', { reserveSpace: true }), { text: ' · ' }, p('state')]
    ],
    name: '',
    sort: null
  }
};

export function isBuiltInFolderListView(viewId: string): viewId is BuiltInFolderListViewId {
  return Object.hasOwn(BUILT_IN_FOLDER_LIST_VIEWS, viewId);
}
