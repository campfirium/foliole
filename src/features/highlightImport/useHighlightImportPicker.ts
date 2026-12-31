import { useEffect, useRef } from 'react';

import { useTranslation, type Translate } from '../../shared/localization/LocalizationProvider';
import { pickRuntimeHighlightImportSource, releaseRuntimeHighlightImportSource } from '../../shared/platform/import/highlightImportRuntimeRepository';
import { showAppRuntimeNotice } from '../../shared/ui/AppRuntimeNotice';

import { useHighlightImportState } from './highlightImportRequest';

export function closeHighlightImport() {
  const { request } = useHighlightImportState.getState();
  if (!request) return;
  useHighlightImportState.setState({ request: null });
  void releaseRuntimeHighlightImportSource(request.source.source_id).catch(() => undefined);
}

async function pickSource(nodeId: string, saveDraft: () => Promise<boolean>, t: Translate) {
  if (!await saveDraft()) throw new Error('highlight_import_draft_unsaved');
  const picked = await pickRuntimeHighlightImportSource(nodeId);
  if (picked.status === 'not_clippings') showAppRuntimeNotice(t('desktop.highlightImport.notClippings'), 'error');
  if (picked.status === 'target_unsupported') showAppRuntimeNotice(t('desktop.highlightImport.unsupported'), 'error');
  return picked.status === 'ready' ? { nodeId, source: picked.source } : null;
}

/** Saves what is still being typed, then asks for the file; positions are looked up in the saved text. */
export function useHighlightImportPicker(saveDraft: () => Promise<boolean>) {
  const t = useTranslation();
  const nodeId = useHighlightImportState((state) => state.picking);
  const latest = useRef({ saveDraft, t });
  latest.current = { saveDraft, t };
  useEffect(() => {
    if (!nodeId) return;
    void pickSource(nodeId, latest.current.saveDraft, latest.current.t).catch(() => {
      showAppRuntimeNotice(latest.current.t('desktop.highlightImport.failed'), 'error');
      return null;
    }).then((request) => useHighlightImportState.setState({ picking: null, request }));
  }, [nodeId]);
}
