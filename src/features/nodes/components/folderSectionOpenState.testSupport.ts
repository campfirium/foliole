import { setFolderSectionOpen } from './folderSectionOpenState';

/** Every section but Home starts closed; tests about what is inside them open them first. */
export function openAllFolderSections() {
  for (const id of ['home', 'dive', 'virtual', 'external', 'feeds'] as const) setFolderSectionOpen(id, true);
}
