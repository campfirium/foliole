import type { ReactNode } from 'react';

import { useTranslation } from '../../shared/localization/LocalizationProvider';
import {
  AppButton, AppDialog, AppDialogActions, AppDialogBody, AppDialogContent, AppDialogOverlay, AppDialogPortal, AppDialogTitle, AppInput
} from '../../shared/ui';

import { HighlightChoiceRow } from './HighlightChoiceRow';
import { isMostlyUnmatched } from './highlightImportCounts';
import { closeKindleLink, useKindleImportState, type KindleLinkRequest } from './kindleImportRequest';
import { useKindleLink, type KindleLinkPreview } from './useKindleLink';

type LinkModel = ReturnType<typeof useKindleLink>;

function ChooseOriginal({ model }: { model: LinkModel }) {
  const t = useTranslation();
  const { originals, query, select, selected, setQuery } = model.list;
  return (
    <>
      <div className="px-6 pb-2 pt-4">
        <AppInput aria-label={t('desktop.kindleLink.search')} autoFocus onChange={(event) => setQuery(event.target.value)}
          placeholder={t('desktop.kindleLink.search')} value={query} />
      </div>
      <div aria-label={t('desktop.kindleLink.title')} className="min-h-0 flex-1 overflow-y-auto px-4 pb-4" role="radiogroup">
        {originals?.map(({ node_id: id, title }) => (
          <HighlightChoiceRow checked={selected === id} group="kindle-link-original" key={id} onSelect={() => select(id)}>
            <span className="min-w-0 truncate text-ui-md text-foreground" title={title}>{title}</span>
          </HighlightChoiceRow>
        ))}
        {originals?.length === 0 ? <p className="px-2 py-1.5 text-ui-md text-foreground/55">{t('desktop.kindleLink.noOriginals')}</p> : null}
      </div>
    </>
  );
}

function Warning({ children }: { children: ReactNode }) {
  return <p className="rounded-md bg-foreground/[0.05] px-3 py-2 text-foreground/75" role="status">{children}</p>;
}

function ConfirmLink({ changed, preview }: { changed: boolean; preview: KindleLinkPreview }) {
  const t = useTranslation();
  const { matched_count: matched, unmatched_count: unmatched } = preview;
  return (
    <div className="flex flex-col gap-4 overflow-y-auto px-6 py-4 text-ui-md text-foreground">
      {changed ? <Warning>{t('desktop.kindleLink.changed')}</Warning> : null}
      <p>{t('desktop.kindleLink.confirm')}</p>
      <ul className="flex flex-col gap-1.5">
        <li>{t('desktop.kindleLink.matched', { count: matched })}</li>
        <li>{t('desktop.kindleLink.unmatched', { count: unmatched })}</li>
      </ul>
      {matched === 0 && unmatched > 0 ? <Warning>{t('desktop.kindleLink.noneMatched')}</Warning> : null}
      {isMostlyUnmatched(matched, unmatched) ? <Warning>{t('desktop.kindleLink.manyUnmatched', { count: unmatched })}</Warning> : null}
      <p className="text-foreground/55">{t('desktop.kindleLink.kept')}</p>
    </div>
  );
}

function LinkActions({ model }: { model: LinkModel }) {
  const t = useTranslation();
  const { busy, list, preview } = model;
  const noneMatched = Boolean(preview && preview.matched_count === 0 && preview.unmatched_count > 0);
  const cancel = (
    <AppButton disabled={busy === 'linking'} key="cancel" onClick={closeKindleLink} variant={noneMatched ? 'emphasis' : 'ghost'}>
      {t('desktop.highlightImport.cancel')}
    </AppButton>
  );
  if (preview) {
    const submit = (
      <AppButton disabled={busy !== null} key="submit" loading={busy !== null} onClick={() => void model.link()} variant={noneMatched ? 'ghost' : 'emphasis'}>
        {t('desktop.kindleLink.submit')}
      </AppButton>
    );
    return <AppDialogActions>{noneMatched ? [submit, cancel] : [cancel, submit]}</AppDialogActions>;
  }
  return (
    <AppDialogActions>
      <AppButton className="mr-auto" disabled={busy !== null} onClick={() => void model.importBook()} variant="ghost">
        {t('desktop.kindleLink.importOriginal')}
      </AppButton>
      {cancel}
      <AppButton disabled={busy !== null || !list.selected} loading={busy === 'checking'}
        onClick={() => { if (list.selected) void model.check(list.selected); }} variant="emphasis">
        {t('desktop.kindleLink.next')}
      </AppButton>
    </AppDialogActions>
  );
}

function OpenKindleLinkDialog({ importOriginal, request }: { importOriginal: () => Promise<string | null>; request: KindleLinkRequest }) {
  const t = useTranslation();
  const model = useKindleLink(request, importOriginal);
  // Importing a book asks questions of its own, which take the place of this window until they are answered.
  if (model.busy === 'importing') return null;
  return (
    <AppDialog onOpenChange={(open) => (open || model.busy === 'linking' ? undefined : closeKindleLink())} open>
      <AppDialogPortal>
        <AppDialogOverlay />
        <AppDialogContent aria-describedby={undefined} className="h-[min(440px,calc(100vh-32px))] w-[min(520px,calc(100vw-32px))]" layout="task">
          <AppDialogTitle className="gap-3">
            <span className="shrink-0">{t('desktop.kindleLink.title')}</span>
            <span className="truncate text-foreground/55">{model.preview?.title ?? request.title}</span>
          </AppDialogTitle>
          <AppDialogBody className="flex min-h-0 flex-1 flex-col !p-0">
            {model.preview ? <ConfirmLink changed={model.changed} preview={model.preview} /> : <ChooseOriginal model={model} />}
          </AppDialogBody>
          <LinkActions model={model} />
        </AppDialogContent>
      </AppDialogPortal>
    </AppDialog>
  );
}

export function KindleLinkDialog({ importOriginal }: { importOriginal: () => Promise<string | null> }) {
  const request = useKindleImportState((state) => state.link);
  return request?.ready ? <OpenKindleLinkDialog importOriginal={importOriginal} key={request.nodeId} request={request} /> : null;
}
