import { Buffer } from 'node:buffer';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

import { collectAndroidDeviceSnapshot } from './android-device-snapshot.mjs';
import { ACCEPTANCE_APP_ID } from './macos-a5-acceptance-package-cleanup.mjs';
import { connectImageWebView, showAndroidImageNavigation } from './macos-a5-image-content-ui.mjs';
import { openReadonlySqliteDatabase } from './sqlite-readonly.mjs';

const LIMIT = 1024 * 1024;
const sha = value => createHash('sha256').update(value).digest('hex');
const pause = ms => new Promise(resolve => globalThis.setTimeout(resolve, ms));

/** Summarize the numbered parts under one title prefix: sizes, order and a hash of their concatenation. */
export function summarizeParts(rows, prefix) {
  const parts = rows.filter(row => row.title.startsWith(prefix) && /\((\d+)\)$/u.test(row.title))
    .map(row => ({ ...row, number: Number(/\((\d+)\)$/u.exec(row.title)[1]) }))
    .sort((left, right) => left.number - right.number);
  const bytes = parts.map(part => Buffer.byteLength(part.content, 'utf8'));
  return { count: parts.length, ids: parts.map(part => part.id), bytes, maxBytes: Math.max(0, ...bytes),
    withinLimit: bytes.every(value => value <= LIMIT), joinedSha256: sha(parts.map(part => part.content).join('')),
    parents: [...new Set(parts.map(part => part.parent_id))] };
}

const readRows = (db, prefix) => db.prepare(
  'SELECT id, title, content, parent_id FROM nodes WHERE deleted_at IS NULL AND title LIKE ?').all(`${prefix}%`);

function startAndroid(args) {
  args.checked(args.paths.adb, ['-s', args.serial, 'shell', 'am', 'start', '-W', '-n',
    `${ACCEPTANCE_APP_ID}/com.foliole.android.MainActivity`]);
}

async function readAndroidParts(args, prefix) {
  args.checked(args.paths.adb, ['-s', args.serial, 'shell', 'am', 'force-stop', ACCEPTANCE_APP_ID]);
  try {
    const snapshot = await collectAndroidDeviceSnapshot({ adb: args.paths.adb, serial: args.serial,
      appId: ACCEPTANCE_APP_ID, includeAttachments: false, includeEvents: false, tables: ['nodes'],
      databaseInspector: db => summarizeParts(readRows(db, prefix), prefix) });
    if (!snapshot.database?.inspection) throw new Error(`oversize_android_snapshot_unavailable: ${snapshot.database?.error ?? 'missing'}`);
    return snapshot.database.inspection;
  } finally { startAndroid(args); }
}

async function readMacParts(evidenceRoot, prefix) {
  const db = await openReadonlySqliteDatabase(path.join(evidenceRoot, 'macos-library/Data/foliole.db'));
  try { return summarizeParts(readRows(db, prefix), prefix); } finally { db.close(); }
}

async function pollParts(read, expectedSha, label, attempts, delayMs) {
  let last;
  for (let attempt = 0; attempt < attempts; attempt++) {
    await pause(delayMs);
    last = await read();
    if (last.count >= 2 && (!expectedSha || last.joinedSha256 === expectedSha)) return last;
  }
  throw new Error(`oversize_${label}_not_converged: ${JSON.stringify(last)}`);
}

async function connectWhenReady(args, device) {
  for (let attempt = 1; ; attempt++) {
    try { return await connectImageWebView(args, device); }
    catch (error) { if (attempt >= 15) throw error; startAndroid(args); await pause(2000); }
  }
}

async function importOnPhone(page, args, file, afterChoose) {
  await showAndroidImageNavigation(page, args);
  await page.getByTestId('companion-tab-browse').click();
  await page.getByTestId('companion-capture-open').click();
  await page.locator('input[type="file"]').first().setInputFiles(file);
  if (afterChoose) await afterChoose(page);
}

function assertParts(summary, label) {
  if (summary.count < 2) throw new Error(`oversize_${label}_not_split`);
  if (!summary.withinLimit) throw new Error(`oversize_${label}_part_over_limit: ${summary.maxBytes}`);
}

/** C560: import >1 MiB bodies through the phone's real file input, check the parts, then the Mac copy. */
export async function runOversizeImportStage({ args, device, evidenceRoot, fixtures, page, requestSync }) {
  const receipt = { status: 'running' };
  const save = () => fs.writeFileSync(path.join(evidenceRoot, 'oversize-import.json'), `${JSON.stringify(receipt, null, 2)}\n`);
  try {
    const markdown = fs.readFileSync(fixtures.markdown, 'utf8');
    const markdownSha = sha(markdown);
    const started = Date.now();
    await importOnPhone(page, args, fixtures.markdown);
    const phone = await pollParts(() => readAndroidParts(args, 'C560 oversize fixture'), markdownSha, 'markdown_phone', 12, 10_000);
    receipt.markdown = { sourceBytes: Buffer.byteLength(markdown), phoneSettledMs: Date.now() - started, phone };
    save();
    assertParts(phone, 'markdown_phone');
    const syncPage = (await connectWhenReady(args, device)).page;
    await requestSync(syncPage);
    const mac = await pollParts(() => readMacParts(evidenceRoot, 'C560 oversize fixture'), markdownSha, 'markdown_mac', 30, 6000);
    assertParts(mac, 'markdown_mac');
    receipt.markdown.mac = mac;
    receipt.markdown.sameIds = JSON.stringify(mac.ids) === JSON.stringify(phone.ids);
    save();
    if (fixtures.epub) {
      const epubStarted = Date.now();
      await importOnPhone(syncPage, args, fixtures.epub, async page => {
        await page.locator('[role="group"] button').first().click({ timeout: 60_000 });
      });
      const epub = await pollParts(() => readAndroidParts(args, 'Chapter One Huge'), null, 'epub_phone', 12, 10_000);
      receipt.epub = { phoneSettledMs: Date.now() - epubStarted, phone: epub };
      assertParts(epub, 'epub_phone');
    }
    receipt.status = 'passed';
  } catch (error) { receipt.status = 'failed'; receipt.error = error.message; throw error; }
  finally { save(); }
}
