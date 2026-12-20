import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

import type { FormulaClozeCreatePayload } from '../../features/formula-cloze/model/formulaCloze';
import { FORMULA_CLOZE_CREATE_EVENT } from '../../features/formula-cloze/model/formulaClozeEvents';
import { IMAGE_CLOZE_CREATE_EVENT } from '../../features/image-cloze/model/imageClozeEvents';
import { APP_SETTINGS_STORAGE_KEYS } from '../../shared/config/appSettings';
import { renderWithLocalization } from '../../shared/localization/testLocalization';
import { AppConfirmationProvider } from '../../shared/ui/AppConfirmationProvider';

import { useFormulaClozeEventBridge } from './useFormulaClozeEventBridge';
import { useImageClozeEventBridge } from './useImageClozeEventBridge';

const image = '![Cover](asset://hash-1.png)';
const formula = '$E=mc^2$';
const longContent = `${image}\n\n${formula}\n\n${'Context. '.repeat(70)}`.trim();
const createImage = vi.fn(async () => ['image-item']);
const createFormula = vi.fn(async () => 'formula-item');
let content = longContent;

function Bridges({ activeNodeId }: { activeNodeId: string }) {
  const shared = { activeNodeId, editorRef: { current: { getContent: () => content } } as never, flushPendingEditorDraft: () => false };
  useImageClozeEventBridge({ ...shared, createImageClozeNodes: createImage, deleteImageClozeRegion: vi.fn(), nodesById: {} });
  useFormulaClozeEventBridge({ ...shared, createFormulaClozeNode: createFormula });
  return null;
}

const view = (activeNodeId = 'node-1') => <AppConfirmationProvider><Bridges activeNodeId={activeNodeId} /></AppConfirmationProvider>;

function draw(kind: 'image' | 'formula') {
  const source = kind === 'image' ? image : formula;
  const from = content.indexOf(source);
  const range = { from, to: from + source.length };
  const formulaDetail = { display: 'inline', formulaRange: range, formulaSource: formula, occurrenceKey: 'inline:key' } as FormulaClozeCreatePayload;
  act(() => {
    window.dispatchEvent(kind === 'image'
      ? new CustomEvent(IMAGE_CLOZE_CREATE_EVENT, { detail: { attachmentId: 'hash-1', imageRange: range, regions: [] } })
      : new CustomEvent(FORMULA_CLOZE_CREATE_EVENT, { detail: formulaDetail }));
  });
}

beforeEach(() => {
  window.localStorage.clear();
  vi.clearAllMocks();
  content = longContent;
});

it.each([['image', createImage], ['formula', createFormula]] as const)('stops a long %s cloze until it is confirmed', async (kind, create) => {
  renderWithLocalization(view());
  draw(kind);
  await screen.findByRole('dialog', { name: 'This cloze would have a very long question' });
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(create).not.toHaveBeenCalled();

  draw(kind);
  fireEvent.click(await screen.findByRole('button', { name: 'Create anyway' }));
  await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
  expect((create.mock.calls[0] as unknown[])[0]).toBe('node-1');
  expect((create.mock.calls[0] as unknown[])[2]).toEqual({ promptContent: longContent, revealContent: kind === 'image' ? image : formula });
});

it.each([['image', createImage], ['formula', createFormula]] as const)('creates a %s cloze at once when its front is short or the guard is off', async (kind, create) => {
  renderWithLocalization(view());
  content = `${image}\n\n${formula}`;
  draw(kind);
  await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
  content = longContent;
  window.localStorage.setItem(APP_SETTINGS_STORAGE_KEYS.longClozeFrontGuardMode, 'off');
  draw(kind);
  await waitFor(() => expect(create).toHaveBeenCalledTimes(2));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

it.each(['topic', 'text'])('does not create from a stale drawing when the %s changed behind the question', async changed => {
  const ui = renderWithLocalization(view());
  draw('image');
  const confirm = await screen.findByRole('button', { name: 'Create anyway' });
  if (changed === 'topic') ui.rerender(view('node-2'));
  else content = `New start. ${longContent}`;
  await act(async () => { fireEvent.click(confirm); });
  expect(createImage).not.toHaveBeenCalled();
});
