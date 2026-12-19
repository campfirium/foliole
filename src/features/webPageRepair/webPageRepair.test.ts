import { expect, it } from 'vitest';

import type { Translate } from '../../shared/localization/LocalizationProvider';

import { articleRepairTarget, subscriptionRepairTarget, topicRepairTarget, typedListRepairTarget } from './webPageRepairRequest';
import { webPageRepairAgentText, webPageRepairPrompt } from './webPageRepairText';

const t = ((key: string) => key) as unknown as Translate;

it('takes the page of a Topic only from the web page it was imported from', () => {
  const source = (sourceKind: string, sourceLocator: string, sourceNodeId = 'topic') =>
    topicRepairTarget('topic', { importSource: { sourceKind, sourceLocator }, sourceNodeId });
  expect(source('html', 'https://example.com/a')).toEqual({ kind: 'article', url: 'https://example.com/a' });
  expect(source('html', 'https://example.com/a', 'parent')).toBeNull();
  expect(source('html', '/Users/me/page.html')).toBeNull();
  expect(source('pdf', 'https://example.com/a.pdf')).toBeNull();
  expect(topicRepairTarget('topic', null)).toBeNull();
});

it('takes the page of a subscription only when its posts are picked from a page', () => {
  expect(subscriptionRepairTarget('https://example.com/blog#foliole-list=a.title')).toEqual({ kind: 'list', url: 'https://example.com/blog' });
  expect(subscriptionRepairTarget('https://example.com/feed.xml')).toBeNull();
});

it('reads a typed address with or without its scheme and refuses what is no web address', () => {
  expect(typedListRepairTarget(' example.com/blog ')).toEqual({ kind: 'list', url: 'https://example.com/blog' });
  expect(typedListRepairTarget('http://example.com/')).toEqual({ kind: 'list', url: 'http://example.com/' });
  for (const typed of ['', 'not an address', 'word', 'file:///etc/hosts']) expect(typedListRepairTarget(typed)).toBeNull();
  expect(articleRepairTarget('javascript:alert(1)')).toBeNull();
});

it('ends the input where the person goes on to say what is wrong', () => {
  expect(webPageRepairPrompt({ kind: 'article', url: 'https://example.com/a' }, t)).toBe('https://example.com/a\ndesktop.webPageRepair.prompt');
  expect(webPageRepairPrompt({ kind: 'list', url: 'https://example.com/' }, t)).toBe('https://example.com/\ndesktop.webPageRepair.listPrompt');
});

it('gives another agent the page and the commands to inspect, try and save', () => {
  const article = webPageRepairAgentText({ kind: 'article', url: 'https://www.example.com/a?b=1&c=2' }, t);
  expect(article).toContain('foliole web-capture/inspect --url "https://www.example.com/a?b=1&c=2"');
  expect(article).toMatch(/foliole web-capture\/rules-save --scope \S*example\.com --content-selector "SELECTOR"/);
  const list = webPageRepairAgentText({ kind: 'list', url: 'https://example.com/blog' }, t);
  expect(list).toContain('foliole web-capture/inspect --url "https://example.com/blog" --show posts');
  expect(list).toContain('foliole web-capture/rules-save --url "https://example.com/blog" --links-selector "SELECTOR"');
});

it('never lets an address run anything in the shell it is pasted into', () => {
  const text = webPageRepairAgentText({ kind: 'article', url: 'https://example.com/a?x=$(touch%20p)`id`"\'\\!z' }, t);
  const commands = text.split('\n').filter((line) => line.includes('foliole web-capture/'));
  expect(commands).toHaveLength(3);
  for (const command of commands) expect(command.replace(/"SELECTOR"/g, '').replace(/"[^"$`\\!]*"/, '')).not.toMatch(/["$`\\!]/);
});
