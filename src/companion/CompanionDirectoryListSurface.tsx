import { Check, ChevronRight } from 'lucide-react';
import { useCallback, useMemo, useState, type ReactNode } from 'react';

import type { WorkspaceSnapshot } from '../../lib/core/database/workspaceSnapshot';
import { readDiveNode } from '../../lib/core/nodes/dive';
import { useLocalization } from '../shared/localization/LocalizationProvider';
import {
  resolveNodeDisplayTitle,
  resolveSystemEntryDisplayName
} from '../shared/localization/systemEntryNames';
import { resolveCompanionDirectoryCounts } from '../shared/platform/companion/browse/companionDirectoryCounts';
import { AppEmptyState } from '../shared/ui';

import { CompanionDirectoryBatchControls, useCompanionDirectoryBatchSelection, type CompanionListBatchMode } from './CompanionDirectoryBatchSelection';
import { CompanionDirectoryConversionMenu, useDirectoryConversionMenu } from './CompanionDirectoryConversionMenu';
import {
  type DirectorySection,
  type DirectoryListItem
} from './CompanionDirectoryModel';
import {
  resolveDirectoryRowMeta,
  resolveDirectoryRowSubtitle
} from './CompanionDirectoryVisualModel';
import { CompanionListViewport } from './CompanionListViewport';
import { RecentArticleRow } from './CompanionRecentArticleList';
import { CompanionTopicListMenu, useTopicListMenuWorkspace } from './CompanionTopicListMenu';
import type { useCompanionExternalDirectory } from './useCompanionExternalDirectory';
import { useCompanionFolderMenuGesture } from './useCompanionFolderMenuGesture';

type DirectoryRowProps = {
  /** The folder this list shows; its own name is not repeated on its rows. */
  containerNodeId?: string | undefined;
  selecting: boolean;
  markKind?: boolean;
  checked?: boolean | undefined;
  directory: ReturnType<typeof useCompanionExternalDirectory>;
  item: DirectoryListItem;
  onSelectItem(item: DirectoryListItem): void;
  restoreFolder?: ((onSaved: () => void) => void) | undefined;
  onStartDive?: ((id: string) => void) | undefined;
  snapshot: WorkspaceSnapshot | null;
};

function DirectoryRow(props: DirectoryRowProps) {
  const { locale, t } = useLocalization();
  const title =
    props.item.source === 'trashRoot'
      ? resolveNodeDisplayTitle(locale, 'special-trash', t(props.item.titleKey))
      : resolveNodeDisplayTitle(locale, props.item.nodeId, props.item.title);
  const subtitle = resolveDirectoryRowSubtitle(props.item, t)
    ?? (props.markKind && props.item.kind === 'folder' ? t('companion.directory.row.folder') : null);
  const meta = resolveDirectoryRowMeta({
    directory: props.directory,
    item: props.item,
    snapshot: props.snapshot
  });
  const internalFolder = !props.selecting && props.item.kind === 'folder' && props.item.source === 'internal' ? props.item : null;
  const folderWorkspace = useTopicListMenuWorkspace(internalFolder?.nodeId, internalFolder?.directDiveId);
  const folderMenuItem = folderWorkspace ? internalFolder : null;
  const [folderMenuOpen, setFolderMenuOpen] = useState(false);
  const openFolderMenu = useCallback(() => setFolderMenuOpen(true), []);
  const dive = props.item.source === 'virtual' ? readDiveNode(props.snapshot?.nodesById[props.item.nodeId]) : null;
  const conversionMenu = useDirectoryConversionMenu({
    nodeId: props.item.nodeId,
    enabled: !props.selecting && props.item.kind === 'folder' && (props.item.source === 'virtual' || props.item.source === 'trash'),
    onStart: dive && props.onStartDive ? () => props.onStartDive?.(dive.id) : undefined,
    restore: props.restoreFolder,
  });
  const hasFolderMenu = folderMenuItem || conversionMenu;
  const folderMenuGesture = useCompanionFolderMenuGesture(hasFolderMenu ? openFolderMenu : null);
  if (props.item.kind !== 'folder') return <DirectoryTopicRow {...props} title={title} />;
  return (
    <div className="flex items-center">
      <button
        {...folderMenuGesture}
        aria-keyshortcuts={hasFolderMenu ? 'Shift+F10' : undefined}
        aria-pressed={props.checked}
        aria-label={t(
          props.selecting ? 'companion.batch.selectRow' : 'companion.directory.openFolder',
          { title }
        )}
        className="flex min-h-16 select-none [-webkit-touch-callout:none] min-w-0 flex-1 items-center gap-2.5 border-b border-companion-divider bg-transparent py-3 text-left transition-colors focus:outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-companion-accent"
        data-testid={`companion-directory-node-${props.item.nodeId}`}
        onClick={() => props.onSelectItem(props.item)}
        type="button"
      >
        <DirectoryRowText title={title} subtitle={subtitle} />
        {meta ? (
          <span className="min-w-7 shrink-0 text-right text-[13px] font-medium leading-5 text-companion-text-tertiary">
            {meta}
          </span>
        ) : null}
        {!props.selecting && <ChevronRight className="h-4 w-4 shrink-0 text-companion-text-tertiary" />}
      </button>
      {conversionMenu && <CompanionDirectoryConversionMenu menu={conversionMenu}
        open={folderMenuOpen} setOpen={setFolderMenuOpen} title={title} />}
      {folderMenuItem && <CompanionTopicListMenu rowMenu={{ open: folderMenuOpen, onOpenChange: setFolderMenuOpen }}
        nodeId={folderMenuItem.nodeId} title={title} directDiveId={folderMenuItem.directDiveId} />}
    </div>
  );
}

function DirectoryRowText({ title, subtitle }: { title: string; subtitle: string | null }) {
  return <span className="min-w-0 flex-1">
    <span className="block truncate text-[15.5px] font-medium leading-5 text-foreground/90">{title}</span>
    {subtitle && <span className="mt-1 block line-clamp-1 text-[13px] leading-[18px] text-companion-text-tertiary">
      {subtitle}
    </span>}
  </span>;
}

/** Centered in the page like system list apps; the optional action is the page's main next step. */
function CompanionDirectoryEmptyState({ action, title }: { action?: ReactNode; title: string }) {
  return <AppEmptyState action={action} className="min-h-[50vh] px-4 text-companion-text-secondary"
    description="" surface="floating" title={title} />;
}

/** Flush with the page rail so entering selection shifts rows by only the box and its gap. */
const companionBatchCheckClassName = 'flex h-5 w-5 items-center justify-center rounded-[6px] border-[1.5px] '
  + 'border-[rgb(var(--role-ink-muted-rgb)/0.45)] text-companion-base transition-colors '
  + '[&>svg]:scale-75 [&>svg]:opacity-0 [&>svg]:transition '
  + 'peer-checked:border-companion-accent peer-checked:bg-companion-accent '
  + 'peer-checked:[&>svg]:scale-100 peer-checked:[&>svg]:opacity-100 peer-disabled:opacity-40 '
  + 'peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 '
  + 'peer-focus-visible:outline-companion-accent';

export function CompanionDirectoryList(props: {
  batchMode?: CompanionListBatchMode | undefined;
  containerNodeId?: string | undefined;
  trashRoot?: boolean | undefined;
  diveId?: string | undefined;
  directory: ReturnType<typeof useCompanionExternalDirectory>;
  emptyAction?: ReactNode;
  emptyLabel: string;
  header?: ReactNode;
  onSelectItem(item: DirectoryListItem): void;
  onStartDive?: ((id: string) => void) | undefined;
  sections: DirectorySection[];
  viewKey?: string;
  snapshot: WorkspaceSnapshot | null;
}) {
  const { locale, t } = useLocalization();
  const batch = useCompanionDirectoryBatchSelection(props);
  const controls = <>{!batch.active && props.header}<CompanionDirectoryBatchControls batch={batch} /></>;
  const entries = useMemo(() => flattenDirectorySections(props.sections), [props.sections]);
  if (entries.length === 0) {
    return <>{controls}<CompanionDirectoryEmptyState action={props.emptyAction}
      title={props.emptyLabel} /></>;
  }

  return <>{controls}<CompanionListViewport
    viewKey={props.viewKey ?? 'directory'} items={entries} getItemKey={(entry) => entry.key}
    estimateSize={(index) => entries[index]?.kind === 'header' ? 48 : entries[index]?.item.kind === 'folder' ? 72 : 124}
    renderItem={(entry) => {
      if (entry.kind === 'item') {
        const row = batch.rowSelection(entry.item);
        return <div className="flex min-w-0 items-center">
          {row && <label className="flex h-11 w-8 shrink-0 cursor-pointer items-center">
            <input type="checkbox" className="peer sr-only" checked={row.checked} disabled={batch.busy} onChange={row.toggle}
              aria-label={t('companion.batch.selectRow', { title: entry.item.title })} />
            <span aria-hidden="true" className={companionBatchCheckClassName}>
              <Check className="h-3.5 w-3.5" strokeWidth={3} />
            </span>
          </label>}
          {batch.active && !row && <span aria-hidden="true" className="h-11 w-8 shrink-0" />}
          <div className={`min-w-0 flex-1 ${batch.active && !row ? 'opacity-50' : ''}`} inert={batch.active && (!row || batch.busy)}>
            <DirectoryRow directory={props.directory} item={entry.item} selecting={batch.active} checked={row?.checked}
              markKind={entry.sectionId === 'current'} containerNodeId={props.containerNodeId}
              onSelectItem={batch.active ? () => row?.toggle() : props.onSelectItem}
              restoreFolder={batch.restoreFolderAction(entry.item)}
              onStartDive={props.onStartDive} snapshot={props.snapshot} />
          </div>
        </div>;
      }
      const section = entry.section;
      const title = section.id === 'home' ? resolveSystemEntryDisplayName(locale, 'home')
        : section.id === 'virtual' ? resolveSystemEntryDisplayName(locale, 'virtual-root')
        : section.titleKey ? t(section.titleKey) : null;
      return <div className={entry.first ? 'pb-2' : 'pb-2 pt-6'}>
        {title ? <h2 className="text-[15px] font-semibold leading-5 text-companion-text-secondary">{title}</h2> : null}
      </div>;
    }}
  /></>;
}

type DirectoryEntry = { kind: 'header'; key: string; section: DirectorySection; first: boolean }
  | { kind: 'item'; key: string; item: DirectoryListItem; sectionId: string };
function flattenDirectorySections(sections: DirectorySection[]): DirectoryEntry[] {
  return sections.flatMap((section, index): DirectoryEntry[] => [
    ...(section.id !== 'current' ? [{ kind: 'header' as const, key: `section:${section.id}`, section, first: index === 0 }] : []),
    ...section.items.map((item) => ({ kind: 'item' as const, key: item.id, item, sectionId: section.id }))
  ]);
}

function DirectoryTopicRow(props: DirectoryRowProps & { title: string }) {
  const node = props.snapshot?.nodesById[props.item.nodeId];
  const parent = node?.parentNodeId ? props.snapshot?.nodesById[node.parentNodeId] : null;
  return <RecentArticleRow
    article={{
      nodeId: props.item.nodeId,
      title: props.title,
      preview: props.item.preview,
      updatedAt: node?.updatedAt ?? '',
      folderLabel: parent?.kind === 'folder' && parent.id !== props.containerNodeId ? parent.title : null,
      ...('bodyStatus' in props.item && props.item.bodyStatus ? { bodyStatus: props.item.bodyStatus } : {})
    }}
    currentArticleId={null}
    materialCounts={node && props.snapshot ? resolveCompanionDirectoryCounts(props.snapshot).countMaterial(node.id) : undefined}
    hideMenu={props.selecting}
    checked={props.checked}
    onSelectArticle={() => props.onSelectItem(props.item)}
    testId={`companion-directory-node-${props.item.nodeId}`}
    directDiveId={props.item.source === 'internal' ? props.item.directDiveId : undefined}
  />;
}
