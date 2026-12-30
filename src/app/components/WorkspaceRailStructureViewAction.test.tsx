import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

import { APP_COMMAND_IDS } from '../../shared/commands/ids';
import { renderWithLocalization } from '../../shared/localization/testLocalization';

import { useStructureViewStore } from './structure-view/structureViewStore';
import { RailActionGroup } from './WorkspaceRailActions';

afterEach(() => act(() => useStructureViewStore.setState({ canOpen: false })));

it('opens Structure View only while a text that has a structure is open', () => {
  const onRun = vi.fn();
  renderWithLocalization(<RailActionGroup
    ariaLabel="Top"
    items={[{
      id: 'system.structure-view', commandId: APP_COMMAND_IDS.toggleStructureView, section: 'top', order: 0,
      visible: true, source: 'system', iconId: 'StructureView', labelOverride: 'desktop.command.structureView'
    }]}
    onRun={onRun}
  />);
  const button = screen.getByRole<HTMLButtonElement>('button', { name: 'Structure View' });
  expect(button.disabled).toBe(true);

  act(() => useStructureViewStore.setState({ canOpen: true }));
  fireEvent.click(button);
  expect(onRun).toHaveBeenCalledWith(APP_COMMAND_IDS.toggleStructureView);
});
