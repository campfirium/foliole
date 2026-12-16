import { describe, expect, it } from 'vitest';

import type { NativeUsedAttachment } from '../../../../lib/platform/nativeAttachmentListContract';

import {
  DEFAULT_ATTACHMENT_SORT, formatAttachmentSize, keepVisibleSelection, nextAttachmentSort, tabBytes, visibleAttachments
} from './attachmentManagerView';

const file = (storage_key: string, kind: 'pdf' | 'image', name: string, size_bytes: number, ...paths: string[][]): NativeUsedAttachment => ({
  storage_key, kind, name, size_bytes, already_compressed: false, topics: paths.map((path, index) => ({ node_id: `${storage_key}-${index}`, path }))
});
const FILES = [
  file('a', 'pdf', 'Book.pdf', 30_000_000, ['Books', 'Psychology']),
  file('b', 'image', 'IMG_2041.jpg', 8_000_000, ['Life', 'Travel']),
  file('c', 'pdf', 'Manual.pdf', 7_000_000, ['Kitchen', 'Bread maker'], ['Appliances'])
];

describe('attachment manager view', () => {
  it('filters by tab and searches names and every topic path', () => {
    expect(visibleAttachments(FILES, 'pdf', '', DEFAULT_ATTACHMENT_SORT).map((entry) => entry.name)).toEqual(['Book.pdf', 'Manual.pdf']);
    expect(visibleAttachments(FILES, 'all', 'appliances', DEFAULT_ATTACHMENT_SORT).map((entry) => entry.name)).toEqual(['Manual.pdf']);
    expect(visibleAttachments(FILES, 'all', 'img_', DEFAULT_ATTACHMENT_SORT).map((entry) => entry.name)).toEqual(['IMG_2041.jpg']);
    expect(tabBytes(FILES, 'image')).toBe(8_000_000);
  });

  it('sorts largest first, A to Z for a new text column, and flips on the same column', () => {
    expect(visibleAttachments(FILES, 'all', '', DEFAULT_ATTACHMENT_SORT).map((entry) => entry.storage_key)).toEqual(['a', 'b', 'c']);
    const byPath = nextAttachmentSort(DEFAULT_ATTACHMENT_SORT, 'path');
    expect(byPath).toEqual({ key: 'path', ascending: true });
    expect(visibleAttachments(FILES, 'all', '', byPath).map((entry) => entry.storage_key)).toEqual(['a', 'c', 'b']);
    expect(nextAttachmentSort(byPath, 'path')).toEqual({ key: 'path', ascending: false });
    expect(nextAttachmentSort(byPath, 'size')).toEqual({ key: 'size', ascending: false });
  });

  it('drops selected files that a filter hides', () => {
    const selected = new Set(['a', 'b']);
    const kept = keepVisibleSelection(selected, visibleAttachments(FILES, 'pdf', '', DEFAULT_ATTACHMENT_SORT));
    expect([...kept]).toEqual(['a']);
    expect(keepVisibleSelection(kept, FILES)).toBe(kept);
  });

  it('shows whole KB and MB and one decimal for GB', () => {
    expect(formatAttachmentSize(0.62 * 1024 * 1024)).toBe('635 KB');
    expect(formatAttachmentSize(6.6 * 1024 * 1024)).toBe('7 MB');
    expect(formatAttachmentSize(37.9 * 1024 * 1024)).toBe('38 MB');
    expect(formatAttachmentSize(1.44 * 1024 ** 3)).toBe('1.4 GB');
    expect(formatAttachmentSize(10)).toBe('1 KB');
  });
});
