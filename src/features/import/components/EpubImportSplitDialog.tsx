import { useState } from 'react';

import type { EpubImportReleaseMode } from '../../../../lib/core/import/epub/epubReadingMode';
import type { EpubSplitDepth, EpubSplitOutline } from '../../../../lib/core/import/epub/epubSplitDepth';
import { useLocalization, type Translate } from '../../../shared/localization/LocalizationProvider';
import {
  AppButton,
  AppDialog,
  AppDialogActions,
  AppDialogBody,
  AppDialogContent,
  AppDialogDescription,
  AppDialogOverlay,
  AppDialogPortal,
  AppDialogTitle,
  SettingsSegmentedControl
} from '../../../shared/ui';

import { EpubImportReleaseModeOptions } from './EpubImportReleaseModeChoice';

const LEVEL_KEYS = [
  'desktop.epubImport.split.whole',
  'desktop.epubImport.split.levelOne',
  'desktop.epubImport.split.levelTwo',
  'desktop.epubImport.split.levelThree'
] as const;

function levelLabel(t: Translate, depth: EpubSplitDepth | null) {
  return t(depth === null ? 'desktop.epubImport.split.default' : LEVEL_KEYS[depth]);
}

function OutlineList(props: { autoLabel: string; outline: EpubSplitOutline; label: string; locale: string }) {
  const numbers = new Intl.NumberFormat(props.locale);
  return (
    <ul aria-label={props.label} className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
      {props.outline.rows.map((row, index) => (
        <li
          aria-level={row.level}
          className="flex items-baseline text-[13px] leading-5"
          key={index}
        >
          {Array.from({ length: row.level - 1 }, (_, depth) => (
            <span aria-hidden className="ml-2 w-3 self-stretch border-l border-border-subtle" key={depth} />
          ))}
          <span className={`min-w-0 flex-1 px-1.5 py-1 ${row.level === 1 ? 'font-medium text-foreground' : 'text-foreground/80'}`}>
            {row.title}
            {row.autoSplit ? (
              <span className="ml-2 inline-block rounded border border-border-subtle px-1 text-[11px] font-normal text-foreground/65">
                {props.autoLabel}
              </span>
            ) : null}
          </span>
          {row.characters ? (
            <span className="shrink-0 pr-2 text-[12px] tabular-nums text-foreground/55">{numbers.format(row.characters)}</span>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

function ChoicePanel(props: {
  depth: EpubSplitDepth | null;
  outlines: EpubSplitOutline[];
  warning: string | null;
  onDepth(depth: EpubSplitDepth | null): void;
  onMode(mode: EpubImportReleaseMode): void;
}) {
  const { t } = useLocalization();
  return (
    <>
      <h3 className="text-[12px] text-foreground/55">{t('desktop.epubImport.split.level')}</h3>
      <SettingsSegmentedControl
        ariaLabel={t('desktop.epubImport.split.level')}
        className="w-full shrink-0 [&>button]:max-w-none [&>button]:min-w-0 [&>button]:flex-1 [&>button]:px-1"
        onChange={(value) => props.onDepth(props.outlines.find((item) => String(item.depth) === value)?.depth ?? null)}
        options={props.outlines.map((item) => ({ label: levelLabel(t, item.depth), value: String(item.depth) }))}
        value={String(props.depth)}
      />
      {props.warning ? (
        <p className="rounded-md bg-foreground/[0.05] px-3 py-2 text-[13px] leading-5 text-foreground/75" role="status">
          {props.warning} {t('desktop.epubImport.split.autoNote')}
        </p>
      ) : null}
      <AppDialogDescription className="mt-2 text-[12px] leading-5 text-foreground/55">
        {t('desktop.epubImport.split.readingMode')}
      </AppDialogDescription>
      <EpubImportReleaseModeOptions onSelect={props.onMode} />
    </>
  );
}

function ConfirmPanel(props: { mode: EpubImportReleaseMode; title: string }) {
  const { t } = useLocalization();
  return (
    <>
      <h3 className="text-[15px] font-medium text-foreground">{props.title}</h3>
      <AppDialogDescription className="text-[13px]">
        {t('desktop.epubImport.split.confirmNote', {
          mode: t(props.mode === 'sequential'
            ? 'desktop.epubImport.mode.sequential.label' : 'desktop.epubImport.mode.free.label')
        })}
      </AppDialogDescription>
    </>
  );
}

function DialogActions(props: { confirming: boolean; onBack(): void; onClose(): void; onProceed(): void }) {
  const { t } = useLocalization();
  return (
    <AppDialogActions>
      {props.confirming ? (
        <>
          <AppButton onClick={props.onBack}>{t('desktop.epubImport.split.back')}</AppButton>
          <AppButton onClick={props.onProceed} variant="emphasis">{t('desktop.epubImport.split.proceed')}</AppButton>
        </>
      ) : (
        <AppButton onClick={props.onClose} variant="ghost">{t('desktop.epubImport.split.cancel')}</AppButton>
      )}
    </AppDialogActions>
  );
}

export function EpubImportSplitDialog(props: {
  fileName: string;
  outlines: EpubSplitOutline[];
  onClose(): void;
  onSelect(mode: EpubImportReleaseMode, splitDepth: EpubSplitDepth | null): void;
}) {
  const { locale, t } = useLocalization();
  const [splitDepth, setSplitDepth] = useState<EpubSplitDepth | null>(null);
  const [confirming, setConfirming] = useState<EpubImportReleaseMode | null>(null);
  const outline = props.outlines.find((item) => item.depth === splitDepth) ?? props.outlines[0];
  const tooLong = outline?.rows.some((row) => row.autoSplit)
    ? t(splitDepth === 0 ? 'desktop.epubImport.split.tooLongWhole' : 'desktop.epubImport.split.tooLong', {
      level: levelLabel(t, splitDepth)
    })
    : null;
  return (
    <AppDialog onOpenChange={(open) => (open ? undefined : props.onClose())} open>
      <AppDialogPortal>
        <AppDialogOverlay />
        <AppDialogContent className="h-[min(600px,calc(100vh-32px))] w-[min(780px,calc(100vw-32px))]" layout="task">
          <AppDialogTitle className="gap-3">
            {t('desktop.epubImport.split.title')}
            <span className="truncate text-[13px] text-foreground/55">{props.fileName}</span>
          </AppDialogTitle>
          <AppDialogBody className="grid flex-1 grid-cols-2 !p-0">
            <section className="flex min-h-0 flex-col border-r border-[var(--app-floating-divider-color)]">
              <h3 className="px-6 pb-2 pt-4 text-[12px] text-foreground/55">{t('desktop.epubImport.split.structure')}</h3>
              {outline ? (
                <OutlineList autoLabel={t('desktop.epubImport.split.autoTag')}
                  label={t('desktop.epubImport.split.structure')} locale={locale} outline={outline} />
              ) : null}
            </section>
            <section className="flex min-h-0 flex-col gap-3 overflow-y-auto px-6 py-4">
              {confirming && tooLong ? <ConfirmPanel mode={confirming} title={tooLong} /> : (
                <ChoicePanel depth={splitDepth} onDepth={setSplitDepth} outlines={props.outlines} warning={tooLong}
                  onMode={(mode) => (tooLong ? setConfirming(mode) : props.onSelect(mode, splitDepth))} />
              )}
            </section>
          </AppDialogBody>
          <DialogActions confirming={confirming !== null} onBack={() => setConfirming(null)}
            onClose={() => props.onClose()}
            onProceed={() => confirming && props.onSelect(confirming, splitDepth)} />
        </AppDialogContent>
      </AppDialogPortal>
    </AppDialog>
  );
}
