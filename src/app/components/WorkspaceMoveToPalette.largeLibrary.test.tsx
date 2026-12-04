import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { renderWithLocalization } from '../../shared/localization/testLocalization';

import { WorkspaceMoveToPalette } from './WorkspaceMoveToPalette';

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(320);
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(400);
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(320);
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(400);
});
afterEach(() => vi.restoreAllMocks());

function folder(id: string, title: string) {
  return { id, title, parentNodeId: null, kind: 'folder' as const, hasContent: false, hasReveal: false,
    review: null, createdAt: '', updatedAt: '' };
}

it('keeps the number of rendered move destinations bounded in a large library', () => {
  const nodes = Array.from({ length: 2000 }, (_, index) => folder(`folder-${index}`, `Destination ${index}`));
  const nodesById = Object.fromEntries(nodes.map((entry) => [entry.id, entry]));
  renderWithLocalization(<WorkspaceMoveToPalette state={{
    isOpen: true, sourceTitle: 'How habits form', nodeOrder: Object.keys(nodesById), nodesById,
    recentNodeIds: [], trashedNodeIds: [], onClose: vi.fn(), onOpenNode: vi.fn()
  }} />);

  const dialog = screen.getByRole('dialog', { name: 'Move to' });
  const rows = within(dialog).queryAllByText(/^Destination \d+$/u);
  expect(rows.length).toBeGreaterThan(0);
  expect(rows.length).toBeLessThan(200);
});
