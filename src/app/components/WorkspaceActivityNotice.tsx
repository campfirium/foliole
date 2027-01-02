import { ArrowUpRight, CheckCircle2, XCircle } from 'lucide-react';

import { useLocalization, useTranslation } from '../../shared/localization/LocalizationProvider';
import { openExternalUrl } from '../../shared/platform/runtimeExternalNavigation';
import { webClipperDownloadUrl } from '../../shared/platform/webClipperLinks';
import { AppButton, appFloatingSurfaceClassName, AppSpinner } from '../../shared/ui';

export type WorkspaceActivityNoticeTone = 'loading' | 'success' | 'error';

const iconClassName = 'mt-0.5 shrink-0';
const staticIconClassName = `${iconClassName} size-4`;

function renderIcon(tone: WorkspaceActivityNoticeTone) {
  if (tone === 'loading') {
    return <AppSpinner className={iconClassName} decorative size="sm" />;
  }
  if (tone === 'success') {
    return <CheckCircle2 aria-hidden="true" className={staticIconClassName} strokeWidth={1.75} />;
  }
  return <XCircle aria-hidden="true" className={staticIconClassName} strokeWidth={1.75} />;
}

const CLIPPER_PLACEHOLDER = '{clipper}';

function ClipperMessage({ message }: { message: string }) {
  const { locale, t } = useLocalization();
  const [before, after] = message.split(CLIPPER_PLACEHOLDER);
  return (
    <>
      {before}
      <button
        className="text-left underline decoration-foreground/35 underline-offset-2 hover:decoration-foreground/65"
        onClick={() => void openExternalUrl(webClipperDownloadUrl(locale))}
        type="button"
      >
        {t('desktop.workspaceActivity.import.webLink.clipper')}
      </button>
      {after}
    </>
  );
}

export function WorkspaceActivityNotice({
  message,
  offersClipper = false,
  onOpen,
  onRepair,
  openLabel,
  tone
}: {
  message: string;
  offersClipper?: boolean;
  onOpen?: () => void;
  onRepair?: () => void;
  openLabel?: string;
  tone: WorkspaceActivityNoticeTone;
}) {
  const t = useTranslation();
  const resolvedOpenLabel = openLabel ?? t('desktop.workspaceActivity.openImportedTopic');
  const content = (
    <>
      {renderIcon(tone)}
      <span className="min-w-0 flex-1">{offersClipper ? <ClipperMessage message={message} /> : message}</span>
      {onOpen ? (
        <span className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-foreground/70 group-hover:text-foreground">
          {t('desktop.workspaceActivity.openTopic')}
          <ArrowUpRight aria-hidden="true" className="size-3.5" strokeWidth={1.75} />
        </span>
      ) : null}
    </>
  );

  return (
    <div
      aria-live="polite"
      className={appFloatingSurfaceClassName('popover', `absolute left-[calc(var(--workspace-rail-width)+theme(spacing.2))] top-[calc(var(--workspace-top-toolbar-height)+theme(spacing.2))] z-workspace-overlay max-w-80 text-ui-md text-foreground ${onOpen || onRepair || offersClipper ? 'pointer-events-auto' : 'pointer-events-none'}`)}
      data-testid="clipboard-import-notice"
      role="status"
    >
      {onOpen ? (
        <button
          aria-label={resolvedOpenLabel}
          className="group flex w-full items-start gap-2 rounded-md px-3 py-2 text-left transition-colors hover:bg-foreground/[0.04] "
          onClick={onOpen}
          type="button"
        >
          {content}
        </button>
      ) : (
        <div className="flex items-start gap-2 px-3 py-2">{content}</div>
      )}
      {onRepair ? (
        <div className="flex justify-end px-2 pb-2">
          <AppButton onClick={onRepair} size="sm" type="button" variant="ghost">{t('desktop.webPageRepair.action')}</AppButton>
        </div>
      ) : null}
    </div>
  );
}
