import { act, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { FOLDER_TOPIC_ITEM_COMMANDS } from '../../../../lib/core/nodes/folderTopicItemCommands';
import { APP_SETTINGS_STORAGE_KEYS } from '../../../shared/config/appSettings';
import { renderWithLocalization } from '../../../shared/localization/testLocalization';

import { NodeListContextMenu } from './NodeListContextMenu';

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(() => {
  vi.useRealTimers();
});

function noopProps() {
  return {
    createCommands: FOLDER_TOPIC_ITEM_COMMANDS.slice(1),
    isTrashMenu: false,
    left: 24,
    onClose: vi.fn(),
    onAddToVirtualFolder: vi.fn(),
    onCreateCommand: vi.fn(),
    onDeleteNode: vi.fn(),
    onDeleteNodePermanently: vi.fn(),
    onDismissEntireTopic: vi.fn(),
    onDismissNode: vi.fn(),
    onMoveToNode: vi.fn(),
    onOpenReviewScheduling: vi.fn(),
    onPasteIntoNode: vi.fn(),
    onRenameNode: vi.fn(),
    onReturnNode: vi.fn(),
    onRestoreNode: vi.fn(),
    onShelveTopic: vi.fn(),
    onToggleSequentialReading: vi.fn(),
    onUnshelveTopic: vi.fn(),
    showDeleteAction: true,
    showAddToVirtualFolderAction: true,
    showDismissAction: true,
    showDismissEntireTopicAction: true,
    showMoveToNodeAction: true,
    showPasteIntoNodeAction: true,
    showRenameAction: true,
    showReturnAction: true,
    showShelveTopicAction: true,
    showReviewSchedulingAction: true,
    top: 32
  };
}

it('groups node context actions into create, edit, review, and destructive order', () => {
  renderWithLocalization(<NodeListContextMenu {...noopProps()} />);

  const labels = within(screen.getByRole('menu')).getAllByRole('menuitem').map((item) => item.textContent);

  expect(labels).toEqual([
    'Create Topic',
    'Create Item',
    'Rename',
    'Paste as Topic',
    'Move to…',
    'Add to Virtual…',
    'Relearn',
    'Review options…',
    'Dismiss',
    'Shelve entire topic',
    'Dismiss topic',
    'Delete'
  ]);
});

it('opens virtual folder membership selection from a Topic action', () => {
  const props = noopProps();
  renderWithLocalization(<NodeListContextMenu {...props} />);

  fireEvent.click(screen.getByRole('menuitem', { name: 'Add to Virtual…' }));

  expect(props.onAddToVirtualFolder).toHaveBeenCalledOnce();
});

it('renders compact icon menu items and keeps delete visually destructive', () => {
  renderWithLocalization(<NodeListContextMenu {...noopProps()} />);

  const menu = screen.getByRole('menu');
  expect(within(menu).getAllByRole('separator')).toHaveLength(4);
  expect(screen.getByRole('menuitem', { name: 'Rename' }).querySelector('svg')).not.toBeNull();
  expect(screen.getByRole('menuitem', { name: 'Delete' }).className).toContain('text-error/90');
});

it('separates virtual folder removal from deleting the Topic', () => {
  const onRemove = vi.fn();
  renderWithLocalization(
    <NodeListContextMenu
      {...noopProps()}
      onRemoveFromCurrentVirtualFolder={onRemove}
      showRemoveFromCurrentVirtualFolderAction
    />
  );

  const menu = screen.getByRole('menu');
  const labels = within(menu).getAllByRole('menuitem').map((item) => item.textContent);
  expect(labels.slice(-2)).toEqual(['Remove from this Virtual folder', 'Delete']);
  expect(screen.getByRole('menuitem', { name: 'Remove from this Virtual folder' }).className)
    .not.toContain('text-error/90');
  fireEvent.click(screen.getByRole('menuitem', { name: 'Remove from this Virtual folder' }));
  expect(onRemove).toHaveBeenCalledOnce();
});

it('does not render a leading separator when create actions are hidden', () => {
  renderWithLocalization(
    <NodeListContextMenu
      {...noopProps()}
      createCommands={[]}
      showDismissAction={false}
      showDismissEntireTopicAction={false}
      showAddToVirtualFolderAction={false}
      showMoveToNodeAction={false}
      showPasteIntoNodeAction={false}
      showShelveTopicAction={false}
    />
  );

  const menu = screen.getByRole('menu');
  expect(menu.firstElementChild).toHaveAttribute('role', 'menuitem');
  expect(within(menu).getAllByRole('menuitem').map((item) => item.textContent)).toEqual([
    'Rename',
    'Relearn',
    'Review options…',
    'Delete'
  ]);
});

it('keeps Rename available for a protected system root', () => {
  renderWithLocalization(
    <NodeListContextMenu
      {...noopProps()}
      showRootCreateOnly
      showRenameAction
    />
  );

  expect(screen.getByRole('menuitem', { name: 'Rename' })).toBeInTheDocument();
  expect(screen.queryByRole('menuitem', { name: 'Move to…' })).toBeNull();
});

it.each([
  ['Relearn', "Clear this topic's learning progress.",
    'It can be studied again from the beginning. Does not affect derived materials.'],
  ['Dismiss', 'No longer appears automatically.',
    'The topic is kept in Foliole and can still be opened manually. Does not affect derived materials.']
])('shows %s help explaining that derived materials are unaffected after a long hover', (label, body, detail) => {
  vi.useFakeTimers();
  renderWithLocalization(<NodeListContextMenu {...noopProps()} />);

  const relearn = screen.getByRole('menuitem', { name: label });
  fireEvent.pointerMove(relearn, { pointerType: 'mouse' });
  fireEvent.pointerEnter(relearn, { pointerType: 'mouse' });

  act(() => {
    vi.advanceTimersByTime(999);
  });
  expect(screen.queryByRole('tooltip')).toBeNull();

  act(() => {
    vi.advanceTimersByTime(1);
  });
  const helpCard = screen.getByRole('tooltip');
  expect(helpCard).toHaveTextContent(label);
  expect(helpCard).toHaveTextContent(body);
  expect(helpCard).toHaveTextContent(detail);
});

it('shows action help for complex topic menu actions', () => {
  vi.useFakeTimers();
  renderWithLocalization(<NodeListContextMenu {...noopProps()} />);

  const shelve = screen.getByRole('menuitem', { name: 'Shelve entire topic' });
  fireEvent.pointerEnter(shelve, { pointerType: 'mouse' });

  act(() => {
    vi.advanceTimersByTime(1000);
  });

  expect(screen.getByRole('tooltip')).toHaveTextContent('Shelve entire topic');
  expect(screen.getByRole('tooltip')).toHaveTextContent('Set this topic and its derived topics aside.');
});

it('describes sequential reading without release or material terms', () => {
  vi.useFakeTimers();
  renderWithLocalization(
    <NodeListContextMenu
      {...noopProps()}
      sequentialReadingEnabled={false}
      showSequentialReadingAction
    />
  );

  const sequentialReading = screen.getByRole('menuitem', { name: 'Enable Sequential Reading' });
  fireEvent.pointerEnter(sequentialReading, { pointerType: 'mouse' });

  act(() => {
    vi.advanceTimersByTime(1000);
  });

  const tooltip = screen.getByRole('tooltip');
  expect(tooltip).toHaveTextContent('Show contained topics one at a time, in order.');
  expect(tooltip).toHaveTextContent(
    'The next topic appears after you click Read at the end of the previous topic, or use Dismiss / Shelve.'
  );
  expect(tooltip).not.toHaveTextContent(/release|material|current/i);
});

it('does not show action help when the setting is off', () => {
  vi.useFakeTimers();
  window.localStorage.setItem(APP_SETTINGS_STORAGE_KEYS.actionHelpCardsEnabled, 'false');
  renderWithLocalization(<NodeListContextMenu {...noopProps()} />);

  const relearn = screen.getByRole('menuitem', { name: 'Relearn' });
  fireEvent.pointerMove(relearn, { pointerType: 'mouse' });
  fireEvent.pointerEnter(relearn, { pointerType: 'mouse' });

  act(() => {
    vi.advanceTimersByTime(1200);
  });
  expect(screen.queryByRole('tooltip')).toBeNull();
});

it('does not show action help for actions without help copy', () => {
  vi.useFakeTimers();
  renderWithLocalization(<NodeListContextMenu {...noopProps()} />);

  const rename = screen.getByRole('menuitem', { name: 'Rename' });
  fireEvent.pointerMove(rename, { pointerType: 'mouse' });
  fireEvent.pointerEnter(rename, { pointerType: 'mouse' });

  act(() => {
    vi.advanceTimersByTime(1200);
  });
  expect(screen.queryByRole('tooltip')).toBeNull();
});

it('offers Copy Link after Rename for one target, and never for Inbox, several targets or Trash', () => {
  const labels = () => within(screen.getByRole('menu')).getAllByRole('menuitem').map((item) => item.textContent);
  const { unmount } = renderWithLocalization(<NodeListContextMenu {...noopProps()} copyLinkTargetId="node-1" />);
  expect(labels().slice(2, 4)).toEqual(['Rename', 'Copy Foliole Link']);
  unmount();

  for (const props of [
    { copyLinkTargetId: 'special-inbox' },
    { copyLinkTargetId: null },
    { copyLinkTargetId: 'node-1', isTrashMenu: true }
  ]) {
    const view = renderWithLocalization(<NodeListContextMenu {...noopProps()} {...props} />);
    expect(labels(), JSON.stringify(props)).not.toContain('Copy Foliole Link');
    view.unmount();
  }
});
