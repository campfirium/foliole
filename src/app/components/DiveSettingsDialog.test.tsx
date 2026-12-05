import { fireEvent, screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

import { renderWithLocalization } from '../../shared/localization/testLocalization';

import { DiveSettingsDialog } from './DiveSettingsDialog';

const repository = vi.hoisted(() => ({ loadTarget: vi.fn(), saveTarget: vi.fn() }));
vi.mock('../../shared/platform/desktop/diveRepository', () => ({ getDiveRepository: () => repository }));

it('saves a target date with the default lead days', async () => {
  repository.loadTarget.mockResolvedValue(null);
  repository.saveTarget.mockResolvedValue(null);
  const onClose = vi.fn();
  renderWithLocalization(<DiveSettingsDialog diveId="dive" diveTitle="Exam" onClose={onClose} />);
  const save = screen.getByRole('button', { name: 'Save' });
  await waitFor(() => expect(save).toBeEnabled());
  expect(screen.getByLabelText('Days before the target date')).toBeDisabled();
  expect(screen.queryByRole('button', { name: 'Clear date' })).toBeNull();

  fireEvent.change(screen.getByLabelText('Target date'), { target: { value: '2027-01-15' } });
  expect(screen.getByLabelText('Days before the target date')).toHaveValue(21);
  fireEvent.click(save);
  expect(repository.saveTarget).toHaveBeenCalledWith('dive', { targetDate: '2027-01-15', leadDays: 21 });
  await waitFor(() => expect(onClose).toHaveBeenCalled());
});

it('shows the stored target, blocks invalid lead days and clears it', async () => {
  repository.loadTarget.mockResolvedValue({ targetDate: '2027-01-15', leadDays: 7 });
  repository.saveTarget.mockReset().mockResolvedValue(null);
  renderWithLocalization(<DiveSettingsDialog diveId="dive" diveTitle="Exam" onClose={vi.fn()} />);
  await waitFor(() => expect(screen.getByLabelText('Target date')).toHaveValue('2027-01-15'));
  fireEvent.change(screen.getByLabelText('Days before the target date'), { target: { value: '' } });
  expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'Clear date' }));
  expect(repository.saveTarget).toHaveBeenCalledWith('dive', null);
});
