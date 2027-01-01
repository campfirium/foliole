import { useEffect, useRef } from 'react';

import { useTranslation, type Translate } from '../../shared/localization/LocalizationProvider';
import { releaseRuntimeHighlightImportSource } from '../../shared/platform/import/highlightImportRuntimeRepository';
import { loadRuntimeKindleImportBooks } from '../../shared/platform/import/kindleImportRuntimeRepository';
import { showAppRuntimeNotice } from '../../shared/ui/AppRuntimeNotice';

import { closeKindleLink, useKindleImportState } from './kindleImportRequest';

export function closeKindleBookImport() {
  const { books } = useKindleImportState.getState();
  if (!books) return;
  useKindleImportState.setState({ books: null });
  void releaseRuntimeHighlightImportSource(books.source_id).catch(() => undefined);
}

async function saveTyping(saveDraft: () => Promise<boolean>) {
  if (!await saveDraft()) throw new Error('kindle_import_draft_unsaved');
}

async function listBooks(filePath: string, t: Translate) {
  const result = await loadRuntimeKindleImportBooks(filePath);
  if (result.status === 'ready') return result;
  showAppRuntimeNotice(t(result.status === 'nothing_new' ? 'desktop.kindleImport.nothingNew' : 'desktop.highlightImport.notClippings'),
    result.status === 'nothing_new' ? 'info' : 'error');
  return null;
}

/** Saves what is still being typed before the library's texts are searched, and lists one chosen file after the other. */
export function useKindleImportRequests(saveDraft: () => Promise<boolean>) {
  const t = useTranslation();
  const file = useKindleImportState((state) => (state.books ? undefined : state.files[0]));
  const waitingLink = useKindleImportState((state) => (state.link && !state.link.ready ? state.link : null));
  const latest = useRef({ saveDraft, t });
  latest.current = { saveDraft, t };
  useEffect(() => {
    if (!file) return;
    void saveTyping(latest.current.saveDraft).then(() => listBooks(file, latest.current.t)).catch(() => {
      showAppRuntimeNotice(latest.current.t('desktop.highlightImport.failed'), 'error');
      return null;
    }).then((books) => useKindleImportState.setState(({ files }) => ({ books, files: files.slice(1) })));
  }, [file]);
  useEffect(() => {
    if (!waitingLink) return;
    void saveTyping(latest.current.saveDraft).then(
      () => useKindleImportState.setState({ link: { ...waitingLink, ready: true } }),
      () => {
        showAppRuntimeNotice(latest.current.t('desktop.kindleLink.failed'), 'error');
        closeKindleLink();
      }
    );
  }, [waitingLink]);
}
