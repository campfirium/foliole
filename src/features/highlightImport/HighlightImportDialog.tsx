import { useEffect, useRef } from 'react';

import type { NativeHighlightImportBook } from '../../../lib/platform/nativeHighlightImportContract';
import { useLocalization } from '../../shared/localization/LocalizationProvider';
import {
  AppButton,
  AppDialog,
  AppDialogActions,
  AppDialogBody,
  AppDialogContent,
  AppDialogOverlay,
  AppDialogPortal,
  AppDialogTitle
} from '../../shared/ui';

import { highlightImportCount } from './highlightImportCounts';
import { HighlightImportPreviewPanel } from './HighlightImportPreviewPanel';
import { useHighlightImportState, type HighlightImportRequest } from './highlightImportRequest';
import { useHighlightImport } from './useHighlightImport';
import { closeHighlightImport } from './useHighlightImportPicker';

function BookList(props: { books: NativeHighlightImportBook[]; onSelect: (index: number) => void; selected: number | null }) {
  const { locale, t } = useLocalization();
  const numbers = new Intl.NumberFormat(locale);
  const selectedRow = useRef<HTMLLabelElement>(null);
  // The suggested book can be anywhere in a long list.
  useEffect(() => { void selectedRow.current?.scrollIntoView?.({ block: 'nearest' }); }, []);
  return (
    <div aria-label={t('desktop.highlightImport.chooseBook')} className="min-h-0 flex-1 overflow-y-auto px-4 pb-4" role="radiogroup">
      {props.books.map((book, index) => (
        <label className="relative flex cursor-pointer items-center gap-3 rounded-md px-2 py-1.5 hover:bg-[var(--app-control-bg-hover-color)] has-[:checked]:bg-foreground/[0.06] has-[:focus-visible]:bg-[var(--app-control-bg-hover-color)]"
          key={index} ref={props.selected === index ? selectedRow : undefined}>
          <input checked={props.selected === index} className="sr-only" name="highlight-import-book"
            onChange={() => props.onSelect(index)} type="radio" />
          <span className="min-w-0 flex-1 text-ui-md text-foreground">
            <span className="block truncate" title={book.title}>{book.title}</span>
            {book.author ? <span className="block truncate text-foreground/55">{book.author}</span> : null}
          </span>
          <span className="shrink-0 text-ui-md tabular-nums text-foreground/55">{numbers.format(book.highlight_count)}</span>
        </label>
      ))}
    </div>
  );
}

function ImportActions({ model }: { model: ReturnType<typeof useHighlightImport> }) {
  const { t } = useLocalization();
  const { includeUnplaced, preview, running } = model;
  const count = preview ? highlightImportCount(preview, includeUnplaced) : 0;
  const noneFound = Boolean(preview && preview.placed_count === 0 && preview.unplaced_count > 0);
  const label = count === 0 ? t('desktop.highlightImport.submit')
    : t(noneFound ? 'desktop.highlightImport.submitAnyway' : 'desktop.highlightImport.submitCount', { count });
  const submit = (
    <AppButton disabled={running || !preview || (count === 0 && preview.note_count === 0)} key="submit" loading={running}
      onClick={() => void model.run()} variant={noneFound ? 'ghost' : 'emphasis'}>{label}</AppButton>
  );
  const cancel = (
    <AppButton disabled={running} key="cancel" onClick={closeHighlightImport} variant={noneFound ? 'emphasis' : 'ghost'}>
      {t('desktop.highlightImport.cancel')}
    </AppButton>
  );
  return <AppDialogActions>{noneFound ? [submit, cancel] : [cancel, submit]}</AppDialogActions>;
}

function OpenHighlightImportDialog({ request }: { request: HighlightImportRequest }) {
  const { t } = useLocalization();
  const model = useHighlightImport(request, t);
  const { source } = request;
  const book = model.bookIndex === null ? undefined : source.books[model.bookIndex];
  return (
    <AppDialog onOpenChange={(open) => (open || model.running ? undefined : closeHighlightImport())} open>
      <AppDialogPortal>
        <AppDialogOverlay />
        <AppDialogContent aria-describedby={undefined} className="h-[min(480px,calc(100vh-32px))] w-[min(780px,calc(100vw-32px))]" layout="task">
          <AppDialogTitle className="gap-3">
            {t('desktop.highlightImport.title')}
            <span className="truncate text-foreground/55">{source.file_name}</span>
          </AppDialogTitle>
          <AppDialogBody className="grid flex-1 grid-cols-2 !p-0">
            <section className="flex min-h-0 flex-col border-r border-[var(--app-floating-divider-color)]">
              <h3 className="px-6 pb-2 pt-4 text-ui-md text-foreground/55">{t('desktop.highlightImport.chooseBook')}</h3>
              <BookList books={source.books} onSelect={model.chooseBook} selected={model.bookIndex} />
            </section>
            <section className="flex min-h-0 flex-col gap-4 overflow-y-auto px-6 py-4">
              <HighlightImportPreviewPanel bookChosen={model.bookIndex !== null} includeUnplaced={model.includeUnplaced}
                limitReachedCount={book?.limit_reached_count ?? 0} onIncludeUnplaced={model.setIncludeUnplaced}
                preview={model.preview} targetChanged={model.targetChanged} />
            </section>
          </AppDialogBody>
          <ImportActions model={model} />
        </AppDialogContent>
      </AppDialogPortal>
    </AppDialog>
  );
}

export function HighlightImportDialog() {
  const request = useHighlightImportState((state) => state.request);
  return request ? <OpenHighlightImportDialog key={request.source.source_id} request={request} /> : null;
}
