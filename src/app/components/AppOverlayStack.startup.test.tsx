import { render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

import { AppOverlayStack } from './AppOverlayStack';

vi.mock('./SyncGroupJoinRequestsDialog', () => ({ SyncGroupJoinRequestsDialog: () => <div>join-requests</div> }));
vi.mock('./WatchedFolderConflictDialog', () => ({ WatchedFolderConflictDialog: () => <div>folder-conflict</div> }));
vi.mock('./ReadwiseImportDeviceDialog', () => ({ ReadwiseImportDeviceDialog: () => <div>readwise-device</div> }));
vi.mock('./EpubImportReleaseModeDialog', () => ({ EpubImportReleaseModeDialog: () => null }));
vi.mock('./FormalImportAccessDialog', () => ({ FormalImportAccessDialog: () => null }));
vi.mock('./FormalImportSkippedImagesDialog', () => ({ FormalImportSkippedImagesDialog: () => null }));
vi.mock('./FormalImportUnsupportedDialog', () => ({ FormalImportUnsupportedDialog: () => null }));
vi.mock('./SearchResultPreviewPanel', () => ({ SearchResultPreviewPanel: () => null }));

const closed = { isOpen: false };
const controller = {
  paletteState: closed, searchState: closed, goToNodeState: closed, moveToNodeState: closed,
  reviewSourceTopicDeleteDialog: closed
} as unknown as Parameters<typeof AppOverlayStack>[0]['controller'];

function stack(isStartupComplete: boolean) {
  return <AppOverlayStack controller={controller} isFeedbackOpen={false} isHelpSearchOpen={false}
    isStartupComplete={isStartupComplete} onCloseFeedback={() => undefined} onCloseHelpSearch={() => undefined}
    onCloseSearchPreview={() => undefined} searchPreviewResult={null} />;
}

it('leaves the sync group dialogs, and their library reads, until startup has finished', () => {
  const view = render(stack(false));
  for (const name of ['join-requests', 'folder-conflict', 'readwise-device']) {
    expect(screen.queryByText(name)).toBeNull();
  }

  view.rerender(stack(true));

  for (const name of ['join-requests', 'folder-conflict', 'readwise-device']) {
    expect(screen.getByText(name)).toBeTruthy();
  }
});
