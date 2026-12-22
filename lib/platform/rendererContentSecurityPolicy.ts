const UPDATE_MANIFEST_ORIGIN = 'https://campfirium.github.io';
const FEEDBACK_ENDPOINT_ORIGIN = 'https://feedback.foliole.app';

export const RENDERER_CONNECT_ORIGINS = `${UPDATE_MANIFEST_ORIGIN} ${FEEDBACK_ENDPOINT_ORIGIN}`;

// Both hosts display content written by other people, so neither may run inline or evaluated scripts.
export const RENDERER_SCRIPT_DIRECTIVE = "script-src 'self' 'wasm-unsafe-eval'";

interface HostContentSources {
  connect: string;
  /** Header-only directives; browsers ignore them in a `<meta>` policy. */
  headerOnly?: string[];
  img: string;
  media: string;
}

export function buildRendererContentSecurityPolicy(sources: HostContentSources) {
  return [
    "default-src 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    ...(sources.headerOnly ?? []),
    RENDERER_SCRIPT_DIRECTIVE,
    "style-src 'self' 'unsafe-inline'",
    `img-src ${sources.img}`,
    "font-src 'self' data:",
    `connect-src ${sources.connect}`,
    "worker-src 'self' blob:",
    "frame-src 'none'",
    "child-src 'none'",
    `media-src ${sources.media}`
  ].join('; ');
}
