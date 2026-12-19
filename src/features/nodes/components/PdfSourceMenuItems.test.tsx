import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

import { renderWithLocalization } from '../../../shared/localization/testLocalization';
import { clearWebPageRepairRequest, useWebPageRepairRequest } from '../../webPageRepair/webPageRepairRequest';

import { NodeListContextMenu } from './NodeListContextMenu';

const { exportNodePdf, loadNodePdfCompressionSource, loadRuntimeNodeSourceDetails, replaceNodePdf } = vi.hoisted(() => ({
  exportNodePdf: vi.fn(),
  loadNodePdfCompressionSource: vi.fn(),
  loadRuntimeNodeSourceDetails: vi.fn(),
  replaceNodePdf: vi.fn()
}));
vi.mock('../../../shared/platform/desktop/attachmentPdfActions', () => ({ exportNodePdf }));
vi.mock('../../../shared/platform/desktop/pdfCompressActions', () => ({
  loadNodePdfCompressionSource,
  pdfOriginalFolderFor: () => 'en',
  replaceNodePdf
}));
vi.mock('../../../shared/platform/nodeSourceRuntimeRepository', () => ({ loadRuntimeNodeSourceDetails }));
const { loadWorkspaceNodeDocumentFromRuntime } = vi.hoisted(() => ({ loadWorkspaceNodeDocumentFromRuntime: vi.fn() }));
vi.mock('../../../shared/platform/workspaceRuntimeDocumentRepository', () => ({ loadWorkspaceNodeDocumentFromRuntime }));
vi.mock('./ReadwiseSourceMenuItems', () => ({ ReadwiseSourceMenuItems: () => null }));

beforeEach(() => {
  vi.clearAllMocks();
  exportNodePdf.mockResolvedValue({ status: 'saved', path: '/tmp/Paper.pdf' });
  loadNodePdfCompressionSource.mockResolvedValue({ has_original_backup: false, status: 'ready' });
  replaceNodePdf.mockResolvedValue({ status: 'replaced' });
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
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Export PDF…' }));
  await waitFor(() => expect(exportNodePdf).toHaveBeenCalledWith('topic-1'));
});

it('does not offer export for an external PDF or a different source topic', async () => {
  loadRuntimeNodeSourceDetails.mockResolvedValue({
    sourceNodeId: 'another-topic',
    importSource: { sourceKind: 'pdf', sourceLocator: '/documents/Paper.pdf' }
  });
  renderWithLocalization(<Menu nodeId="topic-1" />);
  await waitFor(() => expect(loadRuntimeNodeSourceDetails).toHaveBeenCalledWith('topic-1'));
  expect(screen.queryByText('Export PDF…')).not.toBeInTheDocument();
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
  expect(items.indexOf('Compress PDF…')).toBe(items.indexOf('Export PDF…') - 1);
  fireEvent.click(compress);
  expect(requested).toHaveBeenCalledWith({ nodeId: 'topic-1' });
});

it('shows Replace PDF when the topic has a saved pre-compression original', async () => {
  loadRuntimeNodeSourceDetails.mockResolvedValue({
    sourceNodeId: 'topic-1',
    importSource: { sourceKind: 'pdf', sourceLocator: 'foliole-asset://attachment/pdf-hash' }
  });
  loadNodePdfCompressionSource.mockResolvedValue({ has_original_backup: true, status: 'ready' });
  renderWithLocalization(<Menu nodeId="topic-1" />);
  const restore = await screen.findByRole('menuitem', { name: 'Replace PDF…' });
  fireEvent.click(restore);
  await waitFor(() => expect(replaceNodePdf).toHaveBeenCalledWith('topic-1', 'en'));
});

it('offers to fix the capture of the web page the right-clicked topic came from', async () => {
  loadRuntimeNodeSourceDetails.mockResolvedValue({
    sourceNodeId: 'topic-1',
    importSource: { sourceKind: 'html', sourceLocator: 'https://example.com/a' }
  });
  clearWebPageRepairRequest();
  renderWithLocalization(<Menu nodeId="topic-1" />);
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Fix page capture…' }));
  expect(useWebPageRepairRequest.getState().pending).toEqual({ kind: 'article', url: 'https://example.com/a' });
  expect(screen.queryByText('Export PDF…')).not.toBeInTheDocument();
});

it('offers the fix for a right-clicked topic that holds only the link of a page that could not be read', async () => {
  loadRuntimeNodeSourceDetails.mockResolvedValue({
    sourceNodeId: 'topic-1',
    importSource: { sourceKind: 'text', sourceLocator: 'clipboard://text/x', sourceName: 'https://example.com/a' }
  });
  loadWorkspaceNodeDocumentFromRuntime.mockResolvedValue({ content: 'https://example.com/a' });
  clearWebPageRepairRequest();
  renderWithLocalization(<Menu nodeId="topic-1" />);
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Fix page capture…' }));
  expect(useWebPageRepairRequest.getState().pending).toEqual({ kind: 'article', url: 'https://example.com/a' });
});
