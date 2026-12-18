import { describe, expect, it } from 'vitest';

import { editNodeFrontmatterText, readNodeFrontmatterText } from './nodeFrontmatterText';

describe('node frontmatter text', () => {
  it('shows the YAML without delimiter lines and writes it back inside them', () => {
    const field = '---\r\na: 1\r\n---\r\n';
    expect(readNodeFrontmatterText(field)).toBe('a: 1');
    expect(editNodeFrontmatterText(field, 'a: 2\nb: 3')).toBe('---\r\na: 2\r\nb: 3\r\n---\r\n');
  });

  it('removes the field when everything is cleared', () => {
    expect(editNodeFrontmatterText('---\na: 1\n---\n', ' \n')).toBeNull();
  });
});
