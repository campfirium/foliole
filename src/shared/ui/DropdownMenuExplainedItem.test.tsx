import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';

import { AppDropdownMenuContent, AppDropdownMenuTrigger } from './DropdownMenu';
import { AppDropdownMenuExplainedItem } from './DropdownMenuExplainedItem';
import { AppDropdownMenu } from './DropdownMenuRoot';

function openMenu() {
  fireEvent.pointerDown(screen.getByRole('button', { name: 'Actions' }), { button: 0, ctrlKey: false });
}

it('shows the reason only after selecting the unavailable item and keeps the menu open', () => {
  render(
    <AppDropdownMenu>
      <AppDropdownMenuTrigger>Actions</AppDropdownMenuTrigger>
      <AppDropdownMenuContent>
        <AppDropdownMenuExplainedItem label="Split Topic" reason="Open a Topic to split it." />
      </AppDropdownMenuContent>
    </AppDropdownMenu>
  );

  openMenu();
  const item = screen.getByRole('menuitem', { name: 'Split Topic' });
  expect(item).toHaveAttribute('aria-disabled', 'true');
  expect(item).not.toHaveTextContent('Open a Topic to split it.');

  fireEvent.click(item);
  expect(screen.getByRole('menu')).toBeVisible();
  expect(screen.getByRole('status')).toHaveTextContent('Open a Topic to split it.');

  fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
  expect(screen.queryByRole('menu')).not.toBeInTheDocument();

  openMenu();
  expect(screen.getByRole('menuitem', { name: 'Split Topic' })).not.toHaveTextContent('Open a Topic to split it.');
});
