import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

import { renderWithLocalization } from '../../../shared/localization/testLocalization';

import { NodeListContextMenu } from './NodeListContextMenu';

const { exportNodePdf, loadNodePdfCompressionSource, loadRuntimeNodeSourceDetails, restoreNodePdfOriginal } = vi.hoisted(() => ({
  exportNodePdf: vi.fn(),
  loadNodePdfCompressionSource: vi.fn(),
  loadRuntimeNodeSourceDetails: vi.fn(),
  restoreNodePdfOriginal: vi.fn()
}));
vi.mock('../../../shared/platform/desktop/attachmentPdfActions', () => ({ exportNodePdf }));
vi.mock('../../../shared/platform/desktop/pdfCompressActions', () => ({
  loadNodePdfCompressionSource,
  restoreNodePdfOriginal
}));
vi.mock('../../../shared/platform/nodeSourceRuntimeRepository', () => ({ loadRuntimeNodeSourceDetails }));
vi.mock('./ReadwiseSourceMenuItems', () => ({ ReadwiseSourceMenuItems: () => null }));

beforeEach(() => {
  vi.clearAllMocks();
  exportNodePdf.mockResolvedValue({ status: 'saved', path: '/tmp/Paper.pdf' });
  loadNodePdfCompressionSource.mockResolvedValue({ has_original_backup: false, status: 'ready' });
  restoreNodePdfOriginal.mockResolvedValue({ status: 'restored' });
});

function Menu({ nodeId }: { nodeId: string }) {
  return <NodeListContextMenu createCommands={[]} isTrashMenu={false} left={0}
    onClose={vi.fn()} onCreateCommand={vi.fn()} onDeleteNode={vi.fn()}
    onDeleteNodePermanently={vi.fn()} onRestoreNode={vi.fn()}
    pdfExportTargetId={nodeId} showDeleteAction={false} top={0} />;
}

it('exports the PDF linked to the right-clicked source topic', async () => {
  loadRuntimeNodeSourceDetails.mockResolvedValue({
    sourceNodeId: 'topic-1',
    importSource: { sourceKind: 'pdf', sourceLocator: 'foliole-asset://attachment/pdf-hash' }
  });
  renderWithLocalization(<Menu nodeId="topic-1" />);
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Export original PDF…' }));
  await waitFor(() => expect(exportNodePdf).toHaveBeenCalledWith('topic-1'));
});

it('does not offer export for an external PDF or a different source topic', async () => {
  loadRuntimeNodeSourceDetails.mockResolvedValue({
    sourceNodeId: 'another-topic',
    importSource: { sourceKind: 'pdf', sourceLocator: '/documents/Paper.pdf' }
  });
  renderWithLocalization(<Menu nodeId="topic-1" />);
  await waitFor(() => expect(loadRuntimeNodeSourceDetails).toHaveBeenCalledWith('topic-1'));
  expect(screen.queryByText('Export original PDF…')).not.toBeInTheDocument();
});

it('offers Compress PDF above export and opens its panel for the right-clicked topic', async () => {
  loadRuntimeNodeSourceDetails.mockResolvedValue({
    sourceNodeId: 'topic-1',
    importSource: { sourceKind: 'pdf', sourceLocator: 'foliole-asset://attachment/pdf-hash' }
  });
  const requested = vi.fn();
  window.addEventListener('foliole:pdf-compress-panel-request', (event) => requested((event as CustomEvent).detail));
  renderWithLocalization(<Menu nodeId="topic-1" />);
  const compress = await screen.findByRole('menuitem', { name: 'Compress PDF…' });
  const items = screen.getAllByRole('menuitem').map((item) => item.textContent);
  expect(items.indexOf('Compress PDF…')).toBe(items.indexOf('Export original PDF…') - 1);
  fireEvent.click(compress);
  expect(requested).toHaveBeenCalledWith({ nodeId: 'topic-1' });
});

it('shows Restore original PDF when the topic has a saved pre-compression original', async () => {
  loadRuntimeNodeSourceDetails.mockResolvedValue({
    sourceNodeId: 'topic-1',
    importSource: { sourceKind: 'pdf', sourceLocator: 'foliole-asset://attachment/pdf-hash' }
  });
  loadNodePdfCompressionSource.mockResolvedValue({ has_original_backup: true, status: 'ready' });
  renderWithLocalization(<Menu nodeId="topic-1" />);
  const restore = await screen.findByRole('menuitem', { name: 'Restore original PDF…' });
  fireEvent.click(restore);
  await waitFor(() => expect(restoreNodePdfOriginal).toHaveBeenCalledWith('topic-1'));
});
