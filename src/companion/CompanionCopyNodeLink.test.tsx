// @vitest-environment jsdom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';

import type { WorkspaceSnapshot } from '../../lib/core/database/workspaceSnapshot';
import { DIVE_NODE_FILTER } from '../../lib/core/nodes/dive';
import { createManualVirtualNodeFilter } from '../../lib/core/nodes/virtualNodeFilter';
import { renderWithLocalization } from '../shared/localization/testLocalization';

import { CompanionBrowseTopActions } from './CompanionBrowseTopActions';
import { ReadingActionsSheet } from './CompanionReadingSheets';
import { CompanionTopicListMenu } from './CompanionTopicListMenu';
import { CompanionWorkspaceActionsProvider } from './CompanionWorkspaceActions';

const clipboard = vi.hoisted(() => ({ writeClipboardText: vi.fn() }));
vi.mock('../shared/platform/companion/runtime/textClipboard', () => clipboard);
vi.mock('../shared/platform/companionWorkspaceRuntimeRepository', async importOriginal => ({
  ...await importOriginal<object>(), isAvailableNativeCompanionRuntime: () => true
}));

const record = (id: string, change: object = {}) => ({ id, kind: 'topic', title: id, content: 'Body', parentNodeId: null, anchorLink: null,
  createdAt: '2026-09-20', updatedAt: '2026-09-20', hideTitleHeading: false, isTitleManual: false, reading: null, reveal: null, review: null, ...change });
const records = [
  record('topic'), record('excerpt', { parentNodeId: 'topic', anchorLink: { startOffset: 0, endOffset: 4, selectedText: 'Body' } }),
  record('card', { kind: 'item', reveal: 'Answer' }), record('shelf', { kind: 'folder' }),
  record('index', { kind: 'folder', parentNodeId: 'special-virtual-root', virtualFilter: createManualVirtualNodeFilter() }),
  record('dive', { kind: 'folder', virtualFilter: DIVE_NODE_FILTER }),
  record('trashed', { deletedAt: '2026-09-20', kind: 'folder' }), record('below-trashed', { parentNodeId: 'trashed' }),
  record('special-inbox', { kind: 'folder' })
];
const snapshot = { activeNodeId: 'topic', nodeOrder: records.map(node => node.id), trashedNodeIds: ['trashed'],
  nodesById: Object.fromEntries(records.map(node => [node.id, node])), untitledSequenceByParent: {} } as unknown as WorkspaceSnapshot;

beforeEach(() => clipboard.writeClipboardText.mockReset().mockResolvedValue(undefined));

function show(children: ReactNode) {
  return renderWithLocalization(<CompanionWorkspaceActionsProvider snapshot={snapshot} flush={async () => {}} restoreFlow={() => {}}
    flowActive={false} applyFlow={async () => {}} refresh={async () => snapshot}>{children}</CompanionWorkspaceActionsProvider>);
}
const listMenu = (id: string) => <CompanionTopicListMenu nodeId={id} title={id}
  rowMenu={{ open: true, onOpenChange: () => {} }} />;
const pageMenu = (kind: 'folder' | 'dive' | 'index', nodeId: string) => <CompanionBrowseTopActions page={{ kind, nodeId }}
  onChangeSortDirection={() => {}} onChangeSortKey={() => {}} onOpenCapture={() => {}} sortDirection="asc" sortKey="name" />;
const copyRow = () => screen.queryByRole('button', { name: 'Copy Foliole Link' });

it.each(['topic', 'excerpt', 'card', 'shelf'])('copies the link of a %s from its list menu', async id => {
  show(listMenu(id));
  fireEvent.click(copyRow()!);
  expect(clipboard.writeClipboardText).toHaveBeenCalledExactlyOnceWith(`foliole://node/${id}`);
  await waitFor(() => expect(screen.getByText('Foliole link copied.')).toBeInTheDocument());
});

it.each([['folder', 'shelf'], ['dive', 'dive'], ['index', 'index']] as const)('copies the link of an open %s page and closes its menu', async (kind, id) => {
  show(pageMenu(kind, id));
  fireEvent.click(screen.getByRole('button', { name: 'More' }));
  fireEvent.click(copyRow()!);
  expect(clipboard.writeClipboardText).toHaveBeenCalledExactlyOnceWith(`foliole://node/${id}`);
  await waitFor(() => expect(copyRow()).toBeNull());
});

it('copies from the reading menu and says so when the clipboard refuses', async () => {
  clipboard.writeClipboardText.mockRejectedValueOnce(new Error('Denied'));
  const onOpenChange = vi.fn();
  show(<ReadingActionsSheet nodeId="excerpt" open onOpenChange={onOpenChange} onFindInDocument={() => {}} onOpenReadingSheet={() => {}} />);
  expect(copyRow()!.querySelector('svg')).not.toBeNull();
  fireEvent.click(copyRow()!);
  await waitFor(() => expect(screen.getByText('Could not copy the Foliole link.')).toBeInTheDocument());
  expect(screen.queryByText('Foliole link copied.')).toBeNull();
  expect(onOpenChange).toHaveBeenCalledWith(false);
});

it.each(['trashed', 'below-trashed', 'special-inbox'])('offers no link for %s', id => {
  show(listMenu(id));
  expect(copyRow()).toBeNull();
});
