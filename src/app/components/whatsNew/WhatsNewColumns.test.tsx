import { act, fireEvent, screen, within } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

import type { ChangelogRelease } from '../../../../lib/platform/nativeChangelogContract';
import { renderWithLocalization } from '../../../shared/localization/testLocalization';

import { WhatsNewDocumentColumn, WhatsNewListColumns } from './WhatsNewColumns';

const mocks = vi.hoisted(() => ({ fetch: vi.fn(), loadSaved: vi.fn() }));

vi.mock('../../../shared/platform/desktop/changelogRepository', () => ({ getChangelogRepository: () => mocks }));
vi.mock('../../../shared/platform/appVersion', () => ({ useAppVersion: () => '0.9.2' }));
vi.mock('./WhatsNewReader', () => ({ WhatsNewReader: ({ release }: { release: ChangelogRelease }) => <article>{release.content}</article> }));
vi.mock('../WorkspaceCollectionSurface', () => ({
  WorkspaceCollectionSurface: (props: { contentColumn: React.ReactNode; folderColumn: React.ReactNode }) => <>{props.folderColumn}{props.contentColumn}</>
}));

const release = (version: string): ChangelogRelease => ({
  content: `Changes in ${version}`, publishedAt: '2027-01-01T00:00:00Z', summary: `About ${version}`, version
});
const RELEASES = ['0.9.3', '0.9.2', '0.8.1'].map(release);

const renderView = () => renderWithLocalization(<><WhatsNewListColumns /><WhatsNewDocumentColumn /></>);
const versions = () => screen.queryAllByRole('listitem').map((item) => item.textContent?.match(/^\d+\.\d+\.\d+/u)?.[0]);

beforeEach(() => {
  mocks.loadSaved.mockReset().mockResolvedValue(null);
  mocks.fetch.mockReset().mockResolvedValue(RELEASES);
});

it('opens on the running version and lists every version, narrowed by version line', async () => {
  renderView();
  expect(await screen.findByText('Changes in 0.9.2')).toBeInTheDocument();
  expect(versions()).toEqual(['0.9.3', '0.9.2', '0.8.1']);

  fireEvent.click(within(screen.getAllByRole('listitem')[0]!).getByRole('button'));
  expect(screen.getByText('Changes in 0.9.3')).toBeInTheDocument();

  fireEvent.click(screen.getByText('0.8'));
  expect(versions()).toEqual(['0.8.1']);
  expect(screen.getByText('Changes in 0.8.1')).toBeInTheDocument();
});

it('shows the saved copy while the website is being asked, and keeps it when that fails', async () => {
  let fail: (error: Error) => void = () => undefined;
  mocks.loadSaved.mockResolvedValue(RELEASES);
  mocks.fetch.mockReturnValue(new Promise((_resolve, reject) => { fail = reject; }));
  renderView();
  expect(await screen.findByText('Changes in 0.9.2')).toBeInTheDocument();
  await act(async () => fail(new Error('offline')));
  expect(screen.getByText('Changes in 0.9.2')).toBeInTheDocument();
});

it('offers another try when there is nothing to show', async () => {
  mocks.fetch.mockRejectedValueOnce(new Error('offline'));
  renderView();
  fireEvent.click(await screen.findByRole('button', { name: 'Retry' }));
  expect(await screen.findByText('Changes in 0.9.2')).toBeInTheDocument();
});
