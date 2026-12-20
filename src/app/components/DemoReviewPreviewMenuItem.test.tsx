import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import type { Node } from '../../features/nodes/model/nodeTypes';
import { useTranslation } from '../../shared/localization/LocalizationProvider';
import { renderWithLocalization } from '../../shared/localization/testLocalization';
import { subscribeDemoReviewPreviewRequests } from '../../shared/platform/runtime/demoReviewPreviewRequest';
import * as demoRuntime from '../../shared/platform/runtime/demoRuntime';
import { FlowCurrentNodeContext } from '../../shared/ui/FlowCurrentNodeContext';
import { useWorkspaceStore } from '../../store/workspaceStore';

import { renderDocumentHeaderActions } from './DocumentPanelHeaderActions';

const NAME = 'See How It Looks in Review';
const initial = useWorkspaceStore.getState();
const itemId = 'item';
const topicId = 'topic';
const node = (id: string, kind: 'item' | 'topic') => ({ id, kind, parentNodeId: null, title: id, content: id, reveal: '',
  review: null, reading: null, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' }) as unknown as Node;

function Header({ nodeId }: { nodeId: string }) {
  return renderDocumentHeaderActions({ activeNodeId: nodeId, canOpenComparisonView: false, editorDisplayMode: 'preview',
    isFolderListView: false, isSourceUpdatePanelOpen: false, onToggleSourceUpdatePanel: vi.fn(),
    showSourceUpdateAction: false, showDocumentControls: true, showPublishActions: false,
    toggleEditorDisplayMode: vi.fn(), t: useTranslation() });
}

async function openMenu(nodeId: string, flowNodeId: string | null = null) {
  renderWithLocalization(<FlowCurrentNodeContext.Provider value={flowNodeId}><Header nodeId={nodeId} /></FlowCurrentNodeContext.Provider>);
  await act(async () => fireEvent.keyDown(screen.getByRole('button', { name: 'More editor options' }), { key: 'ArrowDown' }));
  expect(screen.getAllByRole('menuitem').length).toBeGreaterThan(0);
}

beforeEach(() => {
  vi.spyOn(demoRuntime, 'getDemoRuntimeState').mockReturnValue({ ...demoRuntime.getDemoRuntimeState(), isDemo: true });
  useWorkspaceStore.setState({ nodesById: { [itemId]: node(itemId, 'item'), [topicId]: node(topicId, 'topic') } });
});
afterEach(() => {
  vi.restoreAllMocks();
  useWorkspaceStore.setState(initial, true);
});

it('asks for the open Item, also while Flow shows another one', async () => {
  const requested = vi.fn();
  const stop = subscribeDemoReviewPreviewRequests(requested);
  await openMenu(itemId, 'another');
  fireEvent.click(screen.getByRole('menuitem', { name: NAME }));
  stop();
  expect(requested).toHaveBeenCalledWith(itemId);
});

it('is absent while Flow shows this Item, for a Topic, and outside the demo', async () => {
  await openMenu(itemId, itemId);
  expect(screen.queryByRole('menuitem', { name: NAME })).toBeNull();
  cleanup();
  await openMenu(topicId);
  expect(screen.queryByRole('menuitem', { name: NAME })).toBeNull();
  cleanup();
  vi.mocked(demoRuntime.getDemoRuntimeState).mockReturnValue({ ...demoRuntime.getDemoRuntimeState(), isDemo: false });
  await openMenu(itemId);
  expect(screen.queryByRole('menuitem', { name: NAME })).toBeNull();
});
