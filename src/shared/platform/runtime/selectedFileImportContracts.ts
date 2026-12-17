import type { EpubImportReleaseMode } from '../../../../lib/core/import/epub/epubReadingMode';
import type { EpubSplitDepth, EpubSplitOutline } from '../../../../lib/core/import/epub/epubSplitDepth';

export interface SelectedEpubSplitChoice {
  mode: EpubImportReleaseMode;
  splitDepth: EpubSplitDepth | null;
}
/** Resolves null when the reader cancels; the book is then not imported. */
export type ChooseEpubSplit = (fileName: string, outlines: EpubSplitOutline[]) => Promise<SelectedEpubSplitChoice | null>;

/** `slice` and `size` let a large package be read piece by piece. */
export type SelectedImportFile = Pick<File, 'name' | 'arrayBuffer'>
  & { size?: number; slice?(start: number, end: number): Pick<Blob, 'arrayBuffer'>;
    /** Where a downloaded file came from, recorded as its import source so the same address finds it again. */
    sourceLocator?: string };
