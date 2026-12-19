import {
  BUILT_IN_FOLDER_LIST_VIEWS,
  DEFAULT_CARDS_PER_ROW,
  DEFAULT_FOLDER_LIST_IMAGE_RATIO,
  defaultFolderListFieldPart,
  hasFolderListImage,
  normalizeFolderListViewLines,
  type FolderListField,
  type FolderListFieldPart,
  type FolderListLayout,
  type FolderListViewLine,
  type FolderListViewLook,
  type FolderListViewPart
} from '../../../../lib/platform/folderListViewLook';

export const FOLDER_LIST_LAYOUT_PRESETS: Record<
  FolderListLayout,
  Pick<FolderListViewLook, 'cardsPerRow' | 'density' | 'imageFit' | 'imageRatio' | 'imageReserveSpace' | 'imageShown' | 'imageSide' | 'lines'>
> = {
  cards: {
    cardsPerRow: DEFAULT_CARDS_PER_ROW,
    density: 'normal',
    imageFit: 'contain',
    imageRatio: DEFAULT_FOLDER_LIST_IMAGE_RATIO,
    imageReserveSpace: true,
    imageShown: true,
    imageSide: 'right',
    lines: [
      [{ field: 'image' }],
      [{ ...defaultFolderListFieldPart('title'), maxLines: 2 }],
      [{ ...defaultFolderListFieldPart('opening'), maxLines: 2 }],
      [defaultFolderListFieldPart('author'), { ...defaultFolderListFieldPart('dateImported'), align: 'right' }]
    ]
  },
  list: {
    cardsPerRow: BUILT_IN_FOLDER_LIST_VIEWS.default.cardsPerRow,
    density: BUILT_IN_FOLDER_LIST_VIEWS.default.density,
    imageFit: BUILT_IN_FOLDER_LIST_VIEWS.default.imageFit,
    imageRatio: BUILT_IN_FOLDER_LIST_VIEWS.default.imageRatio,
    imageReserveSpace: BUILT_IN_FOLDER_LIST_VIEWS.default.imageReserveSpace,
    imageShown: BUILT_IN_FOLDER_LIST_VIEWS.default.imageShown,
    imageSide: BUILT_IN_FOLDER_LIST_VIEWS.default.imageSide,
    lines: BUILT_IN_FOLDER_LIST_VIEWS.default.lines
  },
  table: {
    cardsPerRow: DEFAULT_CARDS_PER_ROW,
    density: 'normal',
    imageFit: 'contain',
    imageRatio: DEFAULT_FOLDER_LIST_IMAGE_RATIO,
    imageReserveSpace: true,
    imageShown: false,
    imageSide: 'right',
    lines: [
      [{ ...defaultFolderListFieldPart('title'), maxLines: 2 }],
      [defaultFolderListFieldPart('author')],
      [defaultFolderListFieldPart('state')],
      [{ ...defaultFolderListFieldPart('excerpts'), align: 'right' }],
      [{ ...defaultFolderListFieldPart('items'), align: 'right' }],
      [{ ...defaultFolderListFieldPart('dateSaved'), align: 'right' }]
    ]
  }
};

/** Applies the target layout's preset when fields are still an untouched preset; preserves custom fields. */
export function withSwitchedFolderListLayout(look: FolderListViewLook, nextLayout: FolderListLayout): Partial<FolderListViewLook> {
  if (look.layout === nextLayout) return {};
  const currentSerialized = JSON.stringify(look.lines);
  const matchesPreset = Object.values(FOLDER_LIST_LAYOUT_PRESETS).some((preset) => JSON.stringify(preset.lines) === currentSerialized);
  return matchesPreset ? { ...FOLDER_LIST_LAYOUT_PRESETS[nextLayout], layout: nextLayout } : { layout: nextLayout };
}

type Lines = readonly FolderListViewLine[];
const IMAGE_LINE: FolderListViewLine = [{ field: 'image' }];
const isField = (part: FolderListViewPart | undefined, field: FolderListField) => Boolean(part && 'field' in part && part.field === field);
const isDot = (part: FolderListViewPart | undefined) => Boolean(part && 'text' in part && part.text.trim() === '·');

export const hasFolderListField = (line: FolderListViewLine, field: FolderListField) => line.some((part) => isField(part, field));
export const listFolderListFields = (lines: Lines) => lines.flat().flatMap((part) => 'field' in part ? [part.field] : []);
export const listFolderListFieldParts = (lines: Lines) => lines.flat().filter((part): part is FolderListFieldPart => 'field' in part);
export const folderListImageLine = (lines: Lines) => lines.findIndex((line) => hasFolderListField(line, 'image'));

/** A view must show at least one atomic field (including image). */
export function canSaveFolderListLook(look: Pick<FolderListViewLook, 'lines'>) {
  return listFolderListFields(look.lines).length > 0;
}

/** Keeps `imageShown` synchronized with whether `lines` contains the image field. */
export function patchFolderListLines(lines: FolderListViewLine[]): Pick<FolderListViewLook, 'imageShown' | 'lines'> {
  return { imageShown: hasFolderListImage(lines), lines };
}

/** Updates the visual settings on one atomic field part without disturbing its position. */
export function withUpdatedFolderListField(
  lines: Lines, field: FolderListField, patch: Partial<Omit<FolderListFieldPart, 'field'>>
): FolderListViewLine[] {
  return lines.map((line) => line.map((part) => (isField(part, field) ? { ...part, ...patch } : part)));
}

/** Takes a field out together with a joining dot separator when present. */
export function withoutFolderListField(lines: Lines, field: FolderListField): FolderListViewLine[] {
  return lines.map((line) => {
    const at = line.findIndex((part) => isField(part, field));
    if (at < 0) return line;
    const from = isDot(line[at - 1]) ? at - 1 : at;
    const count = from < at || isDot(line[at + 1]) ? 2 : 1;
    return line.filter((_, index) => index < from || index >= from + count);
  }).filter((line) => line.some((part) => 'field' in part || part.text.trim().length > 0));
}

/** Appends a field on its own line (or at the top for image/title). */
export function withFolderListField(lines: Lines, field: FolderListField): FolderListViewLine[] {
  if (listFolderListFields(lines).includes(field)) return [...lines];
  const part = defaultFolderListFieldPart(field);
  if (field === 'image' || field === 'title') return [[part], ...lines];
  return [...lines, [part]];
}

/** Moves a field onto another field's slot while preserving every field part's settings. */
export function withMovedFolderListField(lines: Lines, field: FolderListField, onto: FolderListField): FolderListViewLine[] {
  const parts = listFolderListFieldParts(lines);
  const from = parts.findIndex((part) => part.field === field);
  const to = parts.findIndex((part) => part.field === onto);
  if (field === onto || from < 0 || to < 0) return [...lines];
  const next = [...parts];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved!);
  let index = 0;
  return normalizeFolderListViewLines(lines.map((line) => (
    line.map((part) => 'field' in part ? next[index++]! : part)
  )));
}

/** Moves a field into a specific line index or onto a new line inserted at that index. */
export function withMovedFolderListFieldToLine(
  lines: Lines, field: FolderListField, targetIndex: number, asNewLine: boolean
): FolderListViewLine[] {
  const existing = listFolderListFieldParts(lines).find((part) => part.field === field);
  if (!existing) return [...lines];
  const stripped = withoutFolderListField(lines, field);
  const safeIndex = Math.max(0, Math.min(targetIndex, stripped.length));
  if (asNewLine || !stripped[safeIndex]) {
    return normalizeFolderListViewLines([...stripped.slice(0, safeIndex), [existing], ...stripped.slice(safeIndex)]);
  }
  if (field === 'image' || hasFolderListField(stripped[safeIndex]!, 'image')) {
    return normalizeFolderListViewLines([...stripped.slice(0, safeIndex), [existing], ...stripped.slice(safeIndex)]);
  }
  return normalizeFolderListViewLines(stripped.map((line, index) => (index === safeIndex ? [...line, existing] : line)));
}

/** Ensures the image field always occupies its own line when present. */
export function withImageOnOwnLine(lines: FolderListViewLine[], previousLine: number): FolderListViewLine[] {
  const at = folderListImageLine(lines);
  if (at < 0) {
    if (previousLine < 0) return lines;
    const next = [...lines];
    next.splice(Math.max(0, Math.min(previousLine, next.length)), 0, IMAGE_LINE);
    return next;
  }
  if (lines[at]!.length === 1) return lines;
  const line = lines[at]!;
  const image = line.findIndex((part) => isField(part, 'image'));
  const around = [line.slice(0, image), IMAGE_LINE, line.slice(image + 1)]
    .filter((part) => part === IMAGE_LINE || part.some((entry) => 'field' in entry || entry.text.trim()));
  return [...lines.slice(0, at), ...around, ...lines.slice(at + 1)];
}
