import { create } from 'zustand';

import type { NativeKindleBookImportList } from '../../../lib/platform/nativeKindleImportContract';

export type KindleBookList = Extract<NativeKindleBookImportList, { status: 'ready' }>;

export interface KindleLinkRequest {
  nodeId: string;
  /** Whether what is still being typed has been saved, which the positions are looked up in. */
  ready: boolean;
  title: string;
}

interface KindleImportState {
  books: KindleBookList | null;
  /** Chosen files whose books have not been listed yet. */
  files: string[];
  link: KindleLinkRequest | null;
}

export const useKindleImportState = create<KindleImportState>(() => ({ books: null, files: [], link: null }));

export function requestKindleBookImport(filePaths: string[]) {
  if (filePaths.length > 0) useKindleImportState.setState(({ files }) => ({ files: [...files, ...filePaths] }));
}

export function requestKindleLink(nodeId: string, title: string) {
  if (!useKindleImportState.getState().link) useKindleImportState.setState({ link: { nodeId, ready: false, title } });
}

export const closeKindleLink = () => useKindleImportState.setState({ link: null });
