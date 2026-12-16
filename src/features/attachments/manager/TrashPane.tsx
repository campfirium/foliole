import { useState } from 'react';

import type { AttachmentFileEntry } from '../../../../lib/platform/attachmentMaintenanceContract';
import { useTranslation } from '../../../shared/localization/LocalizationProvider';
import { openAttachmentFile } from '../../../shared/platform/desktop/attachmentListActions';
import {
  AppButton, AppDialog, AppDialogActions, AppDialogBody, AppDialogContent, AppDialogDescription, AppDialogOverlay,
  AppDialogPortal, AppDialogTitle
} from '../../../shared/ui';

import { formatAttachmentSize } from './attachmentManagerView';
import { ManagerList } from './ManagerList';
import { cleanupBytes } from './useAttachmentCleanup';

const ROW = 'grid grid-cols-[28px_minmax(0,1fr)_96px] items-center gap-4 px-6';
const KEY = 'settings.attachments.manager.trash';

/** A trashed file is outside the attachment protocol, so it shows its type and a short key rather than a preview. */
function trashName(t: ReturnType<typeof useTranslation>, storageKey: string) {
  const extension = storageKey.slice(storageKey.lastIndexOf('.') + 1).toLowerCase();
  const kind = extension === 'pdf' ? 'PDF' : extension === 'pdftext' ? t('settings.attachments.manager.unreferenced.pdfText')
    : t(`${KEY}.image`, { extension: extension.toUpperCase() });
  return `${kind} · ${storageKey.slice(0, 8)}`;
}

function RemoveDialog(props: { count: number; onCancel: () => void; onConfirm: () => void; size: string }) {
  const t = useTranslation();
  return (
    <AppDialog onOpenChange={(open) => { if (!open) props.onCancel(); }} open>
      <AppDialogPortal>
        <AppDialogOverlay />
        <AppDialogContent className="w-[calc(100vw-3rem)] max-w-[420px]" layout="task">
          <AppDialogTitle>{t(`${KEY}.removeTitle`, { count: props.count })}</AppDialogTitle>
          <AppDialogBody><AppDialogDescription>{t(`${KEY}.removeHint`, { size: props.size })}</AppDialogDescription></AppDialogBody>
          <AppDialogActions>
            <AppButton onClick={props.onCancel}>{t('common.cancel')}</AppButton>
            <AppButton onClick={props.onConfirm} variant="danger">{t(`${KEY}.remove`)}</AppButton>
          </AppDialogActions>
        </AppDialogContent>
      </AppDialogPortal>
    </AppDialog>
  );
}

function TrashFooter(props: { chosen: AttachmentFileEntry[]; onRemove: (keys: string[]) => Promise<void>; onRestore: (keys: string[]) => Promise<void> }) {
  const t = useTranslation();
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const keys = props.chosen.map((file) => file.storageKey);
  const size = formatAttachmentSize(cleanupBytes(props.chosen));
  const act = (action: (keys: string[]) => Promise<void>) => {
    setBusy(true);
    void action(keys).finally(() => setBusy(false));
  };
  return (
    <footer className="flex min-h-16 flex-none items-center gap-2.5 border-t border-foreground/[0.06] px-6">
      <span className="flex-1 text-ui-md text-foreground/70">
        {keys.length ? t('settings.attachments.manager.selected', { count: keys.length, size }) : t(`${KEY}.note`)}
      </span>
      <AppButton disabled={busy || !keys.length} onClick={() => act(props.onRestore)}>{t(`${KEY}.restore`)}</AppButton>
      <AppButton disabled={busy || !keys.length} onClick={() => setConfirming(true)} variant="danger">{t(`${KEY}.remove`)}</AppButton>
      {confirming ? (
        <RemoveDialog count={keys.length} onCancel={() => setConfirming(false)}
          onConfirm={() => { setConfirming(false); act(props.onRemove); }} size={size} />
      ) : null}
    </footer>
  );
}

export function TrashPane(props: {
  files: readonly AttachmentFileEntry[];
  onRemove: (storageKeys: string[]) => Promise<void>;
  onRestore: (storageKeys: string[]) => Promise<void>;
}) {
  const t = useTranslation();
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const files = [...props.files].sort((a, b) => b.sizeBytes - a.sizeBytes);
  // A file restored or deleted elsewhere drops out of the selection with the list.
  const chosen = files.filter((file) => selected.has(file.storageKey));
  const allSelected = files.length > 0 && chosen.length === files.length;
  const toggle = (key: string) => setSelected((current) => {
    const next = new Set(current);
    if (!next.delete(key)) next.add(key);
    return next;
  });
  const done = (action: (keys: string[]) => Promise<void>) => async (keys: string[]) => {
    await action(keys);
    setSelected(new Set());
  };
  return (
    <>
      <div className={`${ROW} flex-none border-b border-foreground/[0.06] py-2.5 text-ui-base text-foreground/55`}>
        <input aria-label={t('settings.attachments.manager.selectAll')} checked={allSelected} disabled={!files.length}
          onChange={() => setSelected(allSelected ? new Set() : new Set(files.map((file) => file.storageKey)))} className="size-[18px]" type="checkbox" />
        <span>{t('settings.attachments.manager.column.name')}</span>
        <span className="text-right">{t('settings.attachments.manager.column.size')}</span>
      </div>
      <ManagerList empty={<p className="p-10 text-center text-ui-md text-foreground/45">{t(`${KEY}.empty`)}</p>}
        getKey={(file) => file.storageKey} items={files} renderRow={(file) => (
          <div className={`${ROW} h-11 border-b border-foreground/[0.04]`} role="listitem">
            <input aria-label={t('settings.attachments.manager.selectRow', { name: trashName(t, file.storageKey) })}
              checked={selected.has(file.storageKey)} onChange={() => toggle(file.storageKey)} className="size-[18px]" type="checkbox" />
            <button className="truncate text-left text-ui-lg hover:underline" onClick={() => { void openAttachmentFile(file.storageKey, true); }}
              title={t('settings.attachments.manager.unreferenced.open')} type="button">{trashName(t, file.storageKey)}</button>
            <span className="text-right text-ui-md tabular-nums text-foreground/75">{formatAttachmentSize(file.sizeBytes)}</span>
          </div>
        )} />
      <TrashFooter chosen={chosen} onRemove={done(props.onRemove)} onRestore={done(props.onRestore)} />
    </>
  );
}
