import { useEffect, useMemo, useState } from 'react';

import type { UnreferencedAttachment } from '../../../../lib/platform/attachmentMaintenanceContract';
import { useTranslation } from '../../../shared/localization/LocalizationProvider';
import { openAttachmentFile } from '../../../shared/platform/desktop/attachmentListActions';
import { AppButton } from '../../../shared/ui';

import { cachedAttachmentFileLabel, loadAttachmentFileLabel } from './attachmentFileLabel';
import { formatAttachmentSize } from './attachmentManagerView';
import { ManagerList } from './ManagerList';

const ROW = 'grid grid-cols-[28px_minmax(0,1fr)_180px_96px] items-center gap-4 px-6';
const KEY = 'settings.attachments.manager.unreferenced';

function useFileLabel(storageKey: string) {
  const [label, setLabel] = useState(() => cachedAttachmentFileLabel(storageKey));
  useEffect(() => {
    let active = true;
    void loadAttachmentFileLabel(storageKey).then((value) => { if (active) setLabel(value); });
    return () => { active = false; };
  }, [storageKey]);
  return label;
}

function FileName(props: { file: UnreferencedAttachment }) {
  const t = useTranslation();
  const label = useFileLabel(props.file.storageKey);
  const text = label?.kind === 'pdf' ? label.title ?? t(`${KEY}.pdfPages`, { count: label.pages })
    : label?.kind === 'image' ? t(`${KEY}.imageSize`, { height: label.height, width: label.width })
      : label?.kind === 'pdfText' ? t(`${KEY}.pdfText`)
      : props.file.storageKey;
  return (
    <button className="flex min-w-0 items-center gap-2.5 text-left text-ui-lg hover:underline" onClick={() => { void openAttachmentFile(props.file.storageKey, false); }}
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

function TrashFooter(props: { bytes: number; keys: string[]; onTrash: (storageKeys: string[]) => Promise<void>; threshold: number }) {
  const t = useTranslation();
  const [moving, setMoving] = useState(false);
  return (
    <footer className="flex min-h-16 flex-none items-center gap-2.5 border-t border-foreground/[0.06] px-6">
      <span className="flex-1 text-ui-md text-foreground/70">
        {props.keys.length ? t('settings.attachments.manager.selected', { count: props.keys.length, size: formatAttachmentSize(props.bytes) })
          : t(`${KEY}.note`, { count: props.threshold })}
      </span>
      <AppButton disabled={moving || !props.keys.length} onClick={() => {
        setMoving(true);
        void props.onTrash(props.keys).finally(() => setMoving(false));
      }} variant="emphasis">{t(`${KEY}.moveToTrash`)}</AppButton>
    </footer>
  );
}

export function UnreferencedPane(props: {
  files: readonly UnreferencedAttachment[];
  onTrash: (storageKeys: string[]) => Promise<void>;
  query: string;
  threshold: number;
}) {
  const t = useTranslation();
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const visible = useMemo(() => {
    const needle = props.query.trim().toLocaleLowerCase();
    return [...props.files].sort((a, b) => b.sizeBytes - a.sizeBytes).filter((file) => {
      const label = cachedAttachmentFileLabel(file.storageKey);
      const text = label?.kind === 'pdf' ? `${label.title ?? ''} pdf` : label?.kind === 'image' ? 'image' : file.storageKey;
      return !needle || text.toLocaleLowerCase().includes(needle) || file.storageKey.includes(needle);
    });
  }, [props.files, props.query]);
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
      <div className={`${ROW} flex-none border-b border-foreground/[0.06] py-2.5 text-ui-base text-foreground/55`}>
        <input aria-label={t('settings.attachments.manager.selectAll')} checked={allSelected} disabled={!selectable.length}
          onChange={() => setSelected(allSelected ? new Set() : new Set(selectable.map((file) => file.storageKey)))} className="size-[18px]" type="checkbox" />
        <span>{t('settings.attachments.manager.column.name')}</span>
        <span>{t(`${KEY}.column.status`)}</span>
        <span className="text-right">{t('settings.attachments.manager.column.size')}</span>
      </div>
      <ManagerList empty={<p className="p-10 text-center text-ui-md text-foreground/45">{t(`${KEY}.empty`)}</p>}
        getKey={(file) => file.storageKey} items={visible} renderRow={(file) => (
          <div className={`${ROW} h-11 border-b border-foreground/[0.04]`} role="listitem">
            <input aria-label={t('settings.attachments.manager.selectRow', { name: file.storageKey })} checked={selected.has(file.storageKey)}
              disabled={!ready(file)} onChange={() => toggle(file.storageKey)} className="size-[18px]" type="checkbox" />
            <FileName file={file} />
            <span className="text-ui-md text-foreground/65">{statusText(t, file, props.threshold)}</span>
            <span className="text-right text-ui-md tabular-nums text-foreground/75">{formatAttachmentSize(file.sizeBytes)}</span>
          </div>
        )} />
      <TrashFooter bytes={selectedBytes} keys={chosen.map((file) => file.storageKey)} onTrash={props.onTrash} threshold={props.threshold} />
    </>
  );
}
