import path from 'node:path';

import { decideClipboardPasteSource } from '../../lib/clipboard/clipboardPasteSource.js';
import { writeNodeBody } from '../../lib/core/database/nodeBodyMutation.js';
import { toTextFileImportPayload } from '../../lib/core/import/textFilePayload.js';
import { readSingleWebLink } from '../../lib/core/import/webLinkDetection.js';
import { buildAssetMarkdownUrl } from '../../lib/platform/assetMarkdownUrl.js';
import type { NativeTextImportArgs, NativeTextImportResult } from '../../lib/platform/nativeContract.js';
import {
  importImageAttachmentBytes,
  normalizeImageFileName,
  prepareCanonicalImageAttachment
} from '../attachments/importImageAttachmentBytes.js';
import { electronClipboardAccess } from '../clipboardAccess.js';
import { openDatabaseConnection, runWithDatabaseConnectionOwner } from '../database/connection.js';
import { runPreparedImport } from '../database/importPipeline.js';
import { buildImportNodeMutationPatch, withTextImportNodeMutationPatch } from '../import/importNodeMutationPatch.js';
import {
  createLocalImageInboxMarkdown,
  createUnsupportedLocalImageMessage,
  resolveLocalImageInboxImportMode,
  validateLocalImageInboxFile
} from '../import/localImageInboxSource.js';
import { notifyManagedInboxUpdated } from '../import/managedInboxEvents.js';
import { runWebLinkImport, runWebLinkLargePdfImport } from '../import/webLinkImport.js';

import { collectClipboardFilePaths } from './clipboardFilePaths.js';
import { resolveClipboardTextSourceName } from './clipboardTextSourceName.js';
import { buildPreparedImportRecord, importTargetParentNodeProps, resolveImportHighlightPolicy, resolveImportKind, resolveImportNodeTitleStrategy } from './importSourcePipeline.js';
import { runImportForFilePath, toNativeTextImportResult } from './importTextFile.js';

function canImportTextFilePath(filePath: string) {
  try {
    resolveImportKind(filePath);
    return true;
  } catch {
    return false;
  }
}

async function runLocalImageFileImport(filePath: string, args?: NativeTextImportArgs) {
  const importedAt = new Date().toISOString();
  const importMode = resolveLocalImageInboxImportMode(filePath);
  if (importMode === 'unsupported_local_image') {
    throw new Error(createUnsupportedLocalImageMessage());
  }
  if (importMode !== 'local_image') {
    return null;
  }
  const imageValidationFailure = await validateLocalImageInboxFile(filePath);
  if (imageValidationFailure) {
    throw new Error(imageValidationFailure);
  }
  const source = {
    filePath,
    kind: 'markdown' as const,
    sourceName: path.basename(filePath)
  };
  return toNativeTextImportResult(
    await runWithDatabaseConnectionOwner(() => runPreparedImport(
      buildPreparedImportRecord(source, {
        content: createLocalImageInboxMarkdown(filePath),
        highlightPolicy: resolveImportHighlightPolicy(args),
        importedAt,
        sourceTrackingMode: 'untracked',
        ...importTargetParentNodeProps(args),
        titleStrategy: resolveImportNodeTitleStrategy(args)
      })
    ))
  );
}

async function runClipboardFileImport(filePaths: string[], args?: NativeTextImportArgs) {
  let lastResult: NativeTextImportResult | null = null;
  const results: NativeTextImportResult[] = [];
  for (const filePath of filePaths) {
    if (canImportTextFilePath(filePath)) {
      lastResult = await runImportForFilePath(filePath, args);
    } else {
      lastResult = await runLocalImageFileImport(filePath, args);
    }
    if (lastResult) {
      results.push(lastResult);
    }
  }
  if (!lastResult) {
    throw new Error(
      'Clipboard file format is not supported. Supported formats: PDF, EPUB, Markdown, HTML, text, png, jpg, jpeg, webp, gif, avif, bmp, and svg.'
    );
  }
  const nodeMutationPatch = await runWithDatabaseConnectionOwner(() => buildImportNodeMutationPatch(results));
  const patchedResult = nodeMutationPatch ? { ...lastResult, node_mutation_patch: nodeMutationPatch } : lastResult;
  notifyManagedInboxUpdated(patchedResult.import_id, patchedResult.node_mutation_patch);
  return patchedResult;
}

async function updateImportedNodeContent(nodeId: string, content: string, nodeTitle: string, importedAt: string) {
  await runWithDatabaseConnectionOwner(() => {
    const connection = openDatabaseConnection();
    connection.driver.transaction(() => {
      writeNodeBody({ driver: connection.driver, content: content, nodeId: nodeId,
        title: nodeTitle, updatedAt: importedAt });
    });
  });
}

async function runClipboardImageImport(args?: NativeTextImportArgs) {
  const image = await electronClipboardAccess.readImage();
  if (image.isEmpty()) {
    return null;
  }

  const bytes = image.toPNG();
  const preparedImage = prepareCanonicalImageAttachment(bytes);
  if (!preparedImage) throw new Error('The clipboard image bytes are not supported.');
  const { hash, mimeType, storageKey } = preparedImage;
  const originalName = normalizeImageFileName('pasted-image.png', mimeType);
  const importedAt = new Date().toISOString();
  const content = `![Pasted image](${buildAssetMarkdownUrl(storageKey)})`;
  const result = toNativeTextImportResult(
    await runWithDatabaseConnectionOwner(() => runPreparedImport(
      buildPreparedImportRecord(
        {
          filePath: `clipboard://image/${hash}`,
          kind: 'markdown',
          sourceName: originalName
        },
        {
          content,
          highlightPolicy: resolveImportHighlightPolicy(args),
          importedAt,
          sourceIdentity: hash,
          sourceLocator: `clipboard://image/${hash}`,
          sourceTrackingMode: 'untracked',
          ...importTargetParentNodeProps(args),
          titleStrategy: resolveImportNodeTitleStrategy(args)
        }
      )
    ))
  );
  if (result.node_id) {
    const attachmentResult = await importImageAttachmentBytes({
      bytes,
      errorSource: '[clipboard-image]',
      mimeType,
      nodeId: result.node_id,
      originalName
    });
    if (attachmentResult.status !== 'imported') {
      await updateImportedNodeContent(result.node_id, `[${attachmentResult.message}]`, 'Pasted image', importedAt);
    }
  }
  const patchedResult = await runWithDatabaseConnectionOwner(() => withTextImportNodeMutationPatch(result));
  notifyManagedInboxUpdated(patchedResult.import_id, patchedResult.node_mutation_patch);
  return patchedResult;
}

function createClipboardTextPreparedRecord(input: {
  args?: NativeTextImportArgs;
  content: string;
  importedAt: string;
  kind: 'html' | 'text';
}) {
  const payload = toTextFileImportPayload(input.content, input.kind, undefined, true);
  const sourceName = resolveClipboardTextSourceName(payload.content);
  const record = buildPreparedImportRecord(
    {
      filePath: `clipboard://${input.kind}/${input.importedAt}`,
      kind: input.kind,
      sourceName
    },
    {
      ...payload,
      highlightPolicy: resolveImportHighlightPolicy(input.args),
      importedAt: input.importedAt,
      sourceTrackingMode: 'untracked',
      ...importTargetParentNodeProps(input.args),
      titleStrategy: input.args?.title_strategy ? resolveImportNodeTitleStrategy(input.args) : 'heading'
    }
  );
  return { ...record, hideTitleHeading: false };
}

async function readClipboardTextContent() {
  const html = (await electronClipboardAccess.readHTML()).trim();
  const text = (await electronClipboardAccess.readText()).trim();
  const source = decideClipboardPasteSource({ html, plainText: text });
  if (!source) {
    return null;
  }
  return {
    content: source.content,
    kind: source.kind === 'rich-html' ? 'html' as const : 'text' as const,
    webLink: readSingleWebLink({ html, plainText: text })
  };
}

async function runClipboardTextImport(args?: NativeTextImportArgs) {
  const clipboard = await readClipboardTextContent();
  if (!clipboard) {
    return null;
  }
  const { webLink, ...textContent } = clipboard;
  // A copied link alone imports its page; a page with no article keeps the link as a note and says why.
  const web = webLink ? await runWebLinkImport(webLink, args) : null;
  if (web?.kind === 'imported') {
    notifyManagedInboxUpdated(web.result.import_id, web.result.node_mutation_patch);
    return web.result;
  }
  if (web) {
    textContent.content = webLink!;
    textContent.kind = 'text';
  }
  const importedAt = new Date().toISOString();
  const patchedResult = await runWithDatabaseConnectionOwner(() => withTextImportNodeMutationPatch(
    toNativeTextImportResult(
      runPreparedImport(
        createClipboardTextPreparedRecord({
          ...(args === undefined ? {} : { args }),
          importedAt,
          ...textContent
        })
      )
    )
  ));
  notifyManagedInboxUpdated(patchedResult.import_id, patchedResult.node_mutation_patch);
  return web?.kind === 'fallback' ? { ...patchedResult, web_link_fallback: { url: webLink!, ...web.fallback } } : patchedResult;
}

/** The PDF of a link saved past the prompt size, which the user chose to download; the saved link stays. */
async function runWebLinkPdfImport(url: string, args: NativeTextImportArgs) {
  const web = await runWebLinkLargePdfImport(url, args);
  if (web.kind !== 'imported') throw new Error(`web_link_pdf_unfinished:${web.fallback.reason}`);
  notifyManagedInboxUpdated(web.result.import_id, web.result.node_mutation_patch);
  return web.result;
}

export async function runClipboardImport(args?: NativeTextImportArgs) {
  // Only an arXiv link is downloaded; anything else answers that the PDF did not come in.
  if (typeof args?.web_link_pdf_url === 'string') return runWebLinkPdfImport(args.web_link_pdf_url, args);
  const filePaths = await collectClipboardFilePaths();
  if (filePaths.length > 0) {
    return runClipboardFileImport(filePaths, args);
  }
  const imageResult = await runClipboardImageImport(args);
  if (imageResult) {
    return imageResult;
  }
  return runClipboardTextImport(args);
}
