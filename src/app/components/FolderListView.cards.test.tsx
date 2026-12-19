import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import {
  FOLDER_LIST_VIEW_PAYLOAD_VERSION,
  parseFolderListViewPayload,
  withFolderListView,
  withFolderListViewLook
} from '../../../lib/platform/folderListViewContract';
import {
  BUILT_IN_FOLDER_LIST_VIEWS,
  DEFAULT_FOLDER_LIST_VIEW_ID,
  type FolderListViewLook
} from '../../../lib/platform/folderListViewLook';
import { NATIVE_COMMANDS } from '../../../lib/platform/nativeCommands';
import type { Node } from '../../features/nodes/model/nodeTypes';
import { renderWithLocalization } from '../../shared/localization/testLocalization';
import { hydrateFolderListViews, resetFolderListViewsForTests } from '../../shared/platform/desktop/folderListViewStore';
import { resetFolderListImagesForTests } from '../../shared/platform/external/folderListImageRepository';
import { getRuntimeInvoke } from '../../shared/platform/runtimeInvoke';

import { FolderListView } from './FolderListView';

vi.mock('../../shared/platform/runtimeInvoke', () => ({ getRuntimeInvoke: vi.fn() }));

const libraryScope = 'library';
const cover = 'https://example.com/cover.jpg';
const shelfLook: FolderListViewLook = {
  ...BUILT_IN_FOLDER_LIST_VIEWS.default,
  imageShown: true,
  layout: 'cards',
  lines: [[{ field: 'image' }], ...BUILT_IN_FOLDER_LIST_VIEWS.default.lines],
  name: 'Shelf'
};
let saved: unknown = null;
const invoke = vi.fn(async (command: string, args: Record<string, unknown> = {}) => {
  if (command === NATIVE_COMMANDS.loadFolderListViews) return saved;
  if (command === NATIVE_COMMANDS.saveFolderListView) {
    saved = withFolderListView(parseFolderListViewPayload(saved), String(args.listId), String(args.viewId));
    return saved;
  }
  if (command === NATIVE_COMMANDS.saveFolderListViewLook) {
    saved = withFolderListViewLook(parseFolderListViewPayload(saved), String(args.viewId), args.look as FolderListViewLook);
    return saved;
  }
  if (command === NATIVE_COMMANDS.loadFolderListImages) {
    return Object.fromEntries((args.nodeIds as string[]).map((id) => [id, id === 'b-0' ? cover : null]));
  }
  throw new Error(`unexpected command ${command}`);
});

function node(id: string, parentNodeId: string | null): Node {
  return {
    content: '', createdAt: '2026-04-01T00:00:00.000Z', id, kind: parentNodeId ? 'topic' : 'folder', parentNodeId,
    reveal: null, review: null, title: `Title ${id}`, updatedAt: '2026-04-01T00:00:00.000Z'
  };
}

const nodesById = Object.fromEntries([
  node('books', null), node('notes', null), node('n-0', 'notes'),
  ...Array.from({ length: 120 }, (_, index) => node(`b-${index}`, 'books'))
].map((entry) => [entry.id, entry]));
const onSelectNode = vi.fn();

function renderFolder(folderId: string, viewListId: string | undefined = folderId) {
  return renderWithLocalization(
    <FolderListView folderNodeId={folderId} nodeOrder={Object.keys(nodesById)} nodesById={nodesById}
      onSelectNode={onSelectNode} viewListId={viewListId} />
  );
}

function chooseView(current: string, next: string) {
  fireEvent.keyDown(screen.getByRole('button', { name: `View: ${current}` }), { key: 'ArrowDown' });
  fireEvent.click(screen.getByRole('menuitem', { name: new RegExp(`^${next}(,|$)`) }));
}

beforeEach(async () => {
  for (const size of ['clientHeight', 'clientWidth', 'offsetHeight', 'offsetWidth'] as const) {
    vi.spyOn(HTMLElement.prototype, size, 'get').mockReturnValue(size.endsWith('Height') ? 600 : 860);
  }
  saved = null;
  invoke.mockClear();
  onSelectNode.mockClear();
  vi.mocked(getRuntimeInvoke).mockReturnValue(invoke as never);
  await hydrateFolderListViews({ demo: false, libraryScope });
});

afterEach(() => {
  resetFolderListViewsForTests();
  resetFolderListImagesForTests();
  vi.restoreAllMocks();
});

it('switches one folder to a cards view, keeps the choice for it and leaves other folders on Default', async () => {
  saved = { version: FOLDER_LIST_VIEW_PAYLOAD_VERSION, viewByListId: {}, views: { shelf: shelfLook } };
  await act(() => hydrateFolderListViews({ demo: false, libraryScope }));
  const view = renderFolder('books');
  expect(screen.queryByTestId('folder-list-card-row')).toBeNull();
  chooseView('List sample', 'Shelf');
  expect(screen.getAllByTestId('folder-list-card-row').length).toBeGreaterThan(0);
  await waitFor(() => expect(saved).toMatchObject({ viewByListId: { books: 'shelf' } }));
  view.unmount();

  resetFolderListViewsForTests();
  await act(() => hydrateFolderListViews({ demo: false, libraryScope }));
  const reopened = renderFolder('books');
  expect(screen.getAllByTestId('folder-list-card-row').length).toBeGreaterThan(0);
  chooseView('Shelf', 'List sample');
  expect(screen.queryByTestId('folder-list-card-row')).toBeNull();
  await waitFor(() => expect(saved).toMatchObject({ viewByListId: {} }));
  reopened.unmount();

  renderFolder('notes');
  expect(screen.getByRole('button', { name: 'View: List sample' })).toBeInTheDocument();
});

it('asks for visible images only, keeps equal-height placeholders when reserveSpace is on, and opens clicked topics', async () => {
  saved = { version: FOLDER_LIST_VIEW_PAYLOAD_VERSION, viewByListId: { books: 'shelf' }, views: { shelf: shelfLook } };
  await act(() => hydrateFolderListViews({ demo: false, libraryScope }));
  renderFolder('books');

  const list = screen.getByRole('list', { name: 'Folder contents' });
  expect(within(screen.getAllByTestId('folder-list-card-row')[0]!).getAllByRole('button')).toHaveLength(4);
  expect(await within(list).findByTestId('folder-list-image-b-0')).toHaveAttribute(
    'src', `foliole-remote-image://render?source=${encodeURIComponent(cover)}&v=3`
  );
  expect(within(list).getByTestId('folder-list-image-placeholder-b-1')).toBeInTheDocument();
  const requested = invoke.mock.calls.filter(([command]) => command === NATIVE_COMMANDS.loadFolderListImages)
    .flatMap(([, args]) => args?.nodeIds as string[]);
  expect(requested.length).toBeLessThan(120);
  expect(new Set(requested).size).toBe(requested.length);

  fireEvent.click(within(list).getByRole('button', { name: 'Open Title b-0' }));
  expect(onSelectNode).toHaveBeenCalledWith('b-0');
});

it('omits image placeholders when reserveSpace is off and treats icon-sized images as missing', async () => {
  saved = { version: FOLDER_LIST_VIEW_PAYLOAD_VERSION, viewByListId: { books: 'shelf' }, views: { shelf: { ...shelfLook, imageReserveSpace: false } } };
  await act(() => hydrateFolderListViews({ demo: false, libraryScope }));
  renderFolder('books');
  const image = await screen.findByTestId('folder-list-image-b-0');
  expect(screen.queryByTestId('folder-list-image-placeholder-b-1')).toBeNull();
  Object.defineProperty(image, 'naturalWidth', { value: 48 });
  fireEvent.load(image);
  expect(screen.queryByTestId('folder-list-image-b-0')).toBeNull();
});

it('offers no view choice on lists that do not opt in', () => {
  renderWithLocalization(
    <FolderListView folderNodeId="books" nodeOrder={Object.keys(nodesById)} nodesById={nodesById} onSelectNode={onSelectNode} />
  );
  expect(screen.queryByRole('button', { name: /^View:/ })).toBeNull();
});

/** The card being edited counts as one of the row. */
const cardsInFirstRow = () => within(screen.getAllByTestId('folder-list-card-row')[0]!).getAllByRole('listitem').length;

function choosePerRow(next: number) {
  fireEvent.keyDown(screen.getByRole('button', { name: /^Per row/ }), { key: 'ArrowDown' });
  fireEvent.click(screen.getByRole('menuitem', { name: `${next} across` }));
}

it('previews cards per row while editing, drops it on cancel and saves it for every folder using the view', async () => {
  saved = { version: FOLDER_LIST_VIEW_PAYLOAD_VERSION, viewByListId: { books: 'shelf', notes: 'shelf', gone: 'shelf' }, views: { shelf: shelfLook } };
  await act(() => hydrateFolderListViews({ demo: false, libraryScope }));
  const view = renderFolder('books');
  chooseView('Shelf', 'Edit view');
  choosePerRow(3);
  expect(cardsInFirstRow()).toBe(3);
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(cardsInFirstRow()).toBe(4);
  expect(screen.queryByRole('group', { name: 'Edit view' })).toBeNull();

  chooseView('Shelf', 'Edit view');
  choosePerRow(2);
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  expect(cardsInFirstRow()).toBe(2);
  await waitFor(() => expect(saved).toMatchObject({ views: { shelf: { cardsPerRow: 2 } } }));
  view.unmount();
  renderFolder('books');
  expect(cardsInFirstRow()).toBe(2);
});

it('leaves editing without saving when another view is chosen', async () => {
  saved = {
    defaultViewId: DEFAULT_FOLDER_LIST_VIEW_ID, version: FOLDER_LIST_VIEW_PAYLOAD_VERSION,
    viewByListId: { books: 'shelf' }, views: { shelf: shelfLook }
  };
  await act(() => hydrateFolderListViews({ demo: false, libraryScope }));
  renderFolder('books');
  chooseView('Shelf', 'Edit view');
  choosePerRow(5);
  chooseView('Shelf', 'List sample');
  chooseView('List sample', 'Shelf');
  expect(screen.queryByRole('group', { name: 'Edit view' })).toBeNull();
  expect(cardsInFirstRow()).toBe(4);
});
