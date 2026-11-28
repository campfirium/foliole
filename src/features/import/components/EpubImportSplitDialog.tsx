import { useState } from 'react';

import type { EpubImportReleaseMode } from '../../../../lib/core/import/epub/epubReadingMode';
import type { EpubSplitOutline } from '../../../../lib/core/import/epub/epubSplitDepth';
import { useLocalization } from '../../../shared/localization/LocalizationProvider';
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

function OutlineList(props: { outline: EpubSplitOutline; label: string; locale: string }) {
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
          </span>
          {row.characters ? (
            <span className="shrink-0 pr-2 text-[12px] tabular-nums text-foreground/55">{numbers.format(row.characters)}</span>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

export function EpubImportSplitDialog(props: {
  fileName: string;
  outlines: EpubSplitOutline[];
  onClose(): void;
  onSelect(mode: EpubImportReleaseMode, splitDepth: 1 | null): void;
}) {
  const { locale, t } = useLocalization();
  const [splitDepth, setSplitDepth] = useState<1 | null>(null);
  const outline = props.outlines.find((item) => item.depth === splitDepth) ?? props.outlines[0];
  return (
    <AppDialog onOpenChange={(open) => (open ? undefined : props.onClose())} open>
      <AppDialogPortal>
        <AppDialogOverlay />
        <AppDialogContent className="h-[min(580px,calc(100vh-32px))] w-[min(780px,calc(100vw-32px))]" layout="task">
          <AppDialogTitle className="gap-3">
            {t('desktop.epubImport.split.title')}
            <span className="truncate text-[13px] text-foreground/55">{props.fileName}</span>
          </AppDialogTitle>
          <AppDialogBody className="grid flex-1 grid-cols-2 !p-0">
            <section className="flex min-h-0 flex-col border-r border-[var(--app-floating-divider-color)]">
              <h3 className="px-6 pb-2 pt-4 text-[12px] text-foreground/55">{t('desktop.epubImport.split.structure')}</h3>
              {outline ? <OutlineList label={t('desktop.epubImport.split.structure')} locale={locale} outline={outline} /> : null}
            </section>
            <section className="flex min-h-0 flex-col gap-3 overflow-y-auto px-6 py-4">
              <h3 className="text-[12px] text-foreground/55">{t('desktop.epubImport.split.level')}</h3>
              <SettingsSegmentedControl
                ariaLabel={t('desktop.epubImport.split.level')}
                className="w-full shrink-0 [&>button]:max-w-none [&>button]:flex-1"
                onChange={(value) => setSplitDepth(value === '1' ? 1 : null)}
                options={props.outlines.map((item) => ({
                  label: t(item.depth ? 'desktop.epubImport.split.levelOne' : 'desktop.epubImport.split.default'),
                  value: String(item.depth ?? 'default')
                }))}
                value={String(splitDepth ?? 'default')}
              />
              <AppDialogDescription className="mt-2 text-[12px] leading-5 text-foreground/55">
                {t('desktop.epubImport.split.readingMode')}
              </AppDialogDescription>
              <EpubImportReleaseModeOptions onSelect={(mode) => props.onSelect(mode, splitDepth)} />
            </section>
          </AppDialogBody>
          <AppDialogActions>
            <AppButton onClick={() => props.onClose()} variant="ghost">{t('desktop.epubImport.split.cancel')}</AppButton>
          </AppDialogActions>
        </AppDialogContent>
      </AppDialogPortal>
    </AppDialog>
  );
}
