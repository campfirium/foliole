import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

import { clearWebPageRepairRequest, useWebPageRepairRequest } from '../../features/webPageRepair/webPageRepairRequest';
import { renderWithLocalization } from '../../shared/localization/testLocalization';
import { AppDropdownMenu, AppDropdownMenuContent, AppDropdownMenuTrigger } from '../../shared/ui';

import { FeedPostMoreMenu, TopicWebPageRepairMenuItem } from './WebPageRepairMenu';
import { WorkspaceActivityNotice } from './WorkspaceActivityNotice';

const { loadRuntimeNodeSourceDetails } = vi.hoisted(() => ({ loadRuntimeNodeSourceDetails: vi.fn() }));
vi.mock('../../shared/platform/nodeSourceRuntimeRepository', () => ({ loadRuntimeNodeSourceDetails }));

beforeEach(() => {
  vi.clearAllMocks();
  clearWebPageRepairRequest();
});

function TopicMenu() {
  return (
    <AppDropdownMenu defaultOpen>
      <AppDropdownMenuTrigger>menu</AppDropdownMenuTrigger>
      <AppDropdownMenuContent><TopicWebPageRepairMenuItem nodeId="topic-1" /></AppDropdownMenuContent>
    </AppDropdownMenu>
  );
}

it('asks for the page of the Topic being read', async () => {
  loadRuntimeNodeSourceDetails.mockResolvedValue({ importSource: { sourceKind: 'html', sourceLocator: 'https://example.com/a' }, sourceNodeId: 'topic-1' });
  renderWithLocalization(<TopicMenu />);
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Fix page capture…' }));
  expect(useWebPageRepairRequest.getState().pending).toEqual({ kind: 'article', url: 'https://example.com/a' });
});

it('offers nothing for a Topic from another source', async () => {
  loadRuntimeNodeSourceDetails.mockResolvedValue({ importSource: { sourceKind: 'text', sourceLocator: 'clipboard://text/x' }, sourceNodeId: 'topic-1' });
  renderWithLocalization(<TopicMenu />);
  await waitFor(() => expect(loadRuntimeNodeSourceDetails).toHaveBeenCalled());
  expect(screen.queryByRole('menuitem')).not.toBeInTheDocument();
});

it('asks for the page of a Feed post, and has no menu for a post without one', async () => {
  const { unmount } = renderWithLocalization(<FeedPostMoreMenu className="" url="https://example.com/post" />);
  await act(async () => { fireEvent.keyDown(screen.getByRole('button'), { key: 'ArrowDown' }); });
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Fix page capture…' }));
  expect(useWebPageRepairRequest.getState().pending).toEqual({ kind: 'article', url: 'https://example.com/post' });
  unmount();
  renderWithLocalization(<FeedPostMoreMenu className="" url={null} />);
  expect(screen.queryByRole('button')).not.toBeInTheDocument();
});

it('offers the fix in the import notice, apart from opening the saved link', () => {
  const onOpen = vi.fn();
  const onRepair = vi.fn();
  renderWithLocalization(<WorkspaceActivityNotice message="Only the link was saved" onOpen={onOpen} onRepair={onRepair} tone="error" />);
  fireEvent.click(screen.getByRole('button', { name: 'Fix page capture…' }));
  expect(onRepair).toHaveBeenCalledTimes(1);
  expect(onOpen).not.toHaveBeenCalled();
});
