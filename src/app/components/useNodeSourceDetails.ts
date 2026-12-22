import { useCallback, useEffect, useRef, useState } from 'react';

import { createCoalescedRefresh } from '../../shared/lib/coalescedRefresh';
import {
  READWISE_ORIGINAL_FILE_LOADED_EVENT,
  type ReadwiseOriginalFileLoadedEventDetail
} from '../../shared/platform/import/readwiseOriginalFileLoadedEvent';
import { loadRuntimeNodeSourceDetails, type RuntimeNodeSourceDetails } from '../../shared/platform/nodeSourceRuntimeRepository';
import { updateSourceDetailsCacheStats } from '../../shared/platform/performanceDiagnosticsProbe';
import { subscribeRuntimeStateChanged } from '../../shared/platform/runtime/runtimeStateEvents';

interface NodeSourceDetailsState {
  errorMessage: string;
  isLoading: boolean;
  value: RuntimeNodeSourceDetails | null;
}

const DEFAULT_STATE: NodeSourceDetailsState = {
  errorMessage: '',
  isLoading: false,
  value: null
};

function isPdfIndexUnsettled(value: RuntimeNodeSourceDetails | null) {
  const status = value?.importSource?.pdfIndexStatus;
  return status === 'pending' || status === 'indexing';
}

function useReadwiseOriginalFileLoadedRefresh(nodeId: string | null, retry: () => void) {
  useEffect(() => {
    if (!nodeId) {
      return undefined;
    }
    function handleReadwiseOriginalFileLoaded(event: Event) {
      const detail = event instanceof CustomEvent ? event.detail as ReadwiseOriginalFileLoadedEventDetail | null : null;
      if (detail?.nodeId === nodeId) {
        retry();
      }
    }
    window.addEventListener(READWISE_ORIGINAL_FILE_LOADED_EVENT, handleReadwiseOriginalFileLoaded);
    return () => window.removeEventListener(READWISE_ORIGINAL_FILE_LOADED_EVENT, handleReadwiseOriginalFileLoaded);
  }, [nodeId, retry]);
}

export function useNodeSourceDetails(nodeId: string | null) {
  const [state, setState] = useState<NodeSourceDetailsState>(DEFAULT_STATE);
  const cacheRef = useRef<Record<string, RuntimeNodeSourceDetails | null>>({});
  const [refreshKey, setRefreshKey] = useState(0);

  const retry = useCallback(() => {
    setRefreshKey((value) => value + 1);
  }, []);

  useReadwiseOriginalFileLoadedRefresh(nodeId, retry);

  useEffect(() => {
    if (!nodeId) {
      setState(DEFAULT_STATE);
      return;
    }

    let isDisposed = false;
    let latest: RuntimeNodeSourceDetails | null | undefined;
    const hasCachedValue = Object.prototype.hasOwnProperty.call(cacheRef.current, nodeId);
    const cachedValue = hasCachedValue ? cacheRef.current[nodeId] ?? null : null;
    updateSourceDetailsCacheStats({
      entries: Object.keys(cacheRef.current).length,
      hit: hasCachedValue
    });
    setState({ errorMessage: '', isLoading: !hasCachedValue, value: cachedValue });

    const refresh = createCoalescedRefresh(async () => {
      if (isDisposed) return;
      try {
        const value = await loadRuntimeNodeSourceDetails(nodeId);
        if (isDisposed) return;
        latest = value;
        cacheRef.current[nodeId] = value;
        updateSourceDetailsCacheStats({
          entries: Object.keys(cacheRef.current).length,
          hit: true
        });
        setState({ errorMessage: '', isLoading: false, value });
      } catch {
        if (isDisposed) return;
        setState({ errorMessage: 'Source details could not be loaded.', isLoading: false, value: cachedValue });
      }
    });
    // Until the first answer arrives, an index change may already be missing from it.
    const unsubscribe = subscribeRuntimeStateChanged('pdf-index', () => {
      if (latest === undefined || isPdfIndexUnsettled(latest)) refresh();
    });
    refresh();

    return () => {
      isDisposed = true;
      unsubscribe();
    };
  }, [nodeId, refreshKey]);

  return { ...state, retry };
}
