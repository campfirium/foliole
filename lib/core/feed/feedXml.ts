/**
 * Minimal, non-validating XML reader for syndication feeds.
 *
 * Feeds are untrusted. This reader never expands DTD-declared entities: the
 * DOCTYPE (including any internal subset) is skipped, and only the five
 * predefined entities plus numeric character references are decoded. Unknown
 * entity references stay as literal text, so entity-expansion attacks cannot
 * grow the output beyond the input size.
 */

export interface FeedXmlElement {
  /** Qualified name, lowercased (for example `content:encoded`). */
  name: string;
  attributes: Record<string, string>;
  children: FeedXmlElement[];
  /** Concatenated character data directly inside this element. */
  text: string;
  /** Raw source range of the element's inner content. */
  innerStart: number;
  innerEnd: number;
}

const MAX_DEPTH = 128;
const PREDEFINED_ENTITIES: Record<string, string> = { amp: '&', apos: "'", gt: '>', lt: '<', quot: '"' };

export class FeedXmlError extends Error {}

export function decodeXmlEntities(text: string) {
  if (!text.includes('&')) return text;
  return text.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|[A-Za-z][\w.-]*);/g, (match, body: string) => {
    if (body.startsWith('#')) {
      const codePoint = body[1] === 'x' || body[1] === 'X'
        ? Number.parseInt(body.slice(2), 16)
        : Number.parseInt(body.slice(1), 10);
      if (!Number.isFinite(codePoint) || codePoint <= 0 || codePoint > 0x10ffff) return match;
      if (codePoint >= 0xd800 && codePoint <= 0xdfff) return match;
      return String.fromCodePoint(codePoint);
    }
    return PREDEFINED_ENTITIES[body] ?? match;
  });
}

function skipDoctype(source: string, start: number) {
  // Skip `<!DOCTYPE ... [ internal subset ] >` without interpreting it.
  let index = start + 9;
  let bracketDepth = 0;
  let quote: string | null = null;
  while (index < source.length) {
    const char = source[index]!;
    if (quote) {
      if (char === quote) quote = null;
    } else if (char === '"' || char === "'") {
      quote = char;
    } else if (char === '[') {
      bracketDepth += 1;
    } else if (char === ']') {
      bracketDepth = Math.max(0, bracketDepth - 1);
    } else if (char === '>' && bracketDepth === 0) {
      return index + 1;
    }
    index += 1;
  }
  return source.length;
}

function readTag(source: string, start: number) {
  // Returns the index of the closing `>` honoring quoted attribute values.
  let quote: string | null = null;
  for (let index = start; index < source.length; index += 1) {
    const char = source[index]!;
    if (quote) {
      if (char === quote) quote = null;
    } else if (char === '"' || char === "'") {
      quote = char;
    } else if (char === '>') {
      return index;
    }
  }
  return -1;
}

function parseAttributes(fragment: string) {
  const attributes: Record<string, string> = {};
  for (const match of fragment.matchAll(/([^\s=/]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g)) {
    const name = match[1]!.toLowerCase();
    if (name in attributes) continue;
    attributes[name] = decodeXmlEntities(match[2] ?? match[3] ?? match[4] ?? '');
  }
  return attributes;
}

/** Skips comments, CDATA (appended as text), PIs and declarations; null for tags. */
function skipMarkup(source: string, lt: number, top: FeedXmlElement): number | null {
  if (source.startsWith('<!--', lt)) {
    const end = source.indexOf('-->', lt + 4);
    return end === -1 ? source.length : end + 3;
  }
  if (source.startsWith('<![CDATA[', lt)) {
    const end = source.indexOf(']]>', lt + 9);
    top.text += source.slice(lt + 9, end === -1 ? source.length : end);
    return end === -1 ? source.length : end + 3;
  }
  if (source.startsWith('<?', lt)) {
    const end = source.indexOf('?>', lt + 2);
    return end === -1 ? source.length : end + 2;
  }
  if (/^<!doctype/i.test(source.slice(lt, lt + 9))) return skipDoctype(source, lt);
  if (source.startsWith('<!', lt)) {
    const end = source.indexOf('>', lt + 2);
    return end === -1 ? source.length : end + 1;
  }
  return null;
}

function closeElement(stack: FeedXmlElement[], name: string, position: number) {
  // Lenient close: pop to the nearest matching element, ignore strays.
  for (let depth = stack.length - 1; depth > 0; depth -= 1) {
    if (stack[depth]!.name === name) {
      for (let pop = stack.length - 1; pop >= depth; pop -= 1) stack[pop]!.innerEnd = position;
      stack.length = depth;
      return;
    }
  }
}

export function parseFeedXml(input: string): FeedXmlElement {
  const source = input.charCodeAt(0) === 0xfeff ? input.slice(1) : input;
  const root: FeedXmlElement = { name: '#document', attributes: {}, children: [], text: '', innerStart: 0, innerEnd: source.length };
  const stack: FeedXmlElement[] = [root];
  let index = 0;
  while (index < source.length) {
    const lt = source.indexOf('<', index);
    const top = stack[stack.length - 1]!;
    if (lt === -1) {
      top.text += decodeXmlEntities(source.slice(index));
      break;
    }
    if (lt > index) top.text += decodeXmlEntities(source.slice(index, lt));
    const skipped = skipMarkup(source, lt, top);
    if (skipped !== null) {
      index = skipped;
      continue;
    }
    const gt = readTag(source, lt + 1);
    if (gt === -1) break;
    if (source[lt + 1] === '/') {
      closeElement(stack, source.slice(lt + 2, gt).trim().toLowerCase(), lt);
      index = gt + 1;
      continue;
    }
    const body = source.slice(lt + 1, gt);
    const selfClosing = body.endsWith('/');
    const nameMatch = /^[^\s/>]+/.exec(body);
    if (!nameMatch) {
      top.text += '<';
      index = lt + 1;
      continue;
    }
    const element: FeedXmlElement = {
      name: nameMatch[0].toLowerCase(),
      attributes: parseAttributes(body.slice(nameMatch[0].length, selfClosing ? -1 : undefined)),
      children: [],
      text: '',
      innerStart: gt + 1,
      innerEnd: gt + 1
    };
    top.children.push(element);
    if (!selfClosing) {
      if (stack.length > MAX_DEPTH) throw new FeedXmlError('Feed XML is nested too deeply.');
      stack.push(element);
    }
    index = gt + 1;
  }
  for (let depth = stack.length - 1; depth > 0; depth -= 1) stack[depth]!.innerEnd = source.length;
  return root;
}

/** Raw inner markup of an element, for Atom `type="xhtml"` content. */
export function feedXmlInnerSource(source: string, element: FeedXmlElement) {
  const text = source.charCodeAt(0) === 0xfeff ? source.slice(1) : source;
  return text.slice(element.innerStart, element.innerEnd);
}

export function feedXmlChild(element: FeedXmlElement, ...names: string[]) {
  for (const name of names) {
    const child = element.children.find((candidate) => candidate.name === name);
    if (child) return child;
  }
  return undefined;
}

export function feedXmlChildren(element: FeedXmlElement, name: string) {
  return element.children.filter((candidate) => candidate.name === name);
}

export function feedXmlText(element: FeedXmlElement | undefined) {
  return element ? element.text.trim() : '';
}
