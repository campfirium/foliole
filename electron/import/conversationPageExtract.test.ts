// @vitest-environment node
import { expect, it } from 'vitest';

import type { WebPageRule } from '../../lib/core/import/webPageRule.js';

import { extractWebPage } from './webPageExtract.js';
import { webPageArticlePayload } from './webPageRead.js';

const LONG = 'Incremental reading keeps many articles moving a little every day instead of finishing one at once. '.repeat(8);
const CHATGPT = 'https://chatgpt.com/c/6b2a0fdb-f4ac';
const GEMINI = 'https://gemini.google.com/app/e87b6c6ac16404a5';

async function read(url: string, title: string, main: string, rule: WebPageRule | null = null) {
  const page = `<html><head><title>${title}</title></head><body><nav>History</nav><main>${main}</main></body></html>`;
  const result = extractWebPage({ bytes: new TextEncoder().encode(page), contentType: 'text/html; charset=utf-8', rule, url });
  if (result.kind !== 'article') throw new Error(result.kind);
  return { markdown: (await webPageArticlePayload({ ...result, finalUrl: url })).content, title: result.title };
}

const said = (role: string, words: string) => `<h4 class="sr-only" data-conversation-role="${role}"><span>${words} said:</span></h4>`;
const NEW_TURNS = `
  <div data-transcript-key="user-message-a-0">${said('user', 'You')}<div data-user-message-bubble="true"><div class="whitespace-pre-wrap">first line
second line</div></div><div data-markdown-copy="exclude"><button>Copy message</button></div></div>
  <div data-transcript-key="0c1f"><span role="status">Searched 12 websites</span></div>
  <div data-transcript-key="assistant-message-0">${said('assistant', 'ChatGPT')}<div><h1>Plan</h1><h2>Step</h2><p>${LONG}</p>
    <div data-markdown-copy="code-block"><div data-markdown-copy="exclude">Python</div><div><code class="whitespace-pre!"><span>def f():
    return 1</span></code></div></div>
    <div data-markdown-copy="code-block" data-markdown-copy-text="\`\`\`mermaid
flowchart TD
  A --> B
\`\`\`"><svg></svg></div>
    <p>It is known<span data-chatgpt-copy-reference="0"><a href="https://cpsc.gov/x"><img src="https://t0.gstatic.com/faviconV2?url=x">cpsc.gov</a></span></p></div></div>
  <div data-transcript-key="user-message-b-0">${said('user', 'You')}<div>short</div></div>
  <div data-transcript-key="assistant-message-1">${said('assistant', 'ChatGPT')}<p>Yes.</p></div>`;

it('keeps every message of a ChatGPT conversation in order, without the labels and buttons around them', async () => {
  const { markdown, title } = await read(CHATGPT, 'Reading plan', NEW_TURNS);
  expect(title).toBe('Reading plan');
  expect(markdown.split('\n').filter((line) => line.startsWith('#')))
    .toEqual(['# Reading plan', '## You', '## ChatGPT', '### Plan', '#### Step', '## You', '## ChatGPT']);
  expect(markdown).toMatch(/first line\s*\n\s*second line/);
  expect(markdown).toContain('```\ndef f():\n    return 1\n```');
  expect(markdown).toContain('```\nflowchart TD\n  A --> B\n```');
  expect(markdown).toContain('It is known [cpsc.gov](https://cpsc.gov/x)');
  expect(markdown).toMatch(/## You\s+short\s+## ChatGPT\s+Yes\.$/);
  expect(markdown).not.toMatch(/said:|Copy message|Searched|Python|History|favicon/);
});

it.each([
  ['signed in', '<section data-testid="conversation-turn-1" data-turn="ROLE"><div data-message-author-role="ROLE">TEXT</div></section>'],
  ['shared', '<div data-message-author-role="ROLE">TEXT</div>'],
  ['signed out', '<li data-message-role="ROLE"><h4 data-message-attribution="">Someone said:</h4><div>TEXT</div></li>']
])('knows the messages of a conversation %s', async (_name, turn) => {
  const turns = [['user', 'One?'], ['assistant', LONG], ['user', 'Two?'], ['assistant', 'Three.']]
    .map(([role, text]) => turn.replaceAll('ROLE', role!).replace('TEXT', `<p>${text}</p>`)).join('');
  const { markdown, title } = await read(CHATGPT, 'ChatGPT', turns);
  // The site's name says nothing about the conversation, so its first question does.
  expect(title).toBe('One?');
  expect(markdown.replace(/\s+/g, ' ')).toBe(`# One? ## You One? ## ChatGPT ${LONG}## You Two? ## ChatGPT Three.`);
});

it('keeps every message of a Gemini conversation, with its formulas', async () => {
  const { markdown, title } = await read(GEMINI, 'Google Gemini', `<div class="conversation-container">
    <user-query><h2 class="cdk-visually-hidden">You said</h2><p class="query-text-line">What is energy?</p></user-query>
    <model-response><model-thoughts>Show thinking</model-thoughts><message-content><p>${LONG}</p>
      <p>It is <span class="math-inline" data-math="E=mc^2"><span aria-hidden="true">E=mc2</span></span>.</p>
      <div class="math-block" data-math="\\int x"><span>junk</span></div></message-content></model-response></div>
    <div class="conversation-container"><user-query><p>Thanks</p></user-query><model-response><p>Welcome.</p></model-response></div>`);
  expect(title).toBe('What is energy?');
  expect(markdown).toContain('It is $E=mc^2$.');
  expect(markdown).toContain('$$\n\\int x\n$$');
  expect(markdown).toMatch(/## You\s+Thanks\s+## Gemini\s+Welcome\.$/);
  expect(markdown).not.toMatch(/You said|Show thinking|junk/);
});

it('keeps the questions Gemini hides from screen readers', async () => {
  const question = (label: string, lines: string[]) => `<user-query><user-query-content><div class="query-text gds-body-l">
    <h5 class="cdk-visually-hidden screen-reader-user-query-label">You said ${label}</h5>
    ${lines.map((line) => `<p class="query-text-line" aria-hidden="true"><span>${line}</span></p>`).join('')}</div>
    <button><mat-icon aria-hidden="true">copy</mat-icon></button></user-query-content></user-query>`;
  const { markdown } = await read(GEMINI, 'Sums - Google Gemini', `${question('A B', ['First line', 'Second line'])}
    <model-response><p>${LONG}</p></model-response>`);
  expect(markdown).toMatch(/^# Sums\s+## You\s+First line\s+Second line\s+## Gemini/);
  expect(markdown).not.toMatch(/You said|copy/);
});

it.each([
  ['a later question', 27, 'user', true], ['an answer', 2, 'assistant', true], ['the first question', 1, 'user', false]
])('marks what is missing before a conversation that starts with %s', async (_name, number, role, isMarked) => {
  const other = role === 'user' ? 'assistant' : 'user';
  const turns = [[number, role], [number + 1, other]].map(([at, by]) => (
    `<section data-testid="conversation-turn-${at}" data-turn="${by}"><p>${LONG}</p></section>`)).join('');
  const { markdown } = await read(CHATGPT, 'Talk', turns);
  expect(/^# Talk\s+……\s+## /.test(markdown)).toBe(isMarked);
  expect(markdown.includes('……')).toBe(isMarked);
});

it('keeps the whole text of a conversation whose messages are marked in an unknown way', async () => {
  const { markdown } = await read(CHATGPT, 'Talk', `<div><p>Short question</p></div><div><p>${LONG}</p></div><div><p>Short answer</p></div>`);
  expect(markdown).toMatch(/Short question[\s\S]+Incremental[\s\S]+Short answer/);
});

it('leaves other pages, and pages with a custom rule, as they were', async () => {
  const other = await read('https://blog.example/c/1', 'Post', `<article><p>${LONG}</p><p>${LONG}</p></article>`);
  expect(other.markdown).not.toContain('## ');
  const ruled = await read(CHATGPT, 'Talk', NEW_TURNS, { content: '[data-transcript-key="assistant-message-1"]', scope: 'chatgpt.com' });
  expect(ruled.markdown).toContain('Yes.');
  expect(ruled.markdown).not.toContain('short');
});
