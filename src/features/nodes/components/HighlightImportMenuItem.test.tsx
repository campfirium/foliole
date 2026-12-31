import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

import { renderWithLocalization } from '../../../shared/localization/testLocalization';
import { useHighlightImportState } from '../../highlightImport/highlightImportRequest';

import { NodeListContextMenu } from './NodeListContextMenu';

const { canImportHighlightsInto } = vi.hoisted(() => ({ canImportHighlightsInto: vi.fn() }));
vi.mock('../../../shared/platform/import/highlightImportRuntimeRepository', () => ({ canImportHighlightsInto }));
vi.mock('./PdfSourceMenuItems', () => ({ PdfSourceMenuItems: () => null }));
vi.mock('./ReadwiseSourceMenuItems', () => ({ ReadwiseSourceMenuItems: () => null }));

beforeEach(() => {
  canImportHighlightsInto.mockReset();
  useHighlightImportState.setState({ picking: null, request: null });
});

function renderMenu() {
  renderWithLocalization(<NodeListContextMenu createCommands={[]} isTrashMenu={false} left={0}
    onClose={vi.fn()} onCreateCommand={vi.fn()} onDeleteNode={vi.fn()}
    onDeleteNodePermanently={vi.fn()} onRestoreNode={vi.fn()}
    pdfExportTargetId="topic-1" showDeleteAction={false} top={0} />);
}

it('starts an import for the right-clicked topic', async () => {
  canImportHighlightsInto.mockResolvedValue(true);
  renderMenu();
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Import Highlights…' }));
  expect(useHighlightImportState.getState().picking).toBe('topic-1');
});

it('is left out where highlights cannot be imported', async () => {
  canImportHighlightsInto.mockResolvedValue(false);
  renderMenu();
  await waitFor(() => expect(canImportHighlightsInto).toHaveBeenCalledWith('topic-1'));
  expect(screen.queryByText('Import Highlights…')).not.toBeInTheDocument();
});
