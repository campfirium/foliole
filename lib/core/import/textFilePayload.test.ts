import { describe, expect, it } from 'vitest';

import { prepareTextFileImportPayload, toTextFileImportPayload } from './textFilePayload.js';

describe('toTextFileImportPayload HTML pages', () => {
  it('imports a saved paper page without its navigation and with formulas as TeX', () => {
    const page = '<!doctype html><html><body><nav class="ltx_page_navbar"><a href="#S1">1 Introduction</a></nav>'
      + '<p>Scaled by <math alttext="\\sqrt{d_k}"><msqrt><mi>d</mi></msqrt></math>.</p></body></html>';

    expect(toTextFileImportPayload(page, 'html')).toEqual({ content: 'Scaled by $\\sqrt{d_k}$.', degradedReason: null });
  });

  it('names untranslatable formulas in the degraded reason', () => {
    expect(toTextFileImportPayload('<p><math><mi>x</mi></math></p>', 'html').degradedReason)
      .toBe('HTML conversion degraded: math formula');
  });

  it('loads the MathML converter for a file whose formulas carry no TeX', async () => {
    const page = '<!doctype html><html><body><p>Root <math><msqrt><mi>z</mi></msqrt></math>.</p></body></html>';

    expect(await prepareTextFileImportPayload(new TextEncoder().encode(page), 'html'))
      .toEqual({ content: 'Root $\\sqrt{z}$.', degradedReason: null });
  });
});
