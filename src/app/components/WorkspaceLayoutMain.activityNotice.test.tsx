import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

const { getFormalImportFailureMessage, getFormalImportLatestResult, getFormalImportWebLinkFallback } = vi.hoisted(() => ({
  getFormalImportWebLinkFallback: vi.fn((): null => null),
  getFormalImportFailureMessage: vi.fn((): string | null => null),
  getFormalImportLatestResult: vi.fn((): { nodeId: string | null; resultStatus: 'degraded' | 'failed' | 'imported' } | null => null)
}));

vi.mock('../hooks/useFormalImport', () => ({
  getFormalImportFailureMessage,
  getFormalImportLatestResult,
  getFormalImportWebLinkFallback
}));

vi.mock('./WorkspaceMainTitleBar', () => ({
  WorkspaceMainTitleBar: () => null
}));

vi.mock('./WorkspaceLayoutGrid', () => ({
  WorkspaceLayoutGrid: (props: { props: { imports: { onRunImportFile: () => void; onStartClipboardImport: () => void } } }) => (
    <>
      <button data-testid="workspace-grid" onClick={props.props.imports.onStartClipboardImport} type="button" />
      <button data-testid="workspace-file-import" onClick={props.props.imports.onRunImportFile} type="button" />
    </>
  )
}));

vi.mock('./ImportSourceWorkspace', () => ({
  ImportSourceWorkspace: () => null
}));

vi.mock('./WorkspaceSettingsOverlay', () => ({
  selectWorkspaceSettingsOverlayProps: (props: unknown) => props,
  WorkspaceSettingsOverlay: () => null
}));

vi.mock('./ImmersiveShortcutsOverlay', () => ({
  ImmersiveShortcutsOverlay: () => null
}));

vi.mock('./immersiveReadingModeSource', () => ({
  selectImmersiveReadingModeSource: () => ({})
}));

vi.mock('./useImmersiveReadingMode', () => ({
  useImmersiveReadingMode: () => ({
    enterImmersiveEdit: () => undefined,
    isImmersiveEditing: false,
    isShortcutsOverlayOpen: false,
    shouldSuppressSelectionRestore: () => false
  })
}));

import { APP_COMMAND_IDS } from '../../shared/commands/ids';
import { installDemoRuntimeController } from '../../shared/platform/runtime/demoRuntime';
import { clearAppRuntimeNotice, showAppRuntimeNotice } from '../../shared/ui/AppRuntimeNotice';
import { runDemoCommandPreview } from '../hooks/appPaletteDemoCommand';

import {
  requestClipboardImport,
  requestFileImport
} from './importActivityRequests';
import { groupWorkspaceLayoutProps } from './workspaceLayoutGroupedProps';
import { WorkspaceLayoutMain } from './WorkspaceLayoutMain';
import type { WorkspaceLayoutFlatProps } from './workspaceLayoutPropGroups';

import { renderWithLocalization } from '@/shared/localization/testLocalization';

function createDeferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  const promise = new Promise<T>((nextResolve) => {
    resolve = nextResolve;
  });
  return { promise, resolve };
}

function installDemoRuntime(isDemo: boolean) {
  const state = {
    clearError: null, importError: null, importedTopicCount: 0,
    isDemo, manualAdvanceDays: 0, previewDay: 0, startedAt: null
  };
  installDemoRuntimeController({
    clearLocalData: () => Promise.resolve(false),
    continueToNextPreviewDay: () => undefined,
    getNowIso: (date) => date.toISOString(),
    getState: () => state,
    importMarkdown: () => Promise.resolve({ ignoredCount: 0, importedTopicCount: 0 }),
    subscribe: () => () => undefined
  });
}

function createProps(overrides: Partial<WorkspaceLayoutFlatProps>) {
  const flatProps = {
    activeNodeId: 'node-1',
    isImmersiveMode: false,
    isImportManagementOpen: false,
    isListCollapsed: false,
    isRightSidebarCollapsed: false,
    isSettingsOpen: false,
    isTrashViewOpen: false,
    isViewingTrashNode: false,
    isVirtualViewOpen: false,
    listWidth: 280,
    nodeOrder: ['node-1'],
    nodesById: {},
    onCloseImportManagement: vi.fn(),
    onOpenImportManagement: vi.fn(),
    onOpenNotesView: vi.fn(),
    onOpenTrashView: vi.fn(),
    onRunImportFile: vi.fn(async () => true),
    onRunImportFolder: vi.fn(async () => true),
    onSelectNode: vi.fn(),
    onStartClipboardImport: vi.fn(async () => false),
    onToggleRightSidebarVisibility: vi.fn(),
    requestedSettingsCategory: null,
    requestedSettingsDialog: null,
    rightSidebarWidth: 320,
    selectedTrashNodeId: null,
    trashedNodeIds: [],
    ...overrides
  } as WorkspaceLayoutFlatProps;
  return groupWorkspaceLayoutProps(flatProps) as Parameters<typeof WorkspaceLayoutMain>[0];
}

beforeEach(() => {
  installDemoRuntime(false);
  getFormalImportFailureMessage.mockClear();
  getFormalImportFailureMessage.mockReturnValue(null);
  getFormalImportLatestResult.mockClear();
  getFormalImportLatestResult.mockReturnValue(null);
  for (let noticeId = 1; noticeId <= 100; noticeId += 1) {
    clearAppRuntimeNotice(noticeId);
  }
});

it('leaves Demo import requests for the browser import adapter', async () => {
  installDemoRuntime(true);
  const onRunImportFile = vi.fn(async () => true);
  const onStartClipboardImport = vi.fn(async () => true);

  renderWithLocalization(<WorkspaceLayoutMain {...createProps({ onRunImportFile, onStartClipboardImport })} />);
  requestFileImport();
  requestClipboardImport();
  await Promise.resolve();

  expect(onRunImportFile).not.toHaveBeenCalled();
  expect(onStartClipboardImport).not.toHaveBeenCalled();
});

it('opens the Demo directory picker in immersive reading without the rail', () => {
  installDemoRuntime(true);
  renderWithLocalization(<WorkspaceLayoutMain {...createProps({ isImmersiveMode: true })} />);
  const openedInputs: HTMLInputElement[] = [];
  const click = vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(function (this: HTMLInputElement) {
    openedInputs.push(this);
  });
  try {
    expect(runDemoCommandPreview(APP_COMMAND_IDS.importFolder, key => key)).toBe(true);
    expect(openedInputs).toHaveLength(1);
    expect(openedInputs[0]).toHaveAttribute('webkitdirectory');
  } finally {
    click.mockRestore();
  }
});

it('opens the imported clipboard topic after the import resolves', async () => {
  const importResult = createDeferred<boolean>();
  const onCloseImportManagement = vi.fn();
  const onSelectNode = vi.fn();
  const onStartClipboardImport = vi.fn(() => importResult.promise);
  getFormalImportLatestResult.mockReturnValue({ nodeId: 'node-imported', resultStatus: 'imported' });

  renderWithLocalization(<WorkspaceLayoutMain {...createProps({ onCloseImportManagement, onSelectNode, onStartClipboardImport })} />);

  fireEvent.click(screen.getByTestId('workspace-grid'));
  expect(await screen.findByRole('status')).toHaveTextContent('Importing from clipboard…');

  importResult.resolve(true);

  await waitFor(() => {
    expect(onCloseImportManagement).toHaveBeenCalledTimes(1);
    expect(onSelectNode).toHaveBeenCalledWith('node-imported');
  });
  expect(screen.queryByRole('status')).not.toBeInTheDocument();
});

it('opens the imported file topic after a selected file imports', async () => {
  const importResult = createDeferred<boolean>();
  const onCloseImportManagement = vi.fn();
  const onSelectNode = vi.fn();
  const onRunImportFile = vi.fn((options?: { onImportStarted?: () => void }) => {
    options?.onImportStarted?.();
    return importResult.promise;
  });
  getFormalImportLatestResult.mockReturnValue({ nodeId: 'node-imported', resultStatus: 'imported' });

  renderWithLocalization(<WorkspaceLayoutMain {...createProps({ onCloseImportManagement, onRunImportFile, onSelectNode })} />);

  fireEvent.click(screen.getByTestId('workspace-file-import'));
  expect(await screen.findByRole('status')).toHaveTextContent('Importing file...');
  expect(onRunImportFile).toHaveBeenCalledTimes(1);

  importResult.resolve(true);

  await waitFor(() => {
    expect(onCloseImportManagement).toHaveBeenCalledTimes(1);
    expect(onSelectNode).toHaveBeenCalledWith('node-imported');
  });
  expect(screen.queryByRole('status')).not.toBeInTheDocument();
});

it('runs requested clipboard imports through the workspace notice controller', async () => {
  const importResult = createDeferred<boolean>();
  const onStartClipboardImport = vi.fn(() => importResult.promise);

  renderWithLocalization(<WorkspaceLayoutMain {...createProps({ onStartClipboardImport })} />);

  requestClipboardImport();
  expect(await screen.findByRole('status')).toHaveTextContent('Importing from clipboard…');
  expect(onStartClipboardImport).toHaveBeenCalledTimes(1);

  importResult.resolve(false);

  await waitFor(() => {
    expect(screen.getByRole('status')).toHaveTextContent('No supported clipboard content found');
  });
});

it('forwards clipboard import request targets to the workspace notice controller', async () => {
  const importResult = createDeferred<boolean>();
  const onStartClipboardImport = vi.fn(() => importResult.promise);

  renderWithLocalization(<WorkspaceLayoutMain {...createProps({ onStartClipboardImport })} />);

  requestClipboardImport({ targetParentNodeId: 'node-target' });
  expect(await screen.findByRole('status')).toHaveTextContent('Importing from clipboard…');
  expect(onStartClipboardImport).toHaveBeenCalledWith({ targetParentNodeId: 'node-target' });

  importResult.resolve(false);
});

it('does not show file import progress when file selection is cancelled', async () => {
  const onRunImportFile = vi.fn(async () => false);

  renderWithLocalization(<WorkspaceLayoutMain {...createProps({ onRunImportFile })} />);

  requestFileImport();

  await waitFor(() => {
    expect(onRunImportFile).toHaveBeenCalledTimes(1);
  });
  expect(screen.queryByRole('status')).not.toBeInTheDocument();
});

it('shows why a selected file could not be opened before its import started', async () => {
  getFormalImportFailureMessage.mockReturnValue('The EPUB is damaged');
  renderWithLocalization(<WorkspaceLayoutMain {...createProps({ onRunImportFile: vi.fn(async () => false) })} />);

  requestFileImport();

  expect(await screen.findByRole('status')).toHaveTextContent('The EPUB is damaged');
  getFormalImportFailureMessage.mockReturnValue(null);
});

it('shows an empty file import notice after a selected file imports no topic', async () => {
  const importResult = createDeferred<boolean>();
  const onRunImportFile = vi.fn((options?: { onImportStarted?: () => void }) => {
    options?.onImportStarted?.();
    return importResult.promise;
  });

  renderWithLocalization(<WorkspaceLayoutMain {...createProps({ onRunImportFile })} />);

  requestFileImport();
  expect(await screen.findByRole('status')).toHaveTextContent('Importing file...');
  expect(onRunImportFile).toHaveBeenCalledTimes(1);

  importResult.resolve(false);

  await waitFor(() => {
    expect(screen.getByRole('status')).toHaveTextContent('No file imported');
  });
});

it('announces a noninteractive runtime notice inside the workspace', async () => {
  renderWithLocalization(<WorkspaceLayoutMain {...createProps({})} />);

  const noticeId = showAppRuntimeNotice('Selected topic is not backed by an active keep import source.');

  const notice = await screen.findByTestId('app-runtime-notice');
  expect(notice.closest('main')).toBeInTheDocument();
  expect(notice).toHaveAttribute('aria-live', 'polite');
  expect(within(notice).queryByRole('button')).not.toBeInTheDocument();
  expect(notice).toHaveTextContent(
    'Selected topic is not backed by an active keep import source.'
  );
  if (noticeId) {
    clearAppRuntimeNotice(noticeId);
  }
});

it('runs an app runtime notice action once and clears the notice', async () => {
  const onSelect = vi.fn();
  renderWithLocalization(<WorkspaceLayoutMain {...createProps({})} />);

  showAppRuntimeNotice('Published to Discourse.', 'success', { label: 'Open topic', onSelect });
  fireEvent.click(await screen.findByRole('button', { name: 'Open topic' }));

  expect(onSelect).toHaveBeenCalledOnce();
  expect(screen.queryByTestId('app-runtime-notice')).not.toBeInTheDocument();
});
