// @vitest-environment node
import { expect, it } from 'vitest';

import { isPortableWebPageSelector } from './webPageSelector.js';

it.each([
  'article.product_page h1', '.post, #main > p + p ~ ul', '[data-role="a:b > c"], a[href^=\'/x\'], img[alt], a[rel=next]',
  'div:has(> .entry, > p)', 'p:not(.a):nth-child(2n + 1)', ':is(h1, h2):first-of-type', '.md\\:grid', '#\\31 a', '.正文 p', 'a[rel="x" i]'
])('takes the standard selector %s', (selector) => expect(isPortableWebPageSelector(selector)).toBe(true));

it.each([
  ':contains("a")', 'p:has(:contains(a))', 'p:eq(0)', ':header', 'p::before', '[a!=b]', '[href=/x]', 'div >', '> p', 'p, > a', 'p < a',
  'a || b', '.1a', ':is(> p)'
])('refuses %s, which some device cannot read', (selector) => expect(isPortableWebPageSelector(selector)).toBe(false));
