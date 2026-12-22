import { isCompanionFolderBackupDirectoryFailure } from './companionFolderBackupDirectoryFailure';

// Native hosts persist the reported message verbatim, so the failed step travels inside it and
// survives reopening. Anything unmarked came from the library database step.
const attachmentStage = 'attachments: ';

export function markCompanionFolderAttachmentFailure(message: string) {
  return message.startsWith(attachmentStage) ? message : `${attachmentStage}${message}`;
}

export type CompanionFolderBackupFailureReason =
  | 'folderUnavailable' | 'noSpace' | 'interrupted' | 'cancelled' | 'fileConflict' | 'sourceAttachment' | 'unknown';

const reasons: [Exclude<CompanionFolderBackupFailureReason, 'folderUnavailable' | 'unknown'>, RegExp][] = [
  ['interrupted', /backup interrupted/i],
  ['cancelled', /backup cancelled/i],
  ['noSpace', /no space left|ENOSPC|database or disk is full/i],
  ['fileConflict', /attachment (?:has )?changed outside Foliole|duplicate attachment filenames/i],
  ['sourceAttachment', /source attachment (?:is missing|is damaged|changed or is damaged)/i]
];

/** The only codes the screen shows; the raw native message never leaves this classification. */
export const COMPANION_FOLDER_BACKUP_FAILURE_CODES: Record<CompanionFolderBackupFailureReason, string> = {
  folderUnavailable: 'folder_backup_folder_unavailable',
  noSpace: 'folder_backup_no_space',
  interrupted: 'folder_backup_interrupted',
  cancelled: 'folder_backup_cancelled',
  fileConflict: 'folder_backup_file_conflict',
  sourceAttachment: 'folder_backup_source_attachment',
  unknown: 'folder_backup_failed'
};

export function describeCompanionFolderBackupFailure(message: string) {
  const reason: CompanionFolderBackupFailureReason = isCompanionFolderBackupDirectoryFailure(message)
    ? 'folderUnavailable' : reasons.find(([, pattern]) => pattern.test(message))?.[0] ?? 'unknown';
  // An interruption is reported by the native round, which does not say which step it stopped.
  const stage = message.startsWith(attachmentStage) ? 'attachments' as const
    : reason === 'interrupted' ? null : 'library' as const;
  return { stage, reason, code: COMPANION_FOLDER_BACKUP_FAILURE_CODES[reason] };
}
