import './WorkspaceFloatingPlacement.css';

import { useEffect, useRef, useState, type FocusEvent, type HTMLAttributes, type ReactNode } from 'react';

import { useTranslation } from '../../shared/localization/LocalizationProvider';
import { AppButton, appShelllessSurfaceClassName } from '../../shared/ui';
import { clearAppRuntimeNotice, useAppRuntimeNotice } from '../../shared/ui/AppRuntimeNotice';
import { useHasUnsavedContent } from '../../store/unsavedContentStatus';
import { retryUnsavedContentNow } from '../../store/workspaceStoreContentRuntimePersist';

const DEFAULT_ACTION_DURATION_MS = 8000;
const DEFAULT_NOTICE_DURATION_MS = 4200;

function useAutoClearAppRuntimeNotice(id: number, durationMs: number, paused: boolean) {
  const remainingMs = useRef(durationMs);
  useEffect(() => {
    if (paused) return undefined;
    const startedAt = Date.now();
    const timeout = window.setTimeout(() => clearAppRuntimeNotice(id), remainingMs.current);
    return () => {
      remainingMs.current = Math.max(0, remainingMs.current - (Date.now() - startedAt));
      window.clearTimeout(timeout);
    };
  }, [id, paused]);
}

function handleNoticeBlur(event: FocusEvent<HTMLDivElement>, setFocused: (focused: boolean) => void) {
  if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setFocused(false);
}

function NoticeFrame({ children, interactive, message, testId, ...events }: {
  children?: ReactNode; interactive: boolean; message: string; testId: string;
} & Pick<HTMLAttributes<HTMLDivElement>, 'onBlurCapture' | 'onFocusCapture' | 'onMouseEnter' | 'onMouseLeave'>) {
  return (
    <div
      aria-live="polite"
      className="workspace-floating-placement workspace-notice-placement pointer-events-none z-workspace-overlay flex justify-center"
      data-action={interactive ? '' : undefined}
      data-testid={testId}
      role="status"
    >
      <div
        className={appShelllessSurfaceClassName(`flex min-h-[52px] max-w-full flex-wrap items-center gap-3 px-4 py-3 text-left text-ui-md font-medium leading-5 text-shellless-title ${interactive ? 'pointer-events-auto justify-center' : 'justify-center text-center'}`)}
        {...events}
      >
        <span className="min-w-0 [overflow-wrap:anywhere]">{message}</span>
        {children}
      </div>
    </div>
  );
}

function RuntimeNoticeSurface({ notice }: { notice: NonNullable<ReturnType<typeof useAppRuntimeNotice>> }) {
  const [focused, setFocused] = useState(false);
  const [hovered, setHovered] = useState(false);
  const paused = focused || hovered;
  const durationMs = notice.durationMs ?? (notice.action ? DEFAULT_ACTION_DURATION_MS : DEFAULT_NOTICE_DURATION_MS);
  const isTrashRowAction = notice.presentation === 'trash-row';
  useAutoClearAppRuntimeNotice(notice.id, durationMs, isTrashRowAction ? false : paused);

  if (isTrashRowAction) {
    return <span aria-live="polite" className="sr-only" role="status">{notice.message}</span>;
  }

  return (
    <NoticeFrame
      interactive={Boolean(notice.action)}
      message={notice.message}
      onBlurCapture={(event) => handleNoticeBlur(event, setFocused)}
      onFocusCapture={() => setFocused(true)}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      testId="app-runtime-notice"
    >
      {notice.secondaryAction ? (
        <AppButton onClick={() => notice.secondaryAction?.onSelect()} variant="subtle">
          {notice.secondaryAction.label}
        </AppButton>
      ) : null}
      {notice.action ? (
        <AppButton
          onClick={() => {
            clearAppRuntimeNotice(notice.id);
            notice.action?.onSelect();
          }}
          variant="subtle"
        >
          {notice.action.label}
        </AppButton>
      ) : null}
    </NoticeFrame>
  );
}

function UnsavedContentNotice() {
  const t = useTranslation();
  return (
    <NoticeFrame interactive message={t('desktop.document.unsaved.message')} testId="unsaved-content-notice">
      <AppButton onClick={retryUnsavedContentNow} variant="subtle">{t('desktop.document.unsaved.retry')}</AppButton>
    </NoticeFrame>
  );
}

export function WorkspaceRuntimeNotice() {
  const notice = useAppRuntimeNotice();
  const hasUnsavedContent = useHasUnsavedContent();
  // Both use the same place on screen; the unsaved notice stays until its content is stored, so it can wait.
  const showUnsaved = hasUnsavedContent && (!notice || notice.presentation === 'trash-row');
  return (
    <>
      {notice ? <RuntimeNoticeSurface key={notice.id} notice={notice} /> : null}
      {showUnsaved ? <UnsavedContentNotice /> : null}
    </>
  );
}
