import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type MutableRefObject,
  type SetStateAction
} from 'react';

const SNAPSHOT_SETTLE_DELAY_MS = 300;

function createSettledSnapshot(current: string, updated: string, updatedExternalVersion: number) {
  return { current, updated, updatedExternalVersion };
}

function useExternalUpdatedContentSync(args: {
  comparisonMode: string;
  localUpdateRef: MutableRefObject<boolean>;
  setSnapshots: Dispatch<SetStateAction<ReturnType<typeof createSettledSnapshot>>>;
  updatedContent: string;
  updatedRef: MutableRefObject<string>;
}) {
  const didSyncInitialUpdatedRef = useRef(false);
  const { comparisonMode, localUpdateRef, setSnapshots, updatedContent, updatedRef } = args;
  useEffect(() => {
    if (!didSyncInitialUpdatedRef.current) {
      didSyncInitialUpdatedRef.current = true;
      return;
    }
    const isExternalUpdate = updatedRef.current !== updatedContent;
    updatedRef.current = updatedContent;
    // The owner replaced the content, so a pending local edit is obsolete.
    if (isExternalUpdate) localUpdateRef.current = false;
    setSnapshots((current) => current.updated === updatedContent && !isExternalUpdate
      ? current
      : createSettledSnapshot(
          current.current,
          updatedContent,
          current.updatedExternalVersion + (isExternalUpdate ? 1 : 0)
        ));
  }, [comparisonMode, localUpdateRef, setSnapshots, updatedContent, updatedRef]);
}

function useSettledSnapshotPublisher(refs: {
  currentRef: MutableRefObject<string>;
  latestArgsRef: MutableRefObject<{
    comparisonMode: string;
    onManualContentChange: (content: string) => void;
    open: boolean;
    updatedContent: string;
  }>;
  localUpdateRef: MutableRefObject<boolean>;
  setSnapshots: Dispatch<SetStateAction<ReturnType<typeof createSettledSnapshot>>>;
  timerRef: MutableRefObject<number | null>;
  updatedRef: MutableRefObject<string>;
}) {
  const { currentRef, latestArgsRef, localUpdateRef, setSnapshots, timerRef, updatedRef } = refs;
  return useCallback(() => {
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      setSnapshots((current) =>
        createSettledSnapshot(currentRef.current, updatedRef.current, current.updatedExternalVersion));
      // Only local edits flow back to the owner; external updates already came from it.
      const owner = latestArgsRef.current;
      if (localUpdateRef.current && owner.open && owner.comparisonMode === 'manual'
        && updatedRef.current !== owner.updatedContent) {
        owner.onManualContentChange(updatedRef.current);
      }
      localUpdateRef.current = false;
    }, SNAPSHOT_SETTLE_DELAY_MS);
  }, [currentRef, latestArgsRef, localUpdateRef, setSnapshots, timerRef, updatedRef]);
}

export interface SourceUpdatePanelSnapshots {
  current: string;
  setCurrent: (content: string) => void;
  setUpdated: (content: string) => void;
  updated: string;
  updatedExternalVersion: number;
}

export function useSourceUpdatePanelSnapshots(args: {
  comparisonMode: string;
  currentContent: string;
  onManualContentChange: (content: string) => void;
  open: boolean;
  updatedContent: string;
}): SourceUpdatePanelSnapshots {
  const latestArgsRef = useRef(args);
  latestArgsRef.current = args;
  const localUpdateRef = useRef(false);
  const currentRef = useRef(args.currentContent);
  const modeRef = useRef(args.comparisonMode);
  const updatedRef = useRef(args.updatedContent);
  const timerRef = useRef<number | null>(null);
  const [snapshots, setSnapshots] = useState({
    current: args.currentContent,
    updated: args.updatedContent,
    updatedExternalVersion: 0
  });

  const publishSettledSnapshot = useSettledSnapshotPublisher({
    currentRef, latestArgsRef, localUpdateRef, setSnapshots, timerRef, updatedRef
  });
  const setCurrent = useCallback((content: string) => {
    currentRef.current = content;
    publishSettledSnapshot();
  }, [publishSettledSnapshot]);
  const setUpdated = useCallback((content: string) => {
    updatedRef.current = content;
    localUpdateRef.current = true;
    publishSettledSnapshot();
  }, [publishSettledSnapshot]);

  useExternalUpdatedContentSync({
    comparisonMode: args.comparisonMode,
    localUpdateRef,
    setSnapshots,
    updatedContent: args.updatedContent,
    updatedRef
  });
  useEffect(() => () => {
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
  }, []);

  const modeChanged = modeRef.current !== args.comparisonMode;
  if (modeChanged) {
    modeRef.current = args.comparisonMode;
    updatedRef.current = args.updatedContent;
  }

  return {
    ...snapshots,
    setCurrent,
    setUpdated,
    updated: modeChanged ? args.updatedContent : snapshots.updated
  };
}
