import type { SkippedImportImage } from '../../../../lib/core/import/importImagePolicy';

/** One document's images that did not come in; `suggestPackage` when packing them with it would help. */
export interface SelectedSkippedImages {
  sourceName: string;
  suggestPackage: boolean;
  images: SkippedImportImage[];
}

export function readImageName(destination: string) {
  try {
    return decodeURIComponent(destination);
  } catch {
    return destination;
  }
}
