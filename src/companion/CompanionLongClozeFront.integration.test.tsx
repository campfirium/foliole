import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const native = vi.hoisted(() => ({ resolve: vi.fn() }));
vi.mock('@capacitor/core', async () => {
  const { createCompanionNativeSyncStub } = await import('../shared/platform/companion/runtime/companionNativeSync.testSupport');
  return { Capacitor: { getPlatform: () => 'android', isNativePlatform: () => true, isPluginAvailable: () => false, convertFileSrc: (url: string) => url },
    registerPlugin: () => ({ ...createCompanionNativeSyncStub(), resolveAttachmentResource: native.resolve }) };
});

import { toWorkspaceNativeNodeVersion } from '../../lib/core/database/workspaceNodeSyncVersion';
import { applySyncNodesWithDbPort } from '../../lib/core/sync/syncNodeApplyExecutor';
import { MouseGestureSettingsProvider } from '../features/settings/context/MouseGestureSettingsProvider';
import { renderWithLocalization } from '../shared/localization/testLocalization';
import { editableNode } from '../shared/platform/companion/editing/companionContentEditingStable.testSupport';
import { createSearchLibrary } from '../shared/platform/companion/runtime/companionSearchSnapshot.testSupport';
import { loadCompanionWorkspaceNode } from '../shared/platform/companion/runtime/companionWorkspaceNodeStore';
import { getIosCompanionDatabaseOwner } from '../shared/platform/companion/runtime/iosCompanionDatabaseBootstrap';
import { loadCompanionWorkspaceSyncState } from '../shared/platform/companionWorkspaceSync';
import { AppConfirmationProvider } from '../shared/ui/AppConfirmationProvider';

import { CompanionArticleDocument } from './CompanionArticleDocument';
import { CompanionReadingClozeLayers } from './CompanionFormulaClozeLayer';
import { drawImageClozeMask, installImageClozePointerEvents } from './companionImageCloze.testSupport';
import { CompanionReadingActivity } from './companionReadingActivity';
import { installReadingRangeGeometry } from './companionReadingPages.testSupport';
import type { CompanionShellModel } from './CompanionShell';
import { handleCompanionAndroidBack } from './useCompanionAndroidBack';
import type { useCompanionWorkspaceSync } from './useCompanionWorkspaceSync';

const hash = 'b'.repeat(64);
const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aB9sAAAAASUVORK5CYII=';
const content = `![Diagram](asset://${hash}.png)\n\n$$\nE = mc^2\n$$\n\n${'Context. '.repeat(70)}`.trim();
const question = 'This cloze would have a very long question';
let library: Awaited<ReturnType<typeof createSearchLibrary>>;
let restoreGeometry: () => void;

beforeEach(async () => {
  window.localStorage.clear();
  restoreGeometry = installReadingRangeGeometry();
  vi.stubGlobal('PointerEvent', installImageClozePointerEvents());
  HTMLElement.prototype.setPointerCapture = vi.fn();
  HTMLElement.prototype.hasPointerCapture = vi.fn(() => false);
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  vi.spyOn(HTMLImageElement.prototype, 'complete', 'get').mockReturnValue(true);
  vi.spyOn(HTMLImageElement.prototype, 'naturalWidth', 'get').mockReturnValue(400);
  vi.spyOn(HTMLImageElement.prototype, 'naturalHeight', 'get').mockReturnValue(200);
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, x: 0, y: 0, width: 400, height: 300, right: 400, bottom: 300, toJSON() {} });
  library = await createSearchLibrary(0);
  native.resolve.mockResolvedValue({ status: 'ready', resource_url: png });
  const version = await toWorkspaceNativeNodeVersion(editableNode({ content }), 'source', 'parent-version');
  await getIosCompanionDatabaseOwner().runWriter(db => applySyncNodesWithDbPort(db, [version], { enqueueSearchInvalidations: false }), { kind: 'business' });
});
afterEach(async () => { await library.close(); restoreGeometry(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

const items = () => library.database.prepare("SELECT id FROM nodes WHERE kind='item'").all() as { id: string }[];

async function mountArticle(refresh = vi.fn().mockResolvedValue(undefined)) {
  const workspace = { state: await loadCompanionWorkspaceSyncState(), refreshAfterMutation: refresh } as unknown as ReturnType<typeof useCompanionWorkspaceSync>;
  return renderWithLocalization(<MouseGestureSettingsProvider><AppConfirmationProvider><CompanionReadingClozeLayers
    activity={new CompanionReadingActivity('topic', () => {})} nodeId="topic" content={content} versionId="parent-version" workspaceSync={workspace}>
    <CompanionArticleDocument content={content} nodeId="topic" />
  </CompanionReadingClozeLayers></AppConfirmationProvider></MouseGestureSettingsProvider>);
}

async function drawOnImage(view: Awaited<ReturnType<typeof mountArticle>>) {
  const image = await waitFor(() => {
    const value = view.container.querySelector<HTMLImageElement>('.cm-md-image-element');
    expect(value?.src).toBe(png); return value!;
  });
  fireEvent.load(image);
  fireEvent.click(image);
  await screen.findByRole('dialog');
  fireEvent.load(screen.getByAltText('Original image'));
  drawImageClozeMask();
  return { save: 'Confirm', mask: 'Mask 1' };
}

async function drawOnFormula(view: Awaited<ReturnType<typeof mountArticle>>) {
  const widget = await waitFor(() => {
    const value = view.container.querySelector<HTMLElement>('.cm-md-math-widget-block .katex');
    expect(value).toBeTruthy(); return value!;
  });
  fireEvent.click(widget);
  await screen.findByRole('dialog', { name: 'Formula cloze' });
  const surface = screen.getByTestId('formula-cloze-surface');
  fireEvent.pointerDown(surface, { pointerId: 7, button: 0, clientX: 40, clientY: 40 });
  fireEvent.pointerMove(surface, { pointerId: 7, clientX: 200, clientY: 200 });
  fireEvent.pointerUp(surface, { pointerId: 7, clientX: 200, clientY: 200 });
  return { save: 'Create', mask: 'Cloze 1' };
}

it.each([['image', drawOnImage], ['formula', drawOnFormula]] as const)('asks before a long %s cloze, keeps the drawing on cancel, and creates it on demand', async (_kind, draw) => {
  const view = await mountArticle();
  const { save, mask } = await draw(view);
  fireEvent.click(screen.getByRole('button', { name: save }));
  fireEvent.click(within(await screen.findByRole('dialog', { name: question })).getByRole('button', { name: 'Cancel' }));
  await waitFor(() => expect(screen.queryByRole('dialog', { name: question })).not.toBeInTheDocument());
  expect(items()).toEqual([]);
  expect(screen.getByLabelText(mask)).toBeInTheDocument();

  fireEvent.click(await screen.findByRole('button', { name: save }));
  fireEvent.click(within(await screen.findByRole('dialog', { name: question })).getByRole('button', { name: 'Create anyway' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(items()).toHaveLength(1);
  expect((await loadCompanionWorkspaceNode(items()[0]!.id))?.content).toBe(content);
});

it('does not ask again when a confirmed creation only has to refresh', async () => {
  const view = await mountArticle(vi.fn().mockRejectedValueOnce(new Error('refresh')).mockResolvedValue(undefined));
  const { save } = await drawOnFormula(view);
  fireEvent.click(screen.getByRole('button', { name: save }));
  fireEvent.click(await screen.findByRole('button', { name: 'Create anyway' }));
  await screen.findByRole('alert');
  fireEvent.click(screen.getByRole('button', { name: save }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(items()).toHaveLength(1);
});

it('closes only the question with the Android back button', async () => {
  const view = await mountArticle();
  const { save, mask } = await drawOnFormula(view);
  fireEvent.click(screen.getByRole('button', { name: save }));
  await screen.findByRole('dialog', { name: question });
  await act(async () => { handleCompanionAndroidBack({ isCaptureSheetOpen: false } as CompanionShellModel); });
  await waitFor(() => expect(screen.queryByRole('dialog', { name: question })).not.toBeInTheDocument());
  expect(screen.getByLabelText(mask)).toBeInTheDocument();
  expect(items()).toEqual([]);
});
