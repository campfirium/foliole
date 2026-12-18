import {
  normalizeFolderListViewLines,
  type FolderListField,
  type FolderListViewLine,
  type FolderListViewLook,
  type FolderListViewPart
} from '../../../../lib/platform/folderListViewLook';

type Lines = readonly FolderListViewLine[];
const IMAGE_LINE: FolderListViewLine = [{ field: 'image' }];
const isField = (part: FolderListViewPart | undefined, field: FolderListField) => Boolean(part && 'field' in part && part.field === field);
const isDot = (part: FolderListViewPart | undefined) => Boolean(part && 'text' in part && part.text.trim() === '·');

export const hasFolderListField = (line: FolderListViewLine, field: FolderListField) => line.some((part) => isField(part, field));
export const listFolderListFields = (lines: Lines) => lines.flat().flatMap((part) => 'field' in part ? [part.field] : []);
export const folderListImageLine = (lines: Lines) => lines.findIndex((line) => hasFolderListField(line, 'image'));

/** A view has to show something: at least one field, or the image. */
export function canSaveFolderListLook(look: Pick<FolderListViewLook, 'imageShown' | 'lines'>) {
  return look.imageShown || listFolderListFields(look.lines).some((field) => field !== 'image');
}

/** Takes a field out together with the dot that joined it to its neighbour. */
export function withoutFolderListField(lines: Lines, field: FolderListField): FolderListViewLine[] {
  return lines.map((line) => {
    const at = line.findIndex((part) => isField(part, field));
    if (at < 0) return line;
    const from = isDot(line[at - 1]) ? at - 1 : at;
    const count = from < at || isDot(line[at + 1]) ? 2 : 1;
    return line.filter((_, index) => index < from || index >= from + count);
  }).filter((line) => line.length > 0);
}

/** Adds a field where a table would expect it: the title first, the opening on its own line, the rest together. */
export function withFolderListField(lines: Lines, field: FolderListField): FolderListViewLine[] {
  if (listFolderListFields(lines).includes(field)) return [...lines];
  if (field === 'title') return [[{ field }], ...lines];
  const isDetails = (line: FolderListViewLine) => line.some((part) => 'field' in part)
    && !(['image', 'title', 'opening'] as const).some((other) => hasFolderListField(line, other));
  const details = field === 'opening' ? -1 : lines.findIndex(isDetails);
  if (details < 0) return [...lines, [{ field }]];
  return lines.map((line, index) => index === details ? [...line, { text: ' · ' }, { field }] : line);
}

/** Moves a column onto another one's place; lines and the text in them stay where they are. */
export function withMovedFolderListField(lines: Lines, field: FolderListField, onto: FolderListField): FolderListViewLine[] {
  const order = listFolderListFields(lines);
  const to = order.indexOf(onto);
  if (field === onto || to < 0 || !order.includes(field)) return [...lines];
  const next = order.filter((entry) => entry !== field);
  next.splice(to, 0, field);
  let index = 0;
  return normalizeFolderListViewLines(lines.map((line) => (
    line.map((part) => 'field' in part ? { field: next[index++]! } : part)
  )));
}

export function withShiftedFolderListImage(lines: Lines, by: -1 | 1): FolderListViewLine[] {
  const from = folderListImageLine(lines);
  const to = from + by;
  if (from < 0 || to < 0 || to >= lines.length) return [...lines];
  const next = [...lines];
  [next[from], next[to]] = [next[to]!, next[from]!];
  return next;
}

/**
 * The image always has one line of its own. Returns the same array when the typed lines already have that shape, so
 * the caller can tell whether what is on screen still matches.
 */
export function withImageOnOwnLine(lines: FolderListViewLine[], previousLine: number): FolderListViewLine[] {
  const at = folderListImageLine(lines);
  if (at < 0) {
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
