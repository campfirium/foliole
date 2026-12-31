import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

import { extractDocumentOutline } from '../../../features/editor/model/documentOutline';
import { readStructureOutline } from '../../../features/structure-view/model/structureSections';
import { renderWorkspaceGridColumns, type WorkspaceGridColumnProps } from '../workspaceLayoutGridContentColumns';

import type { StructureViewLayout } from './structureViewLayout';
import { closeStructureView, openStructureView, setStructureAideShown, setStructureLines, setStructureOutline, setStructureTextVisible, setStructureWindowWidth, toggleAllStructureFolds, useStructureViewStore } from './structureViewStore';

vi.mock('../WorkspaceLayoutGridSections', () => ({
  WorkspaceListArea: () => <input aria-label="List search" />,
  WorkspaceDocumentArea: () => <input aria-label="Document" />
}));
vi.mock('../WorkspaceRightSidebar', () => ({ WorkspaceRightSidebar: () => <input aria-label="Aide draft" /> }));

vi.stubGlobal('ResizeObserver', class { disconnect() {} observe() {} });

const layout: StructureViewLayout = { aide: true, aideWidth: 340, boardWidth: 440, text: true };

function Shell({ structure }: { structure: StructureViewLayout | null }) {
  return <>{renderWorkspaceGridColumns({
    documentSurfaceProps: {}, isImmersiveMode: false, isListCollapsed: false, isRightSidebarCollapsed: false, listAreaProps: {},
    listSplitterProps: {}, rightSidebarProps: {}, rightSidebarSplitterProps: {}, studySessionCompleteSummaryProps: null,
    structureView: structure && { connection: { current: null }, layout: structure, nodeId: 'topic',
      title: 'Topic', windowWidth: 1500 }
  } as unknown as WorkspaceGridColumnProps)}</>;
}

function showArticle(content: string) {
  const items = extractDocumentOutline(content).map(item => ({ ...item, id: item.text }));
  act(() => { openStructureView('topic'); setStructureOutline(readStructureOutline(content, items)); });
}

afterEach(() => act(closeStructureView));

it('keeps the same editor, Aide and list while the view opens, hides panes and closes', () => {
  const view = render(<Shell structure={null} />);
  const kept = ['Document', 'Aide draft', 'List search'].map(label => screen.getByLabelText(label));
  for (const structure of [layout, { ...layout, text: false }, { ...layout, aide: false, text: false }, null]) {
    view.rerender(<Shell structure={structure} />);
    expect(['Document', 'Aide draft', 'List search'].map(label => screen.getByLabelText(label))).toEqual(kept);
    kept.forEach(element => expect(element).toBeInTheDocument());
  }
});

it('shows chapters, sections and subsections with numbers kept out of their text, and folds them', () => {
  showArticle('## Chapter\n\nOpening\n\n### First\n\nBody\n\n#### Detail\n\n### Second');
  render(<Shell structure={layout} />);
  expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent(/^Chapter$/);
  expect(screen.getAllByRole('heading', { level: 3 }).map(heading => heading.textContent)).toEqual(['First', 'Detail', 'Second']);
  const numbers = [...document.querySelectorAll('.structure-card')].map(section => section.getAttribute('data-number'));
  expect(numbers).toEqual(['1.0', '1.1', '1.1.1', '1.2']);
  act(toggleAllStructureFolds);
  expect(screen.queryAllByRole('heading', { level: 3 })).toHaveLength(0);
});

it('leaves only the title when no lines are asked for', () => {
  showArticle('## A\n\nBody text');
  act(() => setStructureLines(3));
  render(<Shell structure={layout} />);
  expect(screen.getByText('Body text')).toBeInTheDocument();
  act(() => setStructureLines(0));
  expect(screen.queryByText('Body text')).toBeNull();
});

it('offers a closed pane again, and nothing while all three are open', () => {
  showArticle('## A\n\nBody text');
  act(() => { setStructureWindowWidth(1500); setStructureAideShown(true); setStructureTextVisible(true); });
  render(<Shell structure={layout} />);
  expect(screen.queryByRole('button', { name: /^Show (text|Aide)$/ })).toBeNull();
  act(() => { setStructureAideShown(false); setStructureTextVisible(false); });
  fireEvent.click(screen.getByRole('button', { name: 'Show text' }));
  fireEvent.click(screen.getByRole('button', { name: 'Show Aide' }));
  expect(useStructureViewStore.getState().layout).toMatchObject({ aide: true, text: true });
});

it('brings back the text Aide pushed out once the window is wide again', () => {
  showArticle('## A\n\nBody text');
  act(() => { setStructureWindowWidth(1500); setStructureTextVisible(true); setStructureAideShown(false); setStructureWindowWidth(800); setStructureAideShown(true); });
  expect(useStructureViewStore.getState().layout.text).toBe(true);
});
