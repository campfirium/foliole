import { expect, it } from 'vitest';

import { parseSingleWebLink, readSingleWebLink } from './webLinkDetection.js';

it('accepts one http(s) address and nothing else', () => {
  expect(parseSingleWebLink('  https://arxiv.org/abs/2312.00752 \n')).toBe('https://arxiv.org/abs/2312.00752');
  expect(parseSingleWebLink('see https://a.example/x')).toBeNull();
  expect(parseSingleWebLink('https://a.example/x\nhttps://b.example/y')).toBeNull();
  expect(parseSingleWebLink('ftp://a.example/x')).toBeNull();
  expect(parseSingleWebLink('https://user:pw@a.example/x')).toBeNull();
  expect(parseSingleWebLink('just words')).toBeNull();
});

it('treats a copied link that also arrived as one anchor as a single link', () => {
  const url = 'https://blog.example/post?id=1';
  expect(readSingleWebLink({ html: `<meta charset="utf-8"><a href="${url}">${url}</a>`, plainText: url })).toBe(url);
  expect(readSingleWebLink({ html: `<a href="${url}">The post title</a>`, plainText: url })).toBe(url);
  expect(readSingleWebLink({ html: '', plainText: url })).toBe(url);
});

it('keeps rich content with a link in it as rich content', () => {
  const url = 'https://blog.example/post';
  expect(readSingleWebLink({ html: `<a href="${url}">a</a><a href="https://other.example">b</a>`, plainText: url })).toBeNull();
  expect(readSingleWebLink({ html: `<a href="https://other.example">x</a>`, plainText: url })).toBeNull();
  expect(readSingleWebLink({ html: `<p>${url}</p><img src="https://blog.example/i.png">`, plainText: url })).toBeNull();
  expect(readSingleWebLink({ html: '<p>Some quoted paragraph</p>', plainText: url })).toBeNull();
});
