import { NATIVE_COMMANDS } from '../../lib/platform/nativeCommands.js';

export const NATIVE_ATTACHMENT_FILE_COMMAND_REGISTRY = [
  { command: NATIVE_COMMANDS.copyAttachmentImageToClipboard, route: 'storage', capability: 'clipboardWrite' },
  { command: NATIVE_COMMANDS.exportAttachmentImage, route: 'storage', capability: 'filesystemWrite' },
  { command: NATIVE_COMMANDS.exportNodePdf, route: 'storage', capability: 'filesystemWrite' },
  { command: NATIVE_COMMANDS.loadNodePdfCompressionSource, route: 'storage', capability: 'read' },
  { command: NATIVE_COMMANDS.applyNodePdfCompression, route: 'storage', capability: 'dataMutation' },
  { command: NATIVE_COMMANDS.revealPdfOriginalCopy, route: 'storage', capability: 'filesystemWrite' },
  { command: NATIVE_COMMANDS.replaceNodePdf, route: 'storage', capability: 'dataMutation' },
  { command: NATIVE_COMMANDS.listUsedAttachments, route: 'storage', capability: 'read' },
  { command: NATIVE_COMMANDS.applyAttachmentPdfCompression, route: 'storage', capability: 'dataMutation' },
  { command: NATIVE_COMMANDS.applyAttachmentImageCompression, route: 'storage', capability: 'dataMutation' },
  { command: NATIVE_COMMANDS.openAttachmentFile, route: 'storage', capability: 'read' },
] as const;
