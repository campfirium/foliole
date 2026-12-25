import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';

import type { NativeInvoke } from '../../../../lib/platform/nativeContract';
import { WebPageRulesSection } from '../../../app/components/WebPageRulesSection';
import { APP_LANGUAGE_STORAGE_KEY } from '../../../shared/localization/appLanguage';
import { preloadTranslationCatalog } from '../../../shared/localization/translations';
import { DesktopCustomCssProvider } from '../context/DesktopCustomCssProvider';

import { defaultSettings } from './sections/SettingsBackupsSection.testUtils';
import { SettingsPanel } from './SettingsPanel';
import { createProps, renderWithMouseGestureProvider } from './SettingsPanel.testUtils';
import { SETTINGS_SEARCH_ROWS } from './settingsSearchRows';

beforeAll(async () => {
  await preloadTranslationCatalog('en');
  await preloadTranslationCatalog('zh-Hans');
});

afterEach(() => vi.restoreAllMocks());

beforeEach(() => {
  vi.spyOn(window.navigator, 'platform', 'get').mockReturnValue('Win32');
  vi.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue('Windows');
  window.localStorage.clear();
  HTMLElement.prototype.scrollIntoView = vi.fn();
  const invoke = vi.fn(async (command: string) => {
    if (command === 'load_login_item_settings') return { enabled: false, effective: false, supported: true };
    if (command === 'load_desktop_host_capabilities') {
      return {
        globalCapturePermission: 'granted',
        globalCaptureShortcutLabel: 'Command+Shift+C',
        globalCaptureShortcutRegistered: true,
        globalCaptureSupported: true,
        globalCaptureToastPositionSupported: true,
        loginItemSupported: false
      };
    }
    if (command === 'load_backup_settings') return defaultSettings;
    if (command === 'maintain_attachments') {
      return { automatic: false, observationThreshold: 30, usedBytes: 0, eligibleBytes: 0, lastObservationDay: null };
    }
    if (command === 'load_search_index_rebuild_status') return null;
    if (command === 'load_library_path_settings') {
      return {
        assets_dir: '/library/assets',
        data_dir: '/library/data',
        database_path: '/library/data/foliole.db',
        inbox: '/library/inbox',
        library_home: '/library',
        mirror: '/library/mirror',
        updated_at: '2026-05-27T00:00:00.000Z'
      };
    }
    if (command === 'load_external_search_folders') return [];
    if (command === 'list_web_page_rules') return { lists: [], rules: [] };
    if (command === 'foliole_cli_install') {
      return { commandPath: null, error: null, status: 'not_installed' };
    }
    return null;
  }) as unknown as NativeInvoke;
  window.electronAPI = {
    invoke,
    onManagedInboxUpdated: () => () => undefined,
    onNativeMenuCommand: () => () => undefined,
    onSearchIndexRebuildStatus: () => () => undefined,
    onWindowResized: () => () => undefined
  };
});

it('searches settings rows and jumps to the matching category row', async () => {
  renderWithMouseGestureProvider(<SettingsPanel {...createProps()} requestedCategory="about" />);

  fireEvent.change(screen.getByRole('textbox', { name: 'Search settings' }), {
    target: { value: 'Desired retention' }
  });
  fireEvent.click(screen.getByRole('option', { name: /Desired retention/ }));

  let row: Element | null = null;
  await waitFor(() => {
    row = document.querySelector('[data-settings-search-row-id="review-desired-retention"]');
    expect(row).not.toBeNull();
  });
  await waitFor(() => {
    expect(row).toHaveClass('bg-[rgb(var(--role-accent-rgb)_/_0.12)]');
  });
  expect(screen.getByRole('button', { name: 'Scheduling' })).toHaveAttribute('aria-current', 'page');
});

it.each([
  ['Command line', /Foliole CLI/, 'about-cli', 'General'],
  ['Agent Control', /Allow learning progress imports/, 'general-learning-import', 'General'],
  ['SuperMemo import preview', /Migrate from SuperMemo/, 'general-supermemo-migration', 'Import']
])('finds moved settings by their former name (%s)', async (query, label, rowId, page) => {
  renderWithMouseGestureProvider(<SettingsPanel {...createProps()} requestedCategory="about" />);
  fireEvent.change(screen.getByRole('textbox', { name: 'Search settings' }), {
    target: { value: query }
  });
  fireEvent.click(await screen.findByRole('option', { name: label }));

  expect(screen.getByRole('button', { name: page })).toHaveAttribute('aria-current', 'page');
  await waitFor(() => {
    expect(document.querySelector(`[data-settings-search-row-id="${rowId}"]`))
      .toHaveClass('bg-[rgb(var(--role-accent-rgb)_/_0.12)]');
  });
});

it('jumps directly to a requested settings row', async () => {
  renderWithMouseGestureProvider(
    <SettingsPanel {...createProps()} requestedCategory="general" requestedRowId="general-models" />
  );

  const row = await waitFor(() => {
    const target = document.querySelector('[data-settings-search-row-id="general-models"]');
    expect(target).not.toBeNull();
    expect(target).toHaveClass('bg-[rgb(var(--role-accent-rgb)_/_0.12)]');
    return target;
  });
  expect(row).not.toBeNull();
  expect(HTMLElement.prototype.scrollIntoView).toHaveBeenCalledWith({
    behavior: 'smooth',
    block: 'start'
  });
});

it('opens Aide settings from the General Foliole Aide row', async () => {
  const opened = vi.fn();
  window.addEventListener('foliole:open-aide-settings-dialog', opened);
  try {
    renderWithMouseGestureProvider(
      <SettingsPanel {...createProps()} requestedCategory="general" requestedRowId="general-models" />
    );

    const row = await waitFor(() => {
      const target = document.querySelector<HTMLElement>('[data-settings-search-row-id="general-models"]');
      expect(target).not.toBeNull();
      return target!;
    });
    expect(within(row).queryByRole('table', { name: /model/i })).toBeNull();
    fireEvent.click(within(row).getByRole('button', { name: 'Open' }));
    expect(opened).toHaveBeenCalledOnce();
  } finally {
    window.removeEventListener('foliole:open-aide-settings-dialog', opened);
  }
});

it('shows a visibility switch in the External folders category', () => {
  renderWithMouseGestureProvider(<SettingsPanel {...createProps()} requestedCategory="external-search" />);

  expect(screen.getByRole('heading', { level: 2, name: 'External folders' })).toBeInTheDocument();
  expect(screen.getByRole('switch', { name: 'Enable external folders' })).toBeChecked();
});

it('finds advanced review scheduler rows from settings search', async () => {
  renderWithMouseGestureProvider(<SettingsPanel {...createProps()} requestedCategory="about" />);

  fireEvent.change(screen.getByRole('textbox', { name: 'Search settings' }), {
    target: { value: 'Priority ratio' }
  });
  fireEvent.click(screen.getByRole('option', { name: /Priority ratio/ }));

  await waitFor(() => {
    expect(document.querySelector('[data-settings-search-row-id="review-priority-weight"]')).not.toBeNull();
  });
  expect(screen.getByRole('button', { name: 'Scheduling' })).toHaveAttribute('aria-current', 'page');
});

it('routes advanced mouse gesture terms to the current appearance section', async () => {
  renderWithMouseGestureProvider(<SettingsPanel {...createProps()} requestedCategory="about" />);

  fireEvent.change(screen.getByRole('textbox', { name: 'Search settings' }), {
    target: { value: 'Line color' }
  });
  fireEvent.click(screen.getByRole('option', { name: /Gesture appearance/ }));

  await waitFor(() => {
    expect(document.querySelector('[data-settings-search-row-id="mouse-gestures-appearance"]'))
      .toHaveClass('bg-[rgb(var(--role-accent-rgb)_/_0.12)]');
  });
});

it('searches categories without mixing in action help actions', () => {
  renderWithMouseGestureProvider(<SettingsPanel {...createProps()} requestedCategory="editor" />);
  const input = screen.getByRole('textbox', { name: 'Search settings' });

  fireEvent.change(input, { target: { value: 'Appearance' } });
  fireEvent.click(screen.getByRole('option', { name: /Appearance/ }));
  expect(screen.getByRole('button', { name: 'Appearance' })).toHaveAttribute('aria-current', 'page');

  fireEvent.change(screen.getByRole('textbox', { name: 'Search settings' }), { target: { value: 'Relearn' } });
  expect(screen.getByText('No settings found.')).toBeInTheDocument();
});

it('uses the active app language for settings navigation and search results', async () => {
  window.localStorage.setItem(APP_LANGUAGE_STORAGE_KEY, 'zh-Hans');
  renderWithMouseGestureProvider(<SettingsPanel {...createProps()} requestedCategory="general" />);

  expect(await screen.findByRole('heading', { name: '通用' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: '关于' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: '通用' })).toBeInTheDocument();

  const input = screen.getByRole('textbox', { name: '搜索设置' });
  fireEvent.change(input, { target: { value: '目标保持率' } });
  fireEvent.click(screen.getByRole('option', { name: /目标保持率/ }));

  await waitFor(() => {
    expect(document.querySelector('[data-settings-search-row-id="review-desired-retention"]')).not.toBeNull();
  });
  expect(screen.getByRole('button', { name: '调度' })).toHaveAttribute('aria-current', 'page');

  fireEvent.click(screen.getByRole('button', { name: '鼠标手势' }));
  expect(screen.getByText('手势外观')).toBeInTheDocument();
  expect(screen.getByText('手势动作')).toBeInTheDocument();
  expect(screen.queryByText('Gesture appearance')).not.toBeInTheDocument();
  expect(screen.queryByText('Gesture actions')).not.toBeInTheDocument();
});

it('supports keyboard selection and clears query with Escape before closing settings', () => {
  const onClose = vi.fn();
  renderWithMouseGestureProvider(<SettingsPanel {...createProps()} onClose={onClose} requestedCategory="about" />);
  const input = screen.getByRole('textbox', { name: 'Search settings' });

  fireEvent.change(input, { target: { value: 'Frontmatter' } });
  fireEvent.keyDown(input, { key: 'Enter' });
  expect(screen.getByRole('button', { name: 'Editor' })).toHaveAttribute('aria-current', 'page');

  fireEvent.change(input, { target: { value: 'Mirror' } });
  fireEvent.keyDown(input, { key: 'Escape', bubbles: true });
  expect(input).toHaveValue('');
  expect(onClose).not.toHaveBeenCalled();
});

it('closes search results when clicking outside or pressing Escape', () => {
  renderWithMouseGestureProvider(<SettingsPanel {...createProps()} requestedCategory="about" />);
  const input = screen.getByRole('textbox', { name: 'Search settings' });

  fireEvent.change(input, { target: { value: 'Mirror' } });
  expect(screen.getByRole('listbox', { name: 'Settings search results' })).toBeInTheDocument();

  fireEvent.mouseDown(screen.getByRole('heading', { name: 'About' }));
  expect(screen.queryByRole('listbox', { name: 'Settings search results' })).not.toBeInTheDocument();

  fireEvent.focus(input);
  fireEvent.change(input, { target: { value: 'Mirror' } });
  fireEvent.keyDown(window, { key: 'Escape', bubbles: true });
  expect(screen.queryByRole('listbox', { name: 'Settings search results' })).not.toBeInTheDocument();
  expect(input).toHaveValue('');
});

it('keeps the settings search field in the top bar', () => {
  renderWithMouseGestureProvider(<SettingsPanel {...createProps()} requestedCategory="about" />);
  const input = screen.getByRole('textbox', { name: 'Search settings' });
  const searchRoot = input.parentElement?.parentElement;
  const topBar = searchRoot?.parentElement;

  expect(searchRoot).toHaveClass('relative');
  expect(searchRoot).not.toHaveClass('absolute');
  expect(topBar).toHaveClass('justify-end');
  expect(topBar).toHaveClass('border-b');
});

it('keeps registered row anchors renderable in their categories', async () => {
  vi.spyOn(window.navigator, 'platform', 'get').mockReturnValue('MacIntel');
  vi.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue('Macintosh');
  const categories = [...new Set(SETTINGS_SEARCH_ROWS.map((row) => row.categoryId))];

  for (const category of categories) {
    const { unmount } = renderWithMouseGestureProvider(
      <DesktopCustomCssProvider>
        <SettingsPanel
          {...createProps()}
          webPageRulesContent={<WebPageRulesSection onCloseSettings={() => undefined} />}
          requestedCategory={category}
        />
      </DesktopCustomCssProvider>
    );
    await waitFor(() => {
      const missing: string[] = [];
      for (const row of SETTINGS_SEARCH_ROWS.filter((item) => item.categoryId === category)) {
        if (!document.querySelector(`[data-settings-search-row-id="${row.id}"]`)) {
          missing.push(row.id);
        }
      }
      expect(missing).toEqual([]);
    });
    unmount();
    cleanup();
  }
});

it('omits the quit-on-close result when the desktop host cannot render it', () => {
  vi.spyOn(window.navigator, 'platform', 'get').mockReturnValue('Linux x86_64');
  vi.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue('Linux');
  renderWithMouseGestureProvider(<SettingsPanel {...createProps()} requestedCategory="about" />);

  fireEvent.change(screen.getByRole('textbox', { name: 'Search settings' }), {
    target: { value: 'Quit Foliole when closing the window' }
  });

  expect(screen.queryByRole('option', { name: /Quit Foliole when closing the window/ })).toBeNull();
});
