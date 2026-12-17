/** Converts a `<math>` element's presentation markup to TeX; null when it cannot. */
export type PresentationMathConverter = ((mathml: string) => string | null) & {
  /**
   * True when the reader's KaTeX can draw this TeX. A formula's own TeX that it cannot (an author's macro, a
   * LaTeX-only construct) is taken from the presentation markup instead, which holds what the formula draws as.
   */
  rendersTex?: (tex: string) => boolean;
};

const MATH_OPEN_TAG = /<((?:[\w-]+:)?)math\b([^>]*)>/gi;
const NON_EMPTY_ALTTEXT = /\balttext\s*=\s*(?:"[^"]*\S[^"]*"|'[^']*\S[^']*')/i;
const TEX_ANNOTATION = /<(?:[\w-]+:)?annotation\b[^>]*\bencoding\s*=\s*["'](?:application\/x-(?:la)?tex|text\/x-(?:la)?tex|(?:la)?tex)["']/i;
/** Formulas past this size are left as text rather than handed to the converter. */
const MAX_MATHML_LENGTH = 100_000;
const MATH_ANNOTATION = /<((?:[\w-]+:)?annotation(?:-xml)?)\b[^>]*>[\s\S]*?<\/\1>/gi;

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

/** A formula holding any markup, TeX or not, which the converter may need. */
function hasMathMarkup(html: string) {
  MATH_OPEN_TAG.lastIndex = 0;
  return MATH_OPEN_TAG.test(html);
}

/** Namespace prefixes (`m:mi`, `mml:mfrac`) make the converter return nothing; it expects plain MathML names. */
export function stripMathmlPrefixes(mathml: string) {
  return mathml.replace(/<(\/?)[\w-]+:(?=[\w-])/g, '<$1').replace(/\sxmlns:[\w-]+\s*=\s*("[^"]*"|'[^']*')/g, '');
}

let loading: Promise<PresentationMathConverter> | null = null;

/** Loads the MathML converter and KaTeX once, only when a formula needs them, keeping them out of every startup bundle. */
export function loadPresentationMathConverter() {
  loading ??= Promise.all([import('mathml-to-latex'), import('katex')]).then(([{ MathMLToLaTeX }, { default: katex }]) => {
    const convert: PresentationMathConverter = (mathml) => {
      if (mathml.length > MAX_MATHML_LENGTH) return null;
      try {
        // The TeX source and content markup are annotations; only the presentation markup is drawn.
        const tex = MathMLToLaTeX.convert(stripMathmlPrefixes(mathml.replace(MATH_ANNOTATION, '')))
          // Invisible times, function application and separators draw nothing and only clutter the source.
          .replace(/[\u2061-\u2064]/g, '').trim();
        return tex || null;
      } catch {
        return null;
      }
    };
    // The reader's own options, so a formula that passes here draws there.
    convert.rendersTex = (tex) => {
      try {
        katex.renderToString(tex, { output: 'htmlAndMathml', strict: 'ignore', throwOnError: true, trust: false });
        return true;
      } catch {
        return false;
      }
    };
    return convert;
  }).catch((error: unknown) => {
    loading = null;
    throw error;
  });
  return loading;
}

/** The converter when this HTML has formulas; undefined otherwise or when it cannot load (formulas then keep their TeX or text). */
export async function resolvePresentationMathConverter(html: string) {
  if (!hasMathMarkup(html)) return undefined;
  try {
    return await loadPresentationMathConverter();
  } catch {
    return undefined;
  }
}
