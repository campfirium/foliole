import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

import { renderWithLocalization } from '../shared/localization/testLocalization';
import type { CompanionFullTextSearchPage } from '../shared/platform/companionFullTextSearch';

import { CompanionSearchContent } from './CompanionSearchContent';
import { createCompanionSearchResultsFixture } from './companionSearchTestFixtures';

const search = vi.hoisted(() => vi.fn());
vi.mock('../shared/platform/companionFullTextSearch', () => ({
  isCompanionSearchTopicAvailable: async () => true,
  searchCompanionFullTextPage: search,
  supportsCompanionExtendedSearch: () => true
}));
beforeEach(() => search.mockReset());

const done = { external: null, pdf: null, topics: null };
function page(start: number, count: number, next: CompanionFullTextSearchPage['next'] = done): CompanionFullTextSearchPage {
  const sample = createCompanionSearchResultsFixture();
  return {
    next,
    strategy: sample.strategy,
    feed: [],
    topics: Array.from({ length: count }, (_, i) => ({ ...sample.topics[0]!, nodeId: `topic-${start + i}`, title: `Topic ${start + i}` })),
    pdf: Array.from({ length: count }, (_, i) => ({ ...sample.pdf[0]!, page: start + i + 1 })),
    external: Array.from({ length: count }, (_, i) => ({ ...sample.external[0]!, document_id: `doc-${start + i}`, title: `External ${start + i}` }))
  };
}
function begin() {
  renderWithLocalization(<CompanionSearchContent />);
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'alpha' } });
}

const more = (n: number) => ({ external: ['e', n], pdf: ['p', n], topics: ['t', n] }) as unknown as CompanionFullTextSearchPage['next'];

it('asks for each next page from the previous page cursors and appends it', async () => {
  search.mockResolvedValueOnce(page(0, 20, more(1))).mockResolvedValueOnce(page(20, 20, more(2))).mockResolvedValueOnce(page(40, 2));
  begin();
  fireEvent.click(await screen.findByRole('button', { name: 'Load more' }));
  expect(await screen.findByText('Topic 20')).toBeInTheDocument();
  expect(screen.getByText('External 21')).toBeInTheDocument();
  expect(screen.getByText('PDF page 22')).toBeInTheDocument();
  expect(screen.getByText('Topic 0')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Load more' }));
  expect(await screen.findByText('Topic 41')).toBeInTheDocument();
  expect(search).toHaveBeenCalledTimes(3);
  expect(search.mock.calls[0]![1]).toEqual({ pageSize: 20 });
  expect(search.mock.calls[1]![1]).toEqual({ cursors: more(1), pageSize: 20 });
  expect(search.mock.calls[2]![1]).toEqual({ cursors: more(2), pageSize: 20 });
  expect(screen.queryByRole('button', { name: 'Load more' })).not.toBeInTheDocument();
});

it('keeps the list and the same cursor when a later page fails', async () => {
  search.mockResolvedValueOnce(page(0, 20, more(1))).mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(page(20, 1));
  begin();
  fireEvent.click(await screen.findByRole('button', { name: 'Load more' }));
  await waitFor(() => expect(search).toHaveBeenCalledTimes(2));
  expect(screen.getByText('Topic 0')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Load more' }));
  expect(await screen.findByText('Topic 20')).toBeInTheDocument();
  expect(search.mock.calls[2]![1]).toEqual({ cursors: more(1), pageSize: 20 });
});

it('retries failed snapshot creation without publishing a partial list', async () => {
  search.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(page(20, 1));
  begin();
  await screen.findByText(/Search failed/u);
  expect(screen.queryByRole('button', { name: 'Load more' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Try Again' }));
  expect(await screen.findByText('Topic 20')).toBeInTheDocument();
  expect(search.mock.calls[0]![0]).toBe(search.mock.calls[1]![0]);
  expect(search.mock.calls[0]![2].aborted).toBe(true);
  expect(search.mock.calls[1]![2].aborted).toBe(false);
});

it('ignores an older snapshot after changing the query', async () => {
  let resolve!: (value: CompanionFullTextSearchPage) => void;
  search.mockReturnValueOnce(new Promise((done) => { resolve = done; })).mockResolvedValueOnce(page(90, 1));
  begin();
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'beta' } });
  await screen.findByText('Topic 90');
  await act(async () => resolve(page(20, 20, more(1))));
  await waitFor(() => expect(screen.queryByText('Topic 20')).not.toBeInTheDocument());
  expect(screen.queryByRole('button', { name: 'Load more' })).not.toBeInTheDocument();
});
