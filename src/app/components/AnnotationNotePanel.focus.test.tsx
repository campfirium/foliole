import { fireEvent, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

import { renderWithLocalization } from '../../shared/localization/testLocalization';

import { AnnotationNotePanel } from './AnnotationNotePanel';

it('focuses the annotation editor when it opens', () => {
  renderWithLocalization(
    <AnnotationNotePanel
      draft=""
      left={12}
      onClose={vi.fn()}
      onChange={vi.fn()}
      top={24}
    />
  );

  const textarea = screen.getByPlaceholderText('Add an annotation...');
  expect(textarea).toHaveFocus();
});

it('closes the annotation note panel on Escape', () => {
  const onClose = vi.fn();
  renderWithLocalization(
    <AnnotationNotePanel
      draft=""
      left={12}
      onClose={onClose}
      onChange={vi.fn()}
      top={24}
    />
  );

  fireEvent.keyDown(window, { key: 'Escape' });

  expect(onClose).toHaveBeenCalledTimes(1);
});
