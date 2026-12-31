import type { EditorOutlineItem } from '../../editor/model/editorOutline';

/** `title` is the article's own heading; `sub` is anything below a section. `lead` is text before the first heading. */
export type StructureRank = 'chapter' | 'lead' | 'section' | 'sub' | 'title';

export interface StructureSection {
  id: string;
  /** End of the last line that has text; the blank lines up to `to` only separate it from the next heading. */
  coreTo: number;
  from: number;
  headingTo: number;
  level: number;
  /** The `#` run, and the title text that follows it. Null for text without a heading. */
  marker: { from: number; to: number } | null;
  rank: StructureRank;
  text: string;
  titleFrom: number;
  titleTo: number;
  to: number;
}

export interface StructureOutline {
  content: string;
  /** Heading level a section takes at each rank in this article. */
  levels: { chapter: number; section: number; sub: number };
  sections: readonly StructureSection[];
}

const LEAD_ID = 'lead';
const FRONTMATTER = /^---\n[\s\S]*?\n---(?:\n|$)/;
const HEADING_PREFIX = /^( {0,3}(?:\*\*|__)? {0,3})(#{1,6})[ \t]+$/;

function lineStart(content: string, position: number) {
  return content.lastIndexOf('\n', position - 1) + 1;
}

export function findCoreEnd(content: string, from: number, to: number) {
  const text = content.slice(from, to);
  const last = text.search(/\s*$/);
  const lineEnd = text.indexOf('\n', last);
  return from + (last === 0 ? 0 : lineEnd < 0 ? text.length : lineEnd);
}

function readTitleEnd(content: string, from: number, to: number, strong: boolean) {
  let title = content.slice(from, to).trimEnd();
  if (strong) title = title.replace(/(?:\*\*|__)$/, '');
  return from + title.replace(/[ \t]+#+[ \t]*$/, '').trimEnd().length;
}

/** Whether the title at `titleFrom` heads a section, rather than sitting in a quote or a list. */
export function isSectionHeading(content: string, titleFrom: number) {
  return HEADING_PREFIX.test(content.slice(lineStart(content, titleFrom), titleFrom));
}

/** Headings inside a quote or a list belong to that block, not to the article's structure. */
function readHeading(content: string, item: EditorOutlineItem) {
  const from = lineStart(content, item.from);
  const prefix = HEADING_PREFIX.exec(content.slice(from, item.from));
  if (!prefix) return null;
  const markerFrom = from + prefix[1]!.length;
  const newline = content.indexOf('\n', item.from);
  return {
    from,
    headingTo: newline < 0 ? content.length : newline,
    id: item.id,
    level: item.level,
    marker: { from: markerFrom, to: markerFrom + prefix[2]!.length },
    text: item.text,
    titleFrom: item.from,
    titleTo: readTitleEnd(content, item.from, item.to, prefix[1]!.trim().length > 0)
  };
}

function resolveLevels(levels: readonly number[]): StructureOutline['levels'] & { chapters: boolean } {
  const used = [...new Set(levels)].sort((a, b) => a - b);
  if (used.length < 2) {
    const section = used[0] ?? 2;
    return { chapter: Math.max(1, section - 1), chapters: false, section, sub: Math.min(6, section + 1) };
  }
  return { chapter: used[0]!, chapters: true, section: used[1]!, sub: used[2] ?? Math.min(6, used[1]! + 1) };
}

export function readStructureOutline(content: string, items: readonly EditorOutlineItem[]): StructureOutline {
  const headings = items.flatMap(item => readHeading(content, item) ?? []);
  const first = headings[0];
  const hasTitle = first?.level === 1 && headings.filter(heading => heading.level === 1).length === 1;
  const { chapters, ...levels } = resolveLevels(headings.slice(hasTitle ? 1 : 0).map(heading => heading.level));
  const rankOf = (level: number, index: number): StructureRank => {
    if (index === 0 && hasTitle) return 'title';
    if (chapters && level === levels.chapter) return 'chapter';
    return level <= levels.section ? 'section' : 'sub';
  };
  const sections = headings.map((heading, index): StructureSection => {
    const to = headings[index + 1]?.from ?? content.length;
    return { ...heading, coreTo: findCoreEnd(content, heading.from, to), rank: rankOf(heading.level, index), to };
  });
  const leadTo = first?.from ?? content.length;
  if (leadTo > 0) {
    sections.unshift({ id: LEAD_ID, coreTo: findCoreEnd(content, 0, leadTo), from: 0, headingTo: 0, level: 0, marker: null,
      rank: 'lead', text: '', titleFrom: 0, titleTo: 0, to: leadTo });
  }
  return { content, levels, sections };
}

export function findSectionIndex(outline: StructureOutline, id: string | null) {
  return id === null ? -1 : outline.sections.findIndex(section => section.id === id);
}

/** Index after the last section that belongs to the one at `index`. */
export function findSubtreeEnd(outline: StructureOutline, index: number) {
  const { sections } = outline;
  const own = sections[index]!;
  let end = index + 1;
  if (own.rank === 'lead' || own.rank === 'title') return end;
  while (end < sections.length && sections[end]!.level > own.level) end += 1;
  return end;
}

/** The section's own text, without its heading, its subsections or a divider line around it. */
export function readSectionBody(outline: StructureOutline, section: StructureSection) {
  const body = outline.content.slice(section.headingTo, section.coreTo);
  const text = section.rank === 'lead' ? body.replace(FRONTMATTER, '') : body;
  return text.replace(/^\s*(?:-{3,}|\*{3,})[ \t]*$/gm, '').trim();
}

/** Properties at the very top of the file: they stay when the text before the first heading is taken out or replaced. */
export function readLeadFrontmatter(outline: StructureOutline, section: StructureSection) {
  return section.rank === 'lead' ? FRONTMATTER.exec(outline.content.slice(0, section.coreTo))?.[0] ?? '' : '';
}

export function readSectionMarkdown(outline: StructureOutline, id: string, scope: 'own' | 'subtree') {
  const index = findSectionIndex(outline, id);
  if (index < 0) return null;
  const last = scope === 'own' ? index : findSubtreeEnd(outline, index) - 1;
  const section = outline.sections[index]!;
  return outline.content.slice(section.from + readLeadFrontmatter(outline, section).length, outline.sections[last]!.coreTo);
}

/**
 * What an in-place editor shows of a section, and what stays put in front when only its opening text is edited.
 * A title given to opening text turns it into a section of its own, at the level sections have in this article.
 */
export function readSectionDraft(outline: StructureOutline, id: string, isIntro: boolean) {
  const section = outline.sections[findSectionIndex(outline, id)];
  if (!section) return null;
  const { content } = outline;
  if (!isIntro) return { heading: '', text: content.slice(section.from, section.coreTo), titlePrefix: '' };
  const frontmatter = readLeadFrontmatter(outline, section);
  const start = section.marker ? section.headingTo : section.from + frontmatter.length;
  return {
    heading: section.marker ? content.slice(section.from, section.headingTo) : frontmatter.trimEnd(),
    text: content.slice(start, section.coreTo).replace(/^(?:[ \t]*\n)+/, ''),
    titlePrefix: `${'#'.repeat(outline.levels.section)} `
  };
}

export function findSectionAt(outline: StructureOutline, position: number) {
  return outline.sections.findLast(section => section.from <= position) ?? null;
}
