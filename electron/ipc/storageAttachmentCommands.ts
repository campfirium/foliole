import { Buffer } from 'node:buffer';

import { parseAttachmentMaintenanceRequest } from '../../lib/platform/attachmentMaintenanceContract.js';
import { parseCanonicalAttachmentStorageKey } from '../../lib/platform/attachmentResource.js';
import { NATIVE_COMMANDS } from '../../lib/platform/nativeCommands.js';
import { applyAttachmentImageCompression } from '../attachments/attachmentBatchImageCompress.js';
import { applyAttachmentPdfCompression } from '../attachments/attachmentBatchPdfCompress.js';
import { copyAttachmentImageToClipboard, exportAttachmentImage } from '../attachments/attachmentImageActions.js';
import { runDesktopAttachmentMaintenance } from '../attachments/attachmentMaintenanceService.js';
import { openAttachmentFile } from '../attachments/attachmentOpenFile.js';
import {
  applyNodePdfCompression,
  loadNodePdfCompressionSource,
  revealPdfOriginalCopy
} from '../attachments/attachmentPdfCompress.js';
import { exportNodePdf } from '../attachments/attachmentPdfExport.js';
import { replaceNodePdf } from '../attachments/attachmentPdfReplace.js';
import { listUsedAttachments } from '../attachments/attachmentUsageList.js';
import { importClipboardImageAttachment } from '../attachments/importClipboardImageAttachment.js';
import { importLocalImageAttachment } from '../attachments/importLocalImageAttachment.js';
import { importRemoteImageAttachment } from '../attachments/importRemoteImageAttachment.js';
import { recoverArticleImageAttachment } from '../attachments/recoverArticleImageAttachment.js';
import {
  forgetRemoteImageLearnedSource,
  learnRemoteImageSourceOrigin,
  normalizeRemoteImageSourceOrigin
} from '../attachments/remoteImageLearnedSources.js';
import { fetchRemoteImageMetadata } from '../attachments/remoteImagePipeline.js';
import { resolveRemoteImageSourceContext } from '../attachments/remoteImageSourceContext.js';
import { resolveAttachmentResource } from '../attachments/resourceResolver.js';

import { asBoolean, asString } from './commandParsers.js';

function handleRemoteImageSourceCommand(command: string, args: Record<string, unknown>) {
  if (command === NATIVE_COMMANDS.loadRemoteImageMetadata) {
    const sourceUrl = asString(args.source_url, 'source_url');
    const sourceOrigin = args.source_origin === null
      ? null
      : normalizeRemoteImageSourceOrigin(asString(args.source_origin, 'source_origin'));
    return fetchRemoteImageMetadata(sourceUrl, {
        bypassFailureCache: args.bypass_failure_cache === undefined
          ? false
          : asBoolean(args.bypass_failure_cache, 'bypass_failure_cache'),
        sourceOrigin
      })
      .then((intrinsicSize) => ({ intrinsic_size: intrinsicSize }));
  }
  if (command === NATIVE_COMMANDS.loadRemoteImageSourceContext) {
    const context = resolveRemoteImageSourceContext(
      typeof args.node_id === 'string' ? args.node_id : null,
      asString(args.source_url, 'source_url')
    );
    return {
      image_host: context.imageHost,
      learned_source_origin: context.learnedSourceOrigin,
      source: context.source,
      source_origin: context.sourceOrigin
    };
  }
  if (command === NATIVE_COMMANDS.saveRemoteImageSourceOrigin) {
    const result = learnRemoteImageSourceOrigin(
      asString(args.source_url, 'source_url'),
      asString(args.source_website, 'source_website')
    );
    return {
      image_host: result.imageHost,
      source_origin: result.sourceOrigin,
      status: result.status
    };
  }
  if (command === NATIVE_COMMANDS.forgetRemoteImageLearnedSource) {
    const result = forgetRemoteImageLearnedSource(asString(args.source_url, 'source_url'));
    return {
      image_host: result.imageHost,
      status: result.status
    };
  }
  return undefined;
}

/** Raw file bytes from the renderer; each apply checks they are the kind it expects. */
function asPdfBytes(value: unknown) {
  if (!(value instanceof Uint8Array)) throw new Error('bytes must be a Uint8Array');
  return Buffer.from(value.buffer, value.byteOffset, value.byteLength);
}

function handlePdfCompressionCommand(
  command: string,
  args: Record<string, unknown>,
  window: Parameters<typeof exportAttachmentImage>[1]
) {
  if (command === NATIVE_COMMANDS.loadNodePdfCompressionSource) {
    return loadNodePdfCompressionSource(asString(args.node_id, 'node_id'));
  }

  if (command === NATIVE_COMMANDS.applyNodePdfCompression) {
    return applyNodePdfCompression({
      bytes: asPdfBytes(args.bytes),
      expectedStorageKey: asString(args.expected_storage_key, 'expected_storage_key'),
      nodeId: asString(args.node_id, 'node_id'),
      originalFolder: args.original_folder === 'zh' ? 'zh' : 'en'
    });
  }

  if (command === NATIVE_COMMANDS.listUsedAttachments) {
    return listUsedAttachments();
  }

  if (command === NATIVE_COMMANDS.openAttachmentFile) {
    return openAttachmentFile(asString(args.storage_key, 'storage_key'), args.in_trash === true);
  }

  if (command === NATIVE_COMMANDS.applyAttachmentImageCompression) {
    return applyAttachmentImageCompression({
      bytes: asPdfBytes(args.bytes),
      originalFolder: args.original_folder === 'zh' ? 'zh' : 'en',
      storageKey: asString(args.storage_key, 'storage_key')
    });
  }

  if (command === NATIVE_COMMANDS.applyAttachmentPdfCompression) {
    return applyAttachmentPdfCompression({
      bytes: asPdfBytes(args.bytes),
      originalFolder: args.original_folder === 'zh' ? 'zh' : 'en',
      storageKey: asString(args.storage_key, 'storage_key')
    });
  }

  if (command === NATIVE_COMMANDS.revealPdfOriginalCopy) {
    return revealPdfOriginalCopy(asString(args.path, 'path'));
  }

  if (command === NATIVE_COMMANDS.replaceNodePdf) {
    return replaceNodePdf(asString(args.node_id, 'node_id'), args.original_folder === 'zh' ? 'zh' : 'en', window);
  }

  return undefined;
}

export function handleStorageAttachmentCommand(
  command: string,
  args: Record<string, unknown>,
  window: Parameters<typeof exportAttachmentImage>[1] = null
) {
  if (command === NATIVE_COMMANDS.maintainAttachments) {
    return runDesktopAttachmentMaintenance(parseAttachmentMaintenanceRequest(args));
  }
  if (command === NATIVE_COMMANDS.importClipboardImageAttachment) {
    return importClipboardImageAttachment({
      bytesBase64: asString(args.bytesBase64, 'bytesBase64'),
      mimeType: asString(args.mimeType, 'mimeType'),
      nodeId: asString(args.nodeId, 'nodeId'),
      ...(typeof args.originalName === 'string' ? { originalName: args.originalName } : {})
    });
  }

  if (command === NATIVE_COMMANDS.importLocalImageAttachment) {
    return importLocalImageAttachment(
      asString(args.nodeId, 'nodeId'),
      asString(args.sourcePath, 'sourcePath')
    );
  }

  if (command === NATIVE_COMMANDS.importRemoteImageAttachment) {
    if (typeof args.recoverStorageKey === 'string') {
      return recoverArticleImageAttachment({
        nodeId: asString(args.nodeId, 'nodeId'), sourceUrl: '',
        recoverStorageKey: args.recoverStorageKey,
        ...(typeof args.expectedContent === 'string' ? { expectedContent: args.expectedContent } : {})
      });
    }
    return importRemoteImageAttachment({
      ...(args.refresh === true ? { refresh: true } : {}),
      nodeId: asString(args.nodeId, 'nodeId'),
      ...(typeof args.sourceOrigin === 'string' ? { sourceOrigin: args.sourceOrigin } : {}),
      sourceUrl: asString(args.sourceUrl, 'sourceUrl')
    });
  }

  const remoteImageSourceResult = handleRemoteImageSourceCommand(command, args);
  if (remoteImageSourceResult !== undefined) {
    return remoteImageSourceResult;
  }

  if (command === NATIVE_COMMANDS.resolveAttachmentResource) {
    const storageKey = asString(args.storage_key, 'storage_key');
    if (!parseCanonicalAttachmentStorageKey(storageKey)) {
      throw new Error('invalid argument: attachment resource description');
    }
    return resolveAttachmentResource(storageKey);
  }

  if (command === NATIVE_COMMANDS.copyAttachmentImageToClipboard) {
    return copyAttachmentImageToClipboard(asString(args.storage_key, 'storage_key'), args.png_base64 as string | undefined);
  }

  if (command === NATIVE_COMMANDS.exportAttachmentImage) {
    return exportAttachmentImage(asString(args.storage_key, 'storage_key'), window,
      typeof args.node_id === 'string' ? args.node_id : undefined);
  }

  if (command === NATIVE_COMMANDS.exportNodePdf) {
    return exportNodePdf(asString(args.node_id, 'node_id'), window);
  }

  return handlePdfCompressionCommand(command, args, window);
}
