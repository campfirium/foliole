import { useEffect, useRef, useState } from 'react';

import type { NativeHighlightImportPreview, NativeHighlightImportRunResult } from '../../../lib/platform/nativeHighlightImportContract';
import type { Translate } from '../../shared/localization/LocalizationProvider';
import { previewRuntimeHighlightImport, runRuntimeHighlightImport } from '../../shared/platform/import/highlightImportRuntimeRepository';
import { showAppRuntimeNotice } from '../../shared/ui/AppRuntimeNotice';

import type { HighlightImportRequest } from './highlightImportRequest';
import { closeHighlightImport } from './useHighlightImportPicker';

type ImportedResult = Extract<NativeHighlightImportRunResult, { status: 'imported' }>;

export function describeHighlightImportResult(t: Translate, result: ImportedResult) {
  const parts: string[] = [];
  if (result.added_count > 0) {
    parts.push(t(result.unplaced_count > 0 ? 'desktop.highlightImport.doneUnplaced' : 'desktop.highlightImport.done',
      { count: result.added_count, unplaced: result.unplaced_count }));
  }
  if (result.note_count > 0) parts.push(t('desktop.highlightImport.doneNotes', { count: result.note_count }));
  if (parts.length === 0) parts.push(t('desktop.highlightImport.nothingNew'));
  if (result.too_long_count > 0) parts.push(t('desktop.highlightImport.doneTooLong', { count: result.too_long_count }));
  return parts.join(' ');
}

/** What importing the chosen book would do, read again whenever the book or the topic's text changes. */
function useHighlightPreview(request: HighlightImportRequest, bookIndex: number | null, round: number, t: Translate) {
  const [preview, setPreview] = useState<NativeHighlightImportPreview | null>(null);
  const translate = useRef(t);
  translate.current = t;
  useEffect(() => {
    let active = true;
    setPreview(null);
    if (bookIndex === null) return undefined;
    const fail = (key: 'desktop.highlightImport.failed' | 'desktop.highlightImport.unsupported') => {
      if (!active) return;
      showAppRuntimeNotice(translate.current(key), 'error');
      closeHighlightImport();
    };
    void previewRuntimeHighlightImport({ bookIndex, nodeId: request.nodeId, sourceId: request.source.source_id }).then((result) => {
      if (result.status !== 'ready') {
        fail(result.status === 'target_unsupported' ? 'desktop.highlightImport.unsupported' : 'desktop.highlightImport.failed');
      } else if (active) setPreview(result.preview);
    }).catch(() => fail('desktop.highlightImport.failed'));
    return () => { active = false; };
  }, [bookIndex, request, round]);
  return preview;
}

export function useHighlightImport(request: HighlightImportRequest, t: Translate) {
  const [bookIndex, setBookIndex] = useState(request.source.suggested_book_index);
  const [includeUnplaced, setIncludeUnplaced] = useState(true);
  const [running, setRunning] = useState(false);
  const [targetChanged, setTargetChanged] = useState(false);
  const [round, setRound] = useState(0);
  const preview = useHighlightPreview(request, bookIndex, round, t);

  const chooseBook = (index: number) => {
    setBookIndex(index);
    setIncludeUnplaced(true);
    setTargetChanged(false);
  };

  const run = async () => {
    if (bookIndex === null || !preview || running) return;
    setRunning(true);
    try {
      const result = await runRuntimeHighlightImport({ bookIndex, expectedBodyHash: preview.body_hash, includeUnplaced,
        nodeId: request.nodeId, sourceId: request.source.source_id });
      if (result.status === 'target_changed') {
        setTargetChanged(true);
        setRound((value) => value + 1);
        return;
      }
      showAppRuntimeNotice(result.status === 'imported' ? describeHighlightImportResult(t, result) : t('desktop.highlightImport.failed'),
        result.status === 'imported' ? 'success' : 'error');
      closeHighlightImport();
    } catch {
      showAppRuntimeNotice(t('desktop.highlightImport.failed'), 'error');
    } finally {
      setRunning(false);
    }
  };

  return { bookIndex, chooseBook, includeUnplaced, preview, run, running, setIncludeUnplaced, targetChanged };
}
