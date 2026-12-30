import { useState } from 'react';

import type { EditorAdapterConnection } from '../../../features/editor/adapters/editorAdapterConnection';
import { useTranslation } from '../../../shared/localization/LocalizationProvider';
import {
  AppButton, AppDialog, AppDialogActions, AppDialogContent, AppDialogOverlay, AppDialogPortal, AppDialogTitle
} from '../../../shared/ui';
import { showAppRuntimeNotice } from '../../../shared/ui/AppRuntimeNotice';

import { markAideReplyUsed } from './structureAideSection';
import { readStructureMarkdown, replaceStructureText } from './structureViewEdits';
import { setStructureReplacing, useStructureViewStore, type StructureReplacing } from './structureViewStore';

function ReplacePanel({ connection, replacing }: { connection: EditorAdapterConnection; replacing: StructureReplacing }) {
  const t = useTranslation();
  const [current] = useState(() => readStructureMarkdown(connection, replacing.id, replacing.scope) ?? '');
  const [next, setNext] = useState(replacing.draft);
  const title = useStructureViewStore(state => state.outline?.sections.find(section => section.id === replacing.id)?.text);
  const close = () => setStructureReplacing(null);
  const replace = () => {
    if (!replaceStructureText(connection, replacing, next)) {
      showAppRuntimeNotice(t('desktop.structureView.editFailed'));
      return;
    }
    if (replacing.turnId) markAideReplyUsed(replacing.turnId, connection);
    close();
  };
  return (
    <AppDialogContent
      aria-describedby={undefined}
      className="w-[min(920px,calc(100vw-48px))]"
      layout="task"
      onOpenAutoFocus={event => {
        event.preventDefault();
        document.querySelector<HTMLTextAreaElement>('.structure-replace textarea:not([readonly])')?.focus();
      }}
    >
      <AppDialogTitle className="truncate text-sm font-normal">{title || t('desktop.structureView.pasteReplace')}</AppDialogTitle>
      <div className="structure-replace">
        <textarea aria-label={t('desktop.structureView.replace.current')} readOnly value={current.replace(/^#{1,6}[ \t]+/gm, '')} />
        <textarea
          aria-label={t('desktop.structureView.replace.next')}
          className="app-focus-caret"
          onChange={event => setNext(event.target.value)}
          placeholder={t('desktop.structureView.replace.placeholder')}
          value={next}
        />
      </div>
      <AppDialogActions>
        <AppButton onClick={close} variant="ghost">{t('common.cancel')}</AppButton>
        <AppButton disabled={!next.trim()} onClick={replace}>{t('desktop.structureView.replace.confirm')}</AppButton>
      </AppDialogActions>
    </AppDialogContent>
  );
}

/** The section as it is beside the text that will take its place. */
export function StructureReplaceDialog({ connection }: { connection: EditorAdapterConnection }) {
  const replacing = useStructureViewStore(state => state.replacing);
  return (
    <AppDialog onOpenChange={open => { if (!open) setStructureReplacing(null); }} open={replacing !== null}>
      <AppDialogPortal>
        <AppDialogOverlay />
        {replacing ? <ReplacePanel connection={connection} key={replacing.id} replacing={replacing} /> : null}
      </AppDialogPortal>
    </AppDialog>
  );
}
