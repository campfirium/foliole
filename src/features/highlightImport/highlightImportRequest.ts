import { create } from 'zustand';

import type { NativeHighlightImportSource } from '../../../lib/platform/nativeHighlightImportContract';

export interface HighlightImportRequest {
  nodeId: string;
  source: NativeHighlightImportSource;
}

interface HighlightImportState {
  /** The topic a file is being chosen for. */
  picking: string | null;
  /** A chosen file, waiting for the user's decision in the window. */
  request: HighlightImportRequest | null;
}

export const useHighlightImportState = create<HighlightImportState>(() => ({ picking: null, request: null }));

/** One import at a time: asking again while a file is being chosen or checked changes nothing. */
export function requestHighlightImport(nodeId: string) {
  const { picking, request } = useHighlightImportState.getState();
  if (!picking && !request) useHighlightImportState.setState({ picking: nodeId });
}
