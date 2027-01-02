import { writeClipboard } from './clipboard.js';
import { sendPage } from './foliole.js';
import { LEAF_PATH, showIcon } from './icon.js';
import { showNotice } from './notice.js';

const COPY = { label: 'copy', message: 'copy' };
const COPY_AGAIN = { label: 'copy_again', message: 'copy-again' };
const GET_FOLIOLE = { href: 'https://foliole.app/', label: 'get_foliole' };
const OPEN_ARTICLE = { label: 'open', message: 'open' };
const OPEN_FOLIOLE = { href: 'foliole://open', label: 'open_foliole' };
const REPAIR = { label: 'repair', message: 'repair' };
const RESTORE = { label: 'restore', message: 'restore' };
const UPDATE = { label: 'update', message: 'update' };

/**
 * How each answer looks: whether it is a problem, whether the page's title stands above it, the things to do about
 * it, and the mark on the extension's button. The words are the message of the same name.
 */
const NOTICES = {
  blocked: { tone: 'warning' },
  busy: { tone: 'warning' },
  closed: { actions: [OPEN_FOLIOLE], tone: 'warning' },
  denied: { tone: 'warning' },
  existing: { actions: [OPEN_ARTICLE, UPDATE], titled: true },
  highlight_added: { actions: [OPEN_ARTICLE], titled: true },
  highlight_exists: { actions: [OPEN_ARTICLE], titled: true },
  highlight_unlocated: { actions: [OPEN_ARTICLE], icon: 'done', tone: 'warning' },
  in_trash: { actions: [RESTORE], titled: true, tone: 'warning' },
  interrupted: { tone: 'warning' },
  no_article: { actions: [REPAIR], tone: 'warning' },
  no_transcript: { actions: [OPEN_ARTICLE], icon: 'done', tone: 'warning' },
  not_found: { actions: [GET_FOLIOLE], tone: 'warning' },
  outdated: { actions: [GET_FOLIOLE], tone: 'warning' },
  page_too_large: { tone: 'warning' },
  pending: { tone: 'warning' },
  permission: { tone: 'warning' },
  repair_opened: { icon: 'idle' },
  restored: { actions: [OPEN_ARTICLE], titled: true },
  rule_missed: { actions: [OPEN_ARTICLE, REPAIR], icon: 'done', tone: 'warning' },
  saved: { actions: [OPEN_ARTICLE], titled: true },
  saved_highlight: { actions: [OPEN_ARTICLE], titled: true },
  updated: { actions: [OPEN_ARTICLE], titled: true }
};

/**
 * The same for copying, whose problems need words that do not speak of saving. Any other answer looks as above.
 * The button's mark stays for saved pages.
 */
const COPY_NOTICES = {
  copied: { icon: 'idle', titled: true },
  copy_blocked: { tone: 'warning' },
  copy_closed: { actions: [OPEN_FOLIOLE], tone: 'warning' },
  copy_denied: { tone: 'warning' },
  copy_interrupted: { tone: 'warning' },
  copy_no_article: { actions: [REPAIR], tone: 'warning' },
  copy_no_transcript: { tone: 'warning' },
  copy_page_too_large: { tone: 'warning' },
  copy_ready: { actions: [COPY_AGAIN], icon: 'idle', tone: 'warning' },
  copy_rule_missed: { actions: [REPAIR], icon: 'idle', tone: 'warning' },
  copy_unknown: { tone: 'warning' }
};

/** Selected text matters more than an article that was already there. */
function noticeName({ highlight, status }) {
  if (!highlight || status === 'rule_missed' || status === 'no_transcript') return status;
  return highlight === 'added' && status === 'saved' ? 'saved_highlight' : `highlight_${highlight}`;
}

/** Shows a notice in the tab, and the matching mark on the extension's button. */
async function notify(tabId, message, { actions = [], icon, nodeId, title, titled, tone = 'done' } = {}) {
  await showIcon(tabId, icon ?? tone);
  const buttons = actions.map((action) => (
    { ...action, label: chrome.i18n.getMessage(action.label), message: action.message && { nodeId, type: action.message } }
  ));
  const notice = { actions: buttons, leaf: LEAF_PATH, text: chrome.i18n.getMessage(message), title: titled ? title : '', tone };
  await chrome.scripting.executeScript({ args: [notice], func: showNotice, target: { tabId } });
}

async function collectPage(tabId) {
  const [{ result }] = await chrome.scripting.executeScript({ files: ['collectPage.js'], target: { tabId } });
  return result;
}

/** Sends the page, and tells the user once when Foliole waits for them to allow this extension. */
function sendFromTab(tabId, path, page) {
  let asked = false;
  return sendPage(path, page, async () => {
    if (asked) return;
    asked = true;
    await notify(tabId, 'asking', { tone: 'busy' });
  });
}

/** Says how copying went. */
async function notifyCopy(tabId, name, title) {
  const notices = { ...NOTICES, ...COPY_NOTICES };
  const message = [`copy_${name}`, name].find((key) => notices[key]) ?? 'copy_unknown';
  await notify(tabId, message, { ...notices[message], title });
  return name;
}

async function writeToClipboard(tabId, text) {
  const [{ result }] = await chrome.scripting.executeScript({ args: [text], func: writeClipboard, target: { tabId } });
  return result;
}

/** Puts the page's text on the clipboard as Markdown. Foliole reads it the way it would be saved, but keeps nothing. */
export async function copyTab(tabId, { canReachFoliole = true } = {}) {
  const { html, title, url } = await collectPage(tabId);
  if (!canReachFoliole) return notifyCopy(tabId, 'permission');
  await notify(tabId, 'copying', { title, titled: true, tone: 'busy' });
  const { status, text } = await sendFromTab(tabId, 'copies', { html, url });
  if (!text) return notifyCopy(tabId, status);
  return notifyCopy(tabId, await writeToClipboard(tabId, text) ? status : 'ready', title);
}

export async function clipTab(tabId, { canReachFoliole = true, repair = false, restore = false, update = false } = {}) {
  // The page is read first, so the notice is never part of it.
  const { title, ...page } = await collectPage(tabId);
  if (!canReachFoliole) {
    await notify(tabId, 'permission', NOTICES.permission);
    return 'permission';
  }
  if (repair) await notify(tabId, 'repair_opening', { tone: 'busy' });
  else if (update) await notify(tabId, 'updating', { title, titled: true, tone: 'busy' });
  else await notify(tabId, 'saving', { title, titled: true, tone: 'busy' });
  const answer = await sendFromTab(tabId, repair ? 'repairs' : 'pages', { ...page, restore, update });
  const name = noticeName(answer);
  // Some articles cannot be updated from the page, such as a PDF.
  const actions = NOTICES[name]?.actions?.filter((action) => action !== UPDATE || answer.can_update);
  if (NOTICES[name]) await notify(tabId, name, { ...NOTICES[name], actions, nodeId: answer.node_id, title });
  else {
    console.warn('[clipper] unexpected answer', name);
    await notify(tabId, 'unknown', { tone: 'warning' });
  }
  return name;
}

/** Shows a saved article in Foliole, which comes to the front. */
async function openArticle(tabId, nodeId) {
  const { status } = await sendPage('opens', { node_id: nodeId }, () => undefined);
  // The article is still in the library, so the button keeps its mark.
  if (status !== 'opened') await notify(tabId, NOTICES[status] ? status : 'unknown', { tone: 'warning', ...NOTICES[status], icon: 'done' });
}

// Lets a development check run the same steps as a click.
Object.assign(globalThis, { clipTab, copyTab });

function run(tabId, { copy, ...options }) {
  void (copy ? copyTab : clipTab)(tabId, options).catch(async (error) => {
    console.warn('[clipper]', error);
    // A page the browser does not let extensions read, such as its own settings, has no room for a notice either.
    await showIcon(tabId, 'warning');
    await chrome.action.setTitle({ tabId, title: chrome.i18n.getMessage('page_refused') });
  });
}

// Granted on installation unless the user took it away; asking again shows nothing while it is still there.
// The browser only allows asking directly after a click, so nothing may be awaited before.
// The clipboard is asked for with the first copy. Without it copying still works, with one more click on the page.
function runFromClick(tab, options) {
  const foliole = { origins: ['http://127.0.0.1/*'] };
  void chrome.permissions.request(options?.copy ? { ...foliole, permissions: ['clipboardWrite'] } : foliole)
    .then((granted) => granted || chrome.permissions.contains(foliole))
    .catch(() => true)
    .then((canReachFoliole) => run(tab.id, { ...options, canReachFoliole }));
}

chrome.action.onClicked.addListener((tab) => runFromClick(tab));

// The menu of the extension's own button: copying, and the repair of an article that turns out wrong only after it was saved.
chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    for (const { label, message } of [COPY, REPAIR]) {
      chrome.contextMenus.create({ contexts: ['action'], id: message, title: chrome.i18n.getMessage(label) });
    }
  });
});
chrome.contextMenus.onClicked.addListener(({ menuItemId }, tab) => {
  if (menuItemId === COPY.message && tab) runFromClick(tab, { copy: true });
  if (menuItemId === REPAIR.message && tab) runFromClick(tab, { repair: true });
});

// Only this extension's own notice can send this; web pages have no way to.
chrome.runtime.onMessage.addListener(({ nodeId, type }, sender) => {
  if (!sender.tab) return;
  const tabId = sender.tab.id;
  if (type === OPEN_ARTICLE.message) void openArticle(tabId, nodeId).catch((error) => console.warn('[clipper]', error));
  if (type === COPY_AGAIN.message) {
    void writeToClipboard(tabId, null).then((written) => notifyCopy(tabId, written ? 'copied' : 'unknown'))
      .catch((error) => console.warn('[clipper]', error));
  }
  if (type === REPAIR.message) run(tabId, { repair: true });
  if (type === RESTORE.message) run(tabId, { restore: true });
  if (type === UPDATE.message) run(tabId, { update: true });
  if (type === 'page-changed') void showIcon(tabId, 'idle');
});
