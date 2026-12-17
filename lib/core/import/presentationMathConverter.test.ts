import { describe, expect, it } from 'vitest';

import { loadPresentationMathConverter, needsPresentationMathConverter, stripMathmlPrefixes } from './presentationMathConverter.js';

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
