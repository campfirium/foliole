import { useCallback, useEffect, useState, type Dispatch, type SetStateAction } from 'react';

import { readUnsupportedImportFiles } from '../../../lib/core/import/unsupportedImportFiles';
import { articleRepairTarget, requestWebPageRepair, type WebPageRepairTarget } from '../../features/webPageRepair/webPageRepairRequest';
import { useLocalization, type Translate } from '../../shared/localization/LocalizationProvider';
import { resolveSystemEntryDisplayName } from '../../shared/localization/systemEntryNames';
import { isImportAccessDenied } from '../../shared/platform/import/importAccess';
import { confirmLargePdfDownload } from '../../shared/ui/largePdfConfirmation';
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
  /** Fills `{clipper}` in the message with a link to the browser extension. */
  offersClipper?: boolean;
  /** The page, when the result may come from how it is read. */
  repair?: WebPageRepairTarget;
  /** The topic opens and the notice still stays, to say why the result is not what was asked for. */
  staysAfterOpen?: boolean;
  tone: WorkspaceActivityNoticeTone;
}
type SetWorkspaceActivityNotice = (notice: WorkspaceActivityNoticeState | null) => void;

const NOTICE_TIMEOUT_MS = 3600;
/** Long enough to read the reason and still reach the link. */
const LINKED_NOTICE_TIMEOUT_MS = 15_000;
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
  if (readUnsupportedImportFiles(message)) return t('desktop.importUnsupported.title');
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
    // A page that asks for a sign-in or does not open cannot be fixed with a rule.
    const repair = ['no_article', 'rule_missed'].includes(webLink.reason) ? articleRepairTarget(webLink.url) : null;
    return {
      ...(repair ? { repair } : {}),
      ...(webLink.reason === 'blocked' ? { offersClipper: true } : {}),
      id,
      message: t(`desktop.workspaceActivity.import.webLink.${webLink.reason}`),
      nodeId: webLink.nodeId ?? nodeId,
      staysAfterOpen: true,
      // The page still arrived, as a PDF, by the automatic detection, without a transcript or as the Topic already holding it; every other reason left only the link.
      tone: ['existing', 'no_transcript', 'paper_pdf', 'restored', 'rule_missed'].includes(webLink.reason) ? 'success' : 'error'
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

function confirmDesktopLargePdf(bytes: number | null, t: Translate) {
  const key = 'desktop.workspaceActivity.import.webLink.largePdf';
  return confirmLargePdfDownload(bytes, {
    body: (size) => t(`${key}.body`, { size }),
    bodyUnknownSize: t(`${key}.bodyUnknownSize`),
    download: t(`${key}.download`),
    keepLink: t(`${key}.keepLink`),
    saved: t(`${key}.saved`),
    title: t(`${key}.title`)
  });
}

/**
 * A link whose PDF passed the prompt size was saved and opened; the user then decides whether to download the PDF.
 * Keeping only the link says nothing more; a download that does not finish says the link is still there.
 */
export async function offerLargePdf(args: {
  detail: ClipboardImportRequestDetail | undefined;
  id: number;
  inbox: string;
  largePdf: { bytes: number | null; url: string };
  onOpenImportedTopic: (nodeId: string) => void;
  run: (detail: ClipboardImportRequestDetail) => boolean | Promise<boolean>;
  setNotice: SetWorkspaceActivityNotice;
  t: Translate;
}) {
  const { id, setNotice, t } = args;
  if (!(await confirmDesktopLargePdf(args.largePdf.bytes, t))) return;
  setNotice({ id, message: t('desktop.workspaceActivity.import.webLink.largePdf.downloading'), nodeId: null, tone: 'loading' });
  const imported = await args.run({
    ...(args.detail?.targetParentNodeId ? { targetParentNodeId: args.detail.targetParentNodeId } : {}),
    webLinkPdfUrl: args.largePdf.url
  });
  if (imported && getFormalImportWebLinkFallback()?.reason === 'paper_pdf') {
    applyWorkspaceImportNoticeResolution(resolveImportNotice(id, 'clipboard', true, args.inbox, t), args.onOpenImportedTopic, setNotice);
    return;
  }
  setNotice({ id, message: t('desktop.workspaceActivity.import.webLink.largePdf.unfinished'), nodeId: null,
    staysAfterOpen: true, tone: 'error' });
}

/** A finished notice goes away by itself; one still loading stays. */
function useNoticeTimeout(notice: WorkspaceActivityNoticeState | null,
  setNotice: Dispatch<SetStateAction<WorkspaceActivityNoticeState | null>>) {
  useEffect(() => {
    if (!notice || notice.tone === 'loading') {
      return;
    }
    const timeout = window.setTimeout(
      () => setNotice((current) => (current?.id === notice.id ? null : current)),
      notice.offersClipper ? LINKED_NOTICE_TIMEOUT_MS : notice.staysAfterOpen ? EXPLAINING_NOTICE_TIMEOUT_MS : NOTICE_TIMEOUT_MS
    );
    return () => window.clearTimeout(timeout);
  }, [notice, setNotice]);
}

function useNoticeRepair(notice: WorkspaceActivityNoticeState | null, setNotice: SetWorkspaceActivityNotice) {
  return useCallback(() => {
    if (!notice?.repair) return;
    requestWebPageRepair(notice.repair);
    setNotice(null);
  }, [notice?.repair, setNotice]);
}

export function useWorkspaceActivityNotice(
  onStartClipboardImport: (detail?: ClipboardImportRequestDetail) => boolean | Promise<boolean>,
  onStartFileImport: (options?: { onImportStarted?: () => void }) => boolean | Promise<boolean>,
  onOpenImportedTopic: (nodeId: string) => void
) {
  const { locale, t } = useLocalization();
  const inboxTitle = resolveSystemEntryDisplayName(locale, 'inbox');
  const [notice, setNotice] = useState<WorkspaceActivityNoticeState | null>(null);
  useNoticeTimeout(notice, setNotice);
  const repairImportedPage = useNoticeRepair(notice, setNotice);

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
    async (detail?: ClipboardImportRequestDetail) => {
      const imported = await startImport('clipboard', () => onStartClipboardImport(detail));
      const webLink = imported ? getFormalImportWebLinkFallback() : null;
      if (webLink?.reason === 'too_large' && webLink.largePdf) {
        // The saved link is open; its notice gives way to the question.
        const id = Date.now();
        setNotice(null);
        await offerLargePdf({ detail, id, inbox: inboxTitle, largePdf: webLink.largePdf, onOpenImportedTopic,
          run: onStartClipboardImport, setNotice, t });
      }
      return imported;
    },
    [inboxTitle, onOpenImportedTopic, onStartClipboardImport, startImport, t]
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
    // A selected file that cannot be read fails before the import starts; only a cancelled choice stays quiet.
    if (didStartImport || imported || getFormalImportFailureMessage()) {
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

  return { notice, openImportedTopic, repairImportedPage, startClipboardImport, startFileImport };
}
