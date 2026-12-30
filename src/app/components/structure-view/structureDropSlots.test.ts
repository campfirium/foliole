import { expect, it } from 'vitest';

import { extractDocumentOutline } from '../../../features/editor/model/documentOutline';
import { buildStructureBoard } from '../../../features/structure-view/model/structureBoard';
import { planSectionMove } from '../../../features/structure-view/model/structureEdits';
import { readStructureOutline } from '../../../features/structure-view/model/structureSections';

import { findStructureDropSlot, type Box, type StructureDragKind } from './structureDropSlots';

const ARTICLE = '# T\n\n## One\n\n### A\n\na\n\n### B\n\nb\n\n#### B1\n\nb1\n\n### C\n\nc\n\n## Two\n\n## Three\n\n### D\n\nd';

/** One column: every heading and card is 100 tall with a 10 gap, in reading order. */
function setUp(content = ARTICLE) {
  const outline = readStructureOutline(content, extractDocumentOutline(content).map(item => ({ ...item, id: item.text })));
  const lanes = buildStructureBoard(outline);
  const heads = new Map<string, Box>();
  const cards = new Map<string, Box>();
  const laneBoxes: Box[] = [];
  let top = 0;
  const place = () => { const box = { bottom: top + 100, left: 0, right: 200, top }; top += 110; return box; };
  lanes.forEach(lane => {
    const from = top;
    if (lane.chapter) heads.set(lane.chapter.id, place());
    lane.intros.forEach(intro => cards.set(intro.id, place()));
    lane.blocks.forEach(block => [block.section, ...block.subs].forEach(section => cards.set(section.id, place())));
    laneBoxes.push({ bottom: top, left: 0, right: 200, top: from });
  });
  const area = { cardBox: (id: string) => cards.get(id) ?? null, headBox: (id: string) => heads.get(id) ?? null,
    laneBox: (index: number) => laneBoxes[index] ?? null, lanes, outline, singleColumn: true };
  const slotAt = (id: string, kind: StructureDragKind, y: number) => {
    const slot = findStructureDropSlot(area, { id, kind }, { x: 100, y });
    return slot && [slot.beforeId, slot.kind];
  };
  return { cards, heads, outline, slotAt };
}

it('drops a section between sections, into a group that is there, and after an empty chapter', () => {
  const { cards, heads, slotAt } = setUp();
  expect(slotAt('D', 'section', cards.get('A')!.top + 2)).toEqual(['A', 'section']);
  expect(slotAt('D', 'section', cards.get('B1')!.top - 5)).toEqual(['B1', 'sub']);
  expect(slotAt('D', 'section', heads.get('Two')!.bottom - 5)).toEqual(['Three', 'section']);
});

it('keeps a section that has subsections out of other groups, and lets a subsection follow any section', () => {
  const { cards, slotAt } = setUp(ARTICLE.replace('### D\n\nd', '### D\n\nd\n\n#### D1\n\nd1'));
  expect(slotAt('B', 'section', cards.get('D1')!.top - 5)).toEqual(['D', 'section']);
  expect(slotAt('B1', 'sub', cards.get('A')!.bottom - 4)).toEqual(['B', 'sub']);
});

it('offers nothing where letting go would change nothing', () => {
  const { cards, slotAt } = setUp();
  expect(slotAt('A', 'section', cards.get('A')!.top)).toBeNull();
  expect(slotAt('A', 'section', cards.get('B')!.top - 5)).toBeNull();
  expect(slotAt('One', 'chapter', cards.get('B')!.top)).toBeNull();
});

it('moves chapters only between chapters', () => {
  const { cards, heads, slotAt } = setUp();
  expect(slotAt('Three', 'chapter', cards.get('A')!.top)).toEqual(['One', 'chapter']);
  expect(slotAt('One', 'chapter', heads.get('Three')!.bottom + 100)).toEqual([null, 'chapter']);
});

it('has a move the engine accepts for every place it offers', () => {
  const { outline } = setUp();
  const { slotAt } = setUp();
  const kinds: [string, StructureDragKind][] = [['One', 'chapter'], ['Three', 'chapter'], ['A', 'section'], ['B', 'section'], ['B1', 'sub'], ['D', 'section']];
  for (const [id, kind] of kinds) {
    for (let y = 0; y < 1100; y += 15) {
      const slot = slotAt(id, kind, y);
      if (!slot) continue;
      const plan = planSectionMove(outline, id, slot[0] as string | null, outline.levels[slot[1] as StructureDragKind]);
      expect(plan, `${id} at ${y}`).not.toBeNull();
      expect([...plan!.content.replace(/[#\s]/g, '')].sort().join('')).toBe([...ARTICLE.replace(/[#\s]/g, '')].sort().join(''));
    }
  }
});
