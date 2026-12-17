import { describe, expect, it } from 'vitest';

import { loadPresentationMathConverter, needsPresentationMathConverter, resolvePresentationMathConverter, stripMathmlPrefixes } from './presentationMathConverter.js';
import { toTextFileImportPayload } from './textFilePayload.js';

describe('presentation MathML converter', () => {
  it('is needed only when a formula has neither alttext nor a TeX annotation', () => {
    expect(needsPresentationMathConverter('<p>No formulas</p>')).toBe(false);
    expect(needsPresentationMathConverter('<math alttext="x"><mi>x</mi></math>')).toBe(false);
    expect(needsPresentationMathConverter('<math alttext=" "><mi>x</mi></math>')).toBe(true);
    expect(needsPresentationMathConverter('<m:math><m:semantics><m:mi>x</m:mi><m:annotation encoding="application/x-tex">x</m:annotation></m:semantics></m:math>'))
      .toBe(false);
    expect(needsPresentationMathConverter('<math alttext="a"><mi>a</mi></math> and <mml:math><mml:mi>b</mml:mi></mml:math>')).toBe(true);
  });

  it('strips namespace prefixes before conversion', () => {
    expect(stripMathmlPrefixes('<m:math xmlns:m="http://www.w3.org/1998/Math/MathML"><m:mi>x</m:mi></m:math>'))
      .toBe('<math><mi>x</mi></math>');
  });

  it('converts presentation markup and returns null for empty or oversized formulas', async () => {
    const convert = await loadPresentationMathConverter();

    expect(convert('<math><msqrt><mi>z</mi></msqrt></math>')).toBe('\\sqrt{z}');
    expect(convert('<m:math><m:mfrac><m:mn>1</m:mn><m:mn>2</m:mn></m:mfrac></m:math>')).toBe('\\frac{1}{2}');
    expect(convert('<math></math>')).toBeNull();
    expect(convert(`<math><mi>${'x'.repeat(100_001)}</mi></math>`)).toBeNull();
  });
});

describe('formulas KaTeX cannot draw', () => {
  const latexml = (tex: string, presentation: string) => `<p>See <math alttext="${tex}"><semantics><mrow>${presentation}</mrow>`
    + `<annotation-xml encoding="MathML-Content"><ci>ignored</ci></annotation-xml>`
    + `<annotation encoding="application/x-tex">${tex}</annotation></semantics></math> here.</p>`;

  it('takes an author macro from the formula\'s presentation markup, keeping TeX KaTeX draws as written', async () => {
    const macro = latexml('z\\mathrel{\\mathchoice{\\vbox{\\halign{#\\cr<\\crcr\\sim\\crcr}}}{}{}{}}2',
      '<mi>z</mi><mo>&gt;</mo><mn>2</mn>');
    const plain = latexml('h_{t}=Ah_{t-1}', '<mi>x</mi>');
    const html = `${macro}${plain}`;

    const converted = toTextFileImportPayload(html, 'html', await resolvePresentationMathConverter(html)).content;
    expect(converted).toContain('$z > 2$');
    expect(converted).toContain('$h_{t}=Ah_{t-1}$');
    expect(converted).not.toContain('ignored');
    // Without the converter the author's TeX is kept as it was.
    expect(toTextFileImportPayload(html, 'html', undefined).content).toContain('\\vbox');
  });

  it('only drops LaTeXML\'s empty array option when that is all KaTeX refuses', async () => {
    const html = latexml('\\left(\\begin{array}[]{cc}1&amp;p\\\\ q&amp;1\\end{array}\\right)', '<mi>wrong</mi>');
    expect(toTextFileImportPayload(html, 'html', await resolvePresentationMathConverter(html)).content)
      .toContain('$\\left(\\begin{array}{cc}1&p\\\\ q&1\\end{array}\\right)$');
  });
});
