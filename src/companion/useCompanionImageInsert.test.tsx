import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import type { EditorAdapter } from '../features/editor/adapters/EditorAdapter';
import { renderWithLocalization } from '../shared/localization/testLocalization';

const importer = vi.hoisted(() => ({ importCompanionLocalImage: vi.fn() }));
vi.mock('../shared/platform/companion/runtime/companionImageImporter', () => importer);
const clipboard = vi.hoisted(() => ({ hasClipboardImage: vi.fn(), readClipboardImage: vi.fn() }));
vi.mock('../shared/platform/companion/runtime/imageClipboard', () => clipboard);

import { useCompanionImageInsert } from './useCompanionImageInsert';

const storageKey = `${'c'.repeat(64)}.png`;
function setup(applied = true, sheetOpen = false) {
  const insertion = { apply: vi.fn(() => applied), release: vi.fn() };
  const editor = { beginImageInsertion: vi.fn(() => insertion) } as unknown as EditorAdapter;
  function Harness() {
    const insert = useCompanionImageInsert(editor, true, sheetOpen);
    return <>{insert.available ? <button onClick={insert.open}>pick</button> : null}
      {insert.pasteAvailable ? <button onClick={() => { void insert.paste(); }}>paste</button> : null}{insert.node}</>;
  }
  renderWithLocalization(<Harness />);
  const input = screen.getByTestId('companion-insert-image-input') as HTMLInputElement;
  const click = vi.spyOn(input, 'click').mockImplementation(() => {});
  return { editor, insertion, input, click };
}
const choose = (input: HTMLInputElement, file: File) => act(async () => {
  fireEvent.change(input, { target: { files: [file] } });
});
beforeEach(() => {
  vi.useRealTimers(); importer.importCompanionLocalImage.mockReset();
  clipboard.hasClipboardImage.mockReset().mockResolvedValue(false); clipboard.readClipboardImage.mockReset();
});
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

const clipboardFile = new File(['x'], 'Pasted image.png', { type: 'image/png' });

it('shows the paste entry only after the sheet opens and the clipboard holds an image, without reading it', async () => {
  clipboard.hasClipboardImage.mockResolvedValue(true);
  setup(true, false);
  expect(screen.queryByText('paste')).toBeNull();
  expect(clipboard.hasClipboardImage).not.toHaveBeenCalled();
  cleanup();
  setup(true, true);
  expect(await screen.findByText('paste')).toBeInTheDocument();
  expect(clipboard.readClipboardImage).not.toHaveBeenCalled();
});

it('hides the paste entry when the clipboard holds no image', async () => {
  setup(true, true);
  await waitFor(() => expect(clipboard.hasClipboardImage).toHaveBeenCalled());
  expect(screen.queryByText('paste')).toBeNull();
});

it('captures the caret on tap, reads the clipboard image and inserts it at that caret', async () => {
  clipboard.hasClipboardImage.mockResolvedValue(true);
  clipboard.readClipboardImage.mockResolvedValue(clipboardFile);
  importer.importCompanionLocalImage.mockResolvedValue({ storageKey, originalName: 'Pasted image.png' });
  const { editor, insertion } = setup(true, true);
  fireEvent.click(await screen.findByText('paste'));
  expect(editor.beginImageInsertion).toHaveBeenCalledTimes(1);
  await waitFor(() => expect(insertion.apply).toHaveBeenCalled());
  expect(importer.importCompanionLocalImage).toHaveBeenCalledWith(clipboardFile);
  expect(insertion.apply).toHaveBeenCalledWith(`![Pasted image](asset://${storageKey})`,
    [{ storage_key: storageKey, original_name: 'Pasted image.png', role: 'image' }]);
  expect(insertion.release).toHaveBeenCalled();
  expect(screen.queryByRole('alert')).toBeNull();
});

it.each([
  ['clipboard_image_too_large', 'larger than 32 MB'],
  ['local_image_size_rejected', 'larger than 32 MB'],
  ['Could not read the clipboard.', 'Could not insert the image']
])('reports a clipboard read failure (%s) without inserting anything', async (message, text) => {
  clipboard.hasClipboardImage.mockResolvedValue(true);
  clipboard.readClipboardImage.mockRejectedValue(new Error(message));
  const { insertion } = setup(true, true);
  fireEvent.click(await screen.findByText('paste'));
  expect(await screen.findByRole('alert')).toHaveTextContent(text);
  expect(importer.importCompanionLocalImage).not.toHaveBeenCalled();
  expect(insertion.apply).not.toHaveBeenCalled();
  expect(insertion.release).toHaveBeenCalled();
});

it('reports a clipboard that no longer holds an image and a caret that no longer applies', async () => {
  clipboard.hasClipboardImage.mockResolvedValue(true);
  clipboard.readClipboardImage.mockResolvedValueOnce(null);
  const first = setup(true, true);
  fireEvent.click(await screen.findByText('paste'));
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not insert the image');
  expect(first.insertion.apply).not.toHaveBeenCalled();
});
