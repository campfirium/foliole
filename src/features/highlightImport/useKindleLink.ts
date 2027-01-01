import { useEffect, useRef, useState } from 'react';

import type { NativeKindleLinkOriginal, NativeKindleLinkPreviewResult } from '../../../lib/platform/nativeKindleImportContract';
import { useTranslation } from '../../shared/localization/LocalizationProvider';
import {
  listRuntimeKindleLinkOriginals, previewRuntimeKindleLink, runRuntimeKindleLink
} from '../../shared/platform/import/kindleImportRuntimeRepository';
import { showAppRuntimeNotice } from '../../shared/ui/AppRuntimeNotice';
import { openWorkspaceNodeWithPreparedDocument } from '../../store/workspaceNodePreparation';
import { refreshWorkspaceState } from '../../store/workspaceRefreshScheduler';
import { useWorkspaceStore } from '../../store/workspaceStore';

import { closeKindleLink, type KindleLinkRequest } from './kindleImportRequest';

const SEARCH_PAUSE_MS = 150;

export interface KindleLinkPreview extends Extract<NativeKindleLinkPreviewResult, { status: 'ready' }> {
  originalNodeId: string;
}

/** The books that match the search; until the user chooses, the one with the same title is chosen. */
function useOriginals(nodeId: string) {
  const [query, setQuery] = useState('');
  const [originals, setOriginals] = useState<NativeKindleLinkOriginal[] | null>(null);
  const [chosen, setChosen] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      void listRuntimeKindleLinkOriginals({ nodeId, query }).catch(() => []).then((found) => {
        if (active) setOriginals(found);
      });
    }, query ? SEARCH_PAUSE_MS : 0);
    return () => { active = false; clearTimeout(timer); };
  }, [nodeId, query]);
  const selected = originals?.some(({ node_id: id }) => id === chosen) ? chosen
    : originals?.find(({ suggested }) => suggested)?.node_id ?? null;
  return { originals, query, select: setChosen, selected, setQuery };
}

/** The lists show the move before it is reported, and the book takes the place of a topic that was open and is now in Trash. */
async function showLinkedBook(originalNodeId: string, topicWasOpen: boolean) {
  await refreshWorkspaceState('formal-import');
  if (topicWasOpen) await openWorkspaceNodeWithPreparedDocument(originalNodeId, { forceLoad: true, keepWarm: true });
}

export function useKindleLink(request: KindleLinkRequest, importOriginal: () => Promise<string | null>) {
  const t = useTranslation();
  const list = useOriginals(request.nodeId);
  const [busy, setBusy] = useState<'checking' | 'importing' | 'linking' | null>(null);
  const [changed, setChanged] = useState(false);
  const [preview, setPreview] = useState<KindleLinkPreview | null>(null);
  const open = useRef(true);
  useEffect(() => { open.current = true; return () => { open.current = false; }; }, []);

  const check = async (originalNodeId: string) => {
    setBusy('checking');
    const result = await previewRuntimeKindleLink({ nodeId: request.nodeId, originalNodeId }).catch(() => null);
    if (!open.current) return;
    setBusy(null);
    setPreview(result?.status === 'ready' ? { ...result, originalNodeId } : null);
    if (result?.status === 'ready') return;
    showAppRuntimeNotice(t(result?.status === 'original_unsupported' ? 'desktop.highlightImport.unsupported' : 'desktop.kindleLink.failed'), 'error');
  };

  const importBook = async () => {
    setBusy('importing');
    const nodeId = await importOriginal().catch(() => null);
    if (!open.current) return;
    setBusy(null);
    if (nodeId) await check(nodeId);
  };

  const link = async () => {
    if (!preview) return;
    setBusy('linking');
    const result = await runRuntimeKindleLink({ expectedBodyHash: preview.body_hash, nodeId: request.nodeId,
      originalNodeId: preview.originalNodeId }).catch(() => null);
    if (result?.status === 'target_changed') {
      setChanged(true);
      await check(preview.originalNodeId);
      return;
    }
    const topicWasOpen = result?.topic_trashed === true && useWorkspaceStore.getState().activeNodeId === request.nodeId;
    // The link is stored by now: a refresh that fails is tried again with the next one.
    if (result) await showLinkedBook(preview.originalNodeId, topicWasOpen).catch(() => undefined);
    showAppRuntimeNotice(t(result ? 'desktop.kindleLink.done' : 'desktop.kindleLink.failed'), result ? 'success' : 'error');
    closeKindleLink();
  };

  return { busy, changed, check, importBook, link, list, preview };
}
