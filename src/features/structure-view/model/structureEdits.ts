import { presentableDiff } from '@codemirror/merge';

import { collectMarkdownHeadingRanges } from '../../editor/model/markdownHeadingProjection';

import { findSectionIndex, findSubtreeEnd, isSectionHeading, readLeadFrontmatter, type StructureOutline, type StructureSection } from './structureSections';

export interface StructureChange { from: number; insert?: string; to?: number }
export interface StructureEditPlan {
  changes: readonly StructureChange[];
  content: string;
  selection: number;
}

const DIFF_LIMITS = { scanLimit: 500, timeout: 100 };

type Marker = { from: number; to: number };

export function applyStructureChanges(content: string, changes: readonly StructureChange[]) {
  let cursor = 0;
  let next = '';
  for (const change of [...changes].sort((a, b) => a.from - b.from)) {
    next += content.slice(cursor, change.from) + (change.insert ?? '');
    cursor = change.to ?? change.from;
  }
  return next + content.slice(cursor);
}

function mapThroughChanges(changes: readonly StructureChange[], position: number) {
  return changes.reduce((mapped, change) => change.from < position
    ? mapped + (change.insert?.length ?? 0) - (Math.min(change.to ?? change.from, position) - change.from) : mapped, position);
}

/** Keeps the first `#`, so a heading that only changes level is still the same heading to the outline. */
function levelChange(marker: Marker, level: number): StructureChange[] {
  const current = marker.to - marker.from;
  if (level === current) return [];
  return level > current
    ? [{ from: marker.from + 1, insert: '#'.repeat(level - current) }]
    : [{ from: marker.from + 1, to: marker.from + 1 + current - level }];
}

const clampLevel = (level: number) => Math.max(1, Math.min(6, level));

function levelChanges(sections: readonly StructureSection[], shift: number) {
  return shift === 0 ? [] : sections.flatMap(section => section.marker
    ? levelChange(section.marker, clampLevel(section.level + shift)) : []);
}

function countHeadings(content: string) { return collectMarkdownHeadingRanges(content).length; }

function planMove(outline: StructureOutline, index: number, end: number, target: number, shift: number) {
  const { content, sections } = outline;
  const from = sections[index]!.from;
  const last = sections[end - 1]!;
  const documentCore = sections.at(-1)!.coreTo;
  const relative = levelChanges(sections.slice(index, end), shift)
    .map(change => ({ ...change, from: change.from - from, ...(change.to === undefined ? {} : { to: change.to - from }) }));
  const core = applyStructureChanges(content.slice(from, last.coreTo), relative);
  const titleOffset = mapThroughChanges(relative, sections[index]!.titleTo - from);
  // The blank lines after the last section stay at the end of the document; every other gap moves with its section.
  if (end === sections.length) {
    const previousCore = sections[index - 1]!.coreTo;
    const gap = content.slice(previousCore, from);
    return { changes: [{ from: target, insert: core + gap }, { from: previousCore, to: documentCore }], titleOffset };
  }
  const gap = content.slice(last.coreTo, last.to);
  return target === content.length
    ? { changes: [{ from, to: last.to }, { from: documentCore, insert: gap + core }], titleOffset: titleOffset + gap.length }
    : { changes: [{ from, to: last.to }, { from: target, insert: core + gap }], titleOffset };
}

/** Moves a section with everything below it in front of `beforeId`, or to the end, and gives it `level`. */
export function planSectionMove(outline: StructureOutline, id: string, beforeId: string | null, level: number): StructureEditPlan | null {
  const { content, sections } = outline;
  const index = findSectionIndex(outline, id);
  const before = beforeId === null ? sections.length : findSectionIndex(outline, beforeId);
  if (index < 0 || before < 0 || !sections[index]!.marker) return null;
  const end = findSubtreeEnd(outline, index);
  if (before > index && before < end) return null;
  const shift = level - sections[index]!.level;
  if (before === index || before === end) {
    const changes = levelChanges(sections.slice(index, end), shift);
    return changes.length ? { changes, content: applyStructureChanges(content, changes),
      selection: mapThroughChanges(changes, sections[index]!.titleTo) } : null;
  }
  const target = sections[before]?.from ?? content.length;
  const { changes, titleOffset } = planMove(outline, index, end, target, shift);
  const next = applyStructureChanges(content, changes);
  // An unclosed code block would swallow whatever now follows it.
  if (countHeadings(next) !== countHeadings(content)) return null;
  const insertion = changes.find(change => 'insert' in change)!;
  return { changes, content: next, selection: mapThroughChanges(changes, insertion.from) + titleOffset };
}

function planReplacement(content: string, from: number, to: number, insert: string, selection: number): StructureEditPlan | null {
  const previous = content.slice(from, to);
  if (previous === insert) return null;
  // Everything left as it was stays out of the edit, so marks on it never move.
  const changes = presentableDiff(previous, insert, DIFF_LIMITS)
    .map(change => ({ from: from + change.fromA, insert: insert.slice(change.fromB, change.toB), to: from + change.toA }));
  return { changes, content: applyStructureChanges(content, changes), selection };
}

export function planSectionTitle(outline: StructureOutline, id: string, title: string): StructureEditPlan | null {
  const section = outline.sections[findSectionIndex(outline, id)];
  const text = title.replace(/\s+/g, ' ').trim();
  if (!section?.marker || !text) return null;
  return planReplacement(outline.content, section.titleFrom, section.titleTo, text, section.titleFrom + text.length);
}

function shiftHeadings(text: string, shift: number) {
  if (shift === 0) return text;
  return applyStructureChanges(text, collectMarkdownHeadingRanges(text).flatMap(heading => {
    const run = /#{1,6}/.exec(text.slice(heading.from, heading.contentFrom));
    const from = heading.from + (run?.index ?? 0);
    return run ? levelChange({ from, to: from + run[0].length }, clampLevel(heading.level + shift)) : [];
  }));
}

const readHeadings = (text: string) => collectMarkdownHeadingRanges(text).filter(heading => isSectionHeading(text, heading.contentFrom));

/**
 * The heading that `text` brings for the section. Text from elsewhere has to open with it; an in-place editor shows
 * the section's heading, so there it may also stand below lines typed above it.
 */
function findOwnHeading(text: string, section: StructureSection, isPasted: boolean) {
  const headings = readHeadings(text);
  const opening = headings.find(heading => !text.slice(0, heading.from).trim());
  return opening ?? (isPasted ? undefined : headings.find(heading => heading.level <= section.level));
}

/** Text brought back without a heading keeps the section's own; with one, its levels line up with the section. */
function fitSectionText(outline: StructureOutline, section: StructureSection, text: string, alignLevels: boolean) {
  const next = text.replace(/\r\n?/g, '\n').replace(/^(?:[ \t]*\n)+/, '').trimEnd();
  if (!section.marker) return alignLevels ? readLeadFrontmatter(outline, section) + next : next;
  const heading = findOwnHeading(next, section, alignLevels);
  if (heading) return alignLevels ? shiftHeadings(next, section.level - heading.level) : next;
  const own = outline.content.slice(section.from, section.headingTo);
  return next ? `${own}\n\n${next}` : own;
}

/** Writes an in-place edit back. With a title, the caret goes to it, so the new section becomes the current one. */
export function planSectionDraft(outline: StructureOutline, id: string, draft: { heading: string; text: string; title: string }) {
  const { heading, text, title } = draft;
  const section = outline.sections[findSectionIndex(outline, id)];
  const plan = planSectionText(outline, id, [heading, title, text].filter(Boolean).join('\n\n'), { alignLevels: false, scope: 'own' });
  if (!section || !plan || !title) return plan;
  return { ...plan, selection: section.from + (heading ? heading.length + 2 : 0) + title.length };
}

export function planSectionText(outline: StructureOutline, id: string, text: string,
  options: { alignLevels: boolean; scope: 'own' | 'subtree' }): StructureEditPlan | null {
  const index = findSectionIndex(outline, id);
  const section = outline.sections[index];
  if (!section) return null;
  const last = outline.sections[options.scope === 'own' ? index : findSubtreeEnd(outline, index) - 1]!;
  const next = fitSectionText(outline, section, text, options.alignLevels);
  const headingAt = section.marker ? findOwnHeading(next, section, options.alignLevels)?.from ?? 0 : 0;
  const lineEnd = next.indexOf('\n', headingAt);
  const selection = section.from + (lineEnd < 0 ? next.length : lineEnd);
  return planReplacement(outline.content, section.from, last.coreTo, next, selection);
}
