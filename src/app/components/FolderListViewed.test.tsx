import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import {
  parseFolderListSortMemoryPayload,
  withFolderListSortChoice,
  type FolderListSortMemoryEdit
} from '../../../lib/platform/folderListSortMemoryContract';
import {
  FOLDER_LIST_VIEW_PAYLOAD_VERSION,
  parseFolderListViewPayload,
  withFolderListView,
  withFolderListViewLook,
  withManagedFolderListView,
  type FolderListViewAction
} from '../../../lib/platform/folderListViewContract';
import { BUILT_IN_FOLDER_LIST_VIEWS, type FolderListViewLook } from '../../../lib/platform/folderListViewLook';
import { NATIVE_COMMANDS } from '../../../lib/platform/nativeCommands';
import type { Node } from '../../features/nodes/model/nodeTypes';
import { renderWithLocalization } from '../../shared/localization/testLocalization';
import { hydrateFolderListSortMemory, resetFolderListSortMemoryForTests } from '../../shared/platform/desktop/folderListSortMemoryStore';
import { hydrateFolderListViews, resetFolderListViewsForTests } from '../../shared/platform/desktop/folderListViewStore';
import { resetFolderListImagesForTests } from '../../shared/platform/external/folderListImageRepository';
import { getRuntimeInvoke } from '../../shared/platform/runtimeInvoke';
import { registerAppConfirmationHandler, registerAppTextInputHandler } from '../../shared/ui/appConfirmation';

import { FolderListView } from './FolderListView';
import { FOLDER_LIST_VIEWS_CALLOUT_STORAGE_KEY } from './FolderListViewCallout';

vi.mock('../../shared/platform/runtimeInvoke', () => ({ getRuntimeInvoke: vi.fn() }));

const libraryScope = 'library';
let saved: unknown = null;
let sorts = parseFolderListSortMemoryPayload(null);
const stored = () => parseFolderListViewPayload(saved);
const invoke = vi.fn(async (command: string, args: Record<string, unknown> = {}) => {
  const viewId = String(args.viewId);
  if (command === NATIVE_COMMANDS.loadFolderListSortMemory) return sorts;
  if (command === NATIVE_COMMANDS.saveFolderListSortMemory) {
    const { choice, fallback, listId } = args as unknown as FolderListSortMemoryEdit;
    sorts = withFolderListSortChoice(sorts, listId, choice, fallback);
    return sorts;
  }
  if (command === NATIVE_COMMANDS.loadFolderListImages || command === NATIVE_COMMANDS.loadFolderListSchedule) return {};
  if (command === NATIVE_COMMANDS.saveFolderListView) saved = withFolderListView(stored(), String(args.listId), viewId);
  else if (command === NATIVE_COMMANDS.saveFolderListViewLook) saved = withFolderListViewLook(stored(), viewId, args.look as FolderListViewLook);
  else if (command === NATIVE_COMMANDS.manageFolderListView) saved = withManagedFolderListView(stored(), args.action as FolderListViewAction, viewId);
  else if (command !== NATIVE_COMMANDS.loadFolderListViews) return null;
  return saved;
});

function node(id: string, title: string, parentNodeId: string | null, day = 1): Node {
  return {
    content: '', createdAt: '2026-04-01T00:00:00.000Z', id, kind: parentNodeId ? 'topic' : 'folder', parentNodeId,
    priority: id === 'b' ? 2 : null, reveal: null, review: null, title, updatedAt: `2026-04-0${day}T00:00:00.000Z`
  };
}
const nodesById = Object.fromEntries([
  node('f', 'Folder', null), node('g', 'Other', null),
  node('a', 'Apple', 'f', 3), node('b', 'Banana', 'f', 2), node('c', 'Cherry', 'f', 1), node('d', 'Date', 'f', 4)
].map((entry) => [entry.id, entry]));
const onSelectNode = vi.fn();
let stopConfirming: (() => void)[] = [];

async function renderFolder(payload: Record<string, unknown> | null = null) {
  saved = payload && { version: FOLDER_LIST_VIEW_PAYLOAD_VERSION, viewByListId: {}, ...payload };
  await act(() => Promise.all([
    hydrateFolderListSortMemory({ demo: false, libraryScope }), hydrateFolderListViews({ demo: false, libraryScope })
  ]));
  return renderWithLocalization(
    <FolderListView folderNodeId="f" nodeOrder={Object.keys(nodesById)} nodesById={nodesById}
      onSelectNode={onSelectNode} viewListId="f" />
  );
}
const titles = () => screen.getAllByRole('button', { name: /^Open / }).map((button) => button.getAttribute('aria-label')!.slice(5));
const openMenu = (name: string | RegExp) => fireEvent.keyDown(screen.getByRole('button', { name }), { key: 'ArrowDown' });
const choose = (name: string | RegExp) => fireEvent.click(screen.getByRole('menuitem', { name }));

beforeEach(() => {
  window.localStorage.setItem(FOLDER_LIST_VIEWS_CALLOUT_STORAGE_KEY, '1');
  for (const size of ['clientHeight', 'clientWidth', 'offsetHeight', 'offsetWidth'] as const) {
    vi.spyOn(HTMLElement.prototype, size, 'get').mockReturnValue(size.endsWith('Height') ? 600 : 1200);
  }
  invoke.mockClear();
  onSelectNode.mockClear();
  vi.mocked(getRuntimeInvoke).mockReturnValue(invoke as never);
  stopConfirming = [registerAppConfirmationHandler(async () => true), registerAppTextInputHandler(async () => 'Reading')];
});
afterEach(() => {
  stopConfirming.forEach((stop) => stop());
  resetFolderListSortMemoryForTests();
  resetFolderListViewsForTests();
  sorts = parseFolderListSortMemoryPayload(null);
  resetFolderListImagesForTests();
  vi.restoreAllMocks();
});

const tableLook: FolderListViewLook = { ...BUILT_IN_FOLDER_LIST_VIEWS.default, layout: 'table', name: 'Table' };

it('sorts directly from a table heading, filters via the column funnel, and keeps the table when empty', async () => {
  await renderFolder({ defaultViewId: 'tbl', views: { tbl: tableLook } });
  expect(titles()).toEqual(['Date', 'Apple', 'Banana', 'Cherry']);
  fireEvent.click(screen.getByRole('button', { name: 'Sort by Title' }));
  expect(titles()).toEqual(['Apple', 'Banana', 'Cherry', 'Date']);
  fireEvent.click(screen.getByRole('button', { name: 'Sort by Title' }));
  expect(titles()).toEqual(['Date', 'Cherry', 'Banana', 'Apple']);
  openMenu('Filter Title');
  fireEvent.change(screen.getByRole('textbox', { name: 'Contains…' }), { target: { value: 'an' } });
  expect(screen.getByTestId('folder-list-count')).toHaveTextContent('1 / 4');
  fireEvent.change(screen.getByRole('textbox', { name: 'Contains…' }), { target: { value: 'zzz' } });
  expect(screen.getByRole('table', { hidden: true })).toBeInTheDocument();
  expect(screen.queryByRole('button', { hidden: true, name: /^Open / })).toBeNull();
});

it('resizes a table column by dragging and resets it on double-click', async () => {
  await renderFolder({ defaultViewId: 'tbl', views: { tbl: tableLook } });
  const resizer = screen.getByRole('separator', { name: 'Resize Title column' });
  fireEvent.mouseDown(resizer, { clientX: 100 });
  fireEvent.mouseMove(window, { clientX: 160 });
  fireEvent.mouseUp(window);
  await waitFor(() => expect(stored().views.tbl?.columnWidths?.title).toBe(210));
  fireEvent.doubleClick(resizer);
  await waitFor(() => expect(stored().views.tbl?.columnWidths?.title).toBeUndefined());
});

it('keeps a filter visible after changing the view and removes it from there', async () => {
  await renderFolder({ defaultViewId: 'default', viewByListId: { f: 'tbl' }, views: { tbl: tableLook } });
  openMenu('Filter Title');
  fireEvent.change(screen.getByRole('textbox', { name: 'Contains…' }), { target: { value: 'an' } });
  fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
  openMenu('View: Table');
  choose(/^List sample/);
  expect(titles()).toEqual(['Banana']);
  fireEvent.click(screen.getByRole('button', { name: 'Remove filter: Title' }));
  expect(titles()).toHaveLength(4);
});

it('goes back to the sort of the view', async () => {
  await renderFolder();
  openMenu(/^Sort/);
  expect(screen.queryByRole('menuitem', { name: 'Follow view' })).toBeNull();
  choose('Priority');
  expect(titles()[0]).toBe('Banana');
  openMenu(/^Sort/);
  choose('Follow view');
  expect(titles()).toEqual(['Date', 'Apple', 'Banana', 'Cherry']);
});

it('makes a view from the current one, uses it here, and returns to the default one when it is deleted', async () => {
  await renderFolder();
  openMenu('View: List sample');
  choose(/^New view/);
  await screen.findByRole('group', { name: 'Edit view' });
  openMenu(/^Layout /);
  choose('Table');
  fireEvent.click(screen.getByRole('button', { name: 'Remove Author' }));
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(Object.values(stored().views)).toMatchObject([{ layout: 'table', name: 'Reading' }]));
  expect(screen.queryByRole('columnheader', { name: /Author/ })).toBeNull();

  openMenu('View: Reading');
  fireEvent.click(screen.getByRole('button', { name: 'Manage Reading' }));
  expect(screen.getByRole('menu')).toHaveTextContent('1');
  choose('Delete view');
  await screen.findByRole('button', { name: 'View: List sample' });
  expect(stored().views).toEqual({});
});

it('saves an edited default view as a new view and configures any atomic field via sliders', async () => {
  await renderFolder();
  openMenu('View: List sample');
  choose(/^Edit view/);
  openMenu('Configure Opening text');
  fireEvent.click(screen.getByRole('button', { name: '2 lines' }));
  fireEvent.keyDown(document.body, { key: 'Escape' });
  fireEvent.click(screen.getByRole('button', { name: 'Save as…' }));
  await waitFor(() => expect(Object.values(stored().views)).toMatchObject([{ name: 'Reading' }]));
  expect(screen.getByRole('button', { name: 'View: Reading' })).toHaveTextContent('Reading');
});

it('selects via row clicks, Shift/Cmd+A, and right-click context menu without checkboxes, while title clicks open', async () => {
  await renderFolder();
  expect(screen.queryByRole('checkbox')).toBeNull();

  const list = screen.getByRole('list');
  const dateRow = list.querySelector('[data-folder-list-item-id="d"] > div')!;
  const bananaRow = list.querySelector('[data-folder-list-item-id="b"] > div')!;
  fireEvent.click(dateRow);
  const bar = screen.getByRole('toolbar', { name: 'Select several' });
  expect(bar).toHaveTextContent('1 selected');
  fireEvent.click(bananaRow, { shiftKey: true });
  expect(bar).toHaveTextContent('3 selected');
  expect(onSelectNode).not.toHaveBeenCalled();

  fireEvent.contextMenu(bananaRow, { clientX: 200, clientY: 200 });
  const ctx = screen.getByTestId('folder-list-context-menu');
  expect(within(ctx).getByRole('menuitem', { name: 'Add to Virtual…' })).toBeInTheDocument();
  expect(within(ctx).getByRole('menuitem', { name: 'Select all' })).toBeInTheDocument();
  expect(within(ctx).getByRole('menuitem', { name: 'Delete' })).toBeInTheDocument();
  expect(within(ctx).queryByRole('menuitem', { name: 'Copy Foliole Link' })).toBeNull();
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(screen.queryByTestId('folder-list-context-menu')).toBeNull();
  expect(screen.getByRole('toolbar', { name: 'Select several' })).toHaveTextContent('3 selected');

  // Opening a submenu inside the portalized header Actions menu must not bubble and clear selection.
  openMenu('Actions');
  fireEvent.click(screen.getByRole('menuitem', { name: 'Set priority…' }));
  expect(screen.getByRole('menuitem', { name: 'P1' })).toBeInTheDocument();
  fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
  expect(screen.getByRole('toolbar', { name: 'Select several' })).toHaveTextContent('3 selected');

  fireEvent.keyDown(window, { key: 'Escape' });
  expect(screen.queryByRole('toolbar', { name: 'Select several' })).toBeNull();

  fireEvent.keyDown(window, { key: 'a', metaKey: true });
  expect(screen.getByRole('toolbar', { name: 'Select several' })).toHaveTextContent('4 selected');
  fireEvent.click(within(screen.getByRole('toolbar', { name: 'Select several' })).getByRole('button', { name: 'Cancel' }));
  expect(screen.queryByRole('toolbar', { name: 'Select several' })).toBeNull();

  fireEvent.click(within(list).getByRole('button', { name: 'Open Apple' }));
  expect(onSelectNode).toHaveBeenCalledWith('a');
});

it('offers Copy Link on a single row in the list menu', async () => {
  await renderFolder();
  const row = screen.getByRole('list').querySelector('[data-folder-list-item-id="b"] > div')!;
  fireEvent.contextMenu(row, { clientX: 200, clientY: 200 });
  const menu = screen.getByTestId('folder-list-context-menu');
  expect(within(menu).getByRole('menuitem', { name: 'Copy Foliole Link' })).toBeInTheDocument();
});

it('shows the default view as an icon, filters from any layout, and hides duplicate table sort text', async () => {
  await renderFolder();
  expect(screen.getByRole('button', { name: 'View: List sample' })).toHaveTextContent('');
  expect(screen.getByRole('button', { name: 'Sort list by Date modified' })).toHaveTextContent('Date modified');

  openMenu('Filter');
  choose(/^Priority/);
  choose(/^P2/);
  expect(titles()).toEqual(['Banana']);
  expect(screen.getByRole('button', { name: 'Filter (1)' })).toHaveTextContent('1');
  fireEvent.click(screen.getByRole('button', { name: 'Remove filter: Priority' }));
  expect(titles()).toHaveLength(4);
});

it('keeps the one-time custom views tip through Escape and the view menu until it is closed', async () => {
  window.localStorage.removeItem(FOLDER_LIST_VIEWS_CALLOUT_STORAGE_KEY);
  const view = await renderFolder();
  const tip = screen.getByTestId('folder-list-view-callout');
  expect(tip).toHaveTextContent('Custom views (Preview)');
  fireEvent.keyDown(document.body, { key: 'Escape' });
  openMenu(/^View: /);
  fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
  fireEvent.click(within(screen.getByTestId('folder-list-view-callout')).getByRole('button', { name: 'Close' }));
  expect(screen.queryByTestId('folder-list-view-callout')).toBeNull();
  view.unmount();

  await renderFolder();
  expect(screen.queryByTestId('folder-list-view-callout')).toBeNull();
});

it('opens the view menu from the custom views tip without entering edit mode', async () => {
  window.localStorage.removeItem(FOLDER_LIST_VIEWS_CALLOUT_STORAGE_KEY);
  await renderFolder();
  fireEvent.click(screen.getByRole('button', { name: 'Explore views' }));
  expect(screen.getByRole('menuitem', { name: 'Edit view' })).toBeInTheDocument();
  expect(screen.queryByTestId('folder-list-view-callout')).toBeNull();
  expect(screen.queryByRole('group', { name: 'Edit view' })).toBeNull();
});
