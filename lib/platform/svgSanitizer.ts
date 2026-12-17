/**
 * Strict allow-list sanitizer for SVG images kept as attachments.
 *
 * An SVG attachment is only ever shown through an image element, where browsers never run scripts or fetch
 * external resources. This sanitizer protects the other path: a stored file opened as a page by itself.
 * The output is canonical: it starts at the root `<svg`, carries both standard namespaces, and sanitizing it
 * again returns the same text, so "already clean" can be checked by comparing bytes.
 */

export const MAX_SVG_ATTACHMENT_BYTES = 8 * 1024 * 1024;

const MAX_ELEMENTS = 100_000;
const MAX_DEPTH = 64;
const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';
const XLINK_NAMESPACE = 'http://www.w3.org/1999/xlink';

const ALLOWED_ELEMENTS = new Set([
  'svg', 'g', 'defs', 'symbol', 'use', 'path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon',
  'text', 'tspan', 'textPath', 'image', 'title', 'desc', 'style', 'clipPath', 'mask', 'marker', 'pattern',
  'linearGradient', 'radialGradient', 'stop', 'filter', 'feBlend', 'feColorMatrix', 'feComponentTransfer',
  'feComposite', 'feConvolveMatrix', 'feDiffuseLighting', 'feDistantLight', 'feDropShadow', 'feFlood',
  'feFuncA', 'feFuncB', 'feFuncG', 'feFuncR', 'feGaussianBlur', 'feMerge', 'feMergeNode', 'feMorphology',
  'feOffset', 'fePointLight', 'feSpecularLighting', 'feSpotLight', 'feTile', 'feTurbulence'
]);

// Their own tag is dropped but the drawing inside stays.
const UNWRAPPED_ELEMENTS = new Set(['a', 'switch']);

const HREF_ELEMENTS = new Set([
  'use', 'image', 'textPath', 'pattern', 'linearGradient', 'radialGradient', 'mask', 'filter'
]);

const SAFE_DATA_IMAGE = /^data:image\/(?:png|jpe?g|gif|webp);base64,[A-Za-z0-9+/=\s]*$/i;
const UNSAFE_VALUE = /javascript\s*:|vbscript\s*:|expression\s*\(|@import|url\(\s*['"]?\s*(?!#)/i;
const ATTRIBUTE_NAME = /^[A-Za-z_][A-Za-z0-9_.-]*$/;

interface SvgNode {
  attrs: Array<[string, string]>;
  children: Array<SvgNode | string>;
  name: string;
}

class SvgParseError extends Error {}

function fail(): never {
  throw new SvgParseError('invalid svg');
}

function decodeEntities(value: string) {
  return value.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|[A-Za-z]+);/gu, (_match, body: string) => {
    if (body === 'amp') return '&';
    if (body === 'lt') return '<';
    if (body === 'gt') return '>';
    if (body === 'quot') return '"';
    if (body === 'apos') return "'";
    if (body.startsWith('#')) {
      const code = body[1] === 'x' ? Number.parseInt(body.slice(2), 16) : Number.parseInt(body.slice(1), 10);
      const allowed = code === 0x9 || code === 0xa || code === 0xd || (code >= 0x20 && code <= 0xd7ff)
        || (code >= 0xe000 && code <= 0x10ffff && code !== 0xfffe && code !== 0xffff);
      if (!allowed) fail();
      return String.fromCodePoint(code);
    }
    return fail();
  });
}

function assertNoBareAmpersand(raw: string) {
  if (/&(?!(?:#x[0-9a-fA-F]+|#[0-9]+|[A-Za-z]+);)/u.test(raw)) fail();
}

function escapeText(value: string) {
  return value.replace(/&/gu, '&amp;').replace(/</gu, '&lt;').replace(/>/gu, '&gt;');
}

function escapeAttribute(value: string) {
  return escapeText(value).replace(/"/gu, '&quot;');
}

// eslint-disable-next-line no-control-regex
const CONTROL_CHARACTER = /[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]/u;

function parseStartTag(source: string, from: number): { end: number; node: SvgNode; selfClosing: boolean } {
  const match = /^<([A-Za-z_][A-Za-z0-9_.:-]*)/u.exec(source.slice(from, from + 256));
  if (!match) fail();
  const node: SvgNode = { attrs: [], children: [], name: match[1]! };
  let position = from + match[0].length;
  const seen = new Set<string>();
  for (;;) {
    while (/\s/u.test(source[position] ?? '')) position += 1;
    if (source.startsWith('/>', position) || source[position] === '>') break;
    const attr = /^([A-Za-z_][A-Za-z0-9_.:-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/u.exec(source.slice(position, position + 70_000));
    if (!attr) fail();
    const raw = attr[2] ?? attr[3] ?? '';
    if (raw.includes('<')) fail();
    assertNoBareAmpersand(raw);
    if (seen.has(attr[1]!)) fail();
    seen.add(attr[1]!);
    node.attrs.push([attr[1]!, decodeEntities(raw)]);
    position += attr[0].length;
  }
  const selfClosing = source.startsWith('/>', position);
  return { end: position + (selfClosing ? 2 : 1), node, selfClosing };
}

/** A DOCTYPE may declare entities; it is dropped and any reference to them fails the parse. */
function skipDoctype(source: string, from: number) {
  const bracket = source.indexOf('[', from);
  const close = source.indexOf('>', from);
  if (close < 0) fail();
  if (bracket < 0 || bracket > close) return close + 1;
  const end = source.indexOf(']>', bracket);
  if (end < 0) fail();
  return end + 2;
}

function appendText(parent: SvgNode | undefined, raw: string) {
  if (!parent) {
    if (raw.trim()) fail();
    return;
  }
  assertNoBareAmpersand(raw);
  parent.children.push(decodeEntities(raw));
}

function parseDocument(source: string): SvgNode {
  if (CONTROL_CHARACTER.test(source)) fail();
  let position = 0;
  let root: SvgNode | null = null;
  const stack: SvgNode[] = [];
  let elementCount = 0;

  const startsWith = (token: string) => source.startsWith(token, position);
  const skipPast = (terminator: string) => {
    const end = source.indexOf(terminator, position);
    if (end < 0) fail();
    position = end + terminator.length;
  };

  while (position < source.length) {
    if (source[position] !== '<') {
      const next = source.indexOf('<', position);
      const end = next < 0 ? source.length : next;
      appendText(stack[stack.length - 1], source.slice(position, end));
      position = end;
      continue;
    }
    if (startsWith('<!--')) {
      position += 4;
      skipPast('-->');
    } else if (startsWith('<![CDATA[')) {
      position += 9;
      const end = source.indexOf(']]>', position);
      if (end < 0 || !stack.length) fail();
      stack[stack.length - 1]!.children.push(source.slice(position, end));
      position = end + 3;
    } else if (startsWith('<?')) {
      position += 2;
      skipPast('?>');
    } else if (startsWith('<!')) {
      if (root) fail();
      position = skipDoctype(source, position);
    } else if (startsWith('</')) {
      const end = source.indexOf('>', position);
      if (end < 0) fail();
      const name = source.slice(position + 2, end).trim();
      const open = stack.pop();
      if (!open || open.name !== name) fail();
      position = end + 1;
    } else {
      const tag = parseStartTag(source, position);
      const { node, selfClosing } = tag;
      position = tag.end;
      elementCount += 1;
      if (elementCount > MAX_ELEMENTS || stack.length >= MAX_DEPTH) fail();
      const parent = stack[stack.length - 1];
      if (parent) parent.children.push(node);
      else if (root) fail();
      else root = node;
      if (!selfClosing) stack.push(node);
    }
  }
  if (stack.length || !root || root.name !== 'svg') fail();
  return root;
}

function cleanAttributes(node: SvgNode) {
  const kept: Array<[string, string]> = [];
  for (const [name, value] of node.attrs) {
    const lower = name.toLowerCase();
    if (name === 'xmlns' || name.startsWith('xmlns:')) continue;
    if (name === 'href' || name === 'xlink:href') {
      if (!HREF_ELEMENTS.has(node.name)) continue;
      const target = value.trim();
      if (target.startsWith('#') || (node.name === 'image' && SAFE_DATA_IMAGE.test(target))) {
        kept.push([name, target]);
      }
      continue;
    }
    if (name === 'xml:space') {
      if (value === 'preserve' || value === 'default') kept.push([name, value]);
      continue;
    }
    if (name.includes(':') || lower.startsWith('on') || !ATTRIBUTE_NAME.test(name)) continue;
    if (UNSAFE_VALUE.test(value)) continue;
    kept.push([name, value]);
  }
  return kept;
}

function cleanStyleText(node: SvgNode) {
  const text = node.children.filter((child): child is string => typeof child === 'string').join('');
  return UNSAFE_VALUE.test(text) || /\bbehavior\b|-moz-binding/iu.test(text) ? null : text;
}

function serialize(node: SvgNode, isRoot: boolean): string {
  if (UNWRAPPED_ELEMENTS.has(node.name)) return serializeChildren(node);
  if (!ALLOWED_ELEMENTS.has(node.name)) return '';
  const attrs = cleanAttributes(node);
  if (node.name === 'image' && !attrs.some(([name]) => name === 'href' || name === 'xlink:href')) return '';
  if (isRoot) {
    attrs.unshift(['xmlns', SVG_NAMESPACE], ['xmlns:xlink', XLINK_NAMESPACE]);
  }
  const open = `<${node.name}${attrs.map(([name, value]) => ` ${name}="${escapeAttribute(value)}"`).join('')}`;
  let body: string;
  if (node.name === 'style') {
    const text = cleanStyleText(node);
    if (text === null) return '';
    body = escapeText(text);
  } else {
    body = serializeChildren(node);
  }
  return body ? `${open}>${body}</${node.name}>` : `${open}/>`;
}

function serializeChildren(node: SvgNode) {
  return node.children.map((child) => (typeof child === 'string' ? escapeText(child) : serialize(child, false))).join('');
}

/** Returns canonical clean SVG text, or null when the text is not a well-formed SVG document. */
export function sanitizeSvgText(text: string): string | null {
  if (text.length > MAX_SVG_ATTACHMENT_BYTES) return null;
  try {
    return serialize(parseDocument(text.replace(/^\ufeff/u, '')), true);
  } catch (error) {
    if (error instanceof SvgParseError) return null;
    throw error;
  }
}

function decodeUtf8(bytes: Uint8Array) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}

export function sanitizeSvgBytes(bytes: Uint8Array): Uint8Array | null {
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_SVG_ATTACHMENT_BYTES) return null;
  const text = decodeUtf8(bytes);
  const clean = text === null ? null : sanitizeSvgText(text);
  return clean === null ? null : new TextEncoder().encode(clean);
}

/** True only for bytes that are already exactly what the sanitizer would write. */
export function isCleanSvgBytes(bytes: Uint8Array) {
  if (bytes.byteLength < 5 || bytes.byteLength > MAX_SVG_ATTACHMENT_BYTES) return false;
  if (bytes[0] !== 0x3c || bytes[1] !== 0x73 || bytes[2] !== 0x76 || bytes[3] !== 0x67) return false;
  const text = decodeUtf8(bytes);
  return text !== null && sanitizeSvgText(text) === text;
}

/** True when the leading text reads as an SVG document, whether or not it is clean yet. */
export function looksLikeSvg(bytes: Uint8Array) {
  const head = new TextDecoder('utf-8').decode(bytes.subarray(0, 2048));
  return !head.includes('\u0000') && /<svg[\s>/]/u.test(head);
}

/** The sanitized bytes for SVG-looking input; everything else (and unusable SVG) comes back unchanged. */
export function canonicalImageBytes(bytes: Uint8Array): Uint8Array {
  return looksLikeSvg(bytes) ? sanitizeSvgBytes(bytes) ?? bytes : bytes;
}
