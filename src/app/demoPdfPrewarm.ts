import { useEffect } from 'react';

import { loadRuntimeNodeSourceDetails } from '../shared/platform/nodeSourceRuntimeRepository';
import { useWorkspaceStore } from '../store/workspaceStore';

function savesData() {
  return (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;
}

/** Guide articles boot the Demo too; only visitors of the Demo itself pay for the reader up front. */
function isDemoPage() {
  return /\/demo(\/|$)/u.test(window.location.pathname);
}

async function fetchIntoHttpCache(url: string) {
  const response = await fetch(url);
  await response.arrayBuffer();
}

export async function prewarmDemoPdfReader() {
  if (!isDemoPage() || savesData()) return;
  await import('./components/PdfDocumentSurface');
  const { pdfjs } = await import('react-pdf');
  await fetchIntoHttpCache(pdfjs.GlobalWorkerOptions.workerSrc);
}

/** Opening a folder shows its PDFs one click away, so fetch the files then. */
export function useDemoFolderPdfPrefetch(isDemo: boolean) {
  useEffect(() => {
    if (!isDemo || savesData()) return undefined;
    const requested = new Set<string>();
    const prefetch = async (folderId: string | null) => {
      const { nodesById } = useWorkspaceStore.getState();
      if (!folderId || nodesById[folderId]?.kind !== 'folder') return;
      const children = Object.values(nodesById).filter(node => node.parentNodeId === folderId);
      for (const child of children) {
        const source = (await loadRuntimeNodeSourceDetails(child.id))?.importSource;
        if (source?.sourceKind !== 'pdf' || requested.has(source.sourceLocator)) continue;
        requested.add(source.sourceLocator);
        await fetchIntoHttpCache(source.sourceLocator);
      }
    };
    const run = (folderId: string | null) => void prefetch(folderId).catch(() => undefined);
    run(useWorkspaceStore.getState().activeNodeId);
    return useWorkspaceStore.subscribe((state, previous) => {
      if (state.activeNodeId !== previous.activeNodeId) run(state.activeNodeId);
    });
  }, [isDemo]);
}
