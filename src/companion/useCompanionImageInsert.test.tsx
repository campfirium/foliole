import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import type { EditorAdapter } from '../features/editor/adapters/EditorAdapter';
import { renderWithLocalization } from '../shared/localization/testLocalization';

const importer = vi.hoisted(() => ({ importCompanionLocalImage: vi.fn() }));
vi.mock('../shared/platform/companion/runtime/companionImageImporter', () => importer);

import { useCompanionImageInsert } from './useCompanionImageInsert';

const storageKey = `${'c'.repeat(64)}.png`;
function setup(applied = true) {
  const insertion = { apply: vi.fn(() => applied), release: vi.fn() };
  const editor = { beginImageInsertion: vi.fn(() => insertion) } as unknown as EditorAdapter;
  function Harness() {
    const insert = useCompanionImageInsert(editor, true);
    return <>{insert.available ? <button onClick={insert.open}>pick</button> : null}{insert.node}</>;
  }
  renderWithLocalization(<Harness />);
  const input = screen.getByTestId('companion-insert-image-input') as HTMLInputElement;
  const click = vi.spyOn(input, 'click').mockImplementation(() => {});
  return { editor, insertion, input, click };
}
const choose = (input: HTMLInputElement, file: File) => act(async () => {
  fireEvent.change(input, { target: { files: [file] } });
});
beforeEach(() => { vi.useRealTimers(); importer.importCompanionLocalImage.mockReset(); });
afterEach(() => vi.restoreAllMocks());

it('captures the caret in the tap handler, opens the image picker and inserts the stored image there', async () => {
  importer.importCompanionLocalImage.mockResolvedValue({ storageKey, originalName: 'My [photo].png' });
  const { editor, insertion, input, click } = setup();
  fireEvent.click(screen.getByText('pick'));
  expect(editor.beginImageInsertion).toHaveBeenCalledTimes(1);
  expect(click).toHaveBeenCalledTimes(1);
  expect(input.accept).toBe('image/*');
  await choose(input, new File(['x'], 'My [photo].png', { type: 'image/png' }));
  expect(insertion.apply).toHaveBeenCalledWith(`![My  photo](asset://${storageKey})`,
    [{ storage_key: storageKey, original_name: 'My [photo].png', role: 'image' }]);
  expect(insertion.release).toHaveBeenCalled();
  expect(screen.queryByRole('alert')).toBeNull();
});

it('inserts nothing and keeps the page quiet when the picker is dismissed', async () => {
  const { insertion, input } = setup();
  fireEvent.click(screen.getByText('pick'));
  await act(async () => { fireEvent.change(input, { target: { files: [] } }); });
  expect(importer.importCompanionLocalImage).not.toHaveBeenCalled();
  expect(insertion.apply).not.toHaveBeenCalled();
  expect(insertion.release).toHaveBeenCalled();
  expect(screen.queryByRole('alert')).toBeNull();
});

it('reports an oversized image without inserting any markdown', async () => {
  importer.importCompanionLocalImage.mockRejectedValue(new Error('local_image_size_rejected'));
  const { insertion, input } = setup();
  fireEvent.click(screen.getByText('pick'));
  await choose(input, new File(['x'], 'big.png', { type: 'image/png' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('larger than 32 MB');
  expect(insertion.apply).not.toHaveBeenCalled();
  expect(insertion.release).toHaveBeenCalled();
});

it('reports a failed import and a caret that moved away while the image was stored', async () => {
  importer.importCompanionLocalImage.mockRejectedValueOnce(new Error('remote_image_type_rejected'));
  const first = setup();
  fireEvent.click(screen.getByText('pick'));
  await choose(first.input, new File(['x'], 'a.png'));
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not insert the image');
  expect(first.insertion.apply).not.toHaveBeenCalled();
});

it('tells the user when the insertion point no longer applies', async () => {
  importer.importCompanionLocalImage.mockResolvedValue({ storageKey, originalName: 'a.png' });
  const { insertion, input } = setup(false);
  fireEvent.click(screen.getByText('pick'));
  await choose(input, new File(['x'], 'a.png'));
  await waitFor(() => expect(insertion.apply).toHaveBeenCalled());
  expect(await screen.findByRole('alert')).toBeInTheDocument();
});

it('offers no entry when the editor cannot take an image', () => {
  function Harness() { return <>{useCompanionImageInsert({} as EditorAdapter, true).available ? 'yes' : 'no'}</>; }
  render(<Harness />);
  expect(screen.getByText('no')).toBeInTheDocument();
});
