import { describe, expect, it } from 'vitest';

import { mergeSourceFrontmatter, moveLeadingYamlIntoFrontmatter } from './moveLeadingYaml.js';

describe('moveLeadingYamlIntoFrontmatter', () => {
  it('moves a valid mapping into an empty field byte for byte', () => {
    expect(moveLeadingYamlIntoFrontmatter('---\ntitle: A\ntags:\n  - x\n---\n# Body\n', null))
      .toEqual({ content: '# Body\n', frontmatter: '---\ntitle: A\ntags:\n  - x\n---\n' });
  });

  it('overrides pasted keys and keeps every other stored key', () => {
    const field = '---\ntitle: Old\n# keep\nfoliole:\n  publish:\n    schemaVersion: 1\n---\n';
    expect(moveLeadingYamlIntoFrontmatter('---\ntitle: New\nauthor: B\n---\nBody', field)).toEqual({
      content: 'Body',
      frontmatter: '---\ntitle: New\n# keep\nfoliole:\n  publish:\n    schemaVersion: 1\nauthor: B\n---\n'
    });
  });

  it('writes merged keys with the field newline style', () => {
    expect(moveLeadingYamlIntoFrontmatter('---\nb: 2\n---\n', '---\r\na: 1\r\n---\r\n')?.frontmatter)
      .toBe('---\r\na: 1\r\nb: 2\r\n---\r\n');
  });

  it.each([
    ['broken YAML', '---\ntitle: [unclosed\n---\nBody'],
    ['two horizontal rules around prose', '---\nJust a paragraph.\n---\nBody'],
    ['a list', '---\n- a\n---\nBody'],
    ['adjacent rules', '---\n---\nBody'],
    ['an unclosed block', '---\ntitle: A\nBody'],
    ['YAML below the first line', 'Intro\n---\ntitle: A\n---\n']
  ])('leaves %s in the body', (_label, content) => {
    expect(moveLeadingYamlIntoFrontmatter(content, null)).toBeNull();
  });

  it('leaves the body alone when the stored field cannot be merged', () => {
    expect(moveLeadingYamlIntoFrontmatter('---\na: 1\n---\n', '---\n: [\n---\n')).toBeNull();
  });
});

describe('mergeSourceFrontmatter', () => {
  it('overrides source keys and keeps the keys the user added', () => {
    expect(mergeSourceFrontmatter('---\nauthor: Old\nrating: 5\n---\n', '---\nauthor: New\n---\n'))
      .toBe('---\nauthor: New\nrating: 5\n---\n');
  });

  it('takes the source block for an empty field and merges values that are not strict YAML', () => {
    expect(mergeSourceFrontmatter(null, '---\na: 1\n---\n')).toBe('---\na: 1\n---\n');
    expect(mergeSourceFrontmatter(
      '---\ntitle: A: old\n备注: mine\ntags:\n- a\n---\n',
      '---\ntitle: A: new\ntags:\n- b\n- c\n---\n'
    )).toBe('---\ntitle: A: new\n备注: mine\ntags:\n- b\n- c\n---\n');
  });
});
