import { createEvent, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeAll, expect, it, vi } from 'vitest';

import { renderWithLocalization } from '../localization/testLocalization';
import { preloadTranslationCatalog } from '../localization/translations';

import {
  AppDropdownMenu,
  AppDropdownMenuCheckItem,
  AppDropdownMenuContent,
  AppDropdownMenuLabel,
  AppDropdownMenuSeparator,
  AppDropdownMenuTrigger,
  AppSelectionDropdownMenu,
  AppSelectionDropdownMenuItem
} from './DropdownMenu';

beforeAll(async () => {
  await preloadTranslationCatalog('en');
});

it('prevents selection-safe menu items from stealing focus on pointer down', () => {
  renderWithLocalization(
    <AppSelectionDropdownMenu left={40} onClose={() => undefined} preserveAnnotationToolbar top={56}>
      <AppSelectionDropdownMenuItem>Highlight</AppSelectionDropdownMenuItem>
    </AppSelectionDropdownMenu>
  );

  const item = screen.getByRole('menuitem', { name: 'Highlight' });
  expect(item.closest('[data-annotation-toolbar="true"]')).not.toBeNull();
  const pointerDown = createEvent.pointerDown(item);
  fireEvent(item, pointerDown);
  expect(pointerDown.defaultPrevented).toBe(true);

  const mouseDown = createEvent.mouseDown(item);
  fireEvent(item, mouseDown);
  expect(mouseDown.defaultPrevented).toBe(true);
});

it('closes selection-safe menu on escape', () => {
  const onClose = vi.fn();

  renderWithLocalization(
    <AppSelectionDropdownMenu left={40} onClose={onClose} top={56}>
      <AppSelectionDropdownMenuItem>Highlight</AppSelectionDropdownMenuItem>
    </AppSelectionDropdownMenu>
  );

  fireEvent.keyDown(window, { key: 'Escape' });
  expect(onClose).toHaveBeenCalledTimes(1);
});

it('lets passthrough selection menus close without stealing the outside pointer target', () => {
  const onClose = vi.fn();
  const onPointerDown = vi.fn();

  renderWithLocalization(
    <>
      <button onPointerDown={onPointerDown} type="button">Editor target</button>
      <AppSelectionDropdownMenu left={40} onClose={onClose} outsidePointerMode="passthrough" top={56}>
        <AppSelectionDropdownMenuItem>Lookup</AppSelectionDropdownMenuItem>
      </AppSelectionDropdownMenu>
    </>
  );

  expect(document.querySelector('.fixed.inset-0.z-workspace-overlay')).toBeNull();

  fireEvent.pointerDown(screen.getByRole('button', { name: 'Editor target' }));

  expect(onClose).toHaveBeenCalledTimes(1);
  expect(onPointerDown).toHaveBeenCalledTimes(1);
});

it('uses the shared floating item token for hover and focus states', () => {
  renderWithLocalization(
    <AppSelectionDropdownMenu left={40} onClose={() => undefined} top={56}>
      <AppSelectionDropdownMenuItem>Highlight</AppSelectionDropdownMenuItem>
    </AppSelectionDropdownMenu>
  );

  const item = screen.getByRole('menuitem', { name: 'Highlight' });
  expect(item.className).toContain('focus:bg-[var(--app-floating-item-hover-bg)]');
  expect(item.className).toContain('hover:bg-[var(--app-floating-item-hover-bg)]');
  expect(item.className).not.toContain('--role-selection-surface');
});

it('renders menus above tooltip-level floating surfaces', () => {
  renderWithLocalization(
    <AppSelectionDropdownMenu left={40} onClose={() => undefined} top={56}>
      <AppSelectionDropdownMenuItem>Highlight</AppSelectionDropdownMenuItem>
    </AppSelectionDropdownMenu>
  );

  const menu = screen.getByRole('menu', { name: 'Selection commands' });
  expect(menu.className).toContain('z-dropdown');
  expect(menu.className).toContain('shadow-popover');
  expect(menu.className).toContain('bg-[var(--app-floating-surface-bg)]');
  expect(menu.className).not.toContain('color-mix');
});

it('uses shared dropdown styling for grouped checked menu items', () => {
  render(
    <AppDropdownMenu open>
      <AppDropdownMenuTrigger>Sort</AppDropdownMenuTrigger>
      <AppDropdownMenuContent>
        <AppDropdownMenuLabel>Sort by</AppDropdownMenuLabel>
        <AppDropdownMenuCheckItem checked>Date modified</AppDropdownMenuCheckItem>
        <AppDropdownMenuSeparator />
        <AppDropdownMenuCheckItem checked={false}>Name</AppDropdownMenuCheckItem>
      </AppDropdownMenuContent>
    </AppDropdownMenu>
  );

  const checkedItem = screen.getByRole('menuitem', { name: 'Date modified' });
  expect(checkedItem).toHaveAttribute('aria-checked', 'true');
  expect(checkedItem.className).toContain('text-ui-base');
  expect(checkedItem.className).toContain('data-[highlighted]:bg-[var(--app-floating-item-hover-bg)]');
  expect(screen.getByText('Sort by').className).toContain('text-ui-sm');
  expect(screen.getByText('Sort by').className).toContain('text-foreground/45');
  expect(screen.getByRole('separator').className).toContain('var(--app-floating-divider-color)');
});


it('leaves focus at the target chosen by a menu that cancels automatic return', async () => {
  render(
    <>
      <button type="button">Editor target</button>
      <AppDropdownMenu>
        <AppDropdownMenuTrigger>Actions</AppDropdownMenuTrigger>
        <AppDropdownMenuContent onCloseAutoFocus={event => {
          event.preventDefault();
          screen.getByRole('button', { name: 'Editor target' }).focus();
        }}>
          <AppDropdownMenuCheckItem checked={false}>Move</AppDropdownMenuCheckItem>
        </AppDropdownMenuContent>
      </AppDropdownMenu>
    </>
  );
  const trigger = screen.getByRole('button', { name: 'Actions' });
  fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false });
  expect(screen.getByRole('menu')).toBeVisible();
  fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
  expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  await waitFor(() => expect(screen.getByRole('button', { name: 'Editor target' })).toHaveFocus());
});

it('shifts a selection menu back inside the window when it would run past the bottom edge', () => {
  const rect = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ width: 200, height: 300 } as DOMRect);
  try {
    renderWithLocalization(
      <AppSelectionDropdownMenu left={40} onClose={() => undefined} top={window.innerHeight - 20}>
        <AppSelectionDropdownMenuItem>Mark all read</AppSelectionDropdownMenuItem>
      </AppSelectionDropdownMenu>
    );
    const menu = screen.getByRole('menu');
    expect(menu.style.top).toBe(`${window.innerHeight - 300 - 8}px`);
    expect(menu.style.left).toBe('40px');
  } finally {
    rect.mockRestore();
  }
});
