import { showNotice } from './notice.js';

const MESSAGES = {
  blocked: 'This page is a sign-in or security check. Nothing was saved.',
  existing: 'Already in your library.',
  no_article: 'No article was found on this page. Nothing was saved.',
  restored: 'Already in your library. It was restored from the trash.',
  rule_missed: 'Saved to Foliole, but the custom rule for this site found nothing.',
  saved: 'Saved to Foliole.'
};

async function readConfig() {
  const response = await fetch(chrome.runtime.getURL('dev-config.json'));
  return response.json();
}

async function sendPage(page) {
  const { key, port } = await readConfig();
  let response;
  try {
    response = await fetch(`http://127.0.0.1:${port}/clipper/v1/pages`, {
      body: JSON.stringify(page), headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, method: 'POST'
    });
  } catch {
    return 'Foliole is not open. Nothing was saved.';
  }
  const answer = await response.json();
  if (!response.ok) return `Foliole could not save this page (${answer.error}).`;
  return MESSAGES[answer.status] ?? `Foliole could not save this page (${answer.status}).`;
}

export async function clipTab(tabId) {
  const target = { tabId };
  const notify = (text) => chrome.scripting.executeScript({ args: [text], func: showNotice, target });
  // The page is read first, so the notice is never part of it.
  const [{ result: page }] = await chrome.scripting.executeScript({ files: ['collectPage.js'], target });
  await notify('Saving to Foliole…');
  const message = await sendPage(page);
  await notify(message);
  return message;
}

// Lets a development check run the same steps as a click.
globalThis.clipTab = clipTab;

chrome.action.onClicked.addListener((tab) => {
  void clipTab(tab.id).catch(async (error) => {
    console.warn('[clipper]', error);
    // A page the browser does not let extensions read, such as its own settings, has no room for a notice either.
    await chrome.action.setBadgeText({ tabId: tab.id, text: '!' });
    await chrome.action.setTitle({ tabId: tab.id, title: 'This page cannot be saved.' });
  });
});
