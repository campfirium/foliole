import { useState } from 'react';

import type { NativeKindleBookImportResult } from '../../../lib/platform/nativeKindleImportContract';
import { useLocalization, useTranslation, type Translate } from '../../shared/localization/LocalizationProvider';
import { runRuntimeKindleBookImport } from '../../shared/platform/import/kindleImportRuntimeRepository';
import {
  AppButton, AppDialog, AppDialogActions, AppDialogBody, AppDialogContent, AppDialogOverlay, AppDialogPortal, AppDialogTitle
} from '../../shared/ui';
import { showAppRuntimeNotice } from '../../shared/ui/AppRuntimeNotice';
import { refreshWorkspaceState } from '../../store/workspaceRefreshScheduler';

import { useKindleImportState, type KindleBookList } from './kindleImportRequest';
import { closeKindleBookImport } from './useKindleImportRequests';

export function describeKindleBookImport(t: Translate, result: NativeKindleBookImportResult) {
  const [failed] = result.failed_titles;
  if (failed !== undefined) {
    const message = result.failed_titles.length === 1 ? t('desktop.kindleImport.failedOne', { title: failed })
      : t('desktop.kindleImport.failedSome', { count: result.failed_titles.length });
    return result.book_count > 0 ? `${message}${t('desktop.kindleImport.othersDone')}` : message;
  }
  const done = t('desktop.kindleImport.done', { books: result.book_count, count: result.added_count });
  return result.too_long_count > 0 ? `${done} ${t('desktop.highlightImport.doneTooLong', { count: result.too_long_count })}` : done;
}

function useBookSelection(list: KindleBookList) {
  const [selected, setSelected] = useState(() => new Set(
    list.books.filter((book) => list.first_import || book.imported_before).map(({ index }) => index)));
  const toggle = (index: number) => setSelected((current) => {
    const next = new Set(current);
    if (!next.delete(index)) next.add(index);
    return next;
  });
  const allSelected = selected.size === list.books.length;
  return { allSelected, selected, toggle, toggleAll: () => setSelected(new Set(allSelected ? [] : list.books.map(({ index }) => index))) };
}

const CELL = 'px-3 py-2 align-middle';

function BookTable({ list, selection }: { list: KindleBookList; selection: ReturnType<typeof useBookSelection> }) {
  const { locale, t } = useLocalization();
  const numbers = new Intl.NumberFormat(locale);
  const { allSelected, selected } = selection;
  return (
    <table className="w-full table-fixed text-left text-ui-md text-foreground">
      <thead className="sticky top-0 z-local-raised bg-background text-foreground/55">
        <tr>
          <th className={`${CELL} w-14 pl-6`}>
            {list.first_import ? (
              <input aria-label={t('desktop.kindleImport.selectAll')} checked={allSelected} className="block size-4" onChange={selection.toggleAll}
                ref={(box) => { if (box) box.indeterminate = selected.size > 0 && !allSelected; }} type="checkbox" />
            ) : null}
          </th>
          <th className={`${CELL} font-normal`}>{t('desktop.kindleImport.book')}</th>
          <th className={`${CELL} w-[26%] font-normal`}>{t('desktop.kindleImport.author')}</th>
          <th className={`${CELL} w-32 pr-6 text-right font-normal`}>
            {t(list.first_import ? 'desktop.kindleImport.count' : 'desktop.kindleImport.newCount')}
          </th>
        </tr>
      </thead>
      <tbody>
        {list.books.map((book) => (
          <tr className="cursor-pointer border-t border-foreground/[0.06] hover:bg-[var(--app-control-bg-hover-color)]" key={book.index}
            onClick={() => selection.toggle(book.index)}>
            <td className={`${CELL} pl-6`}>
              <input aria-label={book.title} checked={selected.has(book.index)} className="block size-4"
                onChange={() => selection.toggle(book.index)} onClick={(event) => event.stopPropagation()} type="checkbox" />
            </td>
            <td className={`${CELL} truncate`} title={book.title}>{book.title}</td>
            <td className={`${CELL} truncate text-foreground/55`} title={book.author ?? undefined}>{book.author}</td>
            <td className={`${CELL} pr-6 text-right tabular-nums text-foreground/75`}>{numbers.format(book.new_count)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

async function importBooks(list: KindleBookList, selected: Set<number>, t: Translate) {
  try {
    const bookIndexes = list.books.map(({ index }) => index).filter((index) => selected.has(index));
    const result = await runRuntimeKindleBookImport({ bookIndexes, sourceId: list.source_id });
    if (result.status !== 'finished') throw new Error(result.status);
    if (result.book_count > 0) await refreshWorkspaceState('formal-import').catch(() => undefined);
    showAppRuntimeNotice(describeKindleBookImport(t, result), result.failed_titles.length > 0 ? 'error' : 'success');
  } catch {
    showAppRuntimeNotice(t('desktop.highlightImport.failed'), 'error');
  }
  closeKindleBookImport();
}

function OpenKindleBookImportDialog({ list }: { list: KindleBookList }) {
  const t = useTranslation();
  const selection = useBookSelection(list);
  const [running, setRunning] = useState(false);
  const run = () => {
    setRunning(true);
    void importBooks(list, selection.selected, t);
  };
  return (
    <AppDialog onOpenChange={(open) => (open || running ? undefined : closeKindleBookImport())} open>
      <AppDialogPortal>
        <AppDialogOverlay />
        <AppDialogContent aria-describedby={undefined} className="max-h-[min(600px,calc(100vh-32px))] w-[min(720px,calc(100vw-32px))]" layout="task">
          <AppDialogTitle>{t('desktop.kindleImport.title')}</AppDialogTitle>
          <AppDialogBody className="flex min-h-0 flex-1 flex-col !p-0">
            <div className="flex flex-col gap-2 border-b border-[var(--app-floating-divider-color)] px-6 py-4 text-ui-md text-foreground/75">
              <p>{t(list.first_import ? 'desktop.kindleImport.intro' : 'desktop.kindleImport.introAgain')}</p>
              <p>{t('desktop.kindleImport.introSingle')}</p>
            </div>
            <fieldset className="min-h-0 flex-1 overflow-y-auto" disabled={running}><BookTable list={list} selection={selection} /></fieldset>
          </AppDialogBody>
          <AppDialogActions>
            <AppButton disabled={running} onClick={closeKindleBookImport} variant="ghost">{t('desktop.highlightImport.cancel')}</AppButton>
            <AppButton disabled={running || selection.selected.size === 0} loading={running} onClick={run} variant="emphasis">
              {t('desktop.highlightImport.submit')}
            </AppButton>
          </AppDialogActions>
        </AppDialogContent>
      </AppDialogPortal>
    </AppDialog>
  );
}

export function KindleBookImportDialog() {
  const books = useKindleImportState((state) => state.books);
  return books ? <OpenKindleBookImportDialog key={books.source_id} list={books} /> : null;
}
