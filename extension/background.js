import { sendPage } from './foliole.js';
import { LEAF_PATH, showIcon } from './icon.js';
import { showNotice } from './notice.js';

const GET_FOLIOLE = { href: 'https://foliole.app/', label: 'get_foliole' };
const OPEN_ARTICLE = { label: 'open', message: 'open' };
const OPEN_FOLIOLE = { href: 'foliole://open', label: 'open_foliole' };
const REPAIR = { label: 'repair', message: 'repair' };
const RESTORE = { label: 'restore', message: 'restore' };
const SAVE_COPY = { label: 'save_copy', message: 'save-copy' };

/**
 * How each answer looks: whether it is a problem, whether the page's title stands above it, the one thing to do about
 * it, and the mark on the extension's button. The words are the message of the same name.
 */
const NOTICES = {
  blocked: { tone: 'warning' },
  busy: { tone: 'warning' },
  closed: { action: OPEN_FOLIOLE, tone: 'warning' },
  denied: { tone: 'warning' },
  existing: { action: OPEN_ARTICLE, titled: true },
  highlight_added: { action: OPEN_ARTICLE, titled: true },
  highlight_exists: { action: OPEN_ARTICLE, titled: true },
  highlight_unlocated: { action: OPEN_ARTICLE, icon: 'done', tone: 'warning' },
  in_trash: { action: RESTORE, titled: true, tone: 'warning' },
  interrupted: { tone: 'warning' },
  no_article: { action: REPAIR, tone: 'warning' },
  no_transcript: { action: OPEN_ARTICLE, icon: 'done', tone: 'warning' },
  not_found: { action: GET_FOLIOLE, tone: 'warning' },
  page_too_large: { tone: 'warning' },
  pending: { tone: 'warning' },
  permission: { tone: 'warning' },
  repair_opened: { icon: 'idle' },
  restored: { action: OPEN_ARTICLE, titled: true },
  rule_missed: { action: REPAIR, icon: 'done', tone: 'warning' },
  saved: { action: OPEN_ARTICLE, titled: true },
  saved_highlight: { action: OPEN_ARTICLE, titled: true }
};

/** Selected text matters more than an article that was already there. */
function noticeName({ highlight, status }) {
  if (!highlight || status === 'rule_missed' || status === 'no_transcript') return status;
  return highlight === 'added' && status === 'saved' ? 'saved_highlight' : `highlight_${highlight}`;
}

/** Shows a notice in the tab, and the matching mark on the extension's button. */
async function notify(tabId, message, { action, icon, nodeId, title, titled, tone = 'done' } = {}) {
  await showIcon(tabId, icon ?? tone);
  const button = action
    ? { ...action, label: chrome.i18n.getMessage(action.label), message: action.message && { nodeId, type: action.message } }
    : null;
  const notice = { action: button, leaf: LEAF_PATH, text: chrome.i18n.getMessage(message), title: titled ? title : '', tone };
  await chrome.scripting.executeScript({ args: [notice], func: showNotice, target: { tabId } });
}

export async function clipTab(tabId, { canReachFoliole = true, repair = false, restore = false, saveCopy = false } = {}) {
  // The page is read first, so the notice is never part of it.
  const [{ result }] = await chrome.scripting.executeScript({ files: ['collectPage.js'], target: { tabId } });
  const { title, ...page } = result;
  if (!canReachFoliole) {
    await notify(tabId, 'permission', NOTICES.permission);
    return 'permission';
  }
  await (repair ? notify(tabId, 'repair_opening', { tone: 'busy' }) : notify(tabId, 'saving', { title, titled: true, tone: 'busy' }));
  let asked = false;
  const answer = await sendPage(repair ? 'repairs' : 'pages', { ...page, restore, save_copy: saveCopy }, async () => {
    if (asked) return;
    asked = true;
    await notify(tabId, 'asking', { tone: 'busy' });
  });
  const name = noticeName(answer);
  if (NOTICES[name]) await notify(tabId, name, { ...NOTICES[name], nodeId: answer.node_id, title });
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
globalThis.clipTab = clipTab;

function run(tabId, options) {
  void clipTab(tabId, options).catch(async (error) => {
    console.warn('[clipper]', error);
    // A page the browser does not let extensions read, such as its own settings, has no room for a notice either.
    await showIcon(tabId, 'warning');
    await chrome.action.setTitle({ tabId, title: chrome.i18n.getMessage('page_refused') });
  });
}

// Granted on installation unless the user took it away; asking again shows nothing while it is still there.
// The browser only allows asking directly after a click, so nothing may be awaited before.
function runFromClick(tab, options) {
  void chrome.permissions.request({ origins: ['http://127.0.0.1/*'] })
    .catch(() => true)
    .then((canReachFoliole) => run(tab.id, { ...options, canReachFoliole }));
}

chrome.action.onClicked.addListener((tab) => runFromClick(tab));

// In the menu of the extension's own button, for an article that turns out wrong only after it was saved: have its
// capture fixed, then save the page again beside the first article.
const MENU = { [REPAIR.message]: { repair: true }, [SAVE_COPY.message]: { saveCopy: true } };
chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    for (const { label, message } of [REPAIR, SAVE_COPY]) {
      chrome.contextMenus.create({ contexts: ['action'], id: message, title: chrome.i18n.getMessage(label) });
    }
  });
});
chrome.contextMenus.onClicked.addListener(({ menuItemId }, tab) => {
  if (MENU[menuItemId] && tab) runFromClick(tab, MENU[menuItemId]);
});

// Only this extension's own notice can send this; web pages have no way to.
chrome.runtime.onMessage.addListener(({ nodeId, type }, sender) => {
  if (!sender.tab) return;
  const tabId = sender.tab.id;
  if (type === OPEN_ARTICLE.message) void openArticle(tabId, nodeId).catch((error) => console.warn('[clipper]', error));
  if (type === REPAIR.message) run(tabId, { repair: true });
  if (type === RESTORE.message) run(tabId, { restore: true });
  if (type === 'page-changed') void showIcon(tabId, 'idle');
});
