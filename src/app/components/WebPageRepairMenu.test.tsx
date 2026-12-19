import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

import { clearWebPageRepairRequest, useWebPageRepairRequest } from '../../features/webPageRepair/webPageRepairRequest';
import { renderWithLocalization } from '../../shared/localization/testLocalization';
import { AppDropdownMenu, AppDropdownMenuContent, AppDropdownMenuTrigger } from '../../shared/ui';

import { FeedPostMoreMenu, TopicWebPageRepairMenuItem } from './WebPageRepairMenu';
import { WorkspaceActivityNotice } from './WorkspaceActivityNotice';

const { loadRuntimeNodeSourceDetails } = vi.hoisted(() => ({ loadRuntimeNodeSourceDetails: vi.fn() }));
vi.mock('../../shared/platform/nodeSourceRuntimeRepository', () => ({ loadRuntimeNodeSourceDetails }));
const { loadWorkspaceNodeDocumentFromRuntime } = vi.hoisted(() => ({ loadWorkspaceNodeDocumentFromRuntime: vi.fn() }));
vi.mock('../../shared/platform/workspaceRuntimeDocumentRepository', () => ({ loadWorkspaceNodeDocumentFromRuntime }));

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

const SAVED_LINK = 'https://example.com/a_long/address/that/is/cut/in/the/recorded/name?id=1';

it.each([
  ['pasted here', { importSource: { sourceKind: 'text', sourceLocator: 'clipboard://text/x', sourceName: 'https://example.com/a long/address/that/is/cut...' }, sourceNodeId: 'topic-1' }],
  ['saved on a phone', null]
])('still asks for the page when only its link was saved: %s', async (_case, details) => {
  loadRuntimeNodeSourceDetails.mockResolvedValue(details);
  loadWorkspaceNodeDocumentFromRuntime.mockResolvedValue({ content: `${SAVED_LINK}\n` });
  renderWithLocalization(<TopicMenu />);
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Fix page capture…' }));
  expect(useWebPageRepairRequest.getState().pending).toEqual({ kind: 'article', url: SAVED_LINK });
});

it('offers nothing for a note that says more than a link', async () => {
  loadRuntimeNodeSourceDetails.mockResolvedValue(null);
  loadWorkspaceNodeDocumentFromRuntime.mockResolvedValue({ content: `${SAVED_LINK} read this later` });
  renderWithLocalization(<TopicMenu />);
  await waitFor(() => expect(loadWorkspaceNodeDocumentFromRuntime).toHaveBeenCalledWith('topic-1'));
  await act(async () => {});
  expect(screen.queryByRole('menuitem')).not.toBeInTheDocument();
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
