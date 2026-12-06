import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

import { renderWithLocalization } from '../../../shared/localization/testLocalization';
import { AppDialog, AppDialogContent, AppDialogTitle } from '../../../shared/ui';

import { AideSettingsSkillsPane } from './AideSettingsSkillsPane';

const runtime = vi.hoisted(() => ({
  listAssistantSkills: vi.fn(),
  manageAssistantSkill: vi.fn(),
  readAssistantSkill: vi.fn()
}));

vi.mock('../../../shared/platform/assistantSkillsRuntime', () => runtime);

const skills = [
  { description: 'Write the weekly report', enabled: true, hasOtherFiles: false, name: 'weekly-report' },
  { description: 'Take meeting notes', enabled: false, hasOtherFiles: true, name: 'meeting-notes' }
];

function renderPane() {
  return renderWithLocalization(
    <AppDialog open>
      <AppDialogContent>
        <AppDialogTitle>Aide settings</AppDialogTitle>
        <AideSettingsSkillsPane />
      </AppDialogContent>
    </AppDialog>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  runtime.listAssistantSkills.mockResolvedValue(skills);
});

it('lists skills with their state and warns about extra files and scripts', async () => {
  renderPane();

  expect(await screen.findByText('weekly-report')).toBeVisible();
  expect(screen.getByRole('switch', { name: 'Use skill weekly-report' })).toBeChecked();
  expect(screen.getByRole('switch', { name: 'Use skill meeting-notes' })).not.toBeChecked();
  expect(screen.getAllByText('This skill has other files or scripts. Aide cannot read or run them.')).toHaveLength(1);
});

it('switches a skill off and moves a skill to the trash', async () => {
  runtime.manageAssistantSkill.mockResolvedValueOnce({ state: 'enabledChanged' }).mockResolvedValueOnce({ state: 'deleted' });
  renderPane();

  fireEvent.click(await screen.findByRole('switch', { name: 'Use skill weekly-report' }));
  await waitFor(() => expect(runtime.manageAssistantSkill).toHaveBeenCalledWith({ action: 'setEnabled', enabled: false, name: 'weekly-report' }));

  fireEvent.click(screen.getByRole('button', { name: 'Move skill meeting-notes to Trash' }));
  await waitFor(() => expect(runtime.manageAssistantSkill).toHaveBeenCalledWith({ action: 'delete', name: 'meeting-notes' }));
  expect(runtime.listAssistantSkills).toHaveBeenCalledTimes(3);
});

it('edits a skill with the fingerprint it read, and says when the file changed elsewhere', async () => {
  runtime.readAssistantSkill.mockResolvedValue({ body: 'Old body', description: 'Old description', hash: 'h1', name: 'weekly-report' });
  runtime.manageAssistantSkill.mockResolvedValueOnce({ state: 'changed' }).mockResolvedValueOnce({ hash: 'h2', state: 'saved' });
  renderPane();

  fireEvent.click(await screen.findByRole('button', { name: 'Edit skill weekly-report' }));
  fireEvent.change(await screen.findByDisplayValue('Old body'), { target: { value: 'New body' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));

  expect(await screen.findByRole('alert')).toHaveTextContent('changed somewhere else');
  expect(runtime.manageAssistantSkill).toHaveBeenCalledWith({
    action: 'save', body: 'New body', description: 'Old description', expectedHash: 'h1', name: 'weekly-report'
  });

  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(screen.queryByDisplayValue('New body')).not.toBeInTheDocument());
});

it('says so when there are no skills', async () => {
  runtime.listAssistantSkills.mockResolvedValue([]);
  renderPane();
  expect(await screen.findByText('No skills yet.')).toBeVisible();
});
