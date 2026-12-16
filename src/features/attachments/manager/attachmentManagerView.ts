import type { NativeUsedAttachment } from '../../../../lib/platform/nativeAttachmentListContract';

/** The in-use tabs list files topics show; unreferenced lists files no topic uses. */
export type AttachmentManagerTab = 'all' | 'pdf' | 'image' | 'unreferenced' | 'trash';
export type AttachmentSortKey = 'name' | 'path' | 'size';
export interface AttachmentSort { key: AttachmentSortKey; ascending: boolean }

export const DEFAULT_ATTACHMENT_SORT: AttachmentSort = { key: 'size', ascending: false };

export function attachmentPath(file: NativeUsedAttachment) {
  return file.topics[0]?.path.join(' / ') ?? '';
}

export function inAttachmentTab(file: NativeUsedAttachment, tab: AttachmentManagerTab) {
  return tab === 'all' || file.kind === tab;

}

export function tabBytes(files: readonly NativeUsedAttachment[], tab: AttachmentManagerTab) {
  return files.reduce((sum, file) => sum + (inAttachmentTab(file, tab) ? file.size_bytes : 0), 0);
}

/** Search covers the file name and every topic path, so a shared file is found under any of its topics. */
export function visibleAttachments(files: readonly NativeUsedAttachment[], tab: AttachmentManagerTab, query: string,
  sort: AttachmentSort) {
  const needle = query.trim().toLocaleLowerCase();
  const direction = sort.ascending ? 1 : -1;
  return files
    .filter((file) => inAttachmentTab(file, tab) && (!needle || [file.name, ...file.topics.map((topic) => topic.path.join(' / '))]
      .some((text) => text.toLocaleLowerCase().includes(needle))))
    .sort((a, b) => direction * (sort.key === 'size'
      ? a.size_bytes - b.size_bytes
      : (sort.key === 'name' ? a.name : attachmentPath(a)).localeCompare(sort.key === 'name' ? b.name : attachmentPath(b)))
      || a.storage_key.localeCompare(b.storage_key));
}

/** A new column starts with large files or A to Z; the same column again flips it. */
export function nextAttachmentSort(current: AttachmentSort, key: AttachmentSortKey): AttachmentSort {
  if (current.key === key) return { key, ascending: !current.ascending };
  return { key, ascending: key !== 'size' };
}

/** Only files the user can see stay selected, so a batch never acts on rows hidden by a filter. */
export function keepVisibleSelection(selected: ReadonlySet<string>, visible: readonly NativeUsedAttachment[]) {
  const keys = new Set(visible.map((file) => file.storage_key));
  const kept = new Set([...selected].filter((key) => keys.has(key)));
  return kept.size === selected.size ? selected : kept;
}

/** Whole KB and MB; GB keeps one decimal because a whole GB hides too much. */
export function formatAttachmentSize(bytes: number) {
  const kb = bytes / 1024;
  const mb = kb / 1024;
  if (mb >= 1024) return `${(mb / 1024).toFixed(1)} GB`;
  if (mb >= 1) return `${Math.round(mb)} MB`;
  return `${Math.max(1, Math.round(kb))} KB`;
}
