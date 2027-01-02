import type { AppLocale } from '../../../../shared/localization/appLanguage';
import { useLocalization } from '../../../../shared/localization/LocalizationProvider';
import { openExternalUrl } from '../../../../shared/platform/runtimeExternalNavigation';
import {
  groupReleaseNotes,
  selectInstalledReleaseNoteSections,
  selectPlatformReleaseNoteSections,
  type UpdateRelease,
  type UpdateCheckState,
  type UpdateReleaseNotes
} from '../../../../shared/platform/updateCheck';
import {
  AppButton,
  AppDialog,
  AppDialogContent,
  AppDialogDescription,
  AppDialogOverlay,
  AppDialogPortal,
  AppDialogTitle,
  settingsNestedDialogSurfaceClassName
} from '../../../../shared/ui';

interface SettingsUpdateReleaseNotesProps {
  currentVersion: string;
  onOpenChange: (open: boolean) => void;
  open: boolean;
  /** Shows what arrived after this version instead of the pending update. */
  sinceVersion?: string;
  state: UpdateCheckState;
}

function getReleaseNotesCatalog(state: UpdateCheckState, locale: AppLocale) {
  const releaseNotesLocale = locale === 'zh-Hans' ? locale : 'en';
  return state.cachedReleaseNotes?.[releaseNotesLocale] ?? state.cachedReleaseNotes?.en ?? null;
}

const NOTE_LINK_PATTERN = /(https:\/\/[^\s()（）]+)/u;

function ReleaseNoteText({ text }: { text: string }) {
  return text.split(NOTE_LINK_PATTERN).map((part, index) => index % 2 === 1 ? (
    <button
      className="break-all text-left underline underline-offset-2 hover:text-foreground"
      key={`${part}-${index}`}
      onClick={() => void openExternalUrl(part)}
      type="button"
    >{part}</button>
  ) : part);
}

function ReleaseNotesList(props: {
  release: UpdateRelease;
  releaseNotes: UpdateReleaseNotes | null;
  versionAriaLabel: string;
  versionLabel: string;
}) {
  const sections = groupReleaseNotes(props.releaseNotes?.notes ?? []);
  return (
    <article aria-label={props.versionAriaLabel} className="space-y-3 border-t border-settings-divider/55 pt-4 first:border-t-0 first:pt-0">
      <header>
        <h3 className="text-ui-md font-medium text-foreground">
          {props.versionLabel}
          {props.release.date ? <span className="text-foreground/52"> · {props.release.date}</span> : null}
        </h3>
        {props.releaseNotes?.summary ? <p className="mt-1 text-ui-sm leading-6 text-foreground/62">{props.releaseNotes.summary}</p> : null}
      </header>
      {sections.map((section) => (
        <section className="space-y-1.5" key={section.heading ?? 'changes'}>
          {section.heading ? <h4 className="text-ui-sm font-medium text-foreground/76">{section.heading}</h4> : null}
          <ul className="list-disc space-y-1 pl-5 text-ui-sm leading-6 text-foreground/70">
            {section.notes.map((note) => <li key={note}><ReleaseNoteText text={note} /></li>)}
          </ul>
        </section>
      ))}
    </article>
  );
}

export function SettingsUpdateReleaseNotes({ currentVersion, onOpenChange, open, sinceVersion, state }: SettingsUpdateReleaseNotesProps) {
  const { locale, t } = useLocalization();
  const catalog = getReleaseNotesCatalog(state, locale);
  const pending = sinceVersion === undefined && state.lastCheckStatus === 'available';
  const sections = pending
    ? selectPlatformReleaseNoteSections(state.cachedManifest, catalog, currentVersion, state.latestVersion)
    : sinceVersion !== undefined
      ? selectPlatformReleaseNoteSections(state.cachedManifest, catalog, sinceVersion, currentVersion)
      : selectInstalledReleaseNoteSections(state.cachedManifest, catalog, currentVersion);
  if (!sections.length) return null;

  return (
    <AppDialog open={open} onOpenChange={onOpenChange}>
      <AppDialogPortal>
        <AppDialogOverlay />
        <AppDialogContent
          {...(pending ? {} : { 'aria-describedby': undefined })}
          className={settingsNestedDialogSurfaceClassName(
            'shell',
            'grid max-h-[min(760px,calc(100dvh-36px))] w-[min(720px,calc(100vw-36px))] grid-rows-[auto_minmax(0,1fr)] overflow-hidden p-0'
          )}
        >
          <header className="space-y-1.5 px-6 pb-3 pt-5">
            <AppDialogTitle className="text-ui-lg">{t('settings.about.update.pending.title')}</AppDialogTitle>
            {pending ? <AppDialogDescription>{t('settings.about.update.pending.description')}</AppDialogDescription> : null}
          </header>
          <div className="app-scrollbar min-h-0 overflow-auto px-6 pb-5 pt-3 [--app-scrollbar-thumb-color:rgb(var(--role-ink-rgb)/0.05)] [--app-scrollbar-thumb-hover-color:rgb(var(--role-ink-rgb)/0.12)]">
            <div className="space-y-4">
              {sections.map(({ release, releaseNotes }) => (
                <ReleaseNotesList
                  key={release.version}
                  release={release}
                  releaseNotes={releaseNotes}
                  versionAriaLabel={t('settings.about.update.pending.versionAria', { version: release.version })}
                  versionLabel={t('settings.about.update.pending.versionLabel', { version: release.version })}
                />
              ))}
            </div>
            <div className="mt-5 flex justify-end">
              <AppButton onClick={() => onOpenChange(false)} variant="default">{t('shared.close')}</AppButton>
            </div>
          </div>
        </AppDialogContent>
      </AppDialogPortal>
    </AppDialog>
  );
}
