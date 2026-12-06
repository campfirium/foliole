import { render, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

import { LocalizationProvider } from '../../../shared/localization/LocalizationProvider';
import { MouseGestureSettingsProvider } from '../../settings/context/MouseGestureSettingsProvider';

import { MarkdownEditor } from './MarkdownEditor';
import {
  mockMarkNodePositionReady,
  mockMarkNodePositionRequested,
  mockRestoreSelection,
  mockRevealSelection,
  mockSetScrollTop,
  mockSetSelection,
  resetLongDocumentEditorMocks
} from './markdownEditorLongDocumentTestSupport';

vi.mock('../../../shared/platform/performanceDiagnosticsProbe', () => ({
  markEditorContentSyncCompleted: vi.fn(),
  markEditorContentSyncStarted: vi.fn(),
  markNodePositionReady: (...args: unknown[]) => mockMarkNodePositionReady(...args),
  markNodePositionRequested: (...args: unknown[]) => mockMarkNodePositionRequested(...args)
}));

vi.mock('../adapters/CodeMirrorEditorAdapter');

function renderEditor(ui: React.ReactElement) {
  return render(ui, {
    wrapper: ({ children }) => (
      <LocalizationProvider>
        <MouseGestureSettingsProvider>{children}</MouseGestureSettingsProvider>
      </LocalizationProvider>
    )
  });
}

async function expectRestoredViewState(nodeViewState: { scrollTop: number; selection: { from: number; to: number } | null }) {
  if (!nodeViewState.selection) {
    expect(mockRestoreSelection).not.toHaveBeenCalled();
    await waitFor(() => {
      expect(mockSetScrollTop).toHaveBeenLastCalledWith(nodeViewState.scrollTop);
    });
    expect(mockRevealSelection).not.toHaveBeenCalled();
    return;
  }
  expect(mockRestoreSelection).toHaveBeenLastCalledWith({
    from: nodeViewState.selection.from,
    to: nodeViewState.selection.from
  });
  if (nodeViewState.selection.from !== nodeViewState.selection.to || nodeViewState.selection.from !== 0) {
    expect(mockSetSelection).toHaveBeenLastCalledWith({
      from: nodeViewState.selection.from,
      to: nodeViewState.selection.from
    });
  } else {
    expect(mockSetSelection).not.toHaveBeenCalled();
  }
  await waitFor(() => {
    expect(mockSetScrollTop).toHaveBeenLastCalledWith(nodeViewState.scrollTop);
  });
  expect(mockRevealSelection).not.toHaveBeenCalled();
}

function createLongDocument() {
  return Array.from({ length: 2_500 }, (_, index) => `Paragraph ${index}: ${'Long document body. '.repeat(4)}`).join('\n\n');
}

function createRestoreProps(id: string, nodeViewState: { scrollTop: number; selection: { from: number; to: number } | null }) {
  return {
    readingRestoreCommandId: id,
    readingRestoreScrollTop: nodeViewState.scrollTop,
    readingSelection: nodeViewState.selection
  };
}

beforeEach(() => {
  resetLongDocumentEditorMocks();
});

it('restores mid-document selection and scroll when reopening a long document', async () => {
  const longDocument = createLongDocument();
  const nodeViewState = {
    scrollTop: 5_400,
    selection: { from: 48_000, to: 48_024 }
  };
  const view = renderEditor(<MarkdownEditor nodeId="node-1" onChange={vi.fn()} value={longDocument} />);

  expect(mockSetSelection).not.toHaveBeenCalled();
  expect(mockRevealSelection).not.toHaveBeenCalled();

  view.rerender(<MarkdownEditor nodeId="node-2" onChange={vi.fn()} value="Other node" />);
  view.rerender(<MarkdownEditor nodeId="node-1" nodeViewState={nodeViewState} onChange={vi.fn()} value={longDocument} {...createRestoreProps('long-restore-1', nodeViewState)} />);

  await expectRestoredViewState(nodeViewState);
  expect(mockMarkNodePositionRequested).toHaveBeenLastCalledWith('node-1');
  await waitFor(() => {
    expect(mockMarkNodePositionReady).toHaveBeenLastCalledWith('node-1');
  });
});

it('waits for on-demand content to load before restoring a saved mid-document position', async () => {
  const longDocument = createLongDocument();
  const nodeViewState = {
    scrollTop: 5_400,
    selection: { from: 48_000, to: 48_024 }
  };
  const view = renderEditor(<MarkdownEditor nodeId="node-1" onChange={vi.fn()} value="Initial body" />);

  mockSetSelection.mockClear();
  mockRevealSelection.mockClear();

  view.rerender(<MarkdownEditor nodeId="node-2" onChange={vi.fn()} value="Other node" />);
  view.rerender(<MarkdownEditor nodeId="node-1" nodeViewState={nodeViewState} onChange={vi.fn()} value="" {...createRestoreProps('long-restore-2', nodeViewState)} />);

  expect(mockSetSelection).not.toHaveBeenCalled();
  expect(mockRevealSelection).not.toHaveBeenCalled();

  view.rerender(<MarkdownEditor nodeId="node-1" nodeViewState={nodeViewState} onChange={vi.fn()} value={longDocument} {...createRestoreProps('long-restore-2', nodeViewState)} />);

  await expectRestoredViewState(nodeViewState);
  expect(mockMarkNodePositionRequested).toHaveBeenLastCalledWith('node-1');
  await waitFor(() => {
    expect(mockMarkNodePositionReady).toHaveBeenLastCalledWith('node-1');
  });
});

it('waits for on-demand content to load before restoring a saved scroll-only position', async () => {
  const longDocument = createLongDocument();
  const nodeViewState = {
    scrollTop: 5_400,
    selection: null
  };
  const view = renderEditor(<MarkdownEditor nodeId="node-1" onChange={vi.fn()} value="Initial body" />);

  mockSetSelection.mockClear();
  mockRevealSelection.mockClear();
  mockRestoreSelection.mockClear();
  mockSetScrollTop.mockClear();

  view.rerender(<MarkdownEditor nodeId="node-2" onChange={vi.fn()} value="Other node" />);
  view.rerender(<MarkdownEditor nodeId="node-1" nodeViewState={nodeViewState} onChange={vi.fn()} value="" {...createRestoreProps('long-scroll-1', nodeViewState)} />);

  expect(mockRestoreSelection).not.toHaveBeenCalled();
  expect(mockSetScrollTop.mock.calls.filter(([scrollTop]) => scrollTop !== 0)).toEqual([]);

  view.rerender(<MarkdownEditor nodeId="node-1" nodeViewState={nodeViewState} onChange={vi.fn()} value={longDocument} {...createRestoreProps('long-scroll-1', nodeViewState)} />);

  await expectRestoredViewState(nodeViewState);
});

it('does not reapply a saved selection while typing in the same node', async () => {
  const longDocument = createLongDocument();
  const nodeViewState = {
    scrollTop: 5_400,
    selection: { from: 48_000, to: 48_024 }
  };
  const view = renderEditor(<MarkdownEditor nodeId="node-1" nodeViewState={nodeViewState} onChange={vi.fn()} value={longDocument} {...createRestoreProps('long-typing-1', nodeViewState)} />);

  expect(mockRestoreSelection).toHaveBeenCalledTimes(1);
  expect(mockRevealSelection).not.toHaveBeenCalled();
  expect(mockMarkNodePositionRequested).toHaveBeenCalledTimes(1);
  await waitFor(() => {
    expect(mockMarkNodePositionReady).toHaveBeenCalledTimes(1);
  });

  view.rerender(<MarkdownEditor nodeId="node-1" nodeViewState={nodeViewState} onChange={vi.fn()} value={`${longDocument}a`} {...createRestoreProps('long-typing-1', nodeViewState)} />);

  expect(mockRestoreSelection).toHaveBeenCalledTimes(1);
  expect(mockRevealSelection).not.toHaveBeenCalled();
  expect(mockMarkNodePositionRequested).toHaveBeenCalledTimes(1);
  expect(mockMarkNodePositionReady).toHaveBeenCalledTimes(1);
});

it('prefers the current reading selection over the stale saved selection', async () => {
  const longDocument = createLongDocument();
  const nodeViewState = {
    scrollTop: 5_400,
    selection: { from: 48_000, to: 48_024 }
  };
  const readingSelection = { from: 51_200, to: 51_228 };

  renderEditor(
    <MarkdownEditor
      nodeId="node-1"
      nodeViewState={nodeViewState}
      onChange={vi.fn()}
      readingRestoreCommandId="reading-selection-1"
      readingSelection={readingSelection}
      value={longDocument}
    />
  );
  expect(mockRestoreSelection).toHaveBeenLastCalledWith({
    from: readingSelection.from,
    to: readingSelection.from
  });
  expect(mockRestoreSelection).not.toHaveBeenCalledWith(nodeViewState.selection);
  expect(mockSetScrollTop).not.toHaveBeenCalledWith(nodeViewState.scrollTop);
});
it('does not rewrite reading-position state while applying a saved selection', async () => {
  const onBeginApplyingReadingPosition = vi.fn();
  const onCompleteApplyingReadingPosition = vi.fn();
  const onSetReadingPositionSelection = vi.fn();

  renderEditor(
    <MarkdownEditor
      nodeId="node-1"
      nodeViewState={{ scrollTop: 5_400, selection: { from: 48_000, to: 48_024 } }}
      onBeginApplyingReadingPosition={onBeginApplyingReadingPosition}
      onChange={vi.fn()}
      onCompleteApplyingReadingPosition={onCompleteApplyingReadingPosition}
      onSetReadingPositionSelection={onSetReadingPositionSelection}
      readingRestoreCommandId="saved-selection-1"
      readingRestoreScrollTop={5_400}
      readingSelection={{ from: 48_000, to: 48_024 }}
      value={createLongDocument()}
    />
  );
  expect(onBeginApplyingReadingPosition).toHaveBeenCalledWith(
    { from: 48_000, to: 48_000 },
    'editor-restore-selection',
    'saved-selection-1'
  );
  expect(onSetReadingPositionSelection).not.toHaveBeenCalled();
  await waitFor(() => {
    expect(onCompleteApplyingReadingPosition).toHaveBeenCalledWith(
      'editor-restore-selection-settled',
      { from: 48_000, to: 48_000 },
      'saved-selection-1'
    );
  });
});
