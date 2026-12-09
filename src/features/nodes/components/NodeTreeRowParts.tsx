import type { ReactNode } from 'react';

import { cn } from '../../../shared/lib/utils';
import { TruncatedTextTooltip } from '../../../shared/ui';
import { projectNodeListLabel } from '../model/nodeListLabelProjection';

import { NodeRenameInput } from './NodeRenameInput';
import type { useRenameState } from './NodeTreeRowRename';

export function renderNodeLabel(
  label: string,
  rename: ReturnType<typeof useRenameState>,
  className = 'node-tree-row-text block min-w-0 flex-1 truncate',
  tooltipText?: string
) {
  if (rename.isRenaming) {
    return (
      <NodeRenameInput
        draftTitle={rename.draftTitle}
        focusBodyOnTab={rename.focusBodyOnTab}
        label={label}
        onCancel={rename.cancelRename}
        onChange={rename.setDraftTitle}
        onSubmit={rename.submitRename}
      />
    );
  }
  const projectedLabel = projectNodeListLabel(label);
  const projectedTooltipText = tooltipText ? projectNodeListLabel(tooltipText) : projectedLabel;
  return (
    <TruncatedTextTooltip className={className} forceTooltip={projectedTooltipText !== projectedLabel} text={projectedTooltipText}>
      {projectedLabel}
    </TruncatedTextTooltip>
  );
}

export function NodeTreeRowExpandToggle(props: {
  hasChildren: boolean;
  isCollapsed: boolean;
  nodeId: string;
  onToggleCollapse: (nodeId: string) => void;
  showLeafPlaceholder: boolean;
  leading?: ReactNode;
}) {
  if (!props.hasChildren) {
    if (props.leading) {
      return (
        <span aria-hidden="true" className="mr-[0.1875rem] flex size-[1.125rem] flex-none items-center justify-center" data-node-tree-leaf-leading="true">
          {props.leading}
        </span>
      );
    }
    if (!props.showLeafPlaceholder) {
      return <span aria-hidden="true" className="mr-[0.1875rem] size-[1.125rem] flex-none" />;
    }
    return (
      <span
        aria-hidden="true"
        className="pointer-events-none mr-[0.1875rem] flex size-[1.125rem] flex-none items-center justify-center opacity-15"
        data-node-tree-chevron-placeholder="true"
      >
        <ChevronDownIcon className="-rotate-90" />
      </span>
    );
  }
  return (
    <span
      aria-hidden="true"
      className="mr-[0.1875rem] flex size-[1.125rem] flex-none items-center justify-center opacity-55"
      data-node-tree-chevron="true"
      onClick={(event) => (event.stopPropagation(), props.onToggleCollapse(props.nodeId))}
    >
      <ChevronDownIcon className={cn(props.isCollapsed && '-rotate-90')} />
    </span>
  );
}

function ChevronDownIcon({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      className={cn('h-[1.125rem] w-[1.125rem] transition-transform', className)}
      viewBox="0 0 16 16"
    >
      <path
        d="M4.5 6.5 8 10l3.5-3.5"
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="0.95"
      />
    </svg>
  );
}
