import {
  defaultFolderListFieldPart,
  type FolderListFieldMaxLines,
  type FolderListFieldPart,
  type FolderListFieldStyle,
  type FolderListViewLine,
  type FolderListViewPart
} from '../../../../lib/platform/folderListViewLook';

import type { FolderListTextField } from './folderListFields';

export type FolderListShownPiece =
  | { kind: 'text'; text: string }
  | {
    field: FolderListTextField;
    kind: 'field';
    maxLines: FolderListFieldMaxLines;
    reserveSpace: boolean;
    style: FolderListFieldStyle;
    text: string;
  };

export type FolderListShownLine =
  | { kind: 'image' }
  | { kind: 'row'; left: FolderListShownPiece[]; right: FolderListShownPiece[] };

type ReadField = (field: FolderListTextField) => string;
const LEADING_SEPARATORS = /^[\s·|,，、/—-]+/u;
const TRAILING_SEPARATORS = /[\s·|,，、/—-]+$/u;

const isImagePart = (part: FolderListViewPart) => 'field' in part && part.field === 'image';

function isRightAligned(part: FolderListViewPart, next: FolderListViewPart | undefined) {
  if ('field' in part) return part.align === 'right';
  return Boolean(next && 'field' in next && next.align === 'right');
}

function trimEdgeText(pieces: FolderListShownPiece[], hasField: boolean) {
  if (!hasField || pieces.length === 0) return pieces;
  const first = pieces[0];
  if (first?.kind === 'text') {
    const trimmed = first.text.replace(LEADING_SEPARATORS, '');
    if (trimmed) pieces[0] = { kind: 'text', text: trimmed };
    else pieces.shift();
  }
  const last = pieces.at(-1);
  if (last?.kind === 'text') {
    const trimmed = last.text.replace(TRAILING_SEPARATORS, '');
    if (trimmed) pieces[pieces.length - 1] = { kind: 'text', text: trimmed };
    else pieces.pop();
  }
  return pieces;
}

const PURE_SEPARATOR = /^[\s·|,，、/—-]+$/u;

function buildFieldPiece(part: FolderListFieldPart, text: string): FolderListShownPiece {
  const defaults = defaultFolderListFieldPart(part.field);
  return {
    field: part.field as FolderListTextField,
    kind: 'field',
    maxLines: part.maxLines ?? defaults.maxLines ?? 1,
    reserveSpace: Boolean(part.reserveSpace),
    style: part.style ?? defaults.style ?? 'muted',
    text
  };
}

/**
 * Resolves one side of a line. Pure separators only appear when non-empty fields sit on both sides (preventing
 * double dots like `· ·`), while fields with `reserveSpace` keep their vertical slot when empty.
 */
function resolveSide(parts: readonly FolderListViewPart[], read: ReadField): FolderListShownPiece[] {
  const pieces: FolderListShownPiece[] = [];
  const reservedEmpty: FolderListFieldPart[] = [];
  let held = '';
  let previousShown = false;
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
    if (value) {
      if (held && (!PURE_SEPARATOR.test(held) || hasValue)) pieces.push({ kind: 'text', text: held });
      pieces.push(buildFieldPiece(part, value));
      hasValue = true;
      previousShown = true;
    } else {
      if (part.reserveSpace) reservedEmpty.push(part);
      previousShown = false;
    }
    held = '';
  }
  if ((previousShown || !hasField) && held) pieces.push({ kind: 'text', text: held });
  if (hasField && !hasValue) {
    const slot = reservedEmpty[0];
    return slot ? [buildFieldPiece(slot, '')] : [];
  }
  const result = trimEdgeText(pieces, hasField).filter((piece) => piece.text.length > 0);
  for (const emptyPart of reservedEmpty) {
    if ((emptyPart.maxLines ?? 1) > 1) result.push(buildFieldPiece(emptyPart, ''));
  }
  return result;
}

/** Resolves each view line into image markers or left/right field groups with zero field-name special cases. */
export function resolveFolderListLines(lines: readonly FolderListViewLine[], read: ReadField): FolderListShownLine[] {
  return lines.flatMap((line): FolderListShownLine[] => {
    if (line.some(isImagePart)) return [{ kind: 'image' }];
    const leftParts: FolderListViewPart[] = [];
    const rightParts: FolderListViewPart[] = [];
    line.forEach((part, index) => {
      if (isRightAligned(part, line[index + 1])) rightParts.push(part);
      else leftParts.push(part);
    });
    const left = resolveSide(leftParts, read);
    const right = resolveSide(rightParts, read);
    return left.length > 0 || right.length > 0 ? [{ kind: 'row', left, right }] : [];
  });
}
