import { fireEvent, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

import { renderWithLocalization } from '../../shared/localization/testLocalization';

import { ClozeGuardPanel } from './ClozeGuardPanel';

it('cancels the cloze guard panel on Escape', () => {
  const onCancel = vi.fn();
  renderWithLocalization(
    <ClozeGuardPanel
      left={16}
      onCancel={onCancel}
      onCreateCloze={vi.fn()}
      top={24}
    />
  );

  fireEvent.keyDown(window, { key: 'Escape' });

  expect(onCancel).toHaveBeenCalledTimes(1);
});

it('offers only to back out or to create the cloze anyway', () => {
  const onCancel = vi.fn();
  const onCreateCloze = vi.fn();
  renderWithLocalization(<ClozeGuardPanel left={16} onCancel={onCancel} onCreateCloze={onCreateCloze} top={24} />);

  expect(screen.queryByRole('button', { name: 'Highlight' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(onCancel).toHaveBeenCalledTimes(1);
  expect(onCreateCloze).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Create anyway' }));
  expect(onCreateCloze).toHaveBeenCalledTimes(1);
});
