import { fireEvent, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

import { buildNodeBreadcrumbs } from '../../features/nodes/model/nodeBreadcrumbs';
import type { WorkspaceListNode } from '../../features/nodes/model/workspaceListNode';
import { renderWithLocalization } from '../../shared/localization/testLocalization';

import { GoToNodePalette } from './GoToNodePalette';

vi.mock('../../features/nodes/model/nodeBreadcrumbs', async (importOriginal) => {
  const original = await importOriginal<typeof import('../../features/nodes/model/nodeBreadcrumbs')>();
  return { ...original, buildNodeBreadcrumbs: vi.fn(original.buildNodeBreadcrumbs) };
});

function createNodes(count: number) {
  const order = Array.from({ length: count }, (_, index) => `node-${index}`);
  const nodesById = Object.fromEntries(order.map((id, index): [string, WorkspaceListNode] => [id, {
    createdAt: '2026-04-26T00:00:00.000Z', hasContent: true, hasReveal: false, id,
    parentNodeId: index === 0 ? null : 'node-0', review: null, title: `Topic ${index}`,
    updatedAt: '2026-04-26T00:00:00.000Z'
  }]));
  return { nodesById, order };
}

it('does not rebuild every node path on each keystroke', () => {
  const { nodesById, order } = createNodes(100);
  renderWithLocalization(
    <GoToNodePalette isOpen nodeOrder={order} nodesById={nodesById} onClose={() => undefined}
      onOpenNode={() => undefined} recentNodeIds={[]} trashedNodeIds={[]} />
  );
  const input = screen.getByRole('textbox');
  fireEvent.change(input, { target: { value: 'topic' } });
  vi.mocked(buildNodeBreadcrumbs).mockClear();

  fireEvent.change(input, { target: { value: 'topic 42' } });

  expect(screen.getByRole('button', { name: /^Topic 42/ })).toBeInTheDocument();
  expect(buildNodeBreadcrumbs).not.toHaveBeenCalled();
});
