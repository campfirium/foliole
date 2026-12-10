import type { buildNodeSearchIndex } from './workspaceNodeSearch';

type MoveFolder = ReturnType<typeof buildNodeSearchIndex>[number];

function folderMatch(folder: MoveFolder, query: string) {
  if (folder.searchTitle === query) return 4;
  if (folder.searchTitle.startsWith(query)) return 3;
  if (folder.searchTitle.includes(query)) return 2;
  return folder.searchPath && `${folder.searchPath} / ${folder.searchTitle}`.includes(query) ? 1 : 0;
}

export function findMoveFolders(folders: MoveFolder[], recentIds: string[], query: string) {
  const normalized = query.toLowerCase().trim();
  const recentOrder = new Map(recentIds.map((id, index) => [id, index]));
  const ranked = folders.map((folder) => ({
    folder,
    match: normalized ? folderMatch(folder, normalized) : 1,
    recent: recentOrder.get(folder.id) ?? recentIds.length
  })).filter(({ match }) => match > 0);
  ranked.sort((left, right) => right.match - left.match || left.recent - right.recent ||
    left.folder.title.localeCompare(right.folder.title) || left.folder.path.localeCompare(right.folder.path));

  return ranked.map(({ folder, recent }) => ({
    id: folder.id,
    title: folder.path ? `${folder.path} / ${folder.title}` : folder.title,
    group: normalized ? null : recent < recentIds.length ? 'recent' as const : 'folders' as const
  }));
}
