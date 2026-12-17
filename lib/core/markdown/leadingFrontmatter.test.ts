import { describe, expect, it } from 'vitest';

import {
  findLeadingFrontmatter,
  joinLeadingFrontmatter,
  joinNodeFrontmatterAndBody,
  readLeadingFrontmatterLines,
  splitLeadingFrontmatter,
  stripLeadingFrontmatter
} from './leadingFrontmatter.js';

const roundTrips = [
  '---\nauthor: A\n---\nbody',
  '---\nauthor: A\n---\n\nbody\n',
  '---\r\nauthor: A\r\ntags:\r\n  - x\r\n---\r\n\r\nbody\r\n',
  '---\nauthor: A\n---',
  '---\n---\nbody',
  '---\n\n---\nbody',
  '  ---  \nk: v\n \t--- \nbody',
  '---\n# comment\nk:   v # trailing\nnested:\n  a: [1, 2]\n---\n# Title\n'
];

describe('leading frontmatter recognition', () => {
  it.each(roundTrips)('round-trips byte for byte: %j', (text) => {
    const parts = splitLeadingFrontmatter(text);
    expect(parts).not.toBeNull();
    expect(joinLeadingFrontmatter(parts!)).toBe(text);
  });

  it('splits yaml from body and keeps blank lines in the body', () => {
    const parts = splitLeadingFrontmatter('---\nauthor: A\n---\n\nbody')!;
    expect(parts.frontmatter).toBe('author: A');
    expect(parts.body).toBe('\nbody');
    expect(parts.newline).toBe('\n');
    expect(parts.closingNewline).toBe('\n');
  });

  it('keeps the CRLF style of the document', () => {
    const parts = splitLeadingFrontmatter('---\r\na: 1\r\nb: 2\r\n---\r\nbody')!;
    expect(parts.frontmatter).toBe('a: 1\r\nb: 2');
    expect(parts.newline).toBe('\r\n');
    expect(parts.body).toBe('body');
  });

  it('tolerates whitespace around delimiters', () => {
    const parts = splitLeadingFrontmatter(' --- \nk: v\n---\t\nbody')!;
    expect(parts.frontmatter).toBe('k: v');
    expect(parts.body).toBe('body');
  });

  it('closes at end of text without a trailing newline', () => {
    const parts = splitLeadingFrontmatter('---\nk: v\n---')!;
    expect(parts.body).toBe('');
    expect(parts.closingNewline).toBe('');
  });

  it('returns null for unclosed blocks and non-leading delimiters', () => {
    expect(findLeadingFrontmatter('---\nk: v\nbody')).toBeNull();
    expect(findLeadingFrontmatter('\n---\nk: v\n---\n')).toBeNull();
    expect(findLeadingFrontmatter('text\n---\nk: v\n---\n')).toBeNull();
    expect(findLeadingFrontmatter('---')).toBeNull();
    expect(findLeadingFrontmatter('')).toBeNull();
    expect(findLeadingFrontmatter('----\nk: v\n---\n')).toBeNull();
  });

  it('treats two top horizontal rules around text as a block (editor rule)', () => {
    expect(splitLeadingFrontmatter('---\nplain words\n---\nbody')!.frontmatter).toBe('plain words');
  });

  it('strips the block and reads its lines', () => {
    expect(stripLeadingFrontmatter('---\na: 1\n---\nbody')).toBe('body');
    expect(stripLeadingFrontmatter('body')).toBe('body');
    expect(readLeadingFrontmatterLines('---\r\na: 1\r\nb: 2\r\n---\r\nx')).toEqual(['a: 1', 'b: 2']);
    expect(readLeadingFrontmatterLines('---\n---\nx')).toEqual([]);
    expect(readLeadingFrontmatterLines('x')).toEqual([]);
  });

  it('replaces the yaml text while keeping delimiters and body', () => {
    const parts = splitLeadingFrontmatter('---\na: 1\n---\nbody')!;
    expect(joinLeadingFrontmatter(parts, 'a: 2\nb: 3')).toBe('---\na: 2\nb: 3\n---\nbody');
  });
});

describe('node frontmatter and body join', () => {
  it.each(roundTrips)('restores the original text from the stored field and body: %j', (source) => {
    const block = findLeadingFrontmatter(source)!;
    expect(joinNodeFrontmatterAndBody(source.slice(0, block.bodyStart), source.slice(block.bodyStart))).toBe(source);
  });

  it('adds one line ending only when a non-empty body would fuse with the closing delimiter', () => {
    expect(joinNodeFrontmatterAndBody('---\na: 1\n---', 'body')).toBe('---\na: 1\n---\nbody');
    expect(joinNodeFrontmatterAndBody('---\r\na: 1\r\n---', 'body')).toBe('---\r\na: 1\r\n---\r\nbody');
    expect(joinNodeFrontmatterAndBody('---\na: 1\n---', '')).toBe('---\na: 1\n---');
    expect(joinNodeFrontmatterAndBody(null, 'body')).toBe('body');
    expect(joinNodeFrontmatterAndBody('', 'body')).toBe('body');
  });
});
