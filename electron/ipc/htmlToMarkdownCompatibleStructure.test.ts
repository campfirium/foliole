// @vitest-environment node

import { describe, expect, it } from 'vitest';

import { feedHtmlToMarkdown, feedHtmlToPlainText } from '../../lib/core/feed/sanitizeFeedHtml.js';
import { convertHtmlToMarkdownCompatible } from '../../lib/core/import/htmlToMarkdownCompatible.js';

const markdown = (html: string) => convertHtmlToMarkdownCompatible(html).content;
const TABLE = '<table><tr><th>A</th><th>B</th></tr><tr><td>1</td><td>2</td></tr></table>';
const TABLE_MARKDOWN = '| A | B |\n| --- | --- |\n| 1 | 2 |';

describe('blocks inside other elements', () => {
  it.each([
    ['figure', `<figure class="wp-block-table">${TABLE}<figcaption>Note</figcaption></figure>`, `${TABLE_MARKDOWN}\n\nNote`],
    ['details', `<details><summary>More</summary><p>a</p>${TABLE}</details>`, `More\n\na\n\n${TABLE_MARKDOWN}`],
    ['custom element', `<my-element><p>a</p><p>b</p>${TABLE}</my-element>`, `a\n\nb\n\n${TABLE_MARKDOWN}`],
    ['span', '<span><p>a</p><p>b</p></span>', 'a\n\nb'],
    ['description list', '<dl><dt>Term</dt><dd>Meaning</dd></dl>', 'Term\n\nMeaning'],
    ['block style', '<span style="display:block">a</span><span style="display: block">b</span>', 'a\n\nb']
  ])('keeps them apart in a %s', (_, html, expected) => {
    expect(markdown(html)).toBe(expected);
  });

  it('keeps the link and the emphasis of a wrapper on the text of each block', () => {
    expect(markdown('<a href="https://example.com"><h3>Title</h3><p>Text</p></a>'))
      .toBe('### [Title](https://example.com)\n\n[Text](https://example.com)');
    expect(markdown('<strong><p>a</p><p>b</p></strong>')).toBe('**a**\n\n**b**');
  });

  it('writes an image and its caption as separate paragraphs', () => {
    expect(markdown('<figure><a href="https://a.b"><img src="https://a.b/i.png"></a><figcaption>Cap</figcaption></figure>'))
      .toBe('[![](https://a.b/i.png)](https://a.b)\n\nCap');
  });

  it('keeps a heading on one line and emphasis markers next to their text', () => {
    expect(markdown('<h2><div>A</div><div>B</div></h2><h2>a<br>b</h2><p>x<b> y </b>z</p>')).toBe('## A B\n\n## a b\n\nx **y** z');
  });
});

describe('tables beyond a plain grid', () => {
  it('keeps the columns when cells hold paragraphs, lists, images or unit spans', () => {
    expect(markdown('<table><tr><th colspan="1"><p>A</p></th><th>B</th></tr><tr><td><ul><li>x</li><li>y</li></ul></td>'
      + '<td><p><img src="https://a.b/i.png"></p></td></tr></table>'))
      .toBe('| A | B |\n| --- | --- |\n| • x • y | ![](https://a.b/i.png) |');
  });

  it('leaves the places a merged cell covers and the ends of short rows empty', () => {
    const html = '<table><tr><th>A</th><th>B</th><th>C</th></tr><tr><td rowspan="2">1</td><td colspan="2">2</td></tr><tr><td>3</td></tr></table>';
    expect(convertHtmlToMarkdownCompatible(html)).toEqual({
      content: '| A | B | C |\n| --- | --- | --- |\n| 1 | 2 |   |\n|   | 3 |   |', warnings: ['table_degraded']
    });
  });

  it('does not add columns for a span wider than the table', () => {
    expect(markdown('<table><tr><td colspan="100%">Head</td></tr><tr><td>a</td><td>b</td></tr></table>'))
      .toBe('| Head |   |\n| --- | --- |\n| a | b |');
  });

  it('keeps the caption, and writes a layout table as the content it places', () => {
    expect(markdown(TABLE.replace('<table>', '<table><caption>Cap</caption>'))).toBe(`Cap\n\n${TABLE_MARKDOWN}`);
    expect(markdown(`<table><tr><td><p>a</p><p>b</p><img src="https://a.b/i.png"></td><td>${TABLE}</td></tr></table>`))
      .toBe(`a\n\nb\n\n![](https://a.b/i.png)\n\n${TABLE_MARKDOWN}`);
  });
});

describe('lists that are not well formed', () => {
  it('keeps a sublist beside its item, wrapped items and loose content', () => {
    expect(markdown('<ul><li>a</li><ul><li>b</li></ul><div><li>c</li></div>text</ul>')).toBe('- a\n  - b\n\n- c\n\n- text');
    expect(markdown('<li>a</li><li>b</li>')).toBe('- a\n\n- b');
  });

  it('continues the numbering the page starts with and indents code in an item', () => {
    expect(markdown('<ol start="4"><li>a</li><li><pre>x\n  y</pre></li></ol>')).toBe('4. a\n\n5. ```\n   x\n     y\n   ```');
  });
});

describe('code blocks', () => {
  it.each([
    ['br', '<pre>a<br>  b</pre>'],
    ['div', '<pre><code><div>a</div><div>  b</div></code></pre>'],
    ['code', '<pre><code>a</code><code>  b</code></pre>'],
    ['div without pre', '<code><div>a</div><div>  b</div></code>'],
    ['line number gutter', '<figure><table><tr><td><pre><span>1</span><br><span>2</span><br></pre></td>'
      + '<td><pre><span>a</span><br><span>  b</span><br></pre></td></tr></table></figure>']
  ])('keeps the lines made with %s', (_, html) => {
    expect(markdown(html)).toBe('```\na\n  b\n```');
  });

  it('keeps code pieces on one line when spaces separate them', () => {
    expect(markdown('<pre><code>git</code> <code>clone</code> <code>--bare</code></pre>')).toBe('```\ngit clone --bare\n```');
  });

  it('fences code that contains a fence', () => {
    expect(markdown('<pre>```\nx\n```</pre>')).toBe('````\n```\nx\n```\n````');
  });
});

describe('feed HTML', () => {
  it('keeps images that load while scrolling', () => {
    expect(feedHtmlToMarkdown('<p><img src="data:image/gif;base64,R0" data-src="/r.png"></p>', 'https://a.b/p')).toBe('![](https://a.b/r.png)');
  });

  it('keeps the words of neighbouring cells and captions apart in plain text', () => {
    expect(feedHtmlToPlainText(`<figure>${TABLE}<figcaption>Cap</figcaption></figure>`, null)).toBe('A B 1 2 Cap');
  });
});
