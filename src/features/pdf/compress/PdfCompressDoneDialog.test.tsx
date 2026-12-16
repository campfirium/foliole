import { fireEvent, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

import { renderWithLocalization } from '../../../shared/localization/testLocalization';

import { PdfCompressDoneDialog } from './PdfCompressDoneDialog';

const { revealPdfOriginalCopy } = vi.hoisted(() => ({ revealPdfOriginalCopy: vi.fn() }));
vi.mock('../../../shared/platform/desktop/pdfCompressActions', () => ({ revealPdfOriginalCopy }));

beforeEach(() => {
  revealPdfOriginalCopy.mockReset();
  revealPdfOriginalCopy.mockResolvedValue({ status: 'revealed' });
});

it('says where the original went and opens the folder only when asked', () => {
  const onClose = vi.fn();
  renderWithLocalization(<PdfCompressDoneDialog onClose={onClose} originalPath="/Downloads/Foliole Original Files/Alice.pdf" />);

  expect(screen.getByRole('dialog', { name: 'PDF compressed' }))
    .toHaveTextContent('The original PDF has been saved to Downloads/Foliole Original Files.');
  fireEvent.click(screen.getByRole('button', { name: 'Done' }));
  expect(revealPdfOriginalCopy).not.toHaveBeenCalled();
  expect(onClose).toHaveBeenCalledTimes(1);

  fireEvent.click(screen.getByRole('button', { name: 'Show in Folder' }));
  expect(revealPdfOriginalCopy).toHaveBeenCalledWith('/Downloads/Foliole Original Files/Alice.pdf');
  expect(onClose).toHaveBeenCalledTimes(2);
});
