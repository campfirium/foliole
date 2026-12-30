import { memo, type KeyboardEvent } from 'react';

import { WorkspaceRightSidebarAssistantMarkdown } from '../WorkspaceRightSidebarAssistantMarkdown';

import { STRUCTURE_LINES_ALL } from './structureViewLayout';

const PREVIEW_LENGTH = 1200;

export interface StructureCardProps {
  body: string;
  id: string;
  isCurrent: boolean;
  kind: 'intro' | 'section' | 'sub';
  lines: number;
  number: string;
  onOpen: (id: string) => void;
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

export const StructureCard = memo(function StructureCard(props: StructureCardProps) {
  const isIntro = props.kind === 'intro';
  const press = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Enter' || event.target !== event.currentTarget) return;
    event.preventDefault();
    props.onOpen(props.id);
  };
  return (
    <div
      aria-current={props.isCurrent || undefined}
      className="structure-card"
      data-kind={props.kind}
      data-number={props.number}
      data-structure-drag={isIntro ? undefined : props.kind}
      data-structure-id={props.id}
      onClick={() => props.onOpen(props.id)}
      onKeyDown={press}
      role="button"
      tabIndex={0}
    >
      {isIntro ? null : <h3>{props.title}</h3>}
      <StructureCardBody body={props.body} lines={isIntro ? Math.max(1, props.lines) : props.lines} />
    </div>
  );
});
