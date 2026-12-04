import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { renderWithLocalization } from '../../shared/localization/testLocalization';

const snapshot = vi.hoisted(() => ({
  entries: Array.from({ length: 3000 }, (_, index) => ({
    content: null, contentPreview: null, deletedAt: '2026-05-12T00:00:00.000Z',
    firstSeenAt: '2026-05-12T00:00:00.000Z', hasSourceUpdate: false, id: `rule:${index}`,
    lastImportedAt: null, lastNodeId: null, ruleId: 'rule', sourcePath: `Books/${index}.md`,
    title: `Removed ${String(index).padStart(4, '0')}`
  })),
  loadedAt: '2026-05-12T00:00:00.000Z'
}));

vi.mock('../../shared/platform/removedSourcesRuntimeRepository', () => ({
  getCachedRuntimeRemovedSources: () => snapshot,
  loadRuntimeRemovedSources: vi.fn(),
  refreshRuntimeRemovedSources: vi.fn(),
  restoreRuntimeRemovedSource: vi.fn(),
  subscribeRuntimeRemovedSources: () => () => undefined
}));

import { RemovedSourcesPanel } from './RemovedSourcesPanel';

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(320);
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(400);
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(320);
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(400);
});
afterEach(() => vi.restoreAllMocks());

const nextFrame = () => act(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())));

async function pressOnFocusedRow(key: string) {
  fireEvent.keyDown(document.activeElement!, { key });
  await nextFrame();
}

it('renders only nearby rows of a large removed tree and keeps keyboard jumps focused', async () => {
  renderWithLocalization(<RemovedSourcesPanel />);
  const tree = screen.getByRole('tree');
  expect(tree.querySelectorAll('[role="treeitem"]').length).toBeLessThan(200);

  const folder = screen.getByRole('treeitem', { name: /Books/ });
  act(() => folder.focus());
  await pressOnFocusedRow('End');
  const last = document.activeElement as HTMLElement;
  expect(last).toHaveAttribute('aria-posinset', '3001');

  await pressOnFocusedRow('ArrowLeft');
  expect(document.activeElement).toHaveTextContent('Books');
  await pressOnFocusedRow('End');
  await pressOnFocusedRow('Home');
  expect(document.activeElement).toHaveTextContent('Books');
});
