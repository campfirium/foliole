/**
 * Extra headers for any response that serves an SVG file. An SVG shown in an image element never runs
 * script; these headers keep that true if the address is ever opened as a page of its own.
 */
export const SVG_RESPONSE_HEADERS: Readonly<Record<string, string>> = {
  'content-security-policy': "sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src data:",
  'x-content-type-options': 'nosniff'
};

export function svgResponseHeadersFor(mimeType: string | null | undefined): Readonly<Record<string, string>> {
  return mimeType?.trim().toLowerCase() === 'image/svg+xml' ? SVG_RESPONSE_HEADERS : {};
}
