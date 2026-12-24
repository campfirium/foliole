import { parseSingleWebLink } from '../../lib/core/import/webLinkDetection.js';
import type { NativeTextImportArgs } from '../../lib/platform/nativeContract.js';
import { runWithDatabaseConnectionOwner } from '../database/connection.js';
import { runPreparedImport } from '../database/importPipeline.js';
import { withTextImportNodeMutationPatch } from '../import/importNodeMutationPatch.js';
import { notifyManagedInboxUpdated } from '../import/managedInboxEvents.js';
import { runWebLinkImport } from '../import/webLinkImport.js';

import { resolveClipboardTextSourceName } from './clipboardTextSourceName.js';
import {
  buildPreparedImportRecord,
  importTargetParentNodeProps,
  resolveImportHighlightPolicy
} from './importSourcePipeline.js';
import { toNativeTextImportResult } from './importTextFile.js';

export async function runTextCaptureToInbox(text: string, args?: NativeTextImportArgs) {
  const content = text.trim();
  if (!content) {
    return null;
  }
  // A typed link alone imports its page, as a copied one does; a page with no article keeps the link and says why.
  const webLink = parseSingleWebLink(content);
  const web = webLink ? await runWebLinkImport(webLink, args) : null;
  if (web?.kind === 'imported') {
    notifyManagedInboxUpdated(web.result.import_id, web.result.node_mutation_patch);
    return web.result;
  }
  const importedAt = new Date().toISOString();
  const sourceName = resolveClipboardTextSourceName(content);
  const result = await runWithDatabaseConnectionOwner(() => withTextImportNodeMutationPatch(toNativeTextImportResult(
    runPreparedImport(
      buildPreparedImportRecord(
        {
          filePath: `capture://text/${importedAt}`,
          kind: 'text',
          sourceName
        },
        {
          content,
          highlightPolicy: resolveImportHighlightPolicy(args),
          importedAt,
          sourceLocator: `capture://text/${importedAt}`,
          sourceTrackingMode: 'untracked',
          ...importTargetParentNodeProps(args),
          titleStrategy: 'heading'
        }
      )
    )
  )));
  notifyManagedInboxUpdated(result.import_id, result.node_mutation_patch);
  return web && webLink ? { ...result, web_link_fallback: { url: webLink, ...web.fallback } } : result;
}
