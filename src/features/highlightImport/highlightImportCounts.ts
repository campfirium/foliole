import type { NativeHighlightImportPreview } from '../../../lib/platform/nativeHighlightImportContract';

/** From this share on, the text is more likely another edition than a few changed words. */
const OTHER_EDITION_SHARE = 0.2;

export function isMostlyUnmatched(matched: number, unmatched: number) {
  return matched > 0 && unmatched / (matched + unmatched) >= OTHER_EDITION_SHARE;
}

/** How many highlights the import button would add. */
export function highlightImportCount(preview: NativeHighlightImportPreview, includeUnplaced: boolean) {
  return preview.placed_count + (includeUnplaced ? preview.unplaced_count : 0);
}
