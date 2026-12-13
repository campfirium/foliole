import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, expect, it, vi } from 'vitest';

import { onWindowKeydownCapture } from '../platform/keyboard';

import { AppDialog, AppDialogContent, AppDialogPortal, AppDialogTitle } from './Dialog';
import { AppDropdownMenu, AppDropdownMenuContent, AppDropdownMenuItem, AppDropdownMenuTrigger } from './DropdownMenu';
import { useDismissibleSurface } from './useDismissibleSurface';

afterEach(cleanup);

function Panel(props: { onClose: () => void }) {
  useDismissibleSurface({ onDismiss: props.onClose });
  return <div>panel</div>;
}

function Scene(props: { busy?: boolean; panelInside?: boolean }) {
  const [panel, setPanel] = useState(true);
  const [dialog, setDialog] = useState(false);
  const surface = panel ? <Panel onClose={() => setPanel(false)} /> : null;
  return (
    <>
      {props.panelInside ? null : surface}
      <button onClick={() => setDialog(true)} type="button">open</button>
      <AppDialog open={dialog} onOpenChange={setDialog}>
        <AppDialogPortal>
          <AppDialogContent aria-describedby={undefined} onEscapeKeyDown={(event) => { if (props.busy) event.preventDefault(); }}>
            <AppDialogTitle>dialog</AppDialogTitle>
            {props.panelInside ? surface : null}
          </AppDialogContent>
        </AppDialogPortal>
      </AppDialog>
    </>
  );
}

const pressEscape = () => fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });

it('closes a dialog before the panel that was open below it', async () => {
  const pageShortcut = vi.fn();
  const unlisten = onWindowKeydownCapture(pageShortcut);
  render(<Scene />);
  fireEvent.click(screen.getByText('open'));
  await screen.findByRole('dialog');

  pressEscape();
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(screen.getByText('panel')).toBeInTheDocument();
  expect(pageShortcut).not.toHaveBeenCalled();

  pressEscape();
  expect(screen.queryByText('panel')).not.toBeInTheDocument();
  unlisten();
});

it('closes a surface inside a dialog before the dialog', async () => {
  render(<Scene panelInside />);
  fireEvent.click(screen.getByText('open'));
  await screen.findByRole('dialog');

  pressEscape();
  expect(screen.queryByText('panel')).not.toBeInTheDocument();
  expect(screen.getByRole('dialog')).toBeInTheDocument();

  pressEscape();
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
});

it('keeps lower surfaces open while a dialog refuses to close', async () => {
  render(<Scene busy />);
  fireEvent.click(screen.getByText('open'));
  await screen.findByRole('dialog');

  pressEscape();
  pressEscape();

  expect(screen.getByRole('dialog')).toBeInTheDocument();
  expect(screen.getByText('panel')).toBeInTheDocument();
});

it('closes a dropdown menu before the panel below it', async () => {
  const closePanel = vi.fn();
  render(
    <>
      <Panel onClose={closePanel} />
      <AppDropdownMenu>
        <AppDropdownMenuTrigger>more</AppDropdownMenuTrigger>
        <AppDropdownMenuContent><AppDropdownMenuItem>rename</AppDropdownMenuItem></AppDropdownMenuContent>
      </AppDropdownMenu>
    </>
  );
  fireEvent.pointerDown(screen.getByText('more'), { button: 0, ctrlKey: false });
  await screen.findByRole('menu');

  pressEscape();
  await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument());
  expect(closePanel).not.toHaveBeenCalled();

  pressEscape();
  expect(closePanel).toHaveBeenCalledTimes(1);
});
