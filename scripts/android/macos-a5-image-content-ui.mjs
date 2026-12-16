/* global atob, ClipboardEvent, DataTransfer, File, process, setTimeout, clearTimeout */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { _android } from 'playwright';

import { ACCEPTANCE_APP_ID } from './macos-a5-acceptance-package-cleanup.mjs';
import { webViewSocketForPid } from './macos-a5-t234-webview-session.mjs';

// FOLIOLE_IMAGE_CONTENT_FORMAT selects the pasted image: png (default), avif or bmp.
const IMAGE_FORMAT = process.env.FOLIOLE_IMAGE_CONTENT_FORMAT || 'png';
// "none" keeps the topic text-only, as the control for phone edits of a Mac-created topic.
export const TEXT_ONLY = IMAGE_FORMAT === 'none';
const IMAGE_MIME = { avif: 'image/avif', bmp: 'image/bmp', none: 'none', png: 'image/png' }[IMAGE_FORMAT];
if (!IMAGE_MIME) throw new Error(`Unsupported FOLIOLE_IMAGE_CONTENT_FORMAT: ${IMAGE_FORMAT}`);
export const IMAGE_NAME = `T363 original image.${IMAGE_FORMAT}`;

function readImageBase64(buildRoot) {
  const source = path.join(buildRoot, 'assets/brand/foliole-leaf-tight.png');
  if (IMAGE_FORMAT === 'png') return fs.readFileSync(source).toString('base64');
  const target = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'foliole-image-')), `fixture.${IMAGE_FORMAT}`);
  execFileSync('ffmpeg', ['-v', 'error', '-i', source, '-vf', 'scale=64:64', '-frames:v', '1', target]);
  return fs.readFileSync(target).toString('base64');
}
export const INITIAL_BODY = 'T363 initial body';
export const ANDROID_MARKER = 'T363 saved on Android';

export async function pasteMacImage(session, args, nodeId) {
  const page = session.page;
  await page.locator(`[role="treeitem"][data-node-id="${nodeId}"]`).click();
  await page.locator('.prompt-editor-host').getByText(INITIAL_BODY, { exact: true }).waitFor();
  if (TEXT_ONLY) return session.invoke('load_node_document', { nodeId });
  const bytes = readImageBase64(args.paths.buildRoot);
  const previousFlags = await page.evaluate(() => {
    const previous = [globalThis.__FOLIOLE_EDITOR_INPUT_DIAG, globalThis.__FOLIOLE_EDITOR_INPUT_DIAG_CONSOLE];
    globalThis.__FOLIOLE_EDITOR_INPUT_DIAG = true;
    globalThis.__FOLIOLE_EDITOR_INPUT_DIAG_CONSOLE = true;
    return previous;
  });
  const waiting = observeImageSave(page, nodeId);
  try {
    await page.locator('.prompt-editor-host .cm-content').evaluate((element, { bytes, name, type }) => {
      const data = new DataTransfer();
      data.items.add(new File([Uint8Array.from(atob(bytes), value => value.charCodeAt(0))], name, { type }));
      element.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: data }));
    }, { bytes, name: IMAGE_NAME, type: IMAGE_MIME });
    const applied = await waiting.result;
    if (!applied) throw new Error('image_content_local_save_rejected');
    const saved = await session.invoke('load_node_document', { nodeId });
    if (saved?.nodeId !== nodeId || !['![T363 original image]', INITIAL_BODY].every(text => saved.content?.includes(text))) {
      throw new Error('image_content_saved_body_mismatch');
    }
    // An open editor holds incoming phone versions back by design, so leave this topic like a user would.
    const other = page.locator(`[role="treeitem"]:not([data-node-id="${nodeId}"])`).first();
    await other.click();
    await page.locator('.prompt-editor-host').getByText(INITIAL_BODY, { exact: true }).waitFor({ state: 'detached', timeout: 10_000 }).catch(() => {});
    return saved;
  } finally {
    waiting.close();
    await page.evaluate(([enabled, consoleEnabled]) => {
      if (enabled === undefined) delete globalThis.__FOLIOLE_EDITOR_INPUT_DIAG;
      else globalThis.__FOLIOLE_EDITOR_INPUT_DIAG = enabled;
      if (consoleEnabled === undefined) delete globalThis.__FOLIOLE_EDITOR_INPUT_DIAG_CONSOLE;
      else globalThis.__FOLIOLE_EDITOR_INPUT_DIAG_CONSOLE = consoleEnabled;
    }, previousFlags);
  }
}

function observeImageSave(page, nodeId) {
  let listener;
  let timer;
  const close = () => { clearTimeout(timer); page.off('console', listener); };
  const result = new Promise((resolve, reject) => {
    timer = setTimeout(() => { close(); reject(new Error('image_content_local_save_timeout')); }, 90_000);
    listener = async message => {
      if (!message.text().startsWith('[foliole-editor-input] update-node-content-runtime-persist ')) return;
      try {
        const details = await message.args()[3].jsonValue();
        if (details.nodeId !== nodeId) return;
        close(); resolve(details.applied === true);
      } catch (error) { close(); reject(error); }
    };
    page.on('console', listener);
  });
  void result.catch(() => undefined);
  return { result, close };
}

export async function connectImageWebView(args, device) {
  const pid = Number(args.captured(args.paths.adb, ['-s', args.serial, 'shell', 'pidof', ACCEPTANCE_APP_ID]));
  if (!Number.isSafeInteger(pid) || pid <= 0) throw new Error('image_content_pid_unavailable');
  const socket = webViewSocketForPid(args.captured(args.paths.adb,
    ['-s', args.serial, 'shell', 'cat', '/proc/net/unix']), pid);
  const webView = await device.webView({ socketName: socket }, { timeout: 30_000 });
  if (webView.pkg() !== ACCEPTANCE_APP_ID || webView.pid() !== pid) {
    throw new Error('image_content_webview_identity_mismatch');
  }
  const page = await webView.page();
  page.setDefaultTimeout(30_000);
  return { page, pid, socket };
}

export async function imageDevice(serial) {
  const devices = await _android.devices({ omitDriverInstall: true });
  const device = devices.find(candidate => candidate.serial() === serial);
  if (!device) { await Promise.all(devices.map(value => value.close())); throw new Error('image_content_fixed_a5_unavailable'); }
  return { device, close: () => Promise.all(devices.map(value => value.close())) };
}

export async function showAndroidImageNavigation(page, args) {
  const review = page.getByTestId('companion-review-action-read');
  const browse = page.getByTestId('companion-tab-browse');
  // The phone may already show its tab bar; only leave the review surface when it is still open.
  // After a restart the phone may reopen the last reading page instead of a tab surface.
  await review.or(browse).or(page.locator('[data-companion-readable-document]')).first().waitFor({ state: 'visible' });
  if (!(await browse.isVisible())) {
    args.checked(args.paths.adb, ['-s', args.serial, 'shell', 'input', 'keyevent', 'KEYCODE_BACK']);
    await browse.waitFor({ state: 'visible' });
  }
}

export async function openAndroidImageTopic(page, title, nodeId, args) {
  if (args) await showAndroidImageNavigation(page, args);
  await page.getByTestId('companion-tab-browse').click();
  await page.getByRole('button', { name: `打开主题 ${title}` }).or(page.getByText(title, { exact: true }).first()).first().click();
  await page.locator(`[data-companion-readable-document][data-node-id="${nodeId}"]`).waitFor();
}

export async function assertLoadedImages(page, selector) {
  const images = page.locator(`${selector}:not([aria-hidden="true"])`);
  await images.first().waitFor({ state: 'visible' });
  const loaded = await images.evaluateAll(elements => Promise.all(elements.map(image => image.complete
    ? image.naturalWidth > 0 : new Promise(resolve => {
      image.addEventListener('load', () => resolve(image.naturalWidth > 0), { once: true });
      image.addEventListener('error', () => resolve(false), { once: true });
    }))));
  if (loaded.length !== 1 || loaded.some(value => !value)) throw new Error('image_content_image_not_loaded');
}

export async function editAndroidBody(page) {
  // The reading toolbar shows on a body tap and can miss the first one; retry until Edit is offered.
  const edit = page.getByTestId('companion-reading-edit');
  for (let attempt = 0; attempt < 4 && !(await edit.isVisible()); attempt++) {
    await page.locator('[data-companion-readable-document]').getByText(INITIAL_BODY, { exact: true })
      .click({ timeout: 8000 }).catch(() => {});
    await edit.waitFor({ state: 'visible', timeout: 5000 }).catch(() => {});
  }
  await edit.click();
  await page.getByTestId('companion-reading-edit-done').waitFor({ state: 'visible' });
  // Append like a user would; filling the whole editor duplicates the image widget text.
  const editor = page.locator('[data-companion-readable-document] .cm-content[contenteditable="true"]');
  await editor.focus();
  await page.keyboard.press('Control+End');
  await page.keyboard.type(`\n\n${ANDROID_MARKER}`);
  await page.getByTestId('companion-reading-edit-done').click();
  await page.getByTestId('companion-reading-edit-done').waitFor({ state: 'hidden' });
}
