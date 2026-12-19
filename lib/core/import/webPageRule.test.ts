import { expect, it } from 'vitest';

import {
  isWebPageRuleKey, matchWebPageRule, normalizeWebPageRuleScope, parseWebPageRule, webPageRuleKey
} from './webPageRule.js';

const rules = ['example.com', 'example.com/blog', 'example.com/blog/notes', 'docs.example.com']
  .map((scope) => ({ content: 'main', scope }));
const matched = (url: string) => matchWebPageRule(rules, url)?.scope ?? null;

it('names a site or a path the same way however it was typed', () => {
  expect(normalizeWebPageRuleScope('Example.com')).toBe('example.com');
  expect(normalizeWebPageRuleScope(' https://www.example.com/blog/ ')).toBe('example.com/blog');
  expect(normalizeWebPageRuleScope('docs.example.com:8443/a')).toBe('docs.example.com:8443/a');
  for (const invalid of ['', 'localhost', '*.example.com', 'example.com/?q=1', 'ftp://example.com', 'a b.com', 'https://u:p@example.com']) {
    expect(normalizeWebPageRuleScope(invalid)).toBeNull();
  }
});

it('covers whole path segments, with the longest path first', () => {
  expect(matched('https://www.example.com/blog/notes/1?x=2')).toBe('example.com/blog/notes');
  expect(matched('http://example.com/blog')).toBe('example.com/blog');
  expect(matched('https://example.com/blogger/1')).toBe('example.com');
  expect(matched('https://docs.example.com/blog/1')).toBe('docs.example.com');
  expect(matched('https://other.example.com/blog/1')).toBeNull();
  expect(matched('https://notexample.com/')).toBeNull();
});

it('reads a stored value that is no rule as none', () => {
  const key = webPageRuleKey('example.com:8443/blog');
  expect(isWebPageRuleKey(key)).toBe(true);
  expect(parseWebPageRule('{"scope":"example.com","content":"main"}')).toEqual({ content: 'main', scope: 'example.com' });
  for (const value of ['null', '{', '{"scope":"example.com"}', '{"scope":"https://example.com/","content":"main"}']) {
    expect(parseWebPageRule(value)).toBeNull();
  }
});
