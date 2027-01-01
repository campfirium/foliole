import type { NativeHighlightImportPreview } from '../../../lib/platform/nativeHighlightImportContract';
import { useTranslation } from '../../shared/localization/LocalizationProvider';
import { AppLoadingState } from '../../shared/ui';

import { isMostlyUnmatched } from './highlightImportCounts';

function Facts(props: { limitReachedCount: number; preview: NativeHighlightImportPreview }) {
  const t = useTranslation();
  const { preview } = props;
  const added = preview.placed_count + preview.unplaced_count;
  const facts = [
    added > 0 && preview.placed_count > 0
      ? t(preview.unplaced_count > 0 ? 'desktop.highlightImport.placed' : 'desktop.highlightImport.placedAll',
        { placed: preview.placed_count, unplaced: preview.unplaced_count }) : null,
    preview.already_imported_count > 0 ? t('desktop.highlightImport.already', { count: preview.already_imported_count }) : null,
    preview.note_count > 0 ? t('desktop.highlightImport.notes', { count: preview.note_count }) : null,
    preview.kept_note_count > 0 ? t('desktop.highlightImport.keptNotes', { count: preview.kept_note_count }) : null,
    preview.trashed_count > 0 ? t('desktop.highlightImport.trashed', { count: preview.trashed_count }) : null,
    preview.same_place_count > 0 ? t('desktop.highlightImport.samePlace', { count: preview.same_place_count }) : null,
    props.limitReachedCount > 0 ? t('desktop.highlightImport.limitReached', { count: props.limitReachedCount }) : null
  ].filter((fact) => fact !== null);
  return facts.length > 0 ? (
    <ul className="flex flex-col gap-1.5 text-ui-md text-foreground/68">{facts.map((fact) => <li key={fact}>{fact}</li>)}</ul>
  ) : null;
}

function Warning({ children }: { children: string }) {
  return <p className="rounded-md bg-foreground/[0.05] px-3 py-2 text-ui-md text-foreground/75" role="status">{children}</p>;
}

function previewHeading(t: ReturnType<typeof useTranslation>, preview: NativeHighlightImportPreview) {
  const added = preview.placed_count + preview.unplaced_count;
  if (added === 0) return t('desktop.highlightImport.nothingNew');
  return preview.placed_count === 0 ? t('desktop.highlightImport.noneFound') : t('desktop.highlightImport.newCount', { count: added });
}

export function HighlightImportPreviewPanel(props: {
  bookChosen: boolean;
  includeUnplaced: boolean;
  limitReachedCount: number;
  onIncludeUnplaced: (value: boolean) => void;
  preview: NativeHighlightImportPreview | null;
  targetChanged: boolean;
}) {
  const t = useTranslation();
  const { preview } = props;
  if (!preview) return props.bookChosen ? <AppLoadingState title={t('desktop.highlightImport.checking')} /> : null;
  return (
    <>
      {props.targetChanged ? <Warning>{t('desktop.highlightImport.targetChanged')}</Warning> : null}
      <h3 className="text-ui-md text-foreground">{previewHeading(t, preview)}</h3>
      {preview.unplaced_count > 0 && preview.placed_count === 0 ? <Warning>{t('desktop.highlightImport.wrongBook')}</Warning> : null}
      {isMostlyUnmatched(preview.placed_count, preview.unplaced_count) ? <Warning>{t('desktop.highlightImport.otherEdition', { count: preview.unplaced_count })}</Warning> : null}
      <Facts limitReachedCount={props.limitReachedCount} preview={preview} />
      {preview.unplaced_count > 0 ? (
        <label className="grid cursor-pointer grid-cols-[18px_minmax(0,1fr)] gap-x-2.5 gap-y-0.5 text-ui-md text-foreground">
          <input checked={props.includeUnplaced} className="mt-0.5 size-4"
            onChange={(event) => props.onIncludeUnplaced(event.target.checked)} type="checkbox" />
          <span>{t('desktop.highlightImport.includeUnplaced', { count: preview.unplaced_count })}</span>
          <span className="col-start-2 text-foreground/55">{t('desktop.highlightImport.includeUnplacedNote')}</span>
        </label>
      ) : null}
    </>
  );
}
