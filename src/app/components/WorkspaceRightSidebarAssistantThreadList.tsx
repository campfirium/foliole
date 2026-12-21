import { Trash2 } from 'lucide-react';

import type { NativeAssistantThreadIndexRecord } from '../../../lib/platform/nativeAssistantContract';
import type { Node } from '../../features/nodes/model/nodeTypes';
import { cn } from '../../shared/lib/utils';
import { useTranslation } from '../../shared/localization/LocalizationProvider';
import {
  AppIconButton,
  InspectorList,
  inspectorListTitleClassName
} from '../../shared/ui';

import { WorkspaceRightSidebarAssistantMaterialTags } from './WorkspaceRightSidebarAssistantMaterialTags';

const rowHighlightClassName = 'before:pointer-events-none before:absolute before:inset-x-2 before:inset-y-0 before:-z-local-raised before:rounded-sm before:transition-colors';

type ThreadListProps = {
  onOpenMaterial: (nodeId: string) => void;
  trashedNodeIds?: readonly string[] | undefined;
  nodesById: Record<string, Node>;
  records: NativeAssistantThreadIndexRecord[];
  selectedThreadId: string | null;
  onSelectRecord: (record: NativeAssistantThreadIndexRecord) => void;
  onRemoveRecord: (record: NativeAssistantThreadIndexRecord) => void;
  removingThreadId: string | null;
  /** Keeps the material line's height on rows that link no material. */
  reserveMaterialLine?: boolean;
};

export function WorkspaceRightSidebarAssistantThreadList(props: ThreadListProps) {
  const t = useTranslation();
  return (
    <InspectorList
      ariaLabel={t('desktop.rightPanel.assistant.threads')}
      className="min-h-0 shrink-0 py-1"
    >
      {props.records.map((record) => (
        <AssistantHistoryRow key={record.providerThreadId} record={record} list={props} />
      ))}
    </InspectorList>
  );
}

function AssistantHistoryRow({ record, list }: { record: NativeAssistantThreadIndexRecord; list: ThreadListProps }) {
  const t = useTranslation();
  const active = record.providerThreadId === list.selectedThreadId;
  return (
    <li
      className={cn(
        'group/history-row relative isolate min-w-0 px-inspector-list-inset py-2.5',
        rowHighlightClassName,
        active
          ? 'before:bg-[color-mix(in_srgb,var(--app-surface)_92%,rgb(var(--role-accent-rgb))_8%)]'
          : 'hover:before:bg-[color-mix(in_srgb,var(--app-surface)_97%,rgb(var(--role-ink-rgb))_3%)]'
      )}
    >
      <div className="min-w-0">
        <AssistantHistorySelect active={active} record={record} onSelect={() => list.onSelectRecord(record)} />
        <div className={cn('mt-0.5', list.reserveMaterialLine ? 'min-h-5' : 'empty:hidden')}>
          <WorkspaceRightSidebarAssistantMaterialTags
            appearance="history"
            location={record.location}
            linkedMaterialIds={record.linkedMaterialIds}
            nodesById={list.nodesById}
            onOpenMaterial={list.onOpenMaterial}
            trashedNodeIds={list.trashedNodeIds}
          />
        </div>
      </div>
      <AppIconButton
        className={cn(
          'pointer-events-none absolute bottom-1.5 right-2.5 size-7 text-foreground/50 opacity-0 transition-opacity group-hover/history-row:pointer-events-auto group-hover/history-row:opacity-100 focus-visible:pointer-events-auto focus-visible:opacity-100',
          active
            ? 'bg-[color-mix(in_srgb,var(--app-surface)_92%,rgb(var(--role-accent-rgb))_8%)]'
            : 'bg-[color-mix(in_srgb,var(--app-surface)_97%,rgb(var(--role-ink-rgb))_3%)]'
        )}
        disabled={list.removingThreadId === record.providerThreadId}
        icon={<Trash2 aria-hidden className="size-3.5" strokeWidth={1.8} />}
        label={t('desktop.rightPanel.assistant.removeThread')}
        onClick={() => list.onRemoveRecord(record)}
      />
      <AssistantHistoryDivider />
    </li>
  );
}

function AssistantHistorySelect({ active, record, onSelect }: { active: boolean; record: NativeAssistantThreadIndexRecord; onSelect: () => void }) {
  const t = useTranslation();
  const preview = record.preview || t('desktop.rightPanel.assistant.noPreview');
  const showPreview = !previewRepeatsTitle(record.title, preview);
  return (
    <button
      aria-current={active || undefined}
      className="block w-full min-w-0 rounded-sm text-left focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
      onClick={onSelect}
      type="button"
    >
      <span
        className={cn(inspectorListTitleClassName, showPreview ? 'block truncate' : 'line-clamp-2 break-words')}
        title={record.title}
      >
        {record.title}
      </span>
      {showPreview && (
        <span className="line-clamp-2 break-words text-ui-base leading-5 text-foreground/68" title={preview}>
          {preview}
        </span>
      )}
    </button>
  );
}

function AssistantHistoryDivider() {
  return (
    <span
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-inspector-list-inset bottom-0 h-px bg-divider group-last/history-row:hidden"
    />
  );
}

// Both fields are clipped from a prompt, so a longer clip of the same prompt starts with the title.
function previewRepeatsTitle(title: string, preview: string) {
  const shown = title.trim();
  return shown.endsWith('...')
    ? preview.trim().startsWith(shown.slice(0, -3).trimEnd())
    : preview.trim() === shown;
}
