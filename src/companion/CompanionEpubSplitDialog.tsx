import { useState } from 'react';

import type { EpubImportReleaseMode } from '../../lib/core/import/epub/epubReadingMode';
import type { EpubSplitDepth } from '../../lib/core/import/epub/epubSplitDepth';
import { EpubOutlineList, epubSplitLevelLabel, epubSplitTooLongTitle } from '../features/import/components/epubSplitPresentation';
import { useLocalization } from '../shared/localization/LocalizationProvider';
import {
  AppButton,
  AppDialog,
  AppDialogContent,
  AppDialogDescription,
  AppDialogPortal,
  AppDialogTitle,
  SettingsSegmentedControl
} from '../shared/ui';

import type { CompanionEpubSplitQuestion } from './useCompanionEpubSplit';

const MODES = ['sequential', 'free'] as const;

function ModeButtons(props: { onSelect(mode: EpubImportReleaseMode): void }) {
  const { t } = useLocalization();
  return (
    <div aria-label={t('desktop.epubImport.mode.aria')} className="grid grid-cols-2 gap-2" role="group">
      {MODES.map((mode) => (
        <button className="min-h-14 rounded-md border border-companion-divider px-2 py-2 text-center active:bg-companion-subtle"
          key={mode} onClick={() => props.onSelect(mode)} type="button">
          <span className="block text-sm font-medium text-foreground">{t(`desktop.epubImport.mode.${mode}.label`)}</span>
          <span className="mt-0.5 block text-xs text-foreground/55">{t(`desktop.epubImport.mode.${mode}.suitability`)}</span>
        </button>
      ))}
    </div>
  );
}

function ConfirmSheet(props: { mode: EpubImportReleaseMode; title: string; onBack(): void; onProceed(): void }) {
  const { t } = useLocalization();
  return (
    <div className="absolute inset-0 flex items-end bg-[rgb(var(--role-ink-rgb)/0.3)]">
      <div className="w-full space-y-3 rounded-t-xl border-t border-companion-divider bg-companion-base px-4 pt-5 pb-[max(env(safe-area-inset-bottom),24px)]">
        <h3 className="text-base font-medium text-foreground">{props.title}</h3>
        <p className="text-sm text-foreground/70">
          {t('desktop.epubImport.split.confirmNote', { mode: t(`desktop.epubImport.mode.${props.mode}.label`) })}
        </p>
        <div className="grid grid-cols-2 gap-2">
          <AppButton className="min-h-11" onClick={props.onBack}>{t('desktop.epubImport.split.back')}</AppButton>
          <AppButton className="min-h-11" onClick={props.onProceed} variant="emphasis">
            {t('desktop.epubImport.split.proceed')}
          </AppButton>
        </div>
      </div>
    </div>
  );
}

/** Phone layout: split level on top, the resulting structure in the middle, reading mode at the bottom. */
export function CompanionEpubSplitDialog({ question }: { question: CompanionEpubSplitQuestion }) {
  const { locale, t } = useLocalization();
  const [splitDepth, setSplitDepth] = useState<EpubSplitDepth | null>(null);
  const [confirming, setConfirming] = useState<EpubImportReleaseMode | null>(null);
  const outline = question.outlines.find((item) => item.depth === splitDepth) ?? question.outlines[0];
  const tooLong = epubSplitTooLongTitle(t, outline, splitDepth);
  // System back leaves the confirmation first, then cancels the import.
  const close = () => (confirming ? setConfirming(null) : question.answer(null));
  const choose = (mode: EpubImportReleaseMode) =>
    (tooLong ? setConfirming(mode) : question.answer({ mode, splitDepth }));
  return (
    <AppDialog onOpenChange={(open) => (open ? undefined : close())} open>
      <AppDialogPortal>
        <AppDialogContent aria-describedby={undefined} placement="fullscreen"
          className="flex flex-col rounded-none border-0 !bg-companion-base pt-[env(safe-area-inset-top)] shadow-none">
          <header className="grid grid-cols-[5rem_1fr_5rem] items-center px-2 py-2 text-center">
            <AppButton className="min-h-11" onClick={() => question.answer(null)} variant="ghost">{t('common.cancel')}</AppButton>
            <AppDialogTitle className="text-base font-medium">{t('desktop.epubImport.split.title')}</AppDialogTitle>
          </header>
          <div className="border-b border-companion-divider px-4 pb-3">
            <p className="mb-2 truncate text-center text-[13px] text-foreground/55">{question.fileName}</p>
            <h3 className="mb-1.5 text-xs text-foreground/55">{t('desktop.epubImport.split.level')}</h3>
            <SettingsSegmentedControl
              ariaLabel={t('desktop.epubImport.split.level')}
              className="!flex h-11 w-full [&>button]:max-w-none [&>button]:min-w-0 [&>button]:flex-1 [&>button]:shrink [&>button]:px-1 [&>button]:text-[13px]"
              onChange={(value) => setSplitDepth(question.outlines.find((item) => String(item.depth) === value)?.depth ?? null)}
              options={question.outlines.map((item) => ({ label: epubSplitLevelLabel(t, item.depth), value: String(item.depth) }))}
              value={String(splitDepth)}
            />
          </div>
          <div className="flex min-h-0 flex-1 flex-col pt-2">
            {outline ? (
              <EpubOutlineList autoLabel={t('desktop.epubImport.split.autoTag')} comfortable
                label={t('desktop.epubImport.split.structure')} locale={locale} outline={outline} />
            ) : null}
          </div>
          <div className="space-y-2.5 border-t border-companion-divider px-4 pt-3 pb-[max(env(safe-area-inset-bottom),20px)]">
            {tooLong ? (
              <p className="rounded-md bg-foreground/[0.05] px-3 py-2 text-[13px] leading-5 text-foreground/75" role="status">
                {tooLong} {t('desktop.epubImport.split.autoNote')}
              </p>
            ) : null}
            <AppDialogDescription className="text-xs text-foreground/55">{t('companion.reading.mode')}</AppDialogDescription>
            <ModeButtons onSelect={choose} />
          </div>
          {confirming && tooLong ? (
            <ConfirmSheet mode={confirming} title={tooLong} onBack={() => setConfirming(null)}
              onProceed={() => question.answer({ mode: confirming, splitDepth })} />
          ) : null}
        </AppDialogContent>
      </AppDialogPortal>
    </AppDialog>
  );
}
