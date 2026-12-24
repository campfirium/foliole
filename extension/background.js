import { sendPage } from './foliole.js';
import { showNotice } from './notice.js';

const SAVE_COPY = { label: 'save_copy', message: 'save-copy' };
const REPAIR = { label: 'repair', message: 'repair' };
const GET_FOLIOLE = { href: 'https://foliole.app/', label: 'get_foliole' };
const OPEN_FOLIOLE = { href: 'foliole://open', label: 'open_foliole' };

/** How each answer looks: its color, and the button under it. The words are the message of the same name. */
const NOTICES = {
  blocked: { tone: 'warning' },
  busy: { tone: 'warning' },
  closed: { action: OPEN_FOLIOLE, tone: 'warning' },
  denied: { tone: 'warning' },
  existing: { action: SAVE_COPY },
  highlight_added: {},
  highlight_exists: {},
  highlight_unlocated: { tone: 'warning' },
  in_trash: { action: SAVE_COPY, tone: 'warning' },
  interrupted: { tone: 'warning' },
  no_article: { action: REPAIR, tone: 'warning' },
  no_transcript: { tone: 'warning' },
  not_found: { action: GET_FOLIOLE, tone: 'warning' },
  page_too_large: { tone: 'warning' },
  pending: { tone: 'warning' },
  permission: { tone: 'warning' },
  repair_opened: {},
  rule_missed: { action: REPAIR, tone: 'warning' },
  saved: {},
  saved_highlight: {}
};

/** Selected text matters more than an article that was already there. */
function noticeName({ highlight, status }) {
  if (!highlight || status === 'rule_missed' || status === 'no_transcript') return status;
  return highlight === 'added' && status === 'saved' ? 'saved_highlight' : `highlight_${highlight}`;
}

export async function clipTab(tabId, { canReachFoliole = true, repair = false, saveCopy = false } = {}) {
  const target = { tabId };
  const notify = (message, { action, tone = 'done' } = {}) => {
    const button = action ? { ...action, label: chrome.i18n.getMessage(action.label) } : null;
    return chrome.scripting.executeScript({ args: [{ action: button, text: chrome.i18n.getMessage(message), tone }], func: showNotice, target });
  };
  // The page is read first, so the notice is never part of it.
  const [{ result: page }] = await chrome.scripting.executeScript({ files: ['collectPage.js'], target });
  if (!canReachFoliole) {
    await notify('permission', NOTICES.permission);
    return 'permission';
  }
  const busy = { tone: 'busy' };
  await (repair ? notify('repair_opening', busy) : notify('saving', busy));
  let asked = false;
  const answer = await sendPage(repair ? 'repairs' : 'pages', { ...page, save_copy: saveCopy }, async () => {
    if (asked) return;
    asked = true;
    await notify('asking', busy);
  });
  const name = noticeName(answer);
  if (NOTICES[name]) await notify(name, NOTICES[name]);
  else {
    console.warn('[clipper] unexpected answer', name);
    await notify('unknown', { tone: 'warning' });
  }
  return name;
}

// Lets a development check run the same steps as a click.
globalThis.clipTab = clipTab;

function run(tabId, options) {
  void clipTab(tabId, options).catch(async (error) => {
    console.warn('[clipper]', error);
    // A page the browser does not let extensions read, such as its own settings, has no room for a notice either.
    await chrome.action.setBadgeText({ tabId, text: '!' });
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

// In the menu of the extension's own button, for an article that turns out wrong only after it was saved.
chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({ contexts: ['action'], id: REPAIR.message, title: chrome.i18n.getMessage(REPAIR.label) });
});
chrome.contextMenus.onClicked.addListener(({ menuItemId }, tab) => {
  if (menuItemId === REPAIR.message && tab) runFromClick(tab, { repair: true });
});

// Only this extension's own notice can send this; web pages have no way to.
chrome.runtime.onMessage.addListener((message, sender) => {
  if (!sender.tab) return;
  if (message === SAVE_COPY.message) run(sender.tab.id, { saveCopy: true });
  if (message === REPAIR.message) run(sender.tab.id, { repair: true });
});
