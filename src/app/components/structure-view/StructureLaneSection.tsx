import { ChevronDown } from 'lucide-react';

import type { EditorAdapterConnection } from '../../../features/editor/adapters/editorAdapterConnection';
import type { StructureBlock, StructureLane } from '../../../features/structure-view/model/structureBoard';
import { readSectionBody, type StructureOutline, type StructureSection } from '../../../features/structure-view/model/structureSections';
import { useTranslation } from '../../../shared/localization/LocalizationProvider';
import { AppIconButton } from '../../../shared/ui';

import { StructureCard, type StructureCardProps } from './StructureCard';
import { readTitleCaret, StructureTitleInput } from './StructureTitleInput';
import { toggleStructureFold, type StructureEditing } from './structureViewStore';

export interface StructureLaneSectionProps {
  columns: number;
  connection: EditorAdapterConnection;
  currentId: string | null;
  editing: StructureEditing | null;
  flashId: string | null;
  isFolded: boolean;
  lane: StructureLane;
  lines: number;
  numbers: ReadonlyMap<string, string>;
  onEditTitle: (id: string, caret: number) => void;
  onOpen: StructureCardProps['onOpen'];
  onReadText: StructureCardProps['onReadText'];
  outline: StructureOutline;
}

function renderCard(props: StructureLaneSectionProps, section: StructureSection, kind: StructureCardProps['kind']) {
  const number = props.numbers.get(section.id) ?? '';
  return (
    <StructureCard
      body={readSectionBody(props.outline, section)}
      id={section.id}
      isCurrent={section.id === props.currentId}
      isFlashing={section.id === props.flashId}
      key={section.id}
      kind={kind}
      lines={props.lines}
      number={section.rank === 'chapter' ? `${number}.0` : number}
      onOpen={props.onOpen}
      onReadText={props.onReadText}
      title={section.text}
    />
  );
}

function renderBlock(props: StructureLaneSectionProps, block: StructureBlock) {
  const card = renderCard(props, block.section, 'section');
  if (!block.subs.length) return card;
  const span = Math.min(props.columns, block.subs.length + 1);
  return (
    <div
      className="structure-group"
      key={block.section.id}
      style={{ gridColumn: `1 / span ${span}`, gridTemplateColumns: `repeat(${span}, minmax(0, 1fr))` }}
    >
      {card}
      {block.subs.map(sub => renderCard(props, sub, 'sub'))}
    </div>
  );
}

function StructureChapterHead({ chapter, isCurrent, props }: { chapter: StructureSection; isCurrent: boolean; props: StructureLaneSectionProps }) {
  const t = useTranslation();
  const { editing, isFolded } = props;
  const isEditing = editing?.kind === 'title' && editing.id === chapter.id;
  const label = t(isFolded ? 'desktop.structureView.expand' : 'desktop.structureView.collapse');
  return (
    <div className="structure-chapter" data-current={isCurrent || undefined} data-number={props.numbers.get(chapter.id) ?? ''} data-structure-drag="chapter" data-structure-id={chapter.id}>
      <AppIconButton
        aria-expanded={!isFolded}
        className="structure-fold size-6"
        icon={<ChevronDown className="size-3.5" />}
        label={label}
        onClick={() => toggleStructureFold(chapter.id)}
        title={label}
      />
      {isEditing ? (
        <h2><StructureTitleInput
          caret={editing.caret}
          connection={props.connection}
          id={chapter.id}
          title={props.outline.content.slice(chapter.titleFrom, chapter.titleTo)}
        /></h2>
      ) : (
        <h2 onClick={event => props.onEditTitle(chapter.id, readTitleCaret(event.currentTarget, event.clientX, event.clientY))}>{chapter.text}</h2>
      )}
    </div>
  );
}

function holdsCurrent(props: StructureLaneSectionProps) {
  const { chapter } = props.lane;
  if (!props.currentId || !chapter) return false;
  if (chapter.id === props.currentId) return true;
  return props.isFolded && props.lane.blocks.some(block => [block.section, ...block.subs].some(section => section.id === props.currentId));
}

export function StructureLaneSection(props: StructureLaneSectionProps) {
  const { blocks, chapter, intros } = props.lane;
  return (
    <section className="structure-lane">
      {chapter ? (
        <StructureChapterHead chapter={chapter} isCurrent={holdsCurrent(props)} props={props} />
      ) : null}
      {props.isFolded || (!blocks.length && !intros.length) ? null : (
        <div className="structure-grid" style={{ gridTemplateColumns: `repeat(${props.columns}, minmax(0, 1fr))` }}>
          {intros.map(intro => renderCard(props, intro, 'intro'))}
          {blocks.map(block => renderBlock(props, block))}
        </div>
      )}
    </section>
  );
}
