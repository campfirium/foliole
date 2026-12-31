import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';

import { formatUnsupportedImportFiles } from '../../../lib/core/import/unsupportedImportFiles';
import { notifyFormalImportErrorUnsupported, notifyFormalImportUnsupported } from '../hooks/formalImportUnsupportedNotice';

import { FormalImportUnsupportedDialog } from './FormalImportUnsupportedDialog';

afterEach(cleanup);

it('names the refused files with the formats that entry accepts', async () => {
  render(<FormalImportUnsupportedDialog />);
  expect(screen.queryByRole('dialog')).toBeNull();

  act(() => notifyFormalImportUnsupported('file', ['book.azw3']));
  expect(await screen.findByText('book.azw3')).toBeTruthy();
  expect(screen.getByText(/ZIP packages that contain Markdown or HTML files/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Close' }));
  expect(screen.queryByText('book.azw3')).toBeNull();

  const bridged = new Error(`Error invoking remote method 'x': Error: ${formatUnsupportedImportFiles(['a "b".mobi'])}`);
  act(() => notifyFormalImportErrorUnsupported(bridged));
  expect(await screen.findByText('a "b".mobi')).toBeTruthy();
  expect(screen.getByText(/PNG, JPG/)).toBeTruthy();

  act(() => notifyFormalImportUnsupported('folder', ['notes.txt']));
  expect(await screen.findByText(/For TXT, EPUB, PDF, and ZIP files, use Import Files/)).toBeTruthy();
});
