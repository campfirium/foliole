const PSEUDO_CLASSES = new Set([
  'any-link', 'checked', 'disabled', 'empty', 'enabled', 'first-child', 'first-of-type', 'has', 'is', 'lang', 'last-child',
  'last-of-type', 'link', 'not', 'nth-child', 'nth-last-child', 'nth-last-of-type', 'nth-of-type', 'only-child', 'only-of-type',
  'optional', 'read-only', 'read-write', 'required', 'root', 'scope', 'where'
]);
const NAME = String.raw`-?[A-Za-z_\u0080-\uffff][\w\u0080-\uffff-]*`;
const ATTRIBUTE = new RegExp(String.raw`^\[\s*${NAME}\s*(?:[~|^$*]?=\s*(?:""|${NAME})\s*i?\s*)?\]$`);

/**
 * Whether every device reads the selector the same way. The desktop's page parser also takes jQuery forms such as
 * `:contains()` and unquoted values, which a phone's WebView refuses, so a rule written with them would work only here.
 */
export function isPortableWebPageSelector(selector: string) {
  const plain = selector
    .replace(/\\(?:[\da-f]{1,6}\s?|.)/gi, 'a')
    .replace(/"[^"]*"|'[^']*'/g, '""');
  const attributes = plain.match(/\[[^\]]*\]/g) ?? [];
  if (!attributes.every((attribute) => ATTRIBUTE.test(attribute))) return false;
  const rest = plain.replace(/\[[^\]]*\]/g, '');
  if ((rest.match(/:+[\w-]*/g) ?? []).some((pseudo) => !PSEUDO_CLASSES.has(pseudo.slice(1).toLowerCase()))) return false;
  if (/[<|!]|[.#]-?\d/.test(rest)) return false;
  // A combinator needs an element on both sides; only inside :has() may it come first.
  return !/[>+~]\s*(?:$|[,>~)])/.test(rest) && !/(?:^|(?<!:has)\()\s*[>+~]/i.test(rest) &&
    !(/,\s*[>+~]/.test(rest) && !/:has\(/i.test(rest));
}
