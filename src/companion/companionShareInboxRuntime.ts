import type { WorkspaceSnapshot } from '../../lib/core/database/workspaceSnapshot';
import { parseSingleWebLink } from '../../lib/core/import/webLinkDetection';
import { assertTextBodyWithinBudget, TextBodyTooLargeError } from '../../lib/core/nodes/textBodyBudget';
import { combineNativeCompanionShareParts, readSingleSharedWebLink } from '../../lib/platform/companionShareInboxContract';
import { importCompanionWebLink, type CompanionWebLinkNotice } from '../shared/platform/companion/runtime/companionWebLinkImport';
import {
  acknowledgeCompanionShare,
  FolioleCompanionShareInbox,
  loadPendingCompanionShares
} from '../shared/platform/companion/shareInbox';
import { isAvailableNativeCompanionRuntime } from '../shared/platform/companionWorkspaceRuntimeRepository';

import { persistCompanionCapturedText } from './companionCaptureTextActions';
import { importCompanionPaperPdf, pendingLargeCompanionPaperPdf, type CompanionLargePaperPdf } from './companionWebLinkPaper';

interface ShareInboxWorkspace {
  bootstrapState: { device_id: string };
  state: { workspace_snapshot: WorkspaceSnapshot | null };
  refreshAfterMutation(snapshot?: WorkspaceSnapshot): Promise<unknown>;
}

function stableShareNodeId(deliveryId: string) {
  return `node-share-${deliveryId.toLowerCase()}`;
}

function stableShareVersionId(deliveryId: string) {
  return `ver_share_${deliveryId.toLowerCase()}`;
}

export async function consumeCompanionShareInbox(workspace: ShareInboxWorkspace,
  importWebLink: typeof importCompanionWebLink = importCompanionWebLink, importPaper: typeof importCompanionPaperPdf = importCompanionPaperPdf) {
  // Android product decision (2026-10-04): save valid shares without secondary confirmation.
  // The public entry cannot prove a Sharesheet selection; unsolicited content from another
  // installed app is an accepted quick-capture tradeoff. Do not add confirmation solely
  // for this exposure. Keep payload validation, collision checks and resource limits;
  // reassess the decision if evidence establishes broader impact.
  let blankAcknowledgementFailure: { error: unknown } | undefined;
  let snapshot = workspace.state.workspace_snapshot;
  let oversizedShare: TextBodyTooLargeError | undefined;
  let webLinkNotice: CompanionWebLinkNotice | undefined;
  const largePdfs: CompanionLargePaperPdf[] = [];
  for (const item of await loadPendingCompanionShares()) {
    const text = combineNativeCompanionShareParts(item.parts);
    if (!text) {
      // Older hosts could queue text that trims to empty. Retry failed acknowledgements
      // without holding up valid deliveries.
      try {
        await acknowledgeCompanionShare(item.delivery_id);
      } catch (error) {
        blankAcknowledgementFailure ??= { error };
      }
      continue;
    }
    try {
      assertTextBodyWithinBudget(text);
    } catch (error) {
      if (!(error instanceof TextBodyTooLargeError)) throw error;
      // Leave the original native delivery intact and report the limit after draining valid shares.
      oversizedShare ??= error;
      continue;
    }
    // A share that is one web address becomes the page itself; the delivery stays queued until that is saved.
    const link = isAvailableNativeCompanionRuntime() ? readSingleSharedWebLink(item.parts, parseSingleWebLink) : null;
    const web = link ? await importWebLink(link) : null;
    if (web?.kind === 'imported') {
      if (web.notice) webLinkNotice = web.notice;
      await workspace.refreshAfterMutation();
      await acknowledgeCompanionShare(item.delivery_id);
      continue;
    }
    if (web?.kind === 'paper') {
      const paper = await importPaper(web, workspace);
      // A failed save leaves the delivery queued for the next attempt; a PDF that cannot be fetched keeps the link.
      if ('error' in paper) throw new Error(`Shared paper not imported: ${paper.error}`);
      if ('nodeId' in paper) {
        webLinkNotice = 'paper_pdf';
        await acknowledgeCompanionShare(item.delivery_id);
        continue;
      }
      // A PDF past the prompt size is offered once its link is saved and the delivery acknowledged.
      if ('fallback' in paper && paper.fallback === 'too_large') largePdfs.push(pendingLargeCompanionPaperPdf(web, paper.bytes, workspace));
      else if ('fallback' in paper) webLinkNotice = paper.fallback;
    } else if (web) webLinkNotice = web.reason;
    const result = await persistCompanionCapturedText({
      deviceId: workspace.bootstrapState.device_id,
      nodeId: stableShareNodeId(item.delivery_id),
      now: item.received_at,
      preserveBoundaryWhitespace: true,
      snapshot,
      text,
      versionId: stableShareVersionId(item.delivery_id)
    });
    snapshot = result.snapshot;
    // A native delivery published its topic, so the refresh merges it instead of rereading the library.
    await workspace.refreshAfterMutation(result.published ? undefined : snapshot);
    await acknowledgeCompanionShare(item.delivery_id);
  }
  if (oversizedShare) throw oversizedShare;
  if (blankAcknowledgementFailure) throw blankAcknowledgementFailure.error;
  return { largePdfs, webLinkNotice };
}

export function listenForCompanionShares(listener: () => void) {
  return FolioleCompanionShareInbox.addListener('shareInboxChanged', listener);
}
