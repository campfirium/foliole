import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import type { PdfDocumentPreference } from '../../../lib/platform/pdfDocumentPreference';
import {
  PdfTopBarsDocument,
  PdfTopBarsDocumentConnection
} from '../../features/pdf/components/PdfTopBarsDocument';
import { APP_SETTINGS_STORAGE_KEYS } from '../../shared/config/appSettings';
import { renderWithLocalization } from '../../shared/localization/testLocalization';
import {
  AppDropdownMenu,
  AppDropdownMenuContent,
  AppDropdownMenuItem,
  AppDropdownMenuTrigger
} from '../../shared/ui';

import { PdfTopBarsToggle } from './PdfTopBarsToggle';
import { PdfTopBar, PdfTopBarsRevealZone, PdfWindowChrome, WorkspacePdfTopBars } from './WorkspacePdfTopBars';

const backend = vi.hoisted(() => ({
  fingerprint: 'one',
  settings: {} as Record<string, string>,
  failSave: false,
  nativeControls: vi.fn().mockResolvedValue(undefined)
}));
vi.mock('../../shared/platform/windowChrome', () => ({
  usesNativeMacOSWindowControls: () => true
}));
vi.mock('react-pdf', () => ({
  useDocumentContext: () => ({ pdf: { fingerprints: [backend.fingerprint] } })
}));
vi.mock('../../shared/platform/appSettingsState', () => ({
  loadRuntimePdfDocumentSettings: async () => backend.settings,
  saveRuntimePdfDocumentPreference: async (next: PdfDocumentPreference) => {
    if (backend.failSave) return false;
    if (next.kind !== 'topBars') throw new Error('Unexpected preference');
    const key = APP_SETTINGS_STORAGE_KEYS.pdfTopBarsPreferences;
    const records = JSON.parse(backend.settings[key] ?? '{}') as Record<string, boolean>;
    backend.settings = { ...backend.settings, [key]: JSON.stringify({ ...records, [next.fingerprint]: next.enabled }) };
    return true;
  }
}));
vi.mock('../../shared/platform/windowControls', () => ({
  setMainWindowNativeControlsVisible: backend.nativeControls
}));

function Reader(props: { pdf: boolean; immersive?: boolean; leftSidebarVisible?: boolean }) {
  return (
    <WorkspacePdfTopBars isImmersiveMode={props.immersive ?? false}>
      <PdfWindowChrome isImmersiveMode={props.immersive ?? false} leftSidebarVisible={props.leftSidebarVisible ?? false} />
      <PdfTopBarsRevealZone>
      <div data-pdf-toolbar-shell>
        <div data-pdf-reading-toolbar />
      </div>
      <div className="pdf-document-page-frame" data-testid="reading-page">PDF text</div>
      <PdfTopBar kind="window">
        <button>Window control</button>
      </PdfTopBar>
      <PdfTopBar kind="document">
        <input aria-label="Navigation control" />
        <AppDropdownMenu>
          <AppDropdownMenuTrigger asChild>
            <button>Navigation menu</button>
          </AppDropdownMenuTrigger>
          <AppDropdownMenuContent>
            <AppDropdownMenuItem>Keep reading</AppDropdownMenuItem>
          </AppDropdownMenuContent>
        </AppDropdownMenu>
      </PdfTopBar>
      {props.pdf ? (
        <PdfTopBarsDocument key={backend.fingerprint} isVisible>
          <PdfTopBarsDocumentConnection />
          <PdfTopBarsToggle onInteraction={() => undefined} />
        </PdfTopBarsDocument>
      ) : null}
      <button>Reading area</button>
      </PdfTopBarsRevealZone>
    </WorkspacePdfTopBars>
  );
}
async function settle() {
  await act(async () => {});
}
function advance(ms: number) {
  act(() => vi.advanceTimersByTime(ms));
}
function bars() {
  return ['window', 'document'].map((kind) => screen.getByTestId(`pdf-${kind}-top-bar`));
}
function expectVisible(visible: boolean) {
  bars().forEach((bar) => expect(bar).toHaveAttribute('data-visible', String(visible)));
}

beforeEach(() => {
  backend.fingerprint = 'one';
  backend.settings = {};
  backend.failSave = false;
  backend.nativeControls.mockClear();
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it('shows on entry, reveals immediately, waits after leaving, and restores non-PDF chrome', async () => {
  const mounted = renderWithLocalization(<Reader pdf />);
  await settle();
  bars().forEach((bar) => expect(bar).toHaveAttribute('data-floating', 'true'));
  expectVisible(true);
  advance(3000);
  expectVisible(false);
  expect(backend.nativeControls).toHaveBeenLastCalledWith(false);
  const controlsZone = document.querySelector('.pdf-native-controls-reveal-zone')!;
  vi.spyOn(controlsZone, 'getBoundingClientRect').mockReturnValue(new DOMRect(40, 0, 88, 40));
  fireEvent.pointerMove(window, { pointerType: 'mouse', clientX: 70, clientY: 20 });
  expect(backend.nativeControls).toHaveBeenLastCalledWith(true);
  expectVisible(false);
  fireEvent.pointerMove(window, { pointerType: 'mouse', clientX: 300, clientY: 90 });
  expect(backend.nativeControls).toHaveBeenLastCalledWith(false);
  mounted.rerender(<Reader pdf leftSidebarVisible />);
  expect(backend.nativeControls).toHaveBeenLastCalledWith(true);
  mounted.rerender(<Reader pdf />);
  expect(backend.nativeControls).toHaveBeenLastCalledWith(false);
  const reveal = screen.getByTestId('pdf-top-bars-reveal-zone');
  vi.spyOn(screen.getByTestId('reading-page'), 'getBoundingClientRect').mockReturnValue(new DOMRect(200, 0, 600, 1000));
  fireEvent.mouseMove(reveal, { clientX: 100, clientY: 500 });
  expectVisible(true);
  fireEvent.mouseLeave(reveal);
  advance(299);
  expectVisible(true);
  advance(1);
  expectVisible(false);
  mounted.rerender(<Reader pdf={false} />);
  await settle();
  bars().forEach((bar) => expect(bar).toHaveAttribute('data-floating', 'false'));
  expectVisible(true);
  expect(backend.nativeControls).toHaveBeenLastCalledWith(true);
});

it('keeps top bars hidden during a horizontal sweep through the PDF margins when sidebar hover is active', async () => {
  renderWithLocalization(<main data-pdf-sidebar-hover="true"><Reader pdf /></main>);
  await settle();
  const reveal = screen.getByTestId('pdf-top-bars-reveal-zone');
  vi.spyOn(screen.getByTestId('reading-page'), 'getBoundingClientRect').mockReturnValue(new DOMRect(200, 0, 600, 1000));
  advance(3000);
  for (const clientX of [500, 150, 60, 500, 850, 940]) {
    fireEvent.mouseMove(reveal, { clientX, clientY: 375 });
    expectVisible(false);
  }
  const toolbar = reveal.querySelector<HTMLElement>('[data-pdf-reading-toolbar]')!;
  vi.spyOn(toolbar, 'getBoundingClientRect').mockReturnValue(new DOMRect(250, 40, 500, 40));
  vi.spyOn(toolbar, 'offsetHeight', 'get').mockReturnValue(80);
  fireEvent.mouseMove(reveal, { clientX: 150, clientY: 60 });
  expectVisible(true);
});

it('protects focused controls after the pointer leaves and resumes hiding after blur', async () => {
  renderWithLocalization(<Reader pdf />);
  await settle();
  const navigation = screen.getByLabelText('Navigation control');
  fireEvent.mouseEnter(bars()[1]!);
  fireEvent.focus(navigation);
  fireEvent.mouseLeave(bars()[1]!);
  advance(5000);
  expectVisible(true);
  fireEvent.blur(navigation);
  advance(300);
  expectVisible(false);
});

it('protects a portaled menu without hover or focus, then releases it on close', async () => {
  renderWithLocalization(<Reader pdf />);
  await settle();
  fireEvent.keyDown(screen.getByRole('button', { name: 'Navigation menu' }), { key: 'ArrowDown' });
  await settle();
  advance(0);
  const menu = screen.getByRole('menu');
  fireEvent.blur(menu);
  advance(5000);
  expectVisible(true);
  fireEvent.keyDown(menu, { key: 'Escape' });
  await settle();
  advance(0);
  fireEvent.blur(screen.getByRole('button', { name: 'Navigation menu' }));
  advance(300);
  expectVisible(false);
});

it('remembers the toggle only for the selected PDF and retains it after reopening', async () => {
  const mounted = renderWithLocalization(<Reader pdf />);
  await settle();
  fireEvent.click(screen.getByRole('button', { name: 'Auto-hide top bars' }));
  await settle();
  bars().forEach((bar) => expect(bar).toHaveAttribute('data-floating', 'false'));
  expect(
    JSON.parse(backend.settings[APP_SETTINGS_STORAGE_KEYS.pdfTopBarsPreferences] ?? '{}')
  ).toEqual({ one: false });
  backend.fingerprint = 'two';
  mounted.rerender(<Reader pdf />);
  await settle();
  expect(screen.getByRole('button', { name: 'Auto-hide top bars' })).toHaveAttribute(
    'aria-pressed',
    'true'
  );
  backend.fingerprint = 'one';
  mounted.rerender(<Reader pdf />);
  await settle();
  expect(screen.getByRole('button', { name: 'Auto-hide top bars' })).toHaveAttribute(
    'aria-pressed',
    'false'
  );
});

it('keeps the previous selection on failed saves and honors immersive chrome', async () => {
  const mounted = renderWithLocalization(<Reader pdf />);
  await settle();
  backend.failSave = true;
  fireEvent.click(screen.getByRole('button', { name: 'Auto-hide top bars' }));
  await settle();
  expect(screen.getByRole('alert')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Auto-hide top bars' })).toHaveAttribute(
    'aria-pressed',
    'true'
  );
  mounted.rerender(<Reader pdf immersive />);
  await settle();
  expect(screen.queryByTestId('pdf-top-bars-reveal-zone')).not.toBeInTheDocument();
  expect(backend.nativeControls).toHaveBeenLastCalledWith(false);
});
