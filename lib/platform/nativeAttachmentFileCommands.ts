/** Copying, exporting and shrinking one attachment file (PDF shrinking: T1008; attachment list: T1008-1). */
export const NATIVE_ATTACHMENT_FILE_COMMANDS = {
  copyAttachmentImageToClipboard: 'copy_attachment_image_to_clipboard',
  exportAttachmentImage: 'export_attachment_image',
  exportNodePdf: 'export_node_pdf',
  loadNodePdfCompressionSource: 'load_node_pdf_compression_source',
  applyNodePdfCompression: 'apply_node_pdf_compression',
  replaceNodePdf: 'replace_node_pdf',
  revealPdfOriginalCopy: 'reveal_pdf_original_copy',
  listUsedAttachments: 'list_used_attachments',
  applyAttachmentPdfCompression: 'apply_attachment_pdf_compression',
  applyAttachmentImageCompression: 'apply_attachment_image_compression',
  openAttachmentFile: 'open_attachment_file'
} as const;
