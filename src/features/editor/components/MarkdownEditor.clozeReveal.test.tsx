import { act, render, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

import { LocalizationProvider } from '../../../shared/localization/LocalizationProvider';
import { registerFormulaClozeEditorPresentation, unregisterFormulaClozeEditorPresentation } from '../../formula-cloze/model/formulaClozePresentation';
import { registerImageClozeEditorPresentation, unregisterImageClozeEditorPresentation } from '../../image-cloze/model/imageClozePresentation';
import { MouseGestureSettingsProvider } from '../../settings/context/MouseGestureSettingsProvider';
import { resolveClozeMaskState } from '../model/clozeRevealChange';
import { MARKDOWN_IMAGE_PREVIEW_EVENT, type MarkdownImagePreviewRequest } from '../model/markdownImagePreview';

vi.mock('../../../shared/platform/runtimeInvoke', () => ({
  getRuntimeInvoke: vi.fn(() => async (command: string, args: { storage_key?: string }) =>
    command === 'resolve_attachment_resource'
      ? { status: 'ready', resource_url: `foliole-asset://attachment/${args.storage_key}`, mime_type: 'image/png' }
      : { intrinsic_size: null })
}));

import { MarkdownEditor } from './MarkdownEditor';

const hash = 'a'.repeat(64);
const region = { attachmentId: hash, height: 0.2, id: 'region-1', width: 0.3, x: 0.1, y: 0.2 };
const rect = { height: 0.4, width: 0.3, x: 0.1, y: 0.2 };

function showImageCard(nodeId: string, revealed: boolean) {
  registerImageClozeEditorPresentation(nodeId, {
    canCreate: false, isReviewItem: true, focusRegionId: null, regions: [region], ...resolveClozeMaskState([region.id], revealed)
  });
}

function showFormulaCard(revealed: boolean) {
  registerFormulaClozeEditorPresentation('node-1', {
    canCreate: false, matchByFormulaText: true, ...resolveClozeMaskState(['region-1'], revealed),
    regions: [{ display: 'inline', fallbackRect: rect, formulaSource: '$E=mc^2$', id: 'region-1', occurrenceKey: 'inline:0:8:E=mc^2',
      selection: { algorithm: 'katex-dom-leaf-v1', fallbackRect: rect, leaves: [{ path: [0], structureFingerprint: 'mord', textFingerprint: 'E=mc2' }] } }]
  });
}

function editor(nodeId: string, value: string) {
  return <LocalizationProvider><MouseGestureSettingsProvider>
    <MarkdownEditor displayMode="preview" nodeId={nodeId} onChange={vi.fn()} readOnly value={value} />
  </MouseGestureSettingsProvider></LocalizationProvider>;
}

afterEach(() => {
  for (const id of ['node-1', 'node-2']) {
    unregisterImageClozeEditorPresentation(id);
    unregisterFormulaClozeEditorPresentation(id);
  }
});

it('opens an image mask without rebuilding the image and draws the next card closed', async () => {
  showImageCard('node-1', false);
  const view = render(editor('node-1', `![Cover](asset://${hash}.png)`));
  const mask = () => view.container.querySelector<HTMLElement>('.cm-md-image-cloze-region');
  await waitFor(() => expect(mask()).toHaveAttribute('data-region-state', 'hidden'));
  const image = view.container.querySelector('.cm-md-image-element');
  expect(image).not.toBeNull();
  const closedMask = mask();

  act(() => showImageCard('node-1', true));
  expect(view.container.querySelector('.cm-md-image-element')).toBe(image);
  expect(mask()).toBe(closedMask);
  expect(mask()).toHaveAttribute('data-region-state', 'outlined');
  expect(mask()).toHaveAttribute('data-cloze-revealing', 'true');

  showImageCard('node-2', false);
  view.rerender(editor('node-2', `![Next](asset://${hash}.png)`));
  await waitFor(() => expect(mask()).toHaveAttribute('data-region-state', 'hidden'));
  expect(mask()).not.toHaveAttribute('data-cloze-revealing');
});

it('zooms into the opened image after a reveal', async () => {
  showImageCard('node-1', false);
  const view = render(editor('node-1', `![Cover](asset://${hash}.png)`));
  const trigger = await waitFor(() => {
    const button = view.container.querySelector<HTMLButtonElement>('.cm-md-image-preview-trigger');
    expect(button).not.toBeNull();
    return button!;
  });
  act(() => showImageCard('node-1', true));
  let request: MarkdownImagePreviewRequest | undefined;
  const capture = (event: Event) => {
    event.stopPropagation();
    request = (event as CustomEvent<MarkdownImagePreviewRequest>).detail;
  };
  window.addEventListener(MARKDOWN_IMAGE_PREVIEW_EVENT, capture, { capture: true });
  view.container.querySelector('.cm-md-image-element')?.setAttribute('src', 'data:image/png;base64,AA==');
  trigger.click();
  window.removeEventListener(MARKDOWN_IMAGE_PREVIEW_EVENT, capture, { capture: true });
  expect(request?.presentation).toMatchObject({ hiddenRegionIds: [], outlinedRegionIds: ['region-1'] });
});

it('opens a formula mask without rebuilding the formula', async () => {
  showFormulaCard(false);
  const view = render(editor('node-1', '$E=mc^2$'));
  const mask = () => view.container.querySelector<HTMLElement>('.cm-md-formula-cloze-region');
  await waitFor(() => expect(mask()).toHaveAttribute('data-md-formula-region-hidden', 'true'));
  const closedMask = mask();
  act(() => showFormulaCard(true));
  expect(mask()).toBe(closedMask);
  expect(mask()).toHaveAttribute('data-md-formula-region-hidden', 'false');
  expect(mask()).toHaveAttribute('data-md-formula-region-outlined', 'true');
  expect(mask()).toHaveAttribute('data-cloze-revealing', 'true');
});
