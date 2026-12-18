import type { FolderListViewLine, FolderListViewPart } from '../../../../lib/platform/folderListViewLook';

import type { FolderListTextField } from './folderListFields';

export type FolderListShownLine =
  | { kind: 'image' }
  | { kind: 'meta' | 'opening'; text: string }
  | { kind: 'title'; rest: string; text: string };

type ReadField = (field: FolderListTextField) => string;
const LEADING_SEPARATORS = /^[\s·|,，、/—-]+/u;
const TRAILING_SEPARATORS = /[\s·|,，、/—-]+$/u;

/**
 * Joins a line's fields and text. Text belongs to the field after it, so it goes when that field is empty, and
 * separators left at either end go too. Only typed text is trimmed, never a value.
 */
function joinParts(parts: readonly FolderListViewPart[], read: ReadField) {
  const pieces: { typed: boolean; value: string }[] = [];
  let held = '';
  let previousShown = true;
  let hasField = false;
  let hasValue = false;
  for (const part of parts) {
    if ('text' in part) {
      held += part.text;
      continue;
    }
    if (part.field === 'image') continue;
    hasField = true;
    const value = read(part.field);
    if (value) pieces.push({ typed: true, value: held }, { typed: false, value });
    held = '';
    previousShown = Boolean(value);
    hasValue ||= previousShown;
  }
  if (previousShown) pieces.push({ typed: true, value: held });
  if (hasField && !hasValue) return '';
  const shown = pieces.filter((piece) => piece.value);
  const first = shown[0];
  if (first?.typed && hasField) first.value = first.value.replace(LEADING_SEPARATORS, '');
  const last = shown.at(-1);
  if (last?.typed && hasField) last.value = last.value.replace(TRAILING_SEPARATORS, '');
  return shown.map((piece) => piece.value).join('').trim();
}

const includes = (line: FolderListViewLine, field: string) => line.some((part) => 'field' in part && part.field === field);

/** What one node shows for a view: lines whose fields are all empty are left out together with their text. */
export function resolveFolderListLines(lines: readonly FolderListViewLine[], read: ReadField): FolderListShownLine[] {
  return lines.flatMap((line): FolderListShownLine[] => {
    if (includes(line, 'image')) return [{ kind: 'image' }];
    const title = line.findIndex((part) => 'field' in part && part.field === 'title');
    if (title >= 0) {
      return [{ kind: 'title', rest: joinParts(line.slice(title + 1), read), text: joinParts(line.slice(0, title + 1), read) }];
    }
    const text = joinParts(line, read);
    return text ? [{ kind: includes(line, 'opening') ? 'opening' : 'meta', text }] : [];
  });
}
