import { useSyncExternalStore } from 'react';

import type { EpubSplitDepth } from '../../../lib/core/import/epub/epubSplitDepth';
import type { RuntimeImportedTextFile } from '../../shared/platform/importExecutionRuntimeRepository';

import {
  detectEpubPreviewHighlights,
  resolveDefaultEpubReleaseMode,
  type EpubImportReleaseMode
} from './epubImportReleaseMode';

interface EpubImportReleaseModeDialogSnapshot {
  file: RuntimeImportedTextFile;
  hasHighlights: boolean;
  recommendedMode: EpubImportReleaseMode;
  selectedMode: EpubImportReleaseMode;
}

export interface EpubImportChoice {
  mode: EpubImportReleaseMode;
  splitDepth: EpubSplitDepth | null;
}

interface PendingSelection extends EpubImportReleaseModeDialogSnapshot {
  resolve: (choice: EpubImportChoice | null) => void;
}

let currentSelection: PendingSelection | null = null;
let currentSnapshot: EpubImportReleaseModeDialogSnapshot | null = null;
const listeners = new Set<() => void>();

function emitChange() {
  for (const listener of listeners) {
    listener();
  }
}

function getSnapshot(): EpubImportReleaseModeDialogSnapshot | null {
  return currentSnapshot;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useEpubImportReleaseModeDialogSnapshot() {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

export async function requestEpubImportReleaseMode(file: RuntimeImportedTextFile) {
  return (await requestEpubImportChoice(file))?.mode ?? null;
}

/** For books with split choices this is asked before anything is written. */
export function requestEpubImportChoice(file: RuntimeImportedTextFile) {
  return requestEpubImportReleaseModeSnapshot({
    file,
    hasHighlights: detectEpubPreviewHighlights(file.content),
    recommendedMode: resolveDefaultEpubReleaseMode(file.content)
  });
}

export async function requestReadwiseBookEpubImportReleaseMode(input: {
  fileName: string;
  hasHighlights: boolean;
}) {
  const choice = await requestEpubImportReleaseModeSnapshot({
    file: {
      content: '',
      fileName: input.fileName,
      filePath: '',
      kind: 'epub'
    },
    hasHighlights: input.hasHighlights,
    recommendedMode: input.hasHighlights ? 'free' : 'sequential'
  });
  return choice?.mode ?? null;
}

function requestEpubImportReleaseModeSnapshot(input: {
  file: RuntimeImportedTextFile;
  hasHighlights: boolean;
  recommendedMode: EpubImportReleaseMode;
}) {
  if (currentSelection) {
    currentSelection.resolve(null);
  }
  return new Promise<EpubImportChoice | null>((resolve) => {
    currentSelection = {
      file: input.file,
      hasHighlights: input.hasHighlights,
      recommendedMode: input.recommendedMode,
      resolve,
      selectedMode: input.recommendedMode
    };
    currentSnapshot = toSnapshot(currentSelection);
    emitChange();
  });
}

function toSnapshot(selection: PendingSelection): EpubImportReleaseModeDialogSnapshot {
  return {
    file: selection.file,
    hasHighlights: selection.hasHighlights,
    recommendedMode: selection.recommendedMode,
    selectedMode: selection.selectedMode
  };
}

export function closeEpubImportReleaseModeDialog(mode: EpubImportReleaseMode | null, splitDepth: EpubSplitDepth | null = null) {
  const selection = currentSelection;
  if (!selection) return;
  currentSelection = null;
  currentSnapshot = null;
  selection.resolve(mode ? { mode, splitDepth } : null);
  emitChange();
}
