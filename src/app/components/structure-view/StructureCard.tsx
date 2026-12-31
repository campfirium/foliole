import { ClipboardPaste } from 'lucide-react';
import { memo, type KeyboardEvent, type MouseEvent } from 'react';

import type { TextPoint } from '../../../features/editor/adapters/sectionTextEditor';
import { useTranslation } from '../../../shared/localization/LocalizationProvider';
import { AppIconButton } from '../../../shared/ui';
import { WorkspaceRightSidebarAssistantMarkdown } from '../WorkspaceRightSidebarAssistantMarkdown';

import { readStructureClickPoint } from './structureClickPoint';
import { StructureCopyButton } from './StructureCopyButton';
import { STRUCTURE_LINES_ALL } from './structureViewLayout';
import { setStructureReplacing } from './structureViewStore';

const PREVIEW_LENGTH = 1200;

export interface StructureCardProps {
  body: string;
  id: string;
  isCurrent: boolean;
  isFlashing: boolean;
  kind: 'intro' | 'section' | 'sub';
  lines: number;
  number: string;
  onOpen: (id: string, kind: StructureCardProps['kind'], at?: { inTitle: boolean; point: TextPoint }) => void;
  onReadText: (id: string) => string | null;
  title: string;
}

function toPreview(body: string) {
  return body.slice(0, PREVIEW_LENGTH * 2)
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\*\*|__|`/g, '')
    .replace(/^\s*[-*+]\s+/gm, '· ')
    .replace(/^>\s?/gm, '')
    .replace(/\s*\n+\s*/g, '\n')
    .trim()
    .slice(0, PREVIEW_LENGTH);
}

function StructureCardBody({ body, lines }: { body: string; lines: number }) {
  if (!body || !lines) return null;
  if (lines === STRUCTURE_LINES_ALL) {
    return <div className="structure-card-body"><WorkspaceRightSidebarAssistantMarkdown source={body} /></div>;
  }
  return <p className="structure-card-lead">{toPreview(body)}</p>;
}

function StructureCardTools({ id, onReadText }: Pick<StructureCardProps, 'id' | 'onReadText'>) {
  const label = useTranslation()('desktop.structureView.pasteReplace');
  return (
    <div className="structure-card-tools" onClick={event => event.stopPropagation()}>
      <StructureCopyButton readText={() => onReadText(id)} />
      <AppIconButton
        className="size-7"
        icon={<ClipboardPaste className="size-3.5" />}
        label={label}
        onClick={() => setStructureReplacing({ draft: '', id, scope: 'subtree' })}
        title={label}
      />
    </div>
  );
}

/** Opening text has no title, only the line where one would be. */
function isInEmptyTitle(event: MouseEvent<HTMLElement>) {
  const line = event.currentTarget.querySelector('.structure-card-untitled');
  return Boolean(line && event.clientY < line.getBoundingClientRect().bottom);
}

export const StructureCard = memo(function StructureCard(props: StructureCardProps) {
  const isIntro = props.kind === 'intro';
  const press = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Enter' || event.target !== event.currentTarget) return;
    event.preventDefault();
    props.onOpen(props.id, props.kind);
  };
  return (
    <div
      aria-current={props.isCurrent || undefined}
      className="structure-card"
      data-flash={props.isFlashing || undefined}
      data-kind={props.kind}
      data-number={props.number}
      data-structure-drag={isIntro ? undefined : props.kind}
      data-structure-id={props.id}
      onClick={event => props.onOpen(props.id, props.kind, { inTitle: isInEmptyTitle(event), point: readStructureClickPoint(event) })}
      onKeyDown={press}
      role="button"
      tabIndex={0}
    >
      {isIntro ? null : <h3>{props.title}</h3>}
      {isIntro && props.lines ? <div aria-hidden="true" className="structure-card-untitled" /> : null}
      <StructureCardBody body={props.body} lines={isIntro ? Math.max(1, props.lines) : props.lines} />
      {isIntro ? null : <StructureCardTools id={props.id} onReadText={props.onReadText} />}
    </div>
  );
});
