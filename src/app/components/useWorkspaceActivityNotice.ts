import { useCallback, useEffect, useState } from 'react';

import { useLocalization, type Translate } from '../../shared/localization/LocalizationProvider';
import { resolveSystemEntryDisplayName } from '../../shared/localization/systemEntryNames';
import { isImportAccessDenied } from '../../shared/platform/import/importAccess';
import {
  getFormalImportFailureMessage,
  getFormalImportLatestResult,
  getFormalImportWebLinkFallback
} from '../hooks/useFormalImport';

import type { ClipboardImportRequestDetail } from './importActivityRequests';
import type { WorkspaceActivityNoticeTone } from './WorkspaceActivityNotice';

interface WorkspaceActivityNoticeState {
  id: number;
  message: string;
  nodeId: string | null;
  /** The topic opens and the notice still stays, to say why the result is not what was asked for. */
  staysAfterOpen?: boolean;
  tone: WorkspaceActivityNoticeTone;
}
type SetWorkspaceActivityNotice = (notice: WorkspaceActivityNoticeState | null) => void;

const NOTICE_TIMEOUT_MS = 3600;
/** Long enough to read why only the link was saved and what to do instead. */
const EXPLAINING_NOTICE_TIMEOUT_MS = 8000;
type ImportNoticeKind = 'clipboard' | 'file';

function formatLoadingMessage(kind: ImportNoticeKind, t: Translate) {
  return t(
    kind === 'clipboard'
      ? 'desktop.workspaceActivity.import.clipboard.loading'
      : 'desktop.workspaceActivity.import.file.loading'
  );
}

function formatFailureMessage(message: string | null, t: Translate) {
  if (isImportAccessDenied(message)) return t('desktop.importAccess.title');
  return message === 'Unknown import failure'
    ? t('desktop.importOverview.unknownFailure')
    : message;
}

function resolveImportNotice(
  id: number,
  kind: ImportNoticeKind,
  imported: boolean,
  inbox: string,
  t: Translate
): WorkspaceActivityNoticeState {
  const latestImport = imported ? getFormalImportLatestResult() : null;
  const didImport = imported && latestImport?.resultStatus !== 'failed';
  const nodeId = didImport ? (latestImport?.nodeId ?? null) : null;
  const failureMessage = didImport
    ? null
    : formatFailureMessage(getFormalImportFailureMessage(), t);
  const importedMessage = t(
    kind === 'clipboard'
      ? 'desktop.workspaceActivity.import.clipboard.imported'
      : 'desktop.workspaceActivity.import.file.imported'
  );
  const importedToInboxMessage = t(
    kind === 'clipboard'
      ? 'desktop.workspaceActivity.import.clipboard.importedToInbox'
      : 'desktop.workspaceActivity.import.file.importedToInbox',
    { inbox }
  );
  const emptyMessage = t(
    kind === 'clipboard'
      ? 'desktop.workspaceActivity.import.clipboard.empty'
      : 'desktop.workspaceActivity.import.file.empty'
  );

  const webLink = imported ? getFormalImportWebLinkFallback() : null;
  if (webLink) {
    return {
      id,
      message: t(`desktop.workspaceActivity.import.webLink.${webLink.reason}`),
      nodeId: webLink.nodeId ?? nodeId,
      staysAfterOpen: true,
      // The page still arrived, as a PDF or as the Topic already holding it; every other reason left only the link.
      tone: ['existing', 'paper_pdf', 'restored'].includes(webLink.reason) ? 'success' : 'error'
    };
  }
  return {
    id,
    message: didImport
      ? nodeId
        ? importedMessage
        : importedToInboxMessage
      : (failureMessage ?? emptyMessage),
    nodeId,
    tone: didImport ? 'success' : 'error'
  };
}

export function applyWorkspaceImportNoticeResolution(
  nextNotice: WorkspaceActivityNoticeState,
  onOpenImportedTopic: (nodeId: string) => void,
  setNotice: SetWorkspaceActivityNotice
) {
  if (nextNotice.nodeId) {
    onOpenImportedTopic(nextNotice.nodeId);
    setNotice(nextNotice.staysAfterOpen ? { ...nextNotice, nodeId: null } : null);
    return;
  }
  setNotice(nextNotice);
}

export function useWorkspaceActivityNotice(
  onStartClipboardImport: (detail?: ClipboardImportRequestDetail) => boolean | Promise<boolean>,
  onStartFileImport: (options?: { onImportStarted?: () => void }) => boolean | Promise<boolean>,
  onOpenImportedTopic: (nodeId: string) => void
) {
  const { locale, t } = useLocalization();
  const inboxTitle = resolveSystemEntryDisplayName(locale, 'inbox');
  const [notice, setNotice] = useState<WorkspaceActivityNoticeState | null>(null);

  useEffect(() => {
    if (!notice || notice.tone === 'loading') {
      return;
    }
    const timeout = window.setTimeout(
      () => setNotice((current) => (current?.id === notice.id ? null : current)),
      notice.staysAfterOpen ? EXPLAINING_NOTICE_TIMEOUT_MS : NOTICE_TIMEOUT_MS
    );
    return () => window.clearTimeout(timeout);
  }, [notice]);

  const startImport = useCallback(
    async (kind: ImportNoticeKind, runner: () => boolean | Promise<boolean>) => {
      const id = Date.now();
      setNotice({ id, message: formatLoadingMessage(kind, t), nodeId: null, tone: 'loading' });
      const imported = await runner();
      const nextNotice = resolveImportNotice(id, kind, imported, inboxTitle, t);
      applyWorkspaceImportNoticeResolution(nextNotice, onOpenImportedTopic, setNotice);
      return imported;
    },
    [inboxTitle, onOpenImportedTopic, t]
  );

  const startClipboardImport = useCallback(
    (detail?: ClipboardImportRequestDetail) =>
      startImport('clipboard', () => onStartClipboardImport(detail)),
    [onStartClipboardImport, startImport]
  );

  const startFileImport = useCallback(async () => {
    const id = Date.now();
    let didStartImport = false;
    const imported = await onStartFileImport({
      onImportStarted: () => {
        didStartImport = true;
        setNotice({ id, message: formatLoadingMessage('file', t), nodeId: null, tone: 'loading' });
      }
    });
    if (didStartImport || imported) {
      const nextNotice = resolveImportNotice(id, 'file', imported, inboxTitle, t);
      applyWorkspaceImportNoticeResolution(nextNotice, onOpenImportedTopic, setNotice);
    }
    return imported;
  }, [inboxTitle, onOpenImportedTopic, onStartFileImport, t]);

  const openImportedTopic = useCallback(() => {
    if (!notice?.nodeId) {
      return;
    }
    onOpenImportedTopic(notice.nodeId);
    setNotice(null);
  }, [notice?.nodeId, onOpenImportedTopic]);

  return { notice, openImportedTopic, startClipboardImport, startFileImport };
}
