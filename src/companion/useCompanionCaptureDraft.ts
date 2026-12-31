import { useCallback, useEffect, useRef, useState } from 'react';

import { useTranslation } from '../shared/localization/LocalizationProvider';
import type { ChooseEpubSplit } from '../shared/platform/import/selectedEpubImport';
import type { SelectedImportFile, SelectedImportWarning } from '../shared/platform/import/selectedImportFile';
import type { SelectedSkippedImages } from '../shared/platform/import/selectedSkippedImages';


import { clearCaptureBackDraft, persistCaptureBackDraft, readCaptureBackDraft } from './companionCaptureDraftStorage';
import type { CompanionCaptureSaveOptions, CompanionCaptureTextSaveError, CompanionCaptureTextSaveResult } from './companionCaptureTextController';
import { offerCompanionLargePaperPdf } from './companionLargePaperPdfOffer';
import type { CompanionLargePaperPdf } from './companionWebLinkPaper';
import { useCompanionEpubReadingMode, type CompanionEpubReadingModeChoice } from './useCompanionEpubReadingMode';
import { useCompanionEpubSplit } from './useCompanionEpubSplit';

function useCaptureDraftState(open: boolean, draftScope: string) {
  const [draft, setDraft] = useState(() => readCaptureBackDraft(draftScope));
  const [error, setError] = useState<CompanionCaptureTextSaveError | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [retryRefresh, setRetryRefresh] = useState<(() => Promise<unknown>) | null>(null);
  const [importWarning, setImportWarning] = useState<SelectedImportWarning | null>(null);
  const [skippedImages, setSkippedImages] = useState<SelectedSkippedImages[]>([]);
  const [webLinkNotice, setWebLinkNotice] = useState<CompanionCaptureWebLinkNotice | null>(null);
  const attempt = useRef({ session: 0, busy: false, controller: null as AbortController | null });
  const preserveOnClose = useRef(false);
  const wasOpen = useRef(open);
  const resetDraft = useCallback(() => {
    attempt.current.controller?.abort();
    attempt.current = { session: attempt.current.session + 1, busy: false, controller: null };
    setDraft('');
    setError(null);
    setIsSaving(false);
    setRetryRefresh(null);
    clearCaptureBackDraft(draftScope);
  }, [draftScope]);
  useEffect(() => {
    if (wasOpen.current && !open && !preserveOnClose.current) resetDraft();
    if (open) preserveOnClose.current = false;
    wasOpen.current = open;
  }, [open, resetDraft]);
  useEffect(() => () => { attempt.current.controller?.abort(); attempt.current.session += 1; }, [draftScope]);

  const handleDraftChange = (value: string) => {
    if (attempt.current.busy || retryRefresh) return;
    setDraft(value);
    setError(null);
  };
  return {
    draft, error, isSaving, retryRefresh, attempt, resetDraft, preserveOnClose, importWarning, setImportWarning,
    skippedImages, setSkippedImages, webLinkNotice, setWebLinkNotice,
    setError, setIsSaving, setRetryRefresh, handleDraftChange
  };
}

type CompanionCaptureWebLinkNotice = NonNullable<Extract<CompanionCaptureTextSaveResult, { nodeId: string }>['webLinkNotice']>;

export type CompanionCaptureOpenChange = (open: boolean, reason?: 'saving-draft' | 'preserve-draft') => void;

interface CaptureDraftProps {
  draftScope: string;
  onSave(text: string, options?: CompanionCaptureSaveOptions): Promise<CompanionCaptureTextSaveResult>;
  onImportFile?(files: readonly SelectedImportFile[], signal?: AbortSignal,
    chooseEpubSplit?: ChooseEpubSplit): Promise<CompanionCaptureTextSaveResult>;
  onClipboardCreated?(nodeId: string): void;
  onOpenChange: CompanionCaptureOpenChange;
  open: boolean;
}

export function useCompanionCaptureDraft(props: CaptureDraftProps) {
  const state = useCaptureDraftState(props.open, props.draftScope);
  const t = useTranslation();
  const epubMode = useCompanionEpubReadingMode();
  const epubSplit = useCompanionEpubSplit();
  const { draft, error, isSaving, retryRefresh, resetDraft, preserveOnClose, handleDraftChange } = state;
  const handleOpenChange = (open: boolean) => {
    if (!open) resetDraft();
    props.onOpenChange(open);
  };
  const closeForSystemBack = () => {
    if (isSaving) return;
    if (retryRefresh) return handleOpenChange(false);
    if (!persistCaptureBackDraft(props.draftScope, draft)) return;
    preserveOnClose.current = true;
    if (draft.trim()) props.onOpenChange(false, 'preserve-draft');
    else props.onOpenChange(false);
  };
  const saveText = createCaptureTextSaver(props, state, handleOpenChange, { offerEpubMode: epubMode.offer, askEpubSplit: epubSplit.ask,
    offerLargePdf: (large) => { void offerCompanionLargePaperPdf(large, t, state.setWebLinkNotice); } });
  return {
    epubMode, epubSplit: epubSplit.question, draft, error, isSaving, isSaved: Boolean(retryRefresh), importWarning: state.importWarning,
    skippedImages: state.skippedImages, webLinkNotice: state.webLinkNotice,
    dismissImportWarning: () => { state.setImportWarning(null); state.setSkippedImages([]); state.setWebLinkNotice(null); },
    canSave: (Boolean(retryRefresh) || draft.trim().length > 0) && !isSaving,
    handleDraftChange, handleOpenChange, handleSave: () => saveText(draft, false),
    handleSaveClipboard: (text: string) => saveText(text, true), closeForSystemBack,
    handleImportFiles: (files: readonly SelectedImportFile[]) => saveText(files, true)
  };
}

function createCaptureCompletion(props: CaptureDraftProps, state: ReturnType<typeof useCaptureDraftState>, options: {
  session: number; clipboard: boolean; handleOpenChange(open: boolean): void;
  offerEpubMode(choices: readonly CompanionEpubReadingModeChoice[]): void;
  offerLargePdf(large: CompanionLargePaperPdf): void;
}) {
  const { draft, attempt, preserveOnClose, setError, setRetryRefresh } = state;
  return (result: Extract<CompanionCaptureTextSaveResult, { nodeId: string }>) => {
    const { nodeId, importWarning: warning, epubReadingModes: choices, failedFileCount = 0, failedFileError } = result;
    if (options.session !== attempt.current.session) return;
    if (failedFileCount) {
      // Keep the sheet open so a partly failed batch is not mistaken for a complete import.
      setRetryRefresh(null);
      setError(failedFileError ?? 'save-failed');
      return;
    }
    if (warning) state.setImportWarning(warning);
    state.setWebLinkNotice(result.webLinkNotice ?? null);
    state.setSkippedImages(result.skippedImages ?? []);
    if (options.clipboard) {
      persistCaptureBackDraft(props.draftScope, draft);
      preserveOnClose.current = true;
      setRetryRefresh(null);
      props.onOpenChange(false);
      props.onClipboardCreated?.(nodeId);
      if (choices?.length) options.offerEpubMode(choices);
    } else options.handleOpenChange(false);
    // The pasted paper's link is saved; its large PDF is asked about once the sheet has closed.
    if (result.largePdf) options.offerLargePdf(result.largePdf);
  };
}

function createCaptureTextSaver(props: CaptureDraftProps, state: ReturnType<typeof useCaptureDraftState>,
  handleOpenChange: (open: boolean) => void, epub: {
    offerEpubMode(choices: readonly CompanionEpubReadingModeChoice[]): void;
    askEpubSplit: ReturnType<typeof useCompanionEpubSplit>['ask'];
    offerLargePdf(large: CompanionLargePaperPdf): void;
  }) {
  const { draft, retryRefresh, attempt, preserveOnClose, setError, setIsSaving, setRetryRefresh } = state;
  return async (text: string | readonly SelectedImportFile[], clipboard: boolean) => {
    if (attempt.current.busy || (!retryRefresh && typeof text === 'string' && !text.trim())) return;
    if (typeof text !== 'string' && !persistCaptureBackDraft(props.draftScope, draft)) {
      setError('save-failed');
      return;
    }
    const session = attempt.current.session;
    const complete = createCaptureCompletion(props, state, { session, clipboard, handleOpenChange, offerEpubMode: epub.offerEpubMode,
      offerLargePdf: epub.offerLargePdf });
    attempt.current.busy = true;
    const controller = typeof text === 'string' ? null : new AbortController();
    attempt.current.controller = controller;
    setIsSaving(true);
    setError(null);
    let reopenForRecovery = !clipboard && !retryRefresh;
    if (reopenForRecovery) {
      preserveOnClose.current = true;
      props.onOpenChange(false, 'saving-draft');
    }
    try {
      let result: CompanionCaptureTextSaveResult | null = null;
      if (retryRefresh) { await retryRefresh(); return; }
      else if (typeof text === 'string') result = await (clipboard ? props.onSave(text, { fromClipboard: true }) : props.onSave(text));
      else if (props.onImportFile) {
        result = await props.onImportFile(text, controller?.signal,
          (fileName, outlines) => epub.askEpubSplit(fileName, outlines, controller?.signal));
      }
      if (session !== attempt.current.session) return;
      if (result && 'error' in result) setError(result.error);
      else if (result && 'nodeId' in result && result.retryRefresh) {
        const saved = result;
        const retry = result.retryRefresh;
        setRetryRefresh(() => async () => { await retry(); complete(saved); });
      } else if (result && 'nodeId' in result) {
        reopenForRecovery = false;
        complete(result);
      }
    } catch {
      if (session === attempt.current.session && !retryRefresh) setError('save-failed');
    } finally {
      if (session === attempt.current.session) {
        attempt.current.busy = false;
        setIsSaving(false);
        if (reopenForRecovery) props.onOpenChange(true);
      }
    }
  };
}
