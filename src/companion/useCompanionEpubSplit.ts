import { useCallback, useState } from 'react';

import type { EpubSplitOutline } from '../../lib/core/import/epub/epubSplitDepth';
import type { SelectedEpubSplitChoice } from '../shared/platform/import/selectedEpubImport';

export interface CompanionEpubSplitQuestion {
  fileName: string;
  outlines: EpubSplitOutline[];
  answer(choice: SelectedEpubSplitChoice | null): void;
}

/** The one split question the running import is waiting on; leaving the import cancels it. */
export function useCompanionEpubSplit() {
  const [question, setQuestion] = useState<CompanionEpubSplitQuestion | null>(null);
  const ask = useCallback((fileName: string, outlines: EpubSplitOutline[], signal?: AbortSignal) =>
    new Promise<SelectedEpubSplitChoice | null>((resolve) => {
      if (signal?.aborted) return resolve(null);
      const answer = (choice: SelectedEpubSplitChoice | null) => {
        signal?.removeEventListener('abort', cancel);
        setQuestion(null);
        resolve(choice);
      };
      const cancel = () => answer(null);
      signal?.addEventListener('abort', cancel, { once: true });
      setQuestion({ fileName, outlines, answer });
    }), []);
  return { question, ask };
}
