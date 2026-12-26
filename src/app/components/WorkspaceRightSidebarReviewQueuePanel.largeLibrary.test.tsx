import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import type { Node } from '../../features/nodes/model/nodeTypes';
import { renderWithLocalization } from '../../shared/localization/testLocalization';

import { FlowQueuePanel } from './WorkspaceRightSidebarReviewQueuePanel';

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(320);
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(300);
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(320);
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(300);
});
afterEach(() => vi.restoreAllMocks());

function createNode(index: number): Node {
  return {
    id: `topic-${index}`, parentNodeId: null, kind: 'topic', title: `Queued ${index}`, content: '', anchorLink: null,
    reading: null, reveal: null, review: null, createdAt: '', updatedAt: ''
  };
}

it('renders only nearby rows of a large review backlog and keeps their list positions', () => {
  const nodes = Array.from({ length: 3000 }, (_, index) => createNode(index));
  renderWithLocalization(<FlowQueuePanel
    currentNodeId="topic-0"
    flowWindow={{ dayBuckets: [], dayOffsetByNodeId: {}, queueNodeIds: nodes.map((node) => node.id), readyNodeIds: [], upcomingNodeIds: [] }}
    nodesById={Object.fromEntries(nodes.map((node) => [node.id, node]))}
    onSelectNode={() => undefined}
  />);

  const rows = within(screen.getByRole('list')).getAllByRole('listitem');
  expect(rows.length).toBeLessThan(200);
  expect(rows[0]).toHaveTextContent('Queued 0');
  expect(rows[0]).toHaveAttribute('aria-posinset', '1');
  expect(rows[0]).toHaveAttribute('aria-setsize', '3000');
});

it('keeps one continuous windowed list across the end of the Queue', () => {
  const nodes = Array.from({ length: 3000 }, (_, index) => createNode(index));
  const ids = nodes.map((node) => node.id);
  renderWithLocalization(<FlowQueuePanel
    currentNodeId="topic-0"
    flowWindow={{ dayBuckets: [], dayOffsetByNodeId: {}, queueNodeIds: ids.slice(0, 2), readyNodeIds: ids.slice(2), upcomingNodeIds: [] }}
    nodesById={Object.fromEntries(nodes.map((node) => [node.id, node]))}
    onSelectNode={() => undefined}
  />);

  const rows = within(screen.getByRole('list')).getAllByRole('listitem');
  expect(rows.length).toBeLessThan(200);
  expect(rows[2]).toHaveTextContent('Queued 2');
  expect(rows[2]).toHaveAttribute('aria-posinset', '3');
  expect(rows[2]).toHaveAttribute('aria-setsize', '3000');
  expect(rows[2]!.previousElementSibling).toHaveAttribute('role', 'presentation');
});
