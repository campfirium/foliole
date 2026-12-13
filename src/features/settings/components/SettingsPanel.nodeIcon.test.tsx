import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

import { APP_SETTINGS_STORAGE_KEYS } from '../../../shared/config/appSettings';
import { LocalizationProvider } from '../../../shared/localization/LocalizationProvider';
import { NodeTreeRowIcon } from '../../nodes/components/NodeTreeRowIcon';
import { listAvailableSystemFonts } from '../model/systemFonts';

import { NodeIconSettingsPreview } from './sections/NodeIconSettingsPreview';
import { SettingsPanel } from './SettingsPanel';
import { changeRange, getMarkerRow, readJsonSetting } from './SettingsPanel.nodeIcon.testSupport';
import { createProps, renderWithMouseGestureProvider } from './SettingsPanel.testUtils';

vi.mock('../model/systemFonts', () => ({
  listAvailableSystemFonts: vi.fn()
}));

vi.mock('./sections/SettingsRailIconPicker', () => ({
  IconGrid: (props: { onSelect: (iconId: string) => void }) => (
    <button aria-label="Use mocked icon" onClick={() => props.onSelect('BookOpen')} type="button">
      Book Open
    </button>
  ),
  matchesIconQuery: (values: Array<string | undefined>, query: string) => {
    const normalizedQuery = query.trim().toLowerCase();
    return !normalizedQuery || values.some((value) => value?.toLowerCase().includes(normalizedQuery));
  }
}));

const mockedListAvailableSystemFonts = vi.mocked(listAvailableSystemFonts);

beforeEach(() => {
  window.localStorage.clear();
  delete window.electronAPI;
  mockedListAvailableSystemFonts.mockReset();
  mockedListAvailableSystemFonts.mockResolvedValue({ fonts: [], monospaceFonts: [] });
});

function openAppearance() {
  renderWithMouseGestureProvider(<SettingsPanel {...createProps()} />);
  fireEvent.click(screen.getByRole('button', { name: 'Appearance' }));
}

function openIconEditor() {
  fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
}

function editSvg(label: string, value: string) {
  fireEvent.click(screen.getByRole('button', { name: label }));
  fireEvent.change(screen.getByLabelText('Search icons'), { target: { value: 'book open' } });
  fireEvent.change(screen.getByLabelText('SVG'), { target: { value } });
  fireEvent.click(screen.getByRole('button', { name: 'Done' }));
}

function editStateSvg(label: string, value: string) {
  fireEvent.click(screen.getByRole('button', { name: label }));
  fireEvent.click(screen.getByRole('button', { name: 'Use mocked icon' }));
  fireEvent.change(screen.getByLabelText('SVG'), { target: { value } });
  fireEvent.click(screen.getByRole('button', { name: 'Done' }));
}

async function expectStoredNodeIconSettings() {
  await waitFor(() => {
    expect(window.localStorage.getItem(APP_SETTINGS_STORAGE_KEYS.nodeIconPrimarySvg)).toContain('<svg');
    expect(window.localStorage.getItem(APP_SETTINGS_STORAGE_KEYS.nodeIconSecondarySvg)).toContain('<svg');
    expect(readJsonSetting(APP_SETTINGS_STORAGE_KEYS.nodeIconScheduledItemAppearance)).toMatchObject({
      innerLineWidth: 1.4,
      innerScale: 1.2,
      lineWidth: 1.8,
      iconId: 'BookOpen',
      svg: '<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="5" fill="none" stroke="currentColor"/></svg>'
    });
  });
}

async function expectNodeIconSettingsReset() {
  fireEvent.click(screen.getByRole('button', { name: 'Reset Item (scheduled)' }));
  await waitFor(() => {
    expect(window.localStorage.getItem(APP_SETTINGS_STORAGE_KEYS.nodeIconScheduledItemAppearance)).toBeNull();
  });
}

async function expectStateIconUsesBase() {
  fireEvent.click(screen.getByRole('button', { name: 'Edit Item (scheduled) shape' }));
  fireEvent.click(screen.getByRole('button', { name: 'Use base' }));
  fireEvent.click(screen.getByRole('button', { name: 'Done' }));
  await waitFor(() => {
    expect(readJsonSetting(APP_SETTINGS_STORAGE_KEYS.nodeIconScheduledItemAppearance)).toMatchObject({ iconId: '', svg: '' });
  });
}

it('stores compact topic and item icon rows plus per-state topic and item icon styling', { meta: { calibratedMs: 30000 } }, async () => {
  openAppearance();
  openIconEditor();
  editSvg('Edit Topic (base) shape', '<svg viewBox="0 0 16 16"><path d="M2 12L14 4" fill="none" stroke="currentColor"/></svg>');
  editSvg('Edit Item (base) shape', '<svg viewBox="0 0 16 16"><path d="M2 4L14 12" fill="none" stroke="currentColor"/></svg>');

  changeRange('Item (scheduled)', 'Stroke', '1.8');
  changeRange('Item (scheduled)', 'Inner ring scale', '1.2');
  changeRange('Item (scheduled)', 'Inner ring stroke', '1.4');
  editStateSvg('Edit Item (scheduled) shape', '<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="5" fill="none" stroke="currentColor"/></svg>');

  await expectStoredNodeIconSettings();
  await expectStateIconUsesBase();
  await expectNodeIconSettingsReset();
});

it('uses compact icon defaults and closes nested icon editing before settings', { meta: { calibratedMs: 15000 } }, () => {
  const onClose = vi.fn();
  renderWithMouseGestureProvider(<SettingsPanel {...createProps()} onClose={onClose} />);
  fireEvent.click(screen.getByRole('button', { name: 'Appearance' }));
  openIconEditor();
  const topicIconRow = within(getMarkerRow('Topic (base)'));

  expect(topicIconRow.getByLabelText('Stroke')).toHaveValue('0.60');
  expect(topicIconRow.getByLabelText('Scale')).toHaveValue('1.15');
  expect(topicIconRow.queryByLabelText('Stroke slider')).not.toBeInTheDocument();
  fireEvent.focus(topicIconRow.getByLabelText('Stroke'));
  expect(topicIconRow.getByLabelText('Stroke slider')).toBeInTheDocument();
  expect(screen.queryByText('#202124')).not.toBeInTheDocument();
  expect(topicIconRow.getByRole('button', { name: 'Edit Topic (base) shape' }).querySelector('[data-node-icon-edit-affordance="true"]')).not.toBeNull();
  fireEvent.click(topicIconRow.getByRole('button', { name: 'Edit Topic (base) shape' }));
  expect(screen.getByLabelText('Search icons').className).toContain('focus-visible:ring-0');

  fireEvent.keyDown(screen.getByLabelText('Search icons'), { key: 'Escape' });

  expect(screen.queryByRole('dialog', { name: 'Edit Topic (base) marker' })).not.toBeInTheDocument();
  expect(screen.getByLabelText('Settings dialog')).toBeInTheDocument();
  expect(onClose).not.toHaveBeenCalled();
});

it('presents scheduled outline and inner ring controls as separate rows', () => {
  openAppearance();
  openIconEditor();
  const topicScheduledRow = within(getMarkerRow('Topic (scheduled)'));

  expect(topicScheduledRow.getByLabelText('Scale')).toHaveValue('1.15');
  expect(topicScheduledRow.getByLabelText('Inner ring scale')).toHaveValue('0.70');
  expect(topicScheduledRow.getByText('Inner ring')).toBeInTheDocument();
  expect(topicScheduledRow.queryByText('Outer ring')).not.toBeInTheDocument();
  expect(topicScheduledRow.queryByText('Ring accent')).not.toBeInTheDocument();
});

it('keeps the workspace backdrop clear while editing navigation icons', async () => {
  openAppearance();
  expect(screen.getByLabelText('Settings').className).not.toContain('bg-transparent');

  openIconEditor();

  await waitFor(() => {
    expect(screen.getByLabelText('Settings').className).toContain('bg-transparent');
  });
  expect(document.querySelectorAll('.z-modal-overlay.bg-transparent')).toHaveLength(2);
});

it('uses base as a batch reset for state icon scale and stroke', async () => {
  openAppearance();
  openIconEditor();

  changeRange('Item (pending)', 'Scale', '1.3');
  changeRange('Item (pending)', 'Stroke', '0.9');
  changeRange('Item (base)', 'Scale', '1.1');
  changeRange('Item (base)', 'Stroke', '0.7');

  await waitFor(() => {
    expect(within(getMarkerRow('Item (pending)')).getByLabelText('Scale')).toHaveValue('1.10');
    expect(within(getMarkerRow('Item (pending)')).getByLabelText('Stroke')).toHaveValue('0.70');
    expect(within(getMarkerRow('Item (scheduled)')).getByLabelText('Scale')).toHaveValue('1.10');
    expect(within(getMarkerRow('Item (scheduled)')).getByLabelText('Stroke')).toHaveValue('0.70');
  });
});

it('uses separate dismissed icon and text opacity controls', () => {
  openAppearance();
  openIconEditor();
  const opacitySection = within(screen.getByLabelText('Opacity'));

  expect(opacitySection.getByLabelText('Icon opacity')).toHaveValue('0.60');
  expect(opacitySection.getByLabelText('Row opacity')).toHaveValue('0.60');
  expect(opacitySection.getByRole('button', { name: 'Reset Topic dismissed opacity' })).toBeInTheDocument();
  expect(opacitySection.queryByRole('switch', { name: 'Apply to row' })).not.toBeInTheDocument();

  expect(screen.queryByLabelText('Item dismissed')).not.toBeInTheDocument();
});

it('renders the marker preview before editor state is available', () => {
  render(
    <LocalizationProvider>
      <NodeIconSettingsPreview />
    </LocalizationProvider>
  );

  expect(screen.getByText('Topic scheduled')).toBeInTheDocument();
});

it('shows marker rows for the active marker kind', () => {
  openAppearance();
  openIconEditor();

  expect(screen.getByRole('dialog', { name: 'Material icons' })).toBeInTheDocument();
  expect(screen.queryByRole('tab', { name: 'Topics' })).not.toBeInTheDocument();
  expect(getMarkerRow('Topic (pending)')).toBeInTheDocument();
  expect(getMarkerRow('Topic (scheduled)')).toBeInTheDocument();
  expect(getMarkerRow('Topic (dismissed)')).toBeInTheDocument();
  expect(getMarkerRow('Item (pending)')).toBeInTheDocument();
  expect(getMarkerRow('Item (scheduled)')).toBeInTheDocument();
  expect(screen.getAllByText('Item pending')).not.toHaveLength(0);
  expect(screen.queryByLabelText('Item dismissed')).not.toBeInTheDocument();
});

it('keeps the settings page compact until the icon editor is opened', () => {
  openAppearance();

  expect(screen.getByText('Material icons')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Edit' }).querySelector('svg')).toBeNull();
  expect(screen.getAllByRole('group', { name: /^(Topic|Item) (icon|pending|scheduled|dismissed)$/ })).toHaveLength(7);
  expect(screen.queryByRole('group', { name: 'Item dismissed' })).not.toBeInTheDocument();
  expect(screen.queryByLabelText('Scale')).not.toBeInTheDocument();

  openIconEditor();

  expect(within(getMarkerRow('Topic (base)')).getByLabelText('Scale')).toBeInTheDocument();
});

it('keeps base icon preview independent from state effects', () => {
  window.localStorage.setItem(
    APP_SETTINGS_STORAGE_KEYS.nodeIconSecondarySvg,
    '<svg viewBox="0 0 16 16"><path d="M2 4L14 12" fill="none" stroke="currentColor"/></svg>'
  );
  window.localStorage.setItem(
    APP_SETTINGS_STORAGE_KEYS.nodeIconScheduledItemAppearance,
    JSON.stringify({
      effect: 'double-line',
      innerScale: 0.72,
      outerScale: 1.2,
      svg: '<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="5" fill="none" stroke="currentColor"/></svg>'
    })
  );

  const statePreview = render(<NodeTreeRowIcon kind="review" preview state="scheduled" />);
  expect(statePreview.container.querySelector('svg[data-node-custom-slot="state"]')).not.toBeNull();
  expect(statePreview.container.querySelector('[data-node-icon-effect="double-line"]')).not.toBeNull();
  statePreview.unmount();

  const basePreview = render(<NodeTreeRowIcon baseOnly kind="review" preview state="scheduled" />);
  expect(basePreview.container.querySelector('svg[data-node-custom-slot="secondary"]')).not.toBeNull();
  expect(basePreview.container.querySelector('[data-node-icon-effect="double-line"]')).toBeNull();
});

it('uses the saved icon default color until the icon color is customized', () => {
  const defaultPreview = render(<NodeTreeRowIcon kind="reading" preview state="pending" />);
  const defaultIcon = defaultPreview.container.querySelector<HTMLElement>('[data-node-icon="leaf"]');
  expect(defaultIcon).not.toBeNull();
  expect(defaultIcon?.style.getPropertyValue('--node-icon-custom-color')).toBe('#444444');
  defaultPreview.unmount();

  window.localStorage.setItem(
    APP_SETTINGS_STORAGE_KEYS.nodeIconPendingTopicAppearance,
    JSON.stringify({ color: '#7c3aed' })
  );

  const customPreview = render(<NodeTreeRowIcon kind="reading" preview state="pending" />);
  expect(customPreview.container.querySelector<HTMLElement>('[data-node-icon="leaf"]')?.style.getPropertyValue('--node-icon-custom-color')).toBe('#7c3aed');
});
