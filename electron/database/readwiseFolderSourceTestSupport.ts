import type { ReadwiseSourceKind } from '../../lib/core/import/importManagerSettings.js';

import { upsertDesktopSource } from './desktopSources.js';

/** A source of the retired Obsidian folder import, as an earlier version left it in the library. */
export function seedReadwiseFolderSource(input: {
  highlightPath: string; id: string; keepState?: 'draft' | 'enabled'; kind: ReadwiseSourceKind; primaryPath: string;
}) {
  return upsertDesktopSource({
    configRef: input.id, rootPath: input.primaryPath, sourceType: 'readwise', updatedAt: '2026-05-01T00:00:00.000Z',
    typeSettings: {
      actionMode: 'keep', archivePath: '', highlightMode: 'split', highlightPath: input.highlightPath,
      keepPreview: null, keepState: input.keepState ?? 'enabled', kind: input.kind
    }
  });
}
