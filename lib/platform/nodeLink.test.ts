import { expect, it } from 'vitest';

import { buildNodeLink, parseNodeLink, resolveNodeIdInput } from './nodeLink.js';

it('round-trips node IDs through a link', () => {
  for (const id of ['node-0b9c2c1e-4a51-4f0e-9d3b-1d6f0a2b7c11', 'node-readwise-42', 'special-inbox']) {
    const link = buildNodeLink(id);
    expect(link).toBe(`foliole://node/${id}`);
    expect(parseNodeLink(link)).toBe(id);
  }
});

it('opens the content when a link carries details it does not know', () => {
  expect(parseNodeLink('foliole://node/node-1?row=r2')).toBe('node-1');
  expect(parseNodeLink('foliole://node/node-1#part')).toBe('node-1');
  expect(parseNodeLink('  foliole://node/node-1\n')).toBe('node-1');
});

it.each([
  'foliole://node/', 'foliole://node/?id=node-1', 'foliole://node/a/b', 'foliole://node/a%20b',
  'foliole://node/node 1', 'foliole://node/-a', 'foliole://other/node-1', 'https://node/node-1', 'node-1',
  `foliole://node/${'a'.repeat(129)}`, null, 7
])('rejects %s', (raw) => {
  expect(parseNodeLink(raw)).toBeNull();
});

it('does not build a link that could not be opened', () => {
  expect(buildNodeLink('a b')).toBeNull();
  expect(buildNodeLink('')).toBeNull();
});

it('takes an ID or a link where an ID is expected', () => {
  expect(resolveNodeIdInput(' node-1 ')).toBe('node-1');
  expect(resolveNodeIdInput('foliole://node/node-1')).toBe('node-1');
  expect(resolveNodeIdInput('foliole://node/')).toBe('');
  expect(resolveNodeIdInput(undefined)).toBe('');
});
