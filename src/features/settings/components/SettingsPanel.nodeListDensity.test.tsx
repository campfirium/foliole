import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

import { APP_SETTINGS_STORAGE_KEYS } from '../../../shared/config/appSettings';
import { listAvailableSystemFonts } from '../model/systemFonts';

import { SettingsPanel } from './SettingsPanel';
import { createProps, renderWithMouseGestureProvider } from './SettingsPanel.testUtils';

vi.mock('../model/systemFonts', () => ({
  listAvailableSystemFonts: vi.fn()
}));

const mockedListAvailableSystemFonts = vi.mocked(listAvailableSystemFonts);

beforeEach(() => {
  window.localStorage.clear();
  delete window.electronAPI;
  mockedListAvailableSystemFonts.mockReset();
  mockedListAvailableSystemFonts.mockResolvedValue({ fonts: [], monospaceFonts: [] });
});

it('stores node list row spacing and removes the override when reset to default', async () => {
  renderWithMouseGestureProvider(<SettingsPanel {...createProps()} />);

  fireEvent.click(screen.getByRole('button', { name: 'Typography' }));
  fireEvent.change(screen.getByLabelText('Topic list row spacing'), { target: { value: '8' } });

  await waitFor(() => {
    expect(window.localStorage.getItem(APP_SETTINGS_STORAGE_KEYS.nodeListRowSpacing)).toBe('8');
  });

  fireEvent.change(screen.getByLabelText('Topic list row spacing'), { target: { value: '6' } });

  await waitFor(() => {
    expect(window.localStorage.getItem(APP_SETTINGS_STORAGE_KEYS.nodeListRowSpacing)).toBeNull();
  });
});

it('resets node list row spacing to the default value', async () => {
  renderWithMouseGestureProvider(<SettingsPanel {...createProps()} />);

  fireEvent.click(screen.getByRole('button', { name: 'Typography' }));
  fireEvent.change(screen.getByLabelText('Topic list row spacing'), { target: { value: '2' } });
  fireEvent.click(screen.getByRole('button', { name: 'Reset topic list row spacing' }));

  await waitFor(() => {
    expect(screen.getByLabelText('Topic list row spacing')).toHaveValue(6);
    expect(window.localStorage.getItem(APP_SETTINGS_STORAGE_KEYS.nodeListRowSpacing)).toBeNull();
  });
});

it('stores the topic title line choice and removes it when set back to the default', () => {
  renderWithMouseGestureProvider(<SettingsPanel {...createProps()} />);

  fireEvent.click(screen.getByRole('button', { name: 'Typography' }));
  const select = screen.getByLabelText('Title lines');
  expect(select).toHaveValue('upToTwo');
  fireEvent.change(select, { target: { value: 'one' } });
  expect(select).toHaveValue('one');
  expect(window.localStorage.getItem(APP_SETTINGS_STORAGE_KEYS.topicListTitleLines)).toBe('one');
  fireEvent.change(select, { target: { value: 'upToTwo' } });
  expect(window.localStorage.getItem(APP_SETTINGS_STORAGE_KEYS.topicListTitleLines)).toBeNull();
});

it('stores the reading line height value from typography settings', async () => {
  renderWithMouseGestureProvider(<SettingsPanel {...createProps()} />);

  fireEvent.click(screen.getByRole('button', { name: 'Typography' }));
  fireEvent.change(screen.getByLabelText('Line height'), { target: { value: '1.85' } });

  await waitFor(() => {
    expect(window.localStorage.getItem(APP_SETTINGS_STORAGE_KEYS.readingLineHeight)).toBe('1.85');
  });
});

it('stores the paragraph spacing value from typography settings', async () => {
  renderWithMouseGestureProvider(<SettingsPanel {...createProps()} />);

  fireEvent.click(screen.getByRole('button', { name: 'Typography' }));
  fireEvent.change(screen.getByLabelText('Paragraph spacing'), { target: { value: '1.25' } });

  await waitFor(() => {
    expect(window.localStorage.getItem(APP_SETTINGS_STORAGE_KEYS.readingParagraphSpacing)).toBe('1.25');
  });
});

it('stores the reading width from typography settings', async () => {
  renderWithMouseGestureProvider(<SettingsPanel {...createProps()} />);

  fireEvent.click(screen.getByRole('button', { name: 'Typography' }));
  fireEvent.change(screen.getByLabelText('Maximum text width'), { target: { value: '920' } });

  await waitFor(() => {
    expect(window.localStorage.getItem(APP_SETTINGS_STORAGE_KEYS.readingContentWidth)).toBe('920');
  });
});

it('does not expose separate navigation font-size controls', () => {
  renderWithMouseGestureProvider(<SettingsPanel {...createProps()} requestedCategory="typography" />);
  expect(screen.queryByLabelText('Navigation title font size')).toBeNull();
  expect(screen.queryByLabelText('Navigation secondary text font size')).toBeNull();
});

it('stores folder panel spacing and restores them when settings reopen', () => {
  const view = renderWithMouseGestureProvider(<SettingsPanel {...createProps()} />);
  fireEvent.click(screen.getByRole('button', { name: 'Appearance' }));
  const gapLabel = 'Spacing between sections';
  fireEvent.click(screen.getByRole('button', { name: 'Typography' }));
  expect(screen.queryByLabelText(gapLabel)).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Appearance' }));
  expect(screen.getByLabelText(gapLabel)).toHaveValue(8);
  fireEvent.change(screen.getByLabelText(gapLabel), { target: { value: '12' } });
  view.unmount();

  renderWithMouseGestureProvider(<SettingsPanel {...createProps()} />);
  fireEvent.click(screen.getByRole('button', { name: 'Appearance' }));
  expect(screen.getByLabelText(gapLabel)).toHaveValue(12);
});
