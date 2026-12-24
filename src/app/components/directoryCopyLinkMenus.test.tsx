import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

import { VIRTUAL_ROOT_NODE_ID } from '../../../lib/core/database/specialNodeIds';
import { DIVE_SECTION_ROW_ID, type Dive } from '../../../lib/core/nodes/dive';

import { DiveContextMenu } from './WorkspaceDiveContextMenu';
import { WorkspaceVirtualSavedSearchContextMenu } from './WorkspaceVirtualSavedSearchContextMenu';

afterEach(cleanup);

const copyLink = () => screen.queryByRole('menuitem', { name: 'Copy Foliole Link' });

function renderDiveMenu(id: string, dive?: Dive, source?: { diveId: string; nodeId: string }) {
  render(<DiveContextMenu context={{ id, left: 0, top: 0, ...(source ? { source } : {}) }} dive={dive}
    onClose={vi.fn()} onCreate={vi.fn()} onSettings={vi.fn()} />);
}

function renderVirtualMenu(nodeId: string, system = false) {
  render(<WorkspaceVirtualSavedSearchContextMenu isSystemEntry={system} isVirtualRoot={system} left={0} nodeId={nodeId}
    onClose={vi.fn()} onCreateChild={vi.fn()} onDelete={vi.fn()} top={0} />);
}

it('offers Copy Link on a Dive but not on the Dive section or a source inside a Dive', () => {
  const dive: Dive = { directSourceIds: [], id: 'dive-1', title: 'Dive' };
  renderDiveMenu('dive-1', dive);
  expect(copyLink()).toBeInTheDocument();
  cleanup();
  renderDiveMenu(DIVE_SECTION_ROW_ID);
  expect(copyLink()).toBeNull();
  cleanup();
  renderDiveMenu('topic-1', dive, { diveId: 'dive-1', nodeId: 'topic-1' });
  expect(copyLink()).toBeNull();
});

it('offers Copy Link on a virtual Folder but not on the built-in virtual root', () => {
  renderVirtualMenu('virtual-1');
  expect(copyLink()).toBeInTheDocument();
  cleanup();
  renderVirtualMenu(VIRTUAL_ROOT_NODE_ID, true);
  expect(copyLink()).toBeNull();
});
