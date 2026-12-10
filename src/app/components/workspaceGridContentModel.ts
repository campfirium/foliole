import type { WorkspaceRightPanelId } from './WorkspaceTopToolbar';

export function resolveOutlineActivePosition(args: {
  editorSelection?: { from: number } | null;
  readingSelection?: { from: number } | null;
}) {
  return args.readingSelection?.from ?? args.editorSelection?.from ?? 0;
}

export function resolveShowDocumentOutline(args: {
  activeRightPanelId: WorkspaceRightPanelId;
  isFeedOpen?: boolean;
  isImmersiveMode: boolean;
  isRightSidebarCollapsed: boolean;
}) {
  if (args.isFeedOpen) {
    return false;
  }
  return args.isImmersiveMode || args.activeRightPanelId !== 'outline' || args.isRightSidebarCollapsed;
}
