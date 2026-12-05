import { fireEvent, screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

import { renderWithLocalization } from '../../shared/localization/testLocalization';

import { DiveSettingsDialog } from './DiveSettingsDialog';

const repository = vi.hoisted(() => ({ loadTarget: vi.fn(), saveTarget: vi.fn() }));
vi.mock('../../shared/platform/desktop/diveRepository', () => ({ getDiveRepository: () => repository }));

it('turns Deep Dive on and saves a target date with the default duration', async () => {
  repository.loadTarget.mockResolvedValue(null);
  repository.saveTarget.mockReset().mockResolvedValue(null);
  const onClose = vi.fn();
  renderWithLocalization(<DiveSettingsDialog diveId="dive" onClose={onClose} />);
  expect(screen.getByRole('dialog', { name: 'Deep Dive' })).toBeVisible();
  const toggle = screen.getByRole('switch', { name: 'Deep Dive' });
  await waitFor(() => expect(toggle).toBeEnabled());
  expect(toggle).not.toBeChecked();
  expect(screen.getByLabelText('Target date')).toBeDisabled();
  expect(screen.getByLabelText('Preparation days')).toBeDisabled();
  expect(screen.getByText('We recommend 21 days to balance effective review with your study workload.')).toBeVisible();

  fireEvent.click(toggle);
  expect(screen.getByLabelText('Preparation days')).toBeEnabled();
  expect(screen.getByLabelText('Preparation days')).toHaveValue(21);
  expect(screen.getByText('Choose a date')).toBeVisible();
  const save = screen.getByRole('button', { name: 'Save' });
  expect(save).toBeDisabled();

  fireEvent.change(screen.getByLabelText('Target date'), { target: { value: '2027-01-15' } });
  expect(screen.getByText('Jan 15, 2027')).toBeVisible();
  fireEvent.click(save);
  expect(repository.saveTarget).toHaveBeenCalledWith('dive', { targetDate: '2027-01-15', leadDays: 21 });
  await waitFor(() => expect(onClose).toHaveBeenCalled());
});

it('shows the stored target, blocks an empty duration and turns Deep Dive off', async () => {
  repository.loadTarget.mockResolvedValue({ targetDate: '2027-01-15', leadDays: 7 });
  repository.saveTarget.mockReset().mockResolvedValue(null);
  renderWithLocalization(<DiveSettingsDialog diveId="dive" onClose={vi.fn()} />);
  await waitFor(() => expect(screen.getByLabelText('Target date')).toHaveValue('2027-01-15'));
  expect(screen.getByRole('switch', { name: 'Deep Dive' })).toBeChecked();
  fireEvent.change(screen.getByLabelText('Preparation days'), { target: { value: '' } });
  expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();

  fireEvent.click(screen.getByRole('switch', { name: 'Deep Dive' }));
  expect(screen.getByLabelText('Target date')).toBeDisabled();
  expect(screen.getByLabelText('Target date')).toHaveValue('2027-01-15');
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  expect(repository.saveTarget).toHaveBeenCalledWith('dive', null);
});
