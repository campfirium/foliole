import { FOLDER_LIST_SORT_MEMORY_KEYS, type FolderListSortMemoryEntry } from './folderListSortMemoryContract.js';

export const FOLDER_LIST_LAYOUTS = ['list', 'table', 'cards'] as const;
export type FolderListLayout = (typeof FOLDER_LIST_LAYOUTS)[number];

export const FOLDER_LIST_FIELDS = [
  'image', 'title', 'author', 'opening', 'dateSaved', 'dateImported', 'dateLastOpened', 'state', 'excerpts', 'items',
  'reads', 'lastHandled', 'nextAt', 'priority'
] as const;
export type FolderListField = (typeof FOLDER_LIST_FIELDS)[number];
/** A view is a few lines of fields with plain text between them. All layouts share the same lines. */
export type FolderListViewPart = { field: FolderListField } | { text: string };
export type FolderListViewLine = FolderListViewPart[];

export const CARDS_PER_ROW_OPTIONS = [2, 3, 4, 5] as const;
export const DEFAULT_CARDS_PER_ROW = 4;
const MAX_LINES = 20;
const MAX_PARTS = 40;
const MAX_TEXT_LENGTH = 200;
const MAX_NAME_LENGTH = 60;
export const FOLDER_LIST_IMAGE_RATIO_MAX = 100;

export interface FolderListViewLook {
  cardsPerRow: number;
  /** Width and height; null keeps each image's own shape. */
  imageRatio: [number, number] | null;
  imageShown: boolean;
  imageSide: 'left' | 'right';
  imageSource: 'body' | 'property';
  layout: FolderListLayout;
  lines: FolderListViewLine[];
  /** Empty for a built-in view that keeps its own translated name. */
  name: string;
  /** Null follows the folder's usual order. */
  sort: FolderListSortMemoryEntry | null;
}

const field = (name: FolderListField): FolderListViewPart => ({ field: name });
const DOT: FolderListViewPart = { text: ' · ' };
const BASE_LOOK = {
  cardsPerRow: DEFAULT_CARDS_PER_ROW, imageRatio: null, imageShown: false, imageSide: 'right', imageSource: 'body',
  name: '', sort: null
} as const;

export const BUILT_IN_FOLDER_LIST_VIEWS = {
  list: {
    ...BASE_LOOK, layout: 'list',
    lines: [[field('image')], [field('title'), field('dateImported')], [field('opening')], [field('author')]]
  },
  cards: {
    ...BASE_LOOK, imageShown: true, layout: 'cards',
    lines: [[field('image')], [field('title')], [field('author')], [field('opening')]]
  },
  table: {
    ...BASE_LOOK, layout: 'table',
    lines: [[field('image')], [field('title')],
      [field('author'), DOT, field('state'), DOT, field('excerpts'), DOT, field('items'), DOT, field('dateSaved')]]
  }
} satisfies Record<FolderListLayout, FolderListViewLook>;

export const BUILT_IN_FOLDER_LIST_VIEW_IDS = ['list', 'cards', 'table'] as const;
export type BuiltInFolderListViewId = (typeof BUILT_IN_FOLDER_LIST_VIEW_IDS)[number];

export function isBuiltInFolderListView(viewId: string): viewId is BuiltInFolderListViewId {
  return Object.hasOwn(BUILT_IN_FOLDER_LIST_VIEWS, viewId);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function oneOf<T>(options: readonly T[], value: unknown, fallback: T): T {
  return options.find((option) => option === value) ?? fallback;
}

function parseRatio(value: unknown): [number, number] | null {
  if (!Array.isArray(value) || value.length !== 2) return null;
  const valid = value.every((side) => Number.isFinite(side) && side >= 1 && side <= FOLDER_LIST_IMAGE_RATIO_MAX);
  return valid ? [Number(value[0]), Number(value[1])] : null;
}

function parseSort(value: unknown): FolderListSortMemoryEntry | null {
  if (!isRecord(value)) return null;
  const key = FOLDER_LIST_SORT_MEMORY_KEYS.find((option) => option === value.key);
  const direction = value.direction;
  return key && (direction === 'asc' || direction === 'desc') ? { direction, key } : null;
}

function isSeparator(part: FolderListViewPart | undefined) {
  return Boolean(part && 'text' in part && /^[\s·|,，、/—-]*$/u.test(part.text));
}

function trimSeparators(line: FolderListViewLine) {
  let start = 0;
  let end = line.length;
  while (start < end && isSeparator(line[start])) start += 1;
  while (end > start && isSeparator(line[end - 1])) end -= 1;
  return line.slice(start, end);
}

/** Keeps each field once, drops fields another version wrote, and gives the image a line of its own. */
export function normalizeFolderListViewLines(value: unknown): FolderListViewLine[] {
  const seen = new Set<FolderListField>();
  const lines: FolderListViewLine[] = [];
  for (const rawLine of Array.isArray(value) ? value.slice(0, MAX_LINES) : []) {
    let line: FolderListViewLine = [];
    for (const raw of Array.isArray(rawLine) ? rawLine.slice(0, MAX_PARTS) : []) {
      if (!isRecord(raw)) continue;
      const known = FOLDER_LIST_FIELDS.find((option) => option === raw.field);
      if (known === 'image' && !seen.has(known)) {
        lines.push(trimSeparators(line), [field('image')]);
        line = [];
        seen.add(known);
      } else if (known && !seen.has(known)) {
        line.push(field(known));
        seen.add(known);
      } else if (typeof raw.text === 'string' && raw.text) {
        line.push({ text: raw.text.slice(0, MAX_TEXT_LENGTH) });
      }
    }
    lines.push(line.some((part) => 'field' in part) ? line : trimSeparators(line));
  }
  const kept = lines.filter((line) => line.length > 0);
  return seen.has('image') ? kept : [[field('image')], ...kept];
}

export function normalizeFolderListViewLook(viewId: string, value: unknown): FolderListViewLook {
  const source = isRecord(value) ? value : {};
  const builtIn = isBuiltInFolderListView(viewId) ? BUILT_IN_FOLDER_LIST_VIEWS[viewId] : null;
  const layout = oneOf(FOLDER_LIST_LAYOUTS, source.layout, builtIn?.layout ?? 'list');
  const base: FolderListViewLook = builtIn ?? BUILT_IN_FOLDER_LIST_VIEWS[layout];
  return {
    cardsPerRow: oneOf<number>(CARDS_PER_ROW_OPTIONS, source.cardsPerRow, base.cardsPerRow),
    imageRatio: parseRatio(source.imageRatio),
    imageShown: typeof source.imageShown === 'boolean' ? source.imageShown : base.imageShown,
    imageSide: oneOf(['left', 'right'] as const, source.imageSide, base.imageSide),
    imageSource: oneOf(['body', 'property'] as const, source.imageSource, base.imageSource),
    layout,
    lines: Array.isArray(source.lines) ? normalizeFolderListViewLines(source.lines) : base.lines,
    name: typeof source.name === 'string' ? source.name.trim().slice(0, MAX_NAME_LENGTH) : '',
    sort: parseSort(source.sort)
  };
}

/** Fields that show something, in reading order. */
export function shownFolderListFields(look: Pick<FolderListViewLook, 'imageShown' | 'lines'>) {
  return look.lines.flat()
    .flatMap((part) => 'field' in part ? [part.field] : [])
    .filter((name) => name !== 'image' || look.imageShown);
}
