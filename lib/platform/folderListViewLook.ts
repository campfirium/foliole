import { FOLDER_LIST_SORT_MEMORY_KEYS, type FolderListSortMemoryEntry } from './folderListSortMemoryContract.js';

export const FOLDER_LIST_LAYOUTS = ['list', 'table', 'cards'] as const;
export type FolderListLayout = (typeof FOLDER_LIST_LAYOUTS)[number];

export const FOLDER_LIST_DENSITIES = ['compact', 'normal', 'relaxed'] as const;
export type FolderListDensity = (typeof FOLDER_LIST_DENSITIES)[number];

export const FOLDER_LIST_FIELD_STYLES = ['primary', 'body', 'muted'] as const;
export type FolderListFieldStyle = (typeof FOLDER_LIST_FIELD_STYLES)[number];

export const FOLDER_LIST_FIELD_ALIGNS = ['left', 'right'] as const;
export type FolderListFieldAlign = (typeof FOLDER_LIST_FIELD_ALIGNS)[number];

export const FOLDER_LIST_FIELD_MAX_LINES = [1, 2, 4, 0] as const;
export type FolderListFieldMaxLines = (typeof FOLDER_LIST_FIELD_MAX_LINES)[number];

export const FOLDER_LIST_IMAGE_FITS = ['contain', 'cover'] as const;
export type FolderListImageFit = (typeof FOLDER_LIST_IMAGE_FITS)[number];

export const FOLDER_LIST_FIELDS = [
  'image', 'title', 'author', 'opening', 'dateSaved', 'dateImported', 'dateLastOpened', 'state', 'excerpts', 'items',
  'reads', 'lastHandled', 'nextAt', 'priority'
] as const;
export type FolderListField = (typeof FOLDER_LIST_FIELDS)[number];

export type FolderListFieldPart = {
  align?: FolderListFieldAlign;
  field: FolderListField;
  maxLines?: FolderListFieldMaxLines;
  style?: FolderListFieldStyle;
};
/** A view is lines of atomic field blocks with plain text between them. All layouts share the same lines. */
export type FolderListViewPart = FolderListFieldPart | { text: string };
export type FolderListViewLine = FolderListViewPart[];

export const CARDS_PER_ROW_OPTIONS = [2, 3, 4, 5] as const;
export const DEFAULT_CARDS_PER_ROW = 4;
export const DEFAULT_FOLDER_LIST_IMAGE_RATIO: [number, number] = [3, 4];
export const FOLDER_LIST_IMAGE_RATIO_MAX = 100;
export const FOLDER_LIST_COLUMN_MIN_PX = 60;
export const FOLDER_LIST_COLUMN_MAX_PX = 680;

const MAX_LINES = 20;
const MAX_PARTS = 40;
const MAX_TEXT_LENGTH = 200;
const MAX_NAME_LENGTH = 60;

export interface FolderListViewLook {
  cardsPerRow: number;
  /** Remembered table column widths in px by field key. */
  columnWidths: Partial<Record<FolderListField, number>>;
  density: FolderListDensity;
  /** Contain preserves the full original aspect ratio top-aligned inside the uniform slot; cover fills and crops. */
  imageFit: FolderListImageFit;
  /** Uniform image slot ratio [width, height] so cards and rows stay aligned. */
  imageRatio: [number, number];
  /** Whether topics without an image keep an empty slot of the same height. */
  imageReserveSpace: boolean;
  /** True when the image field is present in `lines`. */
  imageShown: boolean;
  imageSide: 'left' | 'right';
  imageSource: 'body' | 'property';
  layout: FolderListLayout;
  lines: FolderListViewLine[];
  /** Empty for the unnamed default view (rendered as a pure icon in the header). */
  name: string;
  /** Null follows the folder's usual order. */
  sort: FolderListSortMemoryEntry | null;
}

export function defaultFolderListFieldPart(field: FolderListField): FolderListFieldPart {
  if (field === 'image') return { field };
  if (field === 'title') return { align: 'left', field, maxLines: 1, style: 'primary' };
  if (field === 'opening') return { align: 'left', field, maxLines: 4, style: 'body' };
  return { align: 'left', field, maxLines: 1, style: 'muted' };
}

export const DEFAULT_FOLDER_LIST_VIEW_ID = 'default';
export const BUILT_IN_FOLDER_LIST_VIEW_IDS = [DEFAULT_FOLDER_LIST_VIEW_ID] as const;
export type BuiltInFolderListViewId = (typeof BUILT_IN_FOLDER_LIST_VIEW_IDS)[number];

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
      [defaultFolderListFieldPart('title'), { ...defaultFolderListFieldPart('dateImported'), align: 'right' }],
      [defaultFolderListFieldPart('opening')],
      [defaultFolderListFieldPart('author')]
    ],
    name: '',
    sort: null
  }
};

export function isBuiltInFolderListView(viewId: string): viewId is BuiltInFolderListViewId {
  return Object.hasOwn(BUILT_IN_FOLDER_LIST_VIEWS, viewId);
}

const isRecord = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const oneOf = <T>(options: readonly T[], value: unknown, fallback: T): T => options.find((option) => option === value) ?? fallback;

function parseRatio(value: unknown, fallback: [number, number]): [number, number] {
  if (!Array.isArray(value) || value.length !== 2) return fallback;
  const valid = value.every((side) => Number.isFinite(side) && side >= 1 && side <= FOLDER_LIST_IMAGE_RATIO_MAX);
  return valid ? [Number(value[0]), Number(value[1])] : fallback;
}

function parseSort(value: unknown): FolderListSortMemoryEntry | null {
  if (!isRecord(value)) return null;
  const key = FOLDER_LIST_SORT_MEMORY_KEYS.find((option) => option === value.key);
  const direction = value.direction;
  return key && (direction === 'asc' || direction === 'desc') ? { direction, key } : null;
}

function parseColumnWidths(value: unknown): Partial<Record<FolderListField, number>> {
  if (!isRecord(value)) return {};
  const result: Partial<Record<FolderListField, number>> = {};
  for (const field of FOLDER_LIST_FIELDS) {
    const raw = value[field];
    if (typeof raw === 'number' && Number.isFinite(raw)) {
      result[field] = Math.round(Math.max(FOLDER_LIST_COLUMN_MIN_PX, Math.min(FOLDER_LIST_COLUMN_MAX_PX, raw)));
    }
  }
  return result;
}

function parseFieldPart(raw: Record<string, unknown>, known: FolderListField): FolderListFieldPart {
  if (known === 'image') return { field: 'image' };
  const defaults = defaultFolderListFieldPart(known);
  return {
    align: oneOf(FOLDER_LIST_FIELD_ALIGNS, raw.align, defaults.align ?? 'left'),
    field: known,
    maxLines: oneOf<FolderListFieldMaxLines>(FOLDER_LIST_FIELD_MAX_LINES, raw.maxLines, defaults.maxLines ?? 1),
    style: oneOf(FOLDER_LIST_FIELD_STYLES, raw.style, defaults.style ?? 'muted')
  };
}

const isSeparator = (part: FolderListViewPart | undefined) => Boolean(part && 'text' in part && /^[\s·|,，、/—-]*$/u.test(part.text));

function trimSeparators(line: FolderListViewLine) {
  let start = 0;
  let end = line.length;
  while (start < end && isSeparator(line[start])) start += 1;
  while (end > start && isSeparator(line[end - 1])) end -= 1;
  return line.slice(start, end);
}

/** Keeps each field once, drops unknown fields, and keeps the image on its own line when present. */
export function normalizeFolderListViewLines(value: unknown): FolderListViewLine[] {
  const seen = new Set<FolderListField>();
  const lines: FolderListViewLine[] = [];
  for (const rawLine of Array.isArray(value) ? value.slice(0, MAX_LINES) : []) {
    let line: FolderListViewLine = [];
    for (const raw of Array.isArray(rawLine) ? rawLine.slice(0, MAX_PARTS) : []) {
      if (!isRecord(raw)) continue;
      const known = FOLDER_LIST_FIELDS.find((option) => option === raw.field);
      if (known === 'image' && !seen.has(known)) {
        lines.push(trimSeparators(line), [{ field: 'image' }]);
        line = [];
        seen.add(known);
      } else if (known && !seen.has(known)) {
        line.push(parseFieldPart(raw, known));
        seen.add(known);
      } else if (typeof raw.text === 'string' && raw.text) {
        line.push({ text: raw.text.slice(0, MAX_TEXT_LENGTH) });
      }
    }
    lines.push(line.some((part) => 'field' in part) ? line : trimSeparators(line));
  }
  return lines.filter((line) => line.length > 0);
}

export function hasFolderListImage(lines: readonly FolderListViewLine[]) {
  return lines.some((line) => line.some((part) => 'field' in part && part.field === 'image'));
}

export function normalizeFolderListViewLook(viewId: string, value: unknown): FolderListViewLook {
  const source = isRecord(value) ? value : {};
  const base = isBuiltInFolderListView(viewId) ? BUILT_IN_FOLDER_LIST_VIEWS[viewId] : BUILT_IN_FOLDER_LIST_VIEWS.default;
  const rawLines = Array.isArray(source.lines) ? normalizeFolderListViewLines(source.lines) : base.lines;
  const lines = source.imageShown === false
    ? rawLines.filter((line) => !line.some((part) => 'field' in part && part.field === 'image'))
    : rawLines;
  const imageShown = hasFolderListImage(lines);
  return {
    cardsPerRow: oneOf<number>(CARDS_PER_ROW_OPTIONS, source.cardsPerRow, base.cardsPerRow),
    columnWidths: parseColumnWidths(source.columnWidths),
    density: oneOf(FOLDER_LIST_DENSITIES, source.density, base.density),
    imageFit: oneOf(FOLDER_LIST_IMAGE_FITS, source.imageFit, base.imageFit),
    imageRatio: parseRatio(source.imageRatio, base.imageRatio),
    imageReserveSpace: typeof source.imageReserveSpace === 'boolean' ? source.imageReserveSpace : base.imageReserveSpace,
    imageShown,
    imageSide: oneOf(['left', 'right'] as const, source.imageSide, base.imageSide),
    imageSource: oneOf(['body', 'property'] as const, source.imageSource, base.imageSource),
    layout: oneOf(FOLDER_LIST_LAYOUTS, source.layout, base.layout),
    lines,
    name: typeof source.name === 'string' ? source.name.trim().slice(0, MAX_NAME_LENGTH) : '',
    sort: parseSort(source.sort)
  };
}

/** Atomic field parts in reading order (shared by table columns and field lists). */
export function shownFolderListFieldParts(look: Pick<FolderListViewLook, 'lines'>): FolderListFieldPart[] {
  return look.lines.flat().filter((part): part is FolderListFieldPart => 'field' in part);
}

/** Fields that show something, in reading order. */
export function shownFolderListFields(look: Pick<FolderListViewLook, 'lines'>): FolderListField[] {
  return shownFolderListFieldParts(look).map((part) => part.field);
}
