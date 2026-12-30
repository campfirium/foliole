import { findSubtreeEnd, readSectionBody, type StructureOutline, type StructureSection } from './structureSections';

export interface StructureBlock { section: StructureSection; subs: readonly StructureSection[] }
export interface StructureLane {
  blocks: readonly StructureBlock[];
  /** Null for what comes before the first chapter, and for an article without chapters. */
  chapter: StructureSection | null;
  intros: readonly StructureSection[];
}

function readBlocks(outline: StructureOutline, from: number, to: number) {
  const blocks: StructureBlock[] = [];
  for (let index = from; index < to;) {
    const end = Math.min(findSubtreeEnd(outline, index), to);
    blocks.push({ section: outline.sections[index]!, subs: outline.sections.slice(index + 1, end) });
    index = end;
  }
  return blocks;
}

export function buildStructureBoard(outline: StructureOutline): StructureLane[] {
  const { sections } = outline;
  const chapters = sections.flatMap((section, index) => section.rank === 'chapter' ? [index] : []);
  const firstChapter = chapters[0] ?? sections.length;
  const isIntro = (section: StructureSection) => section.rank === 'lead' || section.rank === 'title';
  const firstBlock = sections.findIndex(section => !isIntro(section));
  const opening: StructureLane = {
    blocks: readBlocks(outline, firstBlock < 0 ? sections.length : firstBlock, firstChapter),
    chapter: null,
    intros: sections.filter(section => isIntro(section) && readSectionBody(outline, section))
  };
  const lanes = chapters.map((index): StructureLane => {
    const chapter = sections[index]!;
    return {
      blocks: readBlocks(outline, index + 1, findSubtreeEnd(outline, index)),
      chapter,
      intros: readSectionBody(outline, chapter) ? [chapter] : []
    };
  });
  return opening.blocks.length || opening.intros.length ? [opening, ...lanes] : lanes;
}

/** Numbers follow position only: chapter 2, its opening text 2.0, section 2.3, subsection 2.3.1. */
export function numberStructure(lanes: readonly StructureLane[]) {
  const numbers = new Map<string, string>();
  const hasChapters = lanes.some(lane => lane.chapter);
  let chapterNumber = 0;
  for (const lane of lanes) {
    if (lane.chapter) numbers.set(lane.chapter.id, String(++chapterNumber));
    const prefix = hasChapters ? `${chapterNumber}.` : '';
    if (!lane.chapter) lane.intros.forEach(intro => numbers.set(intro.id, '0'));
    lane.blocks.forEach((block, index) => {
      const own = `${prefix}${index + 1}`;
      numbers.set(block.section.id, own);
      block.subs.forEach((sub, subIndex) => numbers.set(sub.id, `${own}.${subIndex + 1}`));
    });
  }
  return numbers;
}
