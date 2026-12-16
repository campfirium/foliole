import { Search } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';

import type { NativeUsedAttachment } from '../../../../lib/platform/nativeAttachmentListContract';
import { useTranslation } from '../../../shared/localization/LocalizationProvider';
import { listUsedAttachments } from '../../../shared/platform/desktop/attachmentListActions';
import {
  AppButton, AppDialog, AppDialogBody, AppDialogContent, AppDialogOverlay, AppDialogPortal, AppDialogTitle,
  AppDropdownMenu, AppDropdownMenuContent, AppDropdownMenuItem, AppDropdownMenuTrigger, AppInput
} from '../../../shared/ui';
import { settingsDialogBounds } from '../../../shared/ui/settingsDialogBounds';
import type { PdfCompressMode } from '../../pdf/compress/pdfCompressEngine';

import {
  DEFAULT_ATTACHMENT_SORT, formatAttachmentSize, keepVisibleSelection, nextAttachmentSort, tabBytes, visibleAttachments,
  type AttachmentManagerTab, type AttachmentSort, type AttachmentSortKey
} from './attachmentManagerView';
import { BatchCompressConfirm, BatchCompressDone } from './BatchCompressDialogs';
import { ManagerList } from './ManagerList';
import { TrashPane } from './TrashPane';
import { UnreferencedPane } from './UnreferencedPane';
import { cleanupBytes, useAttachmentCleanup, type AttachmentCleanupLoad } from './useAttachmentCleanup';
import { useBatchCompress } from './useBatchCompress';

const TABS: AttachmentManagerTab[] = ['all', 'pdf', 'image', 'unreferenced', 'trash'];
const ROW = 'grid grid-cols-[28px_minmax(0,1.3fr)_minmax(0,1fr)_96px] items-center gap-4 px-6';

type Load = { status: 'loading' } | { status: 'failed' } | { status: 'ready'; files: NativeUsedAttachment[] };

function TopicPath(props: { file: NativeUsedAttachment; onOpenNode: (nodeId: string) => void }) {
  const t = useTranslation();
  const [first, ...rest] = props.file.topics;
  if (!first) return null;
  const path = first.path.join(' / ');
  const link = 'min-w-0 truncate text-left text-ui-md text-foreground/60 hover:text-foreground hover:underline';
  if (!rest.length) {
    return <button className={link} onClick={() => props.onOpenNode(first.node_id)} title={path} type="button">{path}</button>;
  }
  return (
    <AppDropdownMenu>
      <AppDropdownMenuTrigger asChild>
        <button className={link} title={path} type="button">
          {t('settings.attachments.manager.sharedPath', { path, count: props.file.topics.length, more: rest.length })}
        </button>
      </AppDropdownMenuTrigger>
      <AppDropdownMenuContent align="start" className="max-w-[480px]">
        {props.file.topics.map((topic) => (
          <AppDropdownMenuItem key={topic.node_id} onSelect={() => props.onOpenNode(topic.node_id)}>
            <span className="truncate">{topic.path.join(' / ')}</span>
          </AppDropdownMenuItem>
        ))}
      </AppDropdownMenuContent>
    </AppDropdownMenu>
  );
}

function SortHeader(props: { label: string; column: AttachmentSortKey; sort: AttachmentSort; onSort: (key: AttachmentSortKey) => void; end?: boolean }) {
  const active = props.sort.key === props.column;
  return (
    <button aria-sort={active ? (props.sort.ascending ? 'ascending' : 'descending') : undefined}
      className={`${props.end ? 'text-right' : 'text-left'} text-ui-base text-foreground/55 hover:text-foreground`}
      onClick={() => props.onSort(props.column)} type="button">
      {props.label}{active ? (props.sort.ascending ? ' ↑' : ' ↓') : ''}
    </button>
  );
}

function useAttachmentList() {
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [generation, setGeneration] = useState(0);
  useEffect(() => {
    let current = true;
    listUsedAttachments()
      .then((files) => { if (current) setLoad({ status: 'ready', files }); })
      .catch(() => { if (current) setLoad({ status: 'failed' }); });
    return () => { current = false; };
  }, [generation]);
  return { load, reload: () => setGeneration((value) => value + 1) };
}

function useManagerSelection(files: NativeUsedAttachment[]) {
  const [tab, setTab] = useState<AttachmentManagerTab>('all');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<AttachmentSort>(DEFAULT_ATTACHMENT_SORT);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const visible = useMemo(() => visibleAttachments(files, tab, query, sort), [files, tab, query, sort]);
  useEffect(() => setSelected((current) => keepVisibleSelection(current, visible)), [visible]);
  const allSelected = visible.length > 0 && visible.every((file) => selected.has(file.storage_key));
  return {
    allSelected, query, selected, sort, tab, visible, setQuery, setTab,
    selectedBytes: visible.reduce((sum, file) => sum + (selected.has(file.storage_key) ? file.size_bytes : 0), 0),
    clear: () => setSelected(new Set()),
    onSort: (key: AttachmentSortKey) => setSort((current) => nextAttachmentSort(current, key)),
    toggle: (key: string) => setSelected((current) => {
      const next = new Set(current);
      if (!next.delete(key)) next.add(key);
      return next;
    }),
    toggleAll: () => setSelected(allSelected ? new Set() : new Set(visible.map((file) => file.storage_key)))
  };
}

type ManagerSelection = ReturnType<typeof useManagerSelection>;

function tabSize(files: NativeUsedAttachment[], cleanup: AttachmentCleanupLoad, tab: AttachmentManagerTab) {
  if (tab !== 'unreferenced' && tab !== 'trash') return tabBytes(files, tab);
  if (cleanup.status !== 'ready') return null;
  const listed = tab === 'trash' ? cleanup.trash : cleanup.unreferenced;
  // An empty list shows no size rather than the smallest rounded one.
  return listed.length ? cleanupBytes(listed) : null;
}

function TabBar(props: { cleanup: AttachmentCleanupLoad; files: NativeUsedAttachment[]; view: ManagerSelection }) {
  const t = useTranslation();
  return (
    <div className="flex flex-none gap-7" role="tablist">
      {TABS.map((id) => {
        const size = tabSize(props.files, props.cleanup, id);
        return (
        <button aria-selected={props.view.tab === id} className="border-b-2 border-transparent py-3.5 text-ui-lg text-foreground/70 hover:text-foreground aria-selected:border-foreground aria-selected:font-medium aria-selected:text-foreground"
          key={id} onClick={() => props.view.setTab(id)} role="tab" type="button">
          {t(`settings.attachments.manager.tab.${id}`)}
          {size === null ? null : <span className="ml-2 text-ui-base font-normal text-foreground/50">{formatAttachmentSize(size)}</span>}
        </button>
        );
      })}
    </div>
  );
}

function ListHeader(props: { view: ManagerSelection }) {
  const t = useTranslation();
  const { view } = props;
  return (
    <div className={`${ROW} flex-none border-b border-foreground/[0.06] py-2.5`}>
      <input aria-label={t('settings.attachments.manager.selectAll')} checked={view.allSelected} disabled={!view.visible.length}
        onChange={view.toggleAll} type="checkbox" />
      <SortHeader column="name" label={t('settings.attachments.manager.column.name')} onSort={view.onSort} sort={view.sort} />
      <SortHeader column="path" label={t('settings.attachments.manager.column.path')} onSort={view.onSort} sort={view.sort} />
      <SortHeader column="size" end label={t('settings.attachments.manager.column.size')} onSort={view.onSort} sort={view.sort} />
    </div>
  );
}

function Rows(props: { load: Load; view: ManagerSelection; onOpenNode: (nodeId: string) => void }) {
  const t = useTranslation();
  const { load, view } = props;
  const message = (
    <p className="p-10 text-center text-ui-md text-foreground/45">
      {t(load.status === 'loading' ? 'settings.attachments.manager.loading'
        : load.status === 'failed' ? 'settings.attachments.manager.loadFailed' : 'settings.attachments.manager.empty')}
    </p>
  );
  return <ManagerList empty={message} getKey={(file) => file.storage_key} items={load.status === 'ready' ? view.visible : []} renderRow={(file) => (
    <div className={`${ROW} h-11 border-b border-foreground/[0.04] data-[selected=true]:bg-[var(--app-control-bg-hover-color)]`}
      data-selected={view.selected.has(file.storage_key)} role="listitem">
      <input aria-label={t('settings.attachments.manager.selectRow', { name: file.name })} checked={view.selected.has(file.storage_key)}
        onChange={() => view.toggle(file.storage_key)} type="checkbox" />
      <span className="truncate text-ui-lg" title={file.name}>{file.name}</span>
      <TopicPath file={file} onOpenNode={props.onOpenNode} />
      <span className="text-right text-ui-md tabular-nums text-foreground/75">{formatAttachmentSize(file.size_bytes)}</span>
    </div>
  )} />;
}

function Footer(props: { batch: BatchCompress; onCompress: () => void; view: ManagerSelection }) {
  const t = useTranslation();
  const { batch, view } = props;
  const bar = 'flex min-h-16 flex-none items-center gap-2.5 border-t border-foreground/[0.06] px-6';
  if (batch.state.status === 'running') {
    const progress = batch.state.progress;
    return (
      <footer className={bar}>
        <span className="min-w-0 flex-1 truncate text-ui-md text-foreground/70" role="status">
          {progress ? t('settings.attachments.manager.compress.progress', { index: progress.index, name: progress.name, total: progress.total }) : ''}
        </span>
        <AppButton onClick={batch.stop}>{t('settings.attachments.manager.compress.stop')}</AppButton>
      </footer>
    );
  }
  return (
    <footer className={bar}>
      <span className="flex-1 text-ui-md text-foreground/70">
        {view.selected.size ? t('settings.attachments.manager.selected', { count: view.selected.size, size: formatAttachmentSize(view.selectedBytes) }) : ''}
      </span>
      {view.selected.size ? <AppButton onClick={view.clear}>{t('settings.attachments.manager.clearSelection')}</AppButton> : null}
      {view.selected.size ? (
        <AppButton onClick={props.onCompress} variant="emphasis">
          {t('settings.attachments.manager.compress.action')}
        </AppButton>
      ) : null}
    </footer>
  );
}

type BatchCompress = ReturnType<typeof useBatchCompress>;

/** The batch runs over what is selected and visible when it starts; the list reloads once it ends. */
function useManagerCompress(view: ManagerSelection, reload: () => void) {
  const [confirming, setConfirming] = useState(false);
  const batch = useBatchCompress(() => {
    view.clear();
    reload();
  });
  const files = view.visible.filter((file) => view.selected.has(file.storage_key));
  return {
    batch, confirming, files,
    cancel: () => setConfirming(false),
    open: () => setConfirming(true),
    start: (mode: PdfCompressMode) => {
      setConfirming(false);
      batch.start(files, mode);
    }
  };
}

function SearchField(props: { onChange: (value: string) => void; value: string }) {
  const t = useTranslation();
  return (
    <div className="relative ml-auto w-[300px] flex-none">
      <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-foreground/45" />
      <AppInput aria-label={t('settings.attachments.manager.search')} className="h-9 pl-9 text-ui-md" onChange={(event) => props.onChange(event.target.value)}
        placeholder={t('settings.attachments.manager.search')} type="search" value={props.value} />
    </div>
  );
}

function CleanupTab(props: { cleanup: ReturnType<typeof useAttachmentCleanup>; query: string; tab: 'trash' | 'unreferenced' }) {
  const t = useTranslation();
  const { cleanup } = props;
  if (cleanup.load.status !== 'ready') {
    return (
      <p className="p-10 text-center text-ui-md text-foreground/45">
        {t(cleanup.load.status === 'loading' ? 'settings.attachments.manager.loading' : 'settings.attachments.manager.loadFailed')}
      </p>
    );
  }
  return props.tab === 'trash'
    ? <TrashPane files={cleanup.load.trash} onRemove={cleanup.remove} onRestore={cleanup.restore} />
    : <UnreferencedPane files={cleanup.load.unreferenced} onTrash={cleanup.trash} query={props.query} threshold={cleanup.load.threshold} />;
}

export function AttachmentManagerDialog(props: { onClose: () => void; onOpenNode: (nodeId: string) => void }) {
  const t = useTranslation();
  const { load, reload } = useAttachmentList();
  const files = useMemo(() => (load.status === 'ready' ? load.files : []), [load]);
  const view = useManagerSelection(files);
  const compress = useManagerCompress(view, reload);
  const { batch } = compress;
  const cleanup = useAttachmentCleanup();
  return (
    <AppDialog onOpenChange={(open) => { if (!open) props.onClose(); }} open>
      <AppDialogPortal>
        <AppDialogOverlay />
        <AppDialogContent aria-describedby={undefined} className={settingsDialogBounds} layout="task">
          <AppDialogTitle>{t('settings.attachments.manager.title')}</AppDialogTitle>
          <AppDialogBody className="flex min-h-0 flex-1 flex-col overflow-hidden !p-0">
            <div className="flex flex-none items-center gap-4 border-b border-foreground/[0.06] px-6">
              <TabBar cleanup={cleanup.load} files={files} view={view} />
              {view.tab === 'trash' ? null : <SearchField onChange={view.setQuery} value={view.query} />}
            </div>
            {view.tab === 'unreferenced' || view.tab === 'trash' ? <CleanupTab cleanup={cleanup} query={view.query} tab={view.tab} /> : (
              <>
                <ListHeader view={view} />
                <Rows load={load} onOpenNode={props.onOpenNode} view={view} />
                <Footer batch={batch} onCompress={compress.open} view={view} />
              </>
            )}
          </AppDialogBody>
        </AppDialogContent>
      </AppDialogPortal>
      {compress.confirming ? <BatchCompressConfirm files={compress.files} onCancel={compress.cancel} onStart={compress.start} /> : null}
      {batch.state.status === 'finished' ? <BatchCompressDone onClose={batch.dismiss} report={batch.state.report} /> : null}
    </AppDialog>
  );
}
