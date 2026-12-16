/** Copying, exporting and shrinking one attachment file (PDF shrinking: T1008). */
export const NATIVE_ATTACHMENT_FILE_COMMANDS = {
  copyAttachmentImageToClipboard: 'copy_attachment_image_to_clipboard',
  exportAttachmentImage: 'export_attachment_image',
  exportNodePdf: 'export_node_pdf',
  loadNodePdfCompressionSource: 'load_node_pdf_compression_source',
  applyNodePdfCompression: 'apply_node_pdf_compression',
  revertNodePdfCompression: 'revert_node_pdf_compression',
  restoreNodePdfOriginal: 'restore_node_pdf_original',
  revealPdfCompressionOriginal: 'reveal_pdf_compression_original'
} as const;
