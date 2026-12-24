import { describe, expect, it } from 'vitest';

import { convertHtmlToMarkdownCompatible } from '../../lib/core/import/htmlToMarkdownCompatible.js';

const convert = (html: string) => convertHtmlToMarkdownCompatible(html).content;

describe('body text that starts with a number', () => {
  it('keeps the paragraphs and images of a section that opens with its number', () => {
    expect(convert(`
      <div>
        <p class="section-num">2</p>
        <p><br /></p>
        <p>First <em>paragraph</em>.</p>
        <p>Second paragraph.</p>
        <div class="illus"><img alt="" src="../Images/sample.jpg" /></div>
        <p>Third paragraph.</p>
      </div>
    `)).toBe('2\n\nFirst *paragraph*.\n\nSecond paragraph.\n\n![](../Images/sample.jpg)\n\nThird paragraph.');
  });

  it('keeps a numbered section whole when its text refers to a footnote, and pairs only the real note', () => {
    expect(convert(`
      <div><div>
        <p>2</p>
        <p>Weight<a id="ref1" href="#fn1">1</a> matters.</p>
        <p>Next paragraph.</p>
      </div></div>
      <p id="fn1"><a href="#ref1">1</a> A note.</p>
    `)).toBe('2\n\nWeight^[1]{A note.} matters.\n\nNext paragraph.\n\n^[1] A note.');
  });

  it('does not treat a numeric paragraph as the marker of the only paragraph after it', () => {
    expect(convert('<div><p>2</p><p>Only paragraph.</p></div>')).toBe('2\n\nOnly paragraph.');
  });
});

describe('footnote definitions', () => {
  it.each(['<div>', '<div class="footnote">'])('keeps every note of a %s that holds several', (open) => {
    expect(convert(`
      <p>One<a id="ref1" href="#fn1">1</a> two<a id="ref2" href="#fn2">2</a>.</p>
      ${open}<p id="fn1"><a href="#ref1">1</a> Note A.</p><p id="fn2"><a href="#ref2">2</a> Note B.</p></div>
    `)).toBe('One^[1]{Note A.} two^[2]{Note B.}.\n\n^[1] Note A.\n\n^[2] Note B.');
  });

  it('still pairs a note that its container marks as one', () => {
    expect(convert(`
      <p>One<a href="#fn1">1</a>.</p>
      <div id="fn1" class="footnote"><p>1</p><p>Note A.</p></div>
    `)).toBe('One^[1]{Note A.}.\n\n^[1] Note A.');
  });

  it('keeps an image that a note contains', () => {
    expect(convert(`
      <p>One<a id="ref1" href="#fn1">1</a>.</p>
      <p id="fn1"><a href="#ref1">1</a> See <img alt="Map" src="map.jpg" /></p>
    `)).toBe('One^[1]{See}.\n\n^[1] See\n\n![Map](map.jpg)');
  });
});

describe('superscript numbers', () => {
  it.each([
    ['10<sup>6</sup>', '10⁶'],
    ['20 m<sup class="calibre8">2</sup>', '20 m²'],
    ['10<sup>-3</sup>', '10⁻³'],
    ['10<sup>\u2212<i>12</i></sup>', '10⁻¹²'],
    ['Ca<sup>2+</sup>', 'Ca²⁺'],
    ['<sup>14</sup>C dating', '¹⁴C dating']
  ])('keeps %s as a small number', (html, expected) => {
    expect(convert(`<p>${html}</p>`)).toBe(expected);
  });

  it('keeps a power inside a note paragraph as a small number', () => {
    expect(convert('<p class="note">A room of 20 m<sup>2</sup>.</p>')).toBe('A room of 20 m².');
  });

  it.each([
    '<sup><a href="other.xhtml#c5">1</a></sup>',
    '<sup class="noteref">1</sup>',
    '<sup epub:type="noteref">1</sup>',
    '<span class="footnote"><sup>1</sup></span>',
    '<sup>[1]</sup>'
  ])('keeps %s as a footnote marker', (html) => {
    expect(convert(`<p>Weight${html} matters.</p>`)).toBe('Weight^[1] matters.');
  });

  it('pairs a linked footnote with a note whose own number is a plain superscript', () => {
    expect(convert(`
      <p>Weight<a href="#n1"><sup>1</sup></a> of 20 m<sup>2</sup>.</p>
      <p id="n1"><sup>1</sup> About 10<sup>6</sup> grams.</p>
    `)).toBe('Weight^[1]{About 10⁶ grams.} of 20 m².\n\n^[1] About 10⁶ grams.');
  });
});
