/** Converts a `<math>` element carrying no TeX source to TeX; null when it cannot. */
export type PresentationMathConverter = (mathml: string) => string | null;

const MATH_OPEN_TAG = /<((?:[\w-]+:)?)math\b([^>]*)>/gi;
const NON_EMPTY_ALTTEXT = /\balttext\s*=\s*(?:"[^"]*\S[^"]*"|'[^']*\S[^']*')/i;
const TEX_ANNOTATION = /<(?:[\w-]+:)?annotation\b[^>]*\bencoding\s*=\s*["'](?:application\/x-(?:la)?tex|text\/x-(?:la)?tex|(?:la)?tex)["']/i;
/** Formulas past this size are left as text rather than handed to the converter. */
const MAX_MATHML_LENGTH = 100_000;

/** True when some formula has neither alttext nor a TeX annotation, so only a MathML converter can recover it. */
export function needsPresentationMathConverter(html: string) {
  MATH_OPEN_TAG.lastIndex = 0;
  for (let match = MATH_OPEN_TAG.exec(html); match; match = MATH_OPEN_TAG.exec(html)) {
    if (NON_EMPTY_ALTTEXT.test(match[2] ?? '')) continue;
    const close = html.indexOf(`</${match[1] ?? ''}math>`, MATH_OPEN_TAG.lastIndex);
    const body = html.slice(MATH_OPEN_TAG.lastIndex, close < 0 ? undefined : close);
    if (!TEX_ANNOTATION.test(body)) return true;
  }
  return false;
}

/** Namespace prefixes (`m:mi`, `mml:mfrac`) make the converter return nothing; it expects plain MathML names. */
export function stripMathmlPrefixes(mathml: string) {
  return mathml.replace(/<(\/?)[\w-]+:(?=[\w-])/g, '<$1').replace(/\sxmlns:[\w-]+\s*=\s*("[^"]*"|'[^']*')/g, '');
}

let loading: Promise<PresentationMathConverter> | null = null;

/** Loads the MathML converter once, only when a formula needs it, keeping it out of every startup bundle. */
export function loadPresentationMathConverter() {
  loading ??= import('mathml-to-latex').then(({ MathMLToLaTeX }): PresentationMathConverter => (mathml) => {
    if (mathml.length > MAX_MATHML_LENGTH) return null;
    try {
      const tex = MathMLToLaTeX.convert(stripMathmlPrefixes(mathml)).trim();
      return tex || null;
    } catch {
      return null;
    }
  }).catch((error: unknown) => {
    loading = null;
    throw error;
  });
  return loading;
}

/** The converter when this HTML needs one; undefined otherwise or when it cannot load (formulas then stay text). */
export async function resolvePresentationMathConverter(html: string) {
  if (!needsPresentationMathConverter(html)) return undefined;
  try {
    return await loadPresentationMathConverter();
  } catch {
    return undefined;
  }
}
