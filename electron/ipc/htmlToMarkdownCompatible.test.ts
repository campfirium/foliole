// @vitest-environment node

import { describe, expect, it } from 'vitest';

import { convertHtmlToMarkdownCompatible } from '../../lib/core/import/htmlToMarkdownCompatible.js';
import { loadPresentationMathConverter } from '../../lib/core/import/presentationMathConverter.js';

describe('convertHtmlToMarkdownCompatible', () => {
  it('preserves stable markdown structures from rich HTML', () => {
    const result = convertHtmlToMarkdownCompatible(`
      <h2>Imported Title</h2>
      <p>
        Plain <span style="font-weight: 700">Bold</span>
        <span style="font-style: italic">Italic</span>
        <span style="text-decoration: line-through">Gone</span>
        <a href="https://example.com">Link</a>
      </p>
      <ul><li>First</li><li>Second</li></ul>
      <blockquote><p>Quoted line</p></blockquote>
      <pre><code>const value = 1;</code></pre>
      <p><img src="https://example.com/image.png" alt="Preview" /></p>
    `);

    expect(result.content).toContain('## Imported Title');
    expect(result.content).toContain('Plain **Bold** *Italic* ~~Gone~~ [Link](https://example.com)');
    expect(result.content).toContain('- First');
    expect(result.content).toContain('- Second');
    expect(result.content).toContain('> Quoted line');
    expect(result.content).toContain('```\nconst value = 1;\n```');
    expect(result.content).toContain('![Preview](https://example.com/image.png)');
    expect(result.warnings).toEqual([]);
  });

  it('converts simple HTML tables to GFM tables and keeps embedded placeholders visible', () => {
    const result = convertHtmlToMarkdownCompatible(`
      <table>
        <tr><th>Name</th><th>Value</th></tr>
        <tr><td>Alpha</td><td>Beta</td></tr>
      </table>
      <iframe src="https://example.com/embed"></iframe>
    `);

    expect(result.content).toContain('| Name | Value |');
    expect(result.content).toContain('| --- | --- |');
    expect(result.content).toContain('| Alpha | Beta |');
    expect(result.content).toContain('[Embedded iframe: https://example.com/embed]');
    expect(result.warnings).toEqual(['embedded_content_replaced']);
  });

  it('keeps a table with merged cells and reports that the merge is lost', () => {
    const result = convertHtmlToMarkdownCompatible(`
      <table>
        <tr><th>Name</th><th>Value</th></tr>
        <tr><td colspan="2">Merged</td></tr>
      </table>
    `);

    expect(result.content).toBe('| Name | Value |\n| --- | --- |\n| Merged |   |');
    expect(result.warnings).toEqual(['table_degraded']);
  });

  it('uses body content when given a full html document', () => {
    const result = convertHtmlToMarkdownCompatible(
      '<html><head><title>Ignored Title</title></head><body><h1>Chapter One</h1><p>Hello world.</p></body></html>'
    );

    expect(result.content).toBe('# Chapter One\n\nHello world.');
    expect(result.warnings).toEqual([]);
  });

});

it('does not invent link text for empty anchors without a destination', () => {
  expect(convertHtmlToMarkdownCompatible('<p>Before<a></a>After</p>').content).toBe('BeforeAfter');
});

it('drops heading permalink icons instead of writing their address as text', () => {
  const github = [
    '<div class="markdown-heading"><h2 class="heading-element">Local first</h2>',
    '<a id="user-content-local-first" class="anchor" aria-label="Permalink: Local first" href="https://github.com/o/r/blob/dev/README.md#local-first">',
    '<svg class="octicon octicon-link" aria-hidden="true"><path d="m7 3"></path></svg></a></div>',
    '<p>No account.</p>'
  ].join('');
  expect(convertHtmlToMarkdownCompatible(github, { pageImport: true }).content).toBe('## Local first\n\nNo account.');
  const sphinx = '<h2>Setup<a class="headerlink" href="#setup" title="Link to this heading">¶</a></h2>';
  expect(convertHtmlToMarkdownCompatible(sphinx).content).toBe('## Setup');
  expect(convertHtmlToMarkdownCompatible('<p>See <a href="https://example.com/a"></a></p>').content)
    .toBe('See [https://example.com/a](https://example.com/a)');
});

it('drops a heading anchor that follows the heading once its classes are gone, as after article extraction', () => {
  const extracted = '<h3>Open source</h3><a aria-label="Permalink: Open source" href="https://example.com/r#open-source"></a><p>Body.</p>';
  expect(convertHtmlToMarkdownCompatible(extracted).content).toBe('### Open source\n\nBody.');
  const unmarked = '<h3>Open source</h3>\n<a href="https://example.com/r#open-source"></a><p>Body.</p>';
  expect(convertHtmlToMarkdownCompatible(unmarked).content).toBe('### Open source\n\nBody.');
});

it('keeps an empty fragment link in body text, away from any heading', () => {
  expect(convertHtmlToMarkdownCompatible('<p>Back to <a href="https://example.com/r#top"></a></p>').content)
    .toBe('Back to [https://example.com/r#top](https://example.com/r#top)');
});

describe('convertHtmlToMarkdownCompatible URL hygiene', () => {
  it('drops unsafe link and image URL protocols while keeping readable text', () => {
    const result = convertHtmlToMarkdownCompatible(`
      <p><a href="javascript:alert(1)">Script link</a></p>
      <p><a href="file:///tmp/source.md">Local file</a></p>
      <p><img src="javascript:alert(1)" alt="Bad preview" /></p>
      <p><img src="file:///tmp/image.png" alt="Local preview" /></p>
      <p><a href="chapter.xhtml#c1">Chapter link</a></p>
      <p><img src="https://example.com/image.png" alt="Remote preview" /></p>
    `);

    expect(result.content).toContain('Script link');
    expect(result.content).toContain('Local file');
    expect(result.content).toContain('Bad preview');
    expect(result.content).toContain('Local preview');
    expect(result.content).toContain('[Chapter link](chapter.xhtml#c1)');
    expect(result.content).toContain('![Remote preview](https://example.com/image.png)');
    expect(result.content).not.toContain('javascript:');
    expect(result.content).not.toContain('file:///');
  });
});

describe('convertHtmlToMarkdownCompatible footnotes', () => {
  it('keeps an unmarked superscript number raised instead of flattening it into body text', () => {
    const result = convertHtmlToMarkdownCompatible(`
      <p>Weight<sup class="calibre8">1</sup> matters.</p>
    `);

    expect(result.content).toContain('Weight¹ matters.');
    expect(result.warnings).toEqual([]);
  });

  it('pairs href and id based epub footnote references with their note body', () => {
    const result = convertHtmlToMarkdownCompatible(`
      <p>Weight<sup><a href="part0010.html#ref9" id="annot9">1</a></sup> matters.</p>
      <p><a href="part0007.html#annot9" id="ref9">1</a>1 pound is about 0.454 kilograms. — Editor note</p>
    `);

    expect(result.content).toContain('Weight^[1]{1 pound is about 0.454 kilograms. — Editor note} matters.');
    expect(result.content).toContain('^[1] 1 pound is about 0.454 kilograms. — Editor note');
    expect(result.warnings).toEqual([]);
  });

  it('keeps unmatched footnote-like references readable while leaving ordinary links alone', () => {
    const result = convertHtmlToMarkdownCompatible(`
      <p>Weight<a href="part0010.html#missing-note" id="annot9">1</a> still reads clearly.</p>
      <p>Chapter jump <a href="chapter.xhtml#c1">1</a> stays a normal link.</p>
    `);

    expect(result.content).toContain('Weight^[1] still reads clearly.');
    expect(result.content).toContain('Chapter jump [1](chapter.xhtml#c1) stays a normal link.');
    expect(result.content).not.toContain('Chapter jump ^[1]');
    expect(result.warnings).toEqual([]);
  });
});

describe('convertHtmlToMarkdownCompatible list items', () => {
  it('keeps each paragraph of a list item as its own paragraph and nests sublists without a blank line', () => {
    const result = convertHtmlToMarkdownCompatible(
      '<ol><li><p>Line 1</p><p>Line 2</p><ul><li>Nested</li></ul></li><li>Next</li></ol>'
    );

    expect(result.content).toBe('1. Line 1\n\n   Line 2\n   - Nested\n\n2. Next');
  });

  it('pastes list items without blank lines, except where an item holds several paragraphs', () => {
    const paste = (html: string) => convertHtmlToMarkdownCompatible(html, { compactLists: true }).content;

    expect(paste('<p>Before</p><ul><li><p>One</p></li><li>Two<ol><li>A</li><li>B</li></ol></li><li>Three</li></ul><p>After</p>'))
      .toBe('Before\n\n- One\n- Two\n  1. A\n  2. B\n- Three\n\nAfter');
    expect(paste('<ul><li><p>One</p><p>More</p></li><li>Two</li></ul>')).toBe('- One\n\n  More\n\n- Two');
    expect(paste('<ul></ul>')).toBe('');
  });

  it('keeps imported lists as they were, so importing the same page again finds no change', () => {
    expect(convertHtmlToMarkdownCompatible('<ul><li>One</li><li>Two</li></ul>').content).toBe('- One\n\n- Two');
  });
});

const TEX = 'application/x-tex';

function mathml(attrs: string, presentation: string, tex?: string) {
  const annotation = tex === undefined ? '' : `<annotation encoding="${TEX}">${tex}</annotation>`;
  return `<math ${attrs}><semantics>${presentation}${annotation}</semantics></math>`;
}

describe('convertHtmlToMarkdownCompatible MathML', () => {
  it('writes inline MathML from its TeX annotation, preferring it over alttext', () => {
    const result = convertHtmlToMarkdownCompatible(`<p>Let ${mathml('alttext="x" display="inline"', '<msup><mi>x</mi><mn>2</mn></msup>', 'x^{2}')} be given, degree-${mathml('alttext="2"', '<mn>2</mn>')} too.</p>`);

    expect(result.content).toBe('Let $x^{2}$ be given, degree-$2$ too.');
    expect(result.warnings).toEqual([]);
  });

  it('writes display MathML as a standalone block formula, also inside a paragraph', () => {
    expect(convertHtmlToMarkdownCompatible(`<p>Before</p>${mathml('display="block" alttext="E=mc^2"', '<mi>E</mi>')}<p>After</p>`).content)
      .toBe('Before\n\n$$\nE=mc^2\n$$\n\nAfter');
    expect(convertHtmlToMarkdownCompatible(`<p>Text ${mathml('display="block"', '<mi>a</mi>', '\\sum_i a_i\n\n  = 1')} more</p>`).content)
      .toBe('Text\n\n$$\n\\sum_i a_i\n= 1\n$$\n\nmore');
  });

  it('escapes only bare dollar signs inside TeX', () => {
    expect(convertHtmlToMarkdownCompatible(`<p>${mathml('', '<mi>a</mi>', 'a\\$b$c\\\\$d')}</p>`).content)
      .toBe('$a\\$b\\$c\\\\\\$d$');
  });

  it('keeps the readable text and reports degradation when MathML carries no TeX', () => {
    const result = convertHtmlToMarkdownCompatible(`<p>Value ${mathml('', '<mi>x</mi><mo>+</mo><mn>1</mn>')}</p>`);

    expect(result.content).toBe('Value x+1');
    expect(result.warnings).toEqual(['math_degraded']);
  });
});

function eqnCell(tex: string, display = 'inline') {
  return `<td class="ltx_td ltx_eqn_cell">${mathml(`alttext="${tex}" display="${display}"`, '<mi>x</mi>', tex)}</td>`;
}

const PAD = '<td class="ltx_eqn_cell ltx_eqn_center_padleft"></td>';
const tagCell = (n: string) => `<td rowspan="1" class="ltx_eqn_cell ltx_eqn_eqno"><span class="ltx_tag ltx_tag_equation ltx_align_right">(${n})</span></td>`;

describe('convertHtmlToMarkdownCompatible formula layout tables', () => {
  it('unwraps a numbered LaTeXML equation into a tagged block formula', () => {
    const html = `<p>See</p><table id="S3.E1" class="ltx_equation ltx_eqn_table"><tbody><tr class="ltx_equation ltx_eqn_row">${PAD}${eqnCell('a=b', 'block')}${PAD}${tagCell('1')}</tr></tbody></table><p>Next</p>`;

    expect(convertHtmlToMarkdownCompatible(html)).toEqual({ content: 'See\n\n$$\na=b \\tag{1}\n$$\n\nNext', warnings: [] });
  });

  it('writes each row of an aligned group as its own block formula', () => {
    const html = '<table class="ltx_equationgroup ltx_eqn_align ltx_eqn_table">'
      + `<tbody id="S3.Ex1"><tr class="ltx_equation ltx_eqn_row">${PAD}${eqnCell('\\displaystyle f(x)')}${eqnCell('\\displaystyle=x+1')}${tagCell('2a')}</tr></tbody>`
      + `<tbody id="S3.Ex2"><tr class="ltx_equation ltx_eqn_row">${PAD}${eqnCell('\\displaystyle g(x)')}${eqnCell('\\displaystyle=2x')}${PAD}</tr></tbody></table>`;

    expect(convertHtmlToMarkdownCompatible(html).content)
      .toBe('$$\n\\displaystyle f(x) \\displaystyle=x+1 \\tag{2a}\n$$\n\n$$\n\\displaystyle g(x) \\displaystyle=2x\n$$');
  });

  it('keeps data tables that merely contain formulas as tables', () => {
    const html = `<table><tr><th>Model</th><th>Cost</th></tr><tr><td>Base</td><td>${mathml('alttext="O(n)"', '<mi>n</mi>')}</td></tr></table>`;

    expect(convertHtmlToMarkdownCompatible(html).content).toBe('| Model | Cost |\n| --- | --- |\n| Base | $O(n)$ |');
  });

  it('keeps an unmarked grid of unnumbered formulas as a table', () => {
    const html = `<table><tr>${eqnCell('a')}${eqnCell('b')}</tr><tr>${eqnCell('c')}${eqnCell('d')}</tr></table>`;

    expect(convertHtmlToMarkdownCompatible(html).content).not.toContain('$$');
  });
});

describe('convertHtmlToMarkdownCompatible non-content elements', () => {
  it('keeps one copy of a KaTeX formula by dropping its hidden visual half', () => {
    const katex = `<span class="katex"><span class="katex-mathml">${mathml('', '<msup><mi>x</mi><mn>2</mn></msup>', 'x^2')}</span>`
      + '<span class="katex-html" aria-hidden="true"><span class="base">x2</span></span></span>';

    expect(convertHtmlToMarkdownCompatible(`<p>Square ${katex} here.</p>`).content).toBe('Square $x^2$ here.');
  });

  it('drops hidden, noscript and template content', () => {
    const html = '<p>Shown</p><div hidden><p>Dialog</p></div><p aria-hidden="TRUE">Copy</p><noscript><p>Enable JS</p></noscript>'
      + '<template><p>Row</p></template><dialog><p>Report issue</p></dialog><dialog open><p>Open dialog</p></dialog>'
      + '<p aria-hidden="false">Visible</p>';

    expect(convertHtmlToMarkdownCompatible(html).content).toBe('Shown\n\nOpen dialog\n\nVisible');
  });

  it('drops navigation only from a whole page imported as a Topic', () => {
    const page = '<!doctype html><html><body><nav><a href="#s1">1 Intro</a></nav><p>Body</p></body></html>';
    const fragment = '<nav><a href="#s1">1 Intro</a></nav><p>Body</p>';

    expect(convertHtmlToMarkdownCompatible(page, { pageImport: true }).content).toBe('Body');
    expect(convertHtmlToMarkdownCompatible(page).content).toContain('1 Intro');
    expect(convertHtmlToMarkdownCompatible(fragment, { pageImport: true }).content).toContain('1 Intro');
  });
});

describe('convertHtmlToMarkdownCompatible presentation MathML', () => {
  it('converts formulas without TeX through the supplied converter', async () => {
    const mathConverter = await loadPresentationMathConverter();
    const html = '<p>A <math><mfrac><mrow><mi>a</mi><mo>+</mo><mn>1</mn></mrow><mi>b</mi></mfrac></math> b</p>'
      + '<math display="block"><msup><mi>x</mi><mn>2</mn></msup></math><p><math><mtext>costs $5</mtext></math></p>';

    expect(convertHtmlToMarkdownCompatible(html, { mathConverter })).toEqual({
      content: 'A $\\frac{a + 1}{b}$ b\n\n$$\nx^{2}\n$$\n\n$\\text{costs }\\$\\text{5}$',
      warnings: []
    });
  });

  it('recognizes namespace-prefixed formulas from publisher EPUBs', async () => {
    const mathConverter = await loadPresentationMathConverter();
    const html = '<p><mml:math alttext="y"><mml:mi>y</mml:mi></mml:math> and '
      + '<m:math xmlns:m="http://www.w3.org/1998/Math/MathML"><m:msqrt><m:mi>z</m:mi></m:msqrt></m:math></p>';

    expect(convertHtmlToMarkdownCompatible(html).content).toBe('$y$ and z');
    expect(convertHtmlToMarkdownCompatible(html, { mathConverter }).content).toBe('$y$ and $\\sqrt{z}$');
  });

  it('keeps the text and reports degradation when the converter yields nothing', () => {
    const result = convertHtmlToMarkdownCompatible('<p>Value <math><mi>x</mi></math></p>', { mathConverter: () => null });

    expect(result).toEqual({ content: 'Value x', warnings: ['math_degraded'] });
  });
});
