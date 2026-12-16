/* global document */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { showAndroidImageNavigation } from './macos-a5-image-content-ui.mjs';

const PAGE_SIZE = 20;
const pause = ms => new Promise(resolve => globalThis.setTimeout(resolve, ms));

/** Fixture JSON: { count, word }. The stage runs only while this file exists. */
export function readSearchPagingFixture(file) {
  const value = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.ok(Number.isInteger(value.count) && value.count > PAGE_SIZE && /^[a-z]{6,}$/u.test(value.word), 'bad_search_paging_fixture');
  return value;
}

/** Create `count` topics that all contain `word` in title and body, through the Mac library's own command. */
export async function seedSearchTopics(session, { count, word }, onProgress) {
  const workspace = await session.invoke('load_workspace_list_snapshot', { includePdfOpenings: false });
  const order = [...workspace.nodeOrder];
  const started = Date.now();
  for (let index = 1; index <= count; index++) {
    const nodeId = `c560-paging-${String(index).padStart(5, '0')}`;
    const stamp = new Date().toISOString();
    const title = `${word} paging ${String(index).padStart(5, '0')}`;
    order.push(nodeId);
    const created = await session.invoke('create_topic', { nodeId, activeNodeId: nodeId, anchorLink: null,
      content: `${word} body ${index}`, createdAt: stamp, updatedAt: stamp, isTitleManual: true, kind: 'topic',
      nodeOrder: [...order], parentNodeId: 'special-inbox', position: order.length - 1, reveal: null, title });
    assert.ok(created.createdNodeIds.includes(nodeId));
    if (index % 250 === 0) onProgress?.({ seeded: index, elapsedMs: Date.now() - started });
  }
  return { seeded: count, elapsedMs: Date.now() - started };
}

async function openSearch(page, args, word) {
  await showAndroidImageNavigation(page, args);
  await page.getByTestId('companion-tab-browse').click();
  await page.getByTestId('companion-browse-search-trigger').click();
  const input = page.getByTestId('companion-search-input');
  await input.fill('');
  await input.fill(word);
}

const readTitles = page => page.locator('h3.companion-topic-title').allInnerTexts();

/** Click Load more until it disappears; record per-page wait, size and any repeated title. */
export async function walkSearchPages(page, word, { maxPages = 2000, onPage } = {}) {
  const loadMore = page.getByRole('button', { name: /Load more|加载更多/u });
  const started = Date.now();
  await page.locator('h3.companion-topic-title').first().waitFor({ timeout: 120_000 });
  const firstPageMs = Date.now() - started;
  let titles = await readTitles(page);
  const pages = [{ page: 1, ms: firstPageMs, added: titles.length }];
  onPage?.(pages);
  while (pages.length < maxPages && await loadMore.isVisible()) {
    const before = titles.length;
    const clicked = Date.now();
    // A page read that fails or is cut by a sync write is asked for again by the next tap, like a user would.
    let taps = 0;
    for (;;) {
      taps++;
      await loadMore.click();
      try {
        await page.waitForFunction(count => document.querySelectorAll('h3.companion-topic-title').length > count, before, { timeout: 20_000 });
        break;
      } catch (error) {
        if (taps >= 30) {
          const text = await page.locator('body').innerText().catch(() => '');
          error.message = `${error.message.split('\n')[0]} | taps=${taps} before=${before} tail=${JSON.stringify(text.slice(-200))}`;
          throw error;
        }
      }
    }
    const ms = Date.now() - clicked;
    titles = await readTitles(page);
    pages.push({ page: pages.length + 1, ms, taps, added: titles.length - before });
    onPage?.(pages);
  }
  const seen = new Set();
  const duplicates = titles.filter(title => seen.size === seen.add(title).size);
  const numbers = titles.map(title => Number(/(\d+)$/u.exec(title)?.[1])).filter(Number.isFinite).sort((a, b) => a - b);
  const missing = [];
  for (let value = 1; value <= (numbers.at(-1) ?? 0); value++) if (!seen.has(`${word} paging ${String(value).padStart(5, '0')}`)) missing.push(value);
  const times = pages.slice(1).map(entry => entry.ms).sort((a, b) => a - b);
  const pick = fraction => times[Math.min(times.length - 1, Math.floor(times.length * fraction))] ?? 0;
  return { total: titles.length, pageCount: pages.length, firstPageMs, pages, titles,
    duplicates, missingBelowMax: missing.slice(0, 50), missingCount: missing.length,
    fullPages: pages.slice(0, -1).every(entry => entry.added === PAGE_SIZE || entry.page === 1),
    loadMoreMs: { min: times[0] ?? 0, median: pick(0.5), p95: pick(0.95), max: times.at(-1) ?? 0 } };
}

/** C560: seed a big library on the Mac, sync it to the phone, then page through a common-word search. */
export async function runSearchPagingStage({ args, evidenceRoot, fixture, page, requestSync, session }) {
  const receipt = { status: 'running', count: fixture.count, word: fixture.word };
  const save = () => fs.writeFileSync(path.join(evidenceRoot, 'search-paging.json'), `${JSON.stringify(receipt, null, 2)}\n`);
  try {
    receipt.console = [];
    page.on('console', message => { if (receipt.console.length < 40 && ['error', 'warning'].includes(message.type())) receipt.console.push(`${message.type()}: ${message.text().slice(0, 300)}`); });
    receipt.seed = await seedSearchTopics(session, fixture, progress => { receipt.seedProgress = progress; save(); });
    save();
    let walk;
    for (let attempt = 1; attempt <= 120; attempt++) {
      // The phone may already be syncing the backlog on its own (button disabled): then just wait.
      await requestSync(page).catch(error => { receipt.syncRequestSkipped = error.message.split('\n')[0]; });
      await pause(30_000);
      // The sync page shows "同步中"/"正在拉取变更" with a progress count while the backlog is still arriving.
      const syncText = await page.locator('body').innerText().catch(() => '');
      receipt.syncText = syncText.replace(/\s+/gu, ' ').slice(0, 160); save();
      if (/同步中|正在拉取|Syncing|Pulling/u.test(syncText)) continue;
      await openSearch(page, args, fixture.word);
      await page.locator('h3.companion-topic-title').first().waitFor({ timeout: 120_000 });
      const newest = `${fixture.word} paging ${String(fixture.count).padStart(5, '0')}`;
      const top = (await readTitles(page))[0];
      receipt.attempts = attempt; receipt.topTitle = top; save();
      // Walk only once the backlog has fully arrived, or paging would race the sync.
      if (top !== newest) continue;
      await pause(60_000);
      await openSearch(page, args, fixture.word);
      try {
        walk = await walkSearchPages(page, fixture.word, { onPage: pages => { receipt.progress = { pages: pages.length, last: pages.at(-1) }; if (pages.length % 10 === 0) save(); } });
      } catch (error) { receipt.walkError = error.message; walk = undefined; save(); if (attempt >= 2) break; continue; }
      receipt.lastTotal = walk.total; save();
      if (walk.total >= fixture.count) break;
    }
    assert.ok(walk, 'search_paging_never_walked');
    const { titles, ...summary } = walk;
    receipt.walk = { ...summary, pages: summary.pages.length > 8 ? summary.pages.slice(0, 5).concat(summary.pages.slice(-3)) : summary.pages };
    receipt.sampleTitles = { first: titles.slice(0, 5), last: titles.slice(-5) };
    fs.writeFileSync(path.join(evidenceRoot, 'search-paging-pages.json'), `${JSON.stringify(walk.pages)}\n`);
    assert.equal(walk.total, fixture.count, 'search_paging_total_mismatch');
    assert.equal(walk.duplicates.length, 0, 'search_paging_duplicates');
    assert.equal(walk.missingCount, 0, 'search_paging_missing');
    receipt.status = 'passed';
  } catch (error) {
    receipt.status = 'failed'; receipt.error = error.message;
    await page.screenshot({ path: path.join(evidenceRoot, 'search-paging-failure.png') }).catch(() => undefined);
    receipt.visibleTitles = await page.locator('h3.companion-topic-title').count().catch(() => -1);
    throw error;
  } finally { save(); }
}
