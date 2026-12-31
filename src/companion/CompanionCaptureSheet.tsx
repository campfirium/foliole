import { Clipboard, Upload, type LucideIcon } from 'lucide-react';
import { useEffect, useRef, useState, type ComponentProps, type RefObject } from 'react';

import './companionCaptureViewport.css';

import { IMPORT_FORMATS } from '../../lib/core/import/importFileKind';
import { EpubImportReleaseModeChoice } from '../features/import/components/EpubImportReleaseModeChoice';
import { cn } from '../shared/lib/utils';
import { useTranslation } from '../shared/localization/LocalizationProvider';
import type { ChooseEpubSplit } from '../shared/platform/import/selectedEpubImport';
import { SELECTED_TEXT_IMPORT_ACCEPT, type SelectedImportFile } from '../shared/platform/import/selectedImportFile';
import {
  AppDialog,
  AppDialogClose,
  AppDialogContent,
  AppDialogOverlay,
  AppDialogPortal,
  AppDialogTitle,
  AppSpinner,
  appFocusSilentClassName
} from '../shared/ui';

import { COMPANION_ANDROID_CAPTURE_BACK_EVENT } from './companionAndroidBackEvent';
import type { CompanionCaptureSaveOptions, CompanionCaptureTextSaveError, CompanionCaptureTextSaveResult } from './companionCaptureTextController';
import { companionMobileRailClassName } from './companionCssCompatibility';
import { CompanionEpubSplitDialog } from './CompanionEpubSplitDialog';
import { CompanionFileImportNotice } from './CompanionFileImportNotice';
import { useCompanionCaptureClipboard } from './useCompanionCaptureClipboard';
import { useCompanionCaptureDraft, type CompanionCaptureOpenChange } from './useCompanionCaptureDraft';
import { useCompanionItemEditViewport } from './useCompanionItemEditViewport';

function CaptureSheetViewport(props: ComponentProps<typeof AppDialogContent>) {
  const ref = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(window.visualViewport?.height ?? window.innerHeight);
  useCompanionItemEditViewport(ref, true, setHeight);
  const compact = height < 200;
  return <AppDialogContent {...props} ref={ref}
    className={cn(props.className, compact && 'companion-capture-compact')} style={{
    bottom: 'calc(100% - var(--companion-edit-viewport-top, 0px) - var(--companion-edit-viewport-height, 100%))',
    maxHeight: compact ? 'var(--companion-edit-viewport-height, 100%)'
      : 'calc(var(--companion-edit-viewport-height, 100%) - 12px)',
    ...(compact ? { paddingTop: 0, paddingBottom: 0 } : {}),
    overflowY: 'auto'
  }} />;
}

function CaptureActionRow(props: { icon: LucideIcon; label: string; disabled?: boolean; busy?: boolean; onClick?(): void }) {
  const Icon = props.icon;
  return (
    <button
      aria-busy={props.busy || undefined}
      className="flex w-full items-center gap-3 border-b border-companion-divider px-1 py-4 text-left text-foreground disabled:text-companion-text-tertiary"
      disabled={props.disabled ?? !props.onClick}
      onClick={props.onClick}
      type="button"
    >
      <Icon className="h-5 w-5" />
      <span className="text-base font-medium">{props.label}</span>
    </button>
  );
}

function CaptureFileAction(props: { disabled: boolean; onImport(files: SelectedImportFile[]): Promise<void> }) {
  const t = useTranslation();
  const input = useRef<HTMLInputElement>(null);
  return <>
    <input ref={input} type="file" accept={SELECTED_TEXT_IMPORT_ACCEPT} multiple hidden tabIndex={-1}
      aria-label={t('companion.capture.upload')} disabled={props.disabled}
      onChange={event => {
        const files = Array.from(event.currentTarget.files ?? []);
        event.currentTarget.value = '';
        if (files.length) void props.onImport(files);
      }} />
    <CaptureActionRow icon={Upload} label={t('companion.capture.upload')} disabled={props.disabled}
      onClick={() => input.current?.click()} />
  </>;
}

function CaptureSheetHeader(props: {
  canSave: boolean;
  isSaving: boolean;
  isSaved: boolean;
  onCancel(): void;
  onSave(): void;
}) {
  const t = useTranslation();
  return (
    <div className="companion-capture-header mb-4 flex items-center justify-between">
      <AppDialogClose className="rounded-md px-2 py-1 text-sm font-medium text-companion-text-secondary transition hover:bg-companion-subtle" onClick={props.onCancel}>
        {t(props.isSaved ? 'companion.capture.close' : 'common.cancel')}
      </AppDialogClose>
      <AppDialogTitle>{t('companion.capture.title')}</AppDialogTitle>
      <button
        aria-busy={props.isSaving || undefined}
        className={`inline-flex items-center justify-center gap-2 rounded-md px-2 py-1 text-sm font-semibold text-primary transition hover:bg-companion-subtle ${props.isSaving ? 'disabled:text-primary' : 'disabled:text-companion-text-tertiary'}`}
        data-testid="companion-capture-save"
        disabled={!props.canSave}
        onMouseDown={(event) => event.preventDefault()}
        onClick={props.onSave}
        type="button"
      >
        {props.isSaving ? <AppSpinner className="pointer-events-none shrink-0" decorative size="sm" /> : null}
        <span>{t(props.isSaved
          ? (props.isSaving ? 'companion.capture.refreshing' : 'companion.capture.refresh')
          : (props.isSaving ? 'companion.capture.saving' : 'companion.capture.save'))}</span>
      </button>
    </div>
  );
}

function CaptureTextBox(props: {
  draft: string;
  inputRef: RefObject<HTMLTextAreaElement | null>;
  readOnly: boolean;
  onChange(value: string): void;
}) {
  const t = useTranslation();
  return (
    <div className="companion-capture-input rounded-md border border-companion-divider px-4 py-4">
      <textarea
        ref={props.inputRef}
        aria-label={t('companion.capture.text')}
        className={cn(
          'min-h-24 w-full resize-none bg-transparent text-base leading-6 text-foreground placeholder:text-companion-text-tertiary',
          appFocusSilentClassName
        )}
        data-testid="companion-capture-text"
        onChange={(event) => props.onChange(event.currentTarget.value)}
        readOnly={props.readOnly}
        placeholder={t('companion.capture.placeholder')}
        value={props.draft}
      />
    </div>
  );
}

function resolveCaptureErrorLabel(error: CompanionCaptureTextSaveError | null, t: ReturnType<typeof useTranslation>) {
  if (!error) return null;
  if (error === 'inbox-unavailable') return t('companion.capture.error.inboxUnavailable');
  if (error === 'target-unavailable') return t('companion.capture.error.targetUnavailable');
  if (error === 'unsupported-format') return t('companion.capture.error.unsupportedFormat', { formats: IMPORT_FORMATS.file });
  if (error === 'zip-no-markdown') return t('companion.capture.error.zipNoMarkdown');
  if (error === 'zip-unreadable') return t('companion.capture.error.zipUnreadable');
  return t('companion.capture.error.saveFailed');
}

function CaptureEpubDialogs({ epubMode, epubSplit, importWarning }: ReturnType<typeof useCompanionCaptureDraft>) {
  const t = useTranslation();
  return (
    <>
      {epubSplit ? <CompanionEpubSplitDialog key={epubSplit.fileName} question={epubSplit} /> : null}
      {epubMode.choice && !importWarning ? <EpubImportReleaseModeChoice key={epubMode.choice.fileName}
        fileName={epubMode.choice.fileName} mobile description={t('companion.capture.import.readingModeDescription')}
        busy={epubMode.busy} error={epubMode.failed ? t('companion.selection.saveError') : null}
        onSelect={epubMode.select} onClose={epubMode.close} /> : null}
    </>
  );
}

export function CompanionCaptureSheet(props: {
  draftScope: string;
  onSave(text: string, options?: CompanionCaptureSaveOptions): Promise<CompanionCaptureTextSaveResult>;
  onImportFile?(files: readonly SelectedImportFile[], signal?: AbortSignal,
    chooseEpubSplit?: ChooseEpubSplit): Promise<CompanionCaptureTextSaveResult>;
  onClipboardCreated?(nodeId: string): void;
  onOpenChange: CompanionCaptureOpenChange;
  open: boolean;
}) {
  const t = useTranslation();
  const state = useCompanionCaptureDraft(props);
  const clipboard = useCompanionCaptureClipboard({
    ...props, disabled: state.isSaving || state.isSaved, onImport: state.handleSaveClipboard
  });
  const inputRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (!props.open) return;
    const handleBack = (event: Event) => {
      event.preventDefault();
      state.closeForSystemBack();
    };
    document.addEventListener(COMPANION_ANDROID_CAPTURE_BACK_EVENT, handleBack);
    return () => document.removeEventListener(COMPANION_ANDROID_CAPTURE_BACK_EVENT, handleBack);
  }, [props.open, state.closeForSystemBack]);
  const { draft, isSaving, isSaved, canSave, handleDraftChange, handleOpenChange, handleSave } = state;
  const errorLabel = isSaved
    ? t('companion.capture.error.refreshFailed')
    : resolveCaptureErrorLabel(state.error, t);

  return (
    <>
    <AppDialog onOpenChange={handleOpenChange} open={props.open}>
      {props.open && <AppDialogPortal>
        <AppDialogOverlay className="companion-sheet-overlay" />
        <CaptureSheetViewport onOpenAutoFocus={(event) => {
          event.preventDefault();
          inputRef.current?.focus({ preventScroll: true });
        }} className={`companion-sheet bottom-0 left-0 top-auto w-full translate-x-0 translate-y-0 [transform:translate(0,0)] rounded-b-none rounded-t-xl border-x-0 border-b-0 ${companionMobileRailClassName} pt-3 pb-6 supports-[padding-bottom:max(0px)]:pb-[max(env(safe-area-inset-bottom),24px)]`}>
          <div aria-hidden="true" className="companion-capture-handle mx-auto mb-3 h-1 w-9 rounded-full bg-companion-divider-strong" />
          <div className="companion-capture-body mx-auto w-full max-w-[760px]">
            <CaptureSheetHeader canSave={canSave && !clipboard.isPasting} isSaving={isSaving} isSaved={isSaved} onCancel={() => handleOpenChange(false)} onSave={handleSave} />
            <CaptureTextBox draft={draft} inputRef={inputRef} readOnly={isSaving || isSaved} onChange={handleDraftChange} />
            {errorLabel ? <p className="mt-3 text-sm text-destructive" role="alert">{errorLabel}</p> : null}
            <div className="companion-capture-clipboard mt-5 border-t border-companion-divider">
              <CaptureActionRow icon={Clipboard} label={t('companion.capture.paste')} disabled={isSaving || isSaved || clipboard.isPasting} busy={clipboard.isPasting} onClick={clipboard.paste} />
              {props.onImportFile ? <CaptureFileAction disabled={isSaving || isSaved || clipboard.isPasting}
                onImport={state.handleImportFiles} /> : null}
              {clipboard.error ? <p className="mt-3 text-sm text-destructive" role="alert">{t(clipboard.error === 'empty' ? 'companion.capture.error.clipboardEmpty' : 'companion.capture.error.clipboardFailed')}</p> : null}
            </div>
          </div>
        </CaptureSheetViewport>
      </AppDialogPortal>}
    </AppDialog>
    <CaptureEpubDialogs {...state} />
    <CompanionFileImportNotice warning={state.importWarning} skippedImages={state.skippedImages} webLinkNotice={state.webLinkNotice}
      onClose={state.dismissImportWarning} />
    </>
  );
}
