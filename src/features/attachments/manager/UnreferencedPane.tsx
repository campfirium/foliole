import { useEffect, useMemo, useState } from 'react';

import type { UnreferencedAttachment } from '../../../../lib/platform/attachmentMaintenanceContract';
import { useTranslation } from '../../../shared/localization/LocalizationProvider';
import { runAttachmentMaintenance } from '../../../shared/platform/attachments/attachmentMaintenance';
import { openAttachmentFile } from '../../../shared/platform/desktop/attachmentListActions';
import { AppButton, AppInput } from '../../../shared/ui';

import { readAttachmentFileLabel, type AttachmentFileLabel } from './attachmentFileLabel';
import { formatAttachmentSize } from './attachmentManagerView';

const ROW = 'grid grid-cols-[28px_minmax(0,1fr)_160px_80px] items-center gap-3 px-4';
const KEY = 'settings.attachments.manager.unreferenced';

type UnreferencedLoad = { status: 'loading' } | { status: 'failed' } | { files: UnreferencedAttachment[]; status: 'ready'; threshold: number };

/** Moving to the trash rechecks references in the main process; the list then reloads from what is left. */
export function useUnreferencedFiles() {
  const [load, setLoad] = useState<UnreferencedLoad>({ status: 'loading' });
  const [generation, setGeneration] = useState(0);
  useEffect(() => {
    let current = true;
    runAttachmentMaintenance({ action: 'unreferenced' })
      .then((status) => {
        if (!current) return;
        setLoad(status?.unreferenced ? { files: status.unreferenced, status: 'ready', threshold: status.observationThreshold } : { status: 'failed' });
      })
      .catch(() => { if (current) setLoad({ status: 'failed' }); });
    return () => { current = false; };
  }, [generation]);
  const reload = () => setGeneration((value) => value + 1);
  return {
    load,
    trash: async (storageKeys: string[]) => {
      await runAttachmentMaintenance({ action: 'trash-files', storageKeys }).catch(() => undefined);
      reload();
    }
  };
}

/** Labels load one file at a time, so a long list does not open every PDF at once. */
function useFileLabels(keys: readonly string[]) {
  const [labels, setLabels] = useState<ReadonlyMap<string, AttachmentFileLabel>>(new Map());
  const joined = keys.join('\n');
  useEffect(() => {
    let active = true;
    void (async () => {
      for (const key of joined ? joined.split('\n') : []) {
        const label = await readAttachmentFileLabel(key);
        if (!active) return;
        setLabels((current) => new Map(current).set(key, label));
      }
    })();
    return () => { active = false; };
  }, [joined]);
  return labels;
}

function FileName(props: { file: UnreferencedAttachment; label: AttachmentFileLabel | undefined }) {
  const t = useTranslation();
  const { label } = props;
  const text = label?.kind === 'pdf' ? label.title ?? t(`${KEY}.pdfPages`, { count: label.pages })
    : label?.kind === 'image' ? t(`${KEY}.imageSize`, { height: label.height, width: label.width })
      : label?.kind === 'pdfText' ? t(`${KEY}.pdfText`)
      : props.file.storageKey;
  return (
    <button className="flex min-w-0 items-center gap-2 text-left text-ui-sm hover:underline" onClick={() => { void openAttachmentFile(props.file.storageKey, false); }}
      title={t(`${KEY}.open`)} type="button">
      {label?.kind === 'image' ? <img alt="" className="size-7 flex-none rounded-sm object-cover" src={label.url} /> : null}
      <span className="truncate">{text}</span>
    </button>
  );
}

function statusText(t: ReturnType<typeof useTranslation>, file: UnreferencedAttachment, threshold: number) {
  const left = threshold - file.observedDays;
  return left <= 0 ? t(`${KEY}.ready`) : t(`${KEY}.daysLeft`, { count: left });
}

function TrashFooter(props: { bytes: number; keys: string[]; onTrash: (storageKeys: string[]) => Promise<void> }) {
  const t = useTranslation();
  const [moving, setMoving] = useState(false);
  return (
    <footer className="flex min-h-12 flex-none items-center gap-2 border-t border-foreground/[0.06] px-4">
      <span className="flex-1 text-ui-sm text-foreground/60">
        {props.keys.length ? t('settings.attachments.manager.selected', { count: props.keys.length, size: formatAttachmentSize(props.bytes) }) : ''}
      </span>
      {props.keys.length ? (
        <AppButton disabled={moving} onClick={() => {
          setMoving(true);
          void props.onTrash(props.keys).finally(() => setMoving(false));
        }} variant="emphasis">{t(`${KEY}.moveToTrash`)}</AppButton>
      ) : null}
    </footer>
  );
}

export function UnreferencedPane(props: {
  files: readonly UnreferencedAttachment[];
  onTrash: (storageKeys: string[]) => Promise<void>;
  threshold: number;
}) {
  const t = useTranslation();
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const labels = useFileLabels(useMemo(() => props.files.map((file) => file.storageKey), [props.files]));
  const visible = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase();
    return [...props.files].sort((a, b) => b.sizeBytes - a.sizeBytes).filter((file) => {
      const label = labels.get(file.storageKey);
      const text = label?.kind === 'pdf' ? `${label.title ?? ''} pdf` : label?.kind === 'image' ? 'image' : file.storageKey;
      return !needle || text.toLocaleLowerCase().includes(needle) || file.storageKey.includes(needle);
    });
  }, [labels, props.files, query]);
  const ready = (file: UnreferencedAttachment) => file.observedDays >= props.threshold;
  const selectable = visible.filter(ready);
  // Only rows the search shows and the threshold allows count, so a hidden or protected file is never moved.
  const chosen = selectable.filter((file) => selected.has(file.storageKey));
  const selectedBytes = chosen.reduce((sum, file) => sum + file.sizeBytes, 0);
  const toggle = (key: string) => setSelected((current) => {
    const next = new Set(current);
    if (!next.delete(key)) next.add(key);
    return next;
  });
  const allSelected = selectable.length > 0 && chosen.length === selectable.length;
  return (
    <>
      <div className="flex flex-none items-center gap-3 px-4 py-2.5">
        <AppInput aria-label={t('settings.attachments.manager.search')} className="w-72" onChange={(event) => setQuery(event.target.value)}
          placeholder={t('settings.attachments.manager.search')} type="search" value={query} />
        <span className="text-ui-xs text-foreground/50">{t(`${KEY}.note`, { count: props.threshold })}</span>
      </div>
      <div className={`${ROW} flex-none border-y border-foreground/[0.06] py-1.5 text-ui-xs text-foreground/50`}>
        <input aria-label={t('settings.attachments.manager.selectAll')} checked={allSelected} disabled={!selectable.length}
          onChange={() => setSelected(allSelected ? new Set() : new Set(selectable.map((file) => file.storageKey)))} type="checkbox" />
        <span>{t('settings.attachments.manager.column.name')}</span>
        <span>{t(`${KEY}.column.status`)}</span>
        <span className="text-right">{t('settings.attachments.manager.column.size')}</span>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto" role="list">
        {visible.length ? visible.map((file) => (
          <div className={`${ROW} min-h-10 border-b border-foreground/[0.04] py-1.5`} key={file.storageKey} role="listitem">
            <input aria-label={t('settings.attachments.manager.selectRow', { name: file.storageKey })} checked={selected.has(file.storageKey)}
              disabled={!ready(file)} onChange={() => toggle(file.storageKey)} type="checkbox" />
            <FileName file={file} label={labels.get(file.storageKey)} />
            <span className="text-ui-sm text-foreground/60">{statusText(t, file, props.threshold)}</span>
            <span className="text-right text-ui-sm tabular-nums text-foreground/70">{formatAttachmentSize(file.sizeBytes)}</span>
          </div>
        )) : <p className="p-10 text-center text-ui-sm text-foreground/45">{t(`${KEY}.empty`)}</p>}
      </div>
      <TrashFooter bytes={selectedBytes} keys={chosen.map((file) => file.storageKey)} onTrash={props.onTrash} />
    </>
  );
}
