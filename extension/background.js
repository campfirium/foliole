import { savePage } from './foliole.js';
import { showNotice } from './notice.js';

const SAVE_COPY = { label: 'Save another copy', message: 'save-copy' };
const OPEN_FOLIOLE = { href: 'foliole://open', label: 'Open Foliole' };

const NOTICES = {
  blocked: { text: 'This page asks you to sign in or refuses access. Nothing was saved.' },
  busy: { text: 'Foliole is asking about another extension. Answer it there, then click again.' },
  closed: { action: OPEN_FOLIOLE, text: 'Foliole is not open, or Browser extension is off in Settings → General → External access. Nothing was saved.' },
  denied: { text: 'Foliole was told not to allow this extension. To be asked again, turn Browser extension off and on in Foliole’s settings.' },
  existing: { action: SAVE_COPY, text: 'Already in your library.' },
  in_trash: { action: SAVE_COPY, text: 'This page is in Foliole’s Trash. Nothing was saved.' },
  interrupted: { text: 'The connection to Foliole was lost. Click again to check whether the page was saved.' },
  no_article: { text: 'No article was found on this page. Nothing was saved.' },
  page_too_large: { text: 'This page is too large to save.' },
  pending: { text: 'Allow this extension in Foliole, then click again.' },
  rule_missed: { text: 'Saved to Foliole, but the custom rule for this site found nothing.' },
  saved: { text: 'Saved to Foliole.' }
};

export async function clipTab(tabId, { saveCopy = false } = {}) {
  const target = { tabId };
  const notify = (text, action = null) => chrome.scripting.executeScript({ args: [text, action], func: showNotice, target });
  // The page is read first, so the notice is never part of it.
  const [{ result: page }] = await chrome.scripting.executeScript({ files: ['collectPage.js'], target });
  await notify('Saving to Foliole…');
  let asked = false;
  const { status } = await savePage({ ...page, save_copy: saveCopy }, async () => {
    if (asked) return;
    asked = true;
    await notify('Foliole is asking whether to allow this extension.');
  });
  const { action, text } = NOTICES[status] ?? { text: `Foliole could not save this page (${status}).` };
  await notify(text, action);
  return status;
}

// Lets a development check run the same steps as a click.
globalThis.clipTab = clipTab;

function run(tabId, options) {
  void clipTab(tabId, options).catch(async (error) => {
    console.warn('[clipper]', error);
    // A page the browser does not let extensions read, such as its own settings, has no room for a notice either.
    await chrome.action.setBadgeText({ tabId, text: '!' });
    await chrome.action.setTitle({ tabId, title: 'This page cannot be saved.' });
  });
}

chrome.action.onClicked.addListener((tab) => run(tab.id));

// Only this extension's own notice can send this; web pages have no way to.
chrome.runtime.onMessage.addListener((message, sender) => {
  if (message === SAVE_COPY.message && sender.tab) run(sender.tab.id, { saveCopy: true });
});
