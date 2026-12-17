import { useEffect, useMemo, useRef, useState } from 'react';

import type { UnreferencedAttachment } from '../../../../lib/platform/attachmentMaintenanceContract';
import { useTranslation } from '../../../shared/localization/LocalizationProvider';
import { openAttachmentFile } from '../../../shared/platform/desktop/attachmentListActions';
import {
  AppButton, AppDialog, AppDialogActions, AppDialogBody, AppDialogContent, AppDialogDescription, AppDialogOverlay,
  AppDialogPortal, AppDialogTitle
} from '../../../shared/ui';

import { cachedAttachmentFileLabel, loadAttachmentFileLabel } from './attachmentFileLabel';
import { formatAttachmentSize } from './attachmentManagerView';
import { ManagerList } from './ManagerList';
import { deleteUnreferencedFiles, type AttachmentDeleteOutcome, type AttachmentDeleteProgress } from './useAttachmentCleanup';

const ROW = 'grid grid-cols-[28px_minmax(0,1fr)_88px_96px] items-center gap-4 px-6';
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

function DeleteDialog(props: { count: number; onCancel: () => void; onConfirm: () => void; size: string }) {
  const t = useTranslation();
  return (
    <AppDialog onOpenChange={(open) => { if (!open) props.onCancel(); }} open>
      <AppDialogPortal>
        <AppDialogOverlay />
        <AppDialogContent className="w-[calc(100vw-3rem)] max-w-[420px]" layout="task">
          <AppDialogTitle>{t(`${KEY}.deleteTitle`, { count: props.count })}</AppDialogTitle>
          <AppDialogBody><AppDialogDescription>{t(`${KEY}.deleteHint`, { size: props.size })}</AppDialogDescription></AppDialogBody>
          <AppDialogActions>
            <AppButton onClick={props.onCancel}>{t('common.cancel')}</AppButton>
            <AppButton onClick={props.onConfirm} variant="danger">{t(`${KEY}.delete`)}</AppButton>
          </AppDialogActions>
        </AppDialogContent>
      </AppDialogPortal>
    </AppDialog>
  );
}

function outcomeText(t: ReturnType<typeof useTranslation>, outcome: AttachmentDeleteOutcome) {
  const parts = [t(outcome.stopped ? `${KEY}.stoppedResult` : `${KEY}.deletedResult`, { count: outcome.deleted })];
  if (outcome.kept) parts.push(t(`${KEY}.keptResult`, { count: outcome.kept }));
  if (outcome.failed) parts.push(t(`${KEY}.failedResult`, { count: outcome.failed }));
  return parts.join(' ');
}

/** Deletion runs while the pane is open; closing the manager stops it after the current batch. */
function useDeletion(onDeleted: () => void) {
  const [progress, setProgress] = useState<AttachmentDeleteProgress | null>(null);
  const [outcome, setOutcome] = useState<AttachmentDeleteOutcome | null>(null);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  const start = (keys: string[]) => {
    const current = new AbortController();
    controller.current = current;
    setOutcome(null);
    setProgress({ done: 0, total: keys.length });
    void deleteUnreferencedFiles(keys, setProgress, current.signal).then((result) => {
      setProgress(null);
      setOutcome(result);
      onDeleted();
    });
  };
  return { outcome, progress, start, stop: () => controller.current?.abort() };
}

function DeleteFooter(props: { bytes: number; keys: string[]; onDeleted: () => void }) {
  const t = useTranslation();
  const [confirming, setConfirming] = useState(false);
  const deletion = useDeletion(props.onDeleted);
  const { progress } = deletion;
  const message = progress ? t(`${KEY}.deleting`, { done: progress.done, total: progress.total })
    : props.keys.length ? t('settings.attachments.manager.selected', { count: props.keys.length, size: formatAttachmentSize(props.bytes) })
      : deletion.outcome ? outcomeText(t, deletion.outcome) : t(`${KEY}.note`);
  return (
    <footer className="flex min-h-16 flex-none items-center gap-2.5 border-t border-foreground/[0.06] px-6">
      <span aria-live="polite" className="flex-1 text-ui-md text-foreground/70">{message}</span>
      {progress ? <AppButton onClick={deletion.stop}>{t(`${KEY}.stop`)}</AppButton> : (
        <AppButton disabled={!props.keys.length} onClick={() => setConfirming(true)} variant="danger">{t(`${KEY}.deleteAction`)}</AppButton>
      )}
      {confirming ? (
        <DeleteDialog count={props.keys.length} onCancel={() => setConfirming(false)}
          onConfirm={() => { setConfirming(false); deletion.start(props.keys); }} size={formatAttachmentSize(props.bytes)} />
      ) : null}
    </footer>
  );
}

export function UnreferencedPane(props: {
  files: readonly UnreferencedAttachment[];
  onDeleted: () => void;
  query: string;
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
  // Only rows the search shows count, so a file hidden by the search is never deleted.
  const chosen = visible.filter((file) => selected.has(file.storageKey));
  const selectedBytes = chosen.reduce((sum, file) => sum + file.sizeBytes, 0);
  const toggle = (key: string) => setSelected((current) => {
    const next = new Set(current);
    if (!next.delete(key)) next.add(key);
    return next;
  });
  const allSelected = visible.length > 0 && chosen.length === visible.length;
  return (
    <>
      <div className={`${ROW} flex-none border-b border-foreground/[0.06] py-2.5 text-ui-base text-foreground/55`}>
        <input aria-label={t('settings.attachments.manager.selectAll')} checked={allSelected} disabled={!visible.length}
          onChange={() => setSelected(allSelected ? new Set() : new Set(visible.map((file) => file.storageKey)))} className="size-[18px]" type="checkbox" />
        <span>{t('settings.attachments.manager.column.name')}</span>
        <span className="text-right" title={t(`${KEY}.daysHint`)}>{t(`${KEY}.days`)}</span>
        <span className="text-right">{t('settings.attachments.manager.column.size')}</span>
      </div>
      <ManagerList empty={<p className="p-10 text-center text-ui-md text-foreground/45">{t(`${KEY}.empty`)}</p>}
        getKey={(file) => file.storageKey} items={visible} renderRow={(file) => (
          <div className={`${ROW} h-11 border-b border-foreground/[0.04]`} role="listitem">
            <input aria-label={t('settings.attachments.manager.selectRow', { name: file.storageKey })} checked={selected.has(file.storageKey)}
              onChange={() => toggle(file.storageKey)} className="size-[18px]" type="checkbox" />
            <FileName file={file} />
            <span className="text-right text-ui-md tabular-nums text-foreground/75">{t(file.observedDays === 1 ? `${KEY}.daysValue.one` : `${KEY}.daysValue.many`, { count: file.observedDays })}</span>
            <span className="text-right text-ui-md tabular-nums text-foreground/75">{formatAttachmentSize(file.sizeBytes)}</span>
          </div>
        )} />
      <DeleteFooter bytes={selectedBytes} keys={chosen.map((file) => file.storageKey)}
        onDeleted={() => { setSelected(new Set()); props.onDeleted(); }} />
    </>
  );
}
