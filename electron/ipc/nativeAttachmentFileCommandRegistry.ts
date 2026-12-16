import { NATIVE_COMMANDS } from '../../lib/platform/nativeCommands.js';

export const NATIVE_ATTACHMENT_FILE_COMMAND_REGISTRY = [
  { command: NATIVE_COMMANDS.copyAttachmentImageToClipboard, route: 'storage', capability: 'clipboardWrite' },
  { command: NATIVE_COMMANDS.exportAttachmentImage, route: 'storage', capability: 'filesystemWrite' },
  { command: NATIVE_COMMANDS.exportNodePdf, route: 'storage', capability: 'filesystemWrite' },
  { command: NATIVE_COMMANDS.loadNodePdfCompressionSource, route: 'storage', capability: 'read' },
  { command: NATIVE_COMMANDS.applyNodePdfCompression, route: 'storage', capability: 'dataMutation' },
  { command: NATIVE_COMMANDS.revertNodePdfCompression, route: 'storage', capability: 'dataMutation' },
  { command: NATIVE_COMMANDS.restoreNodePdfOriginal, route: 'storage', capability: 'dataMutation' },
  { command: NATIVE_COMMANDS.revealPdfCompressionOriginal, route: 'storage', capability: 'filesystemWrite' },
] as const;
