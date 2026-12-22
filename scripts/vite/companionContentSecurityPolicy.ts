import type { Plugin } from 'vite';

import {
  buildRendererContentSecurityPolicy,
  RENDERER_CONNECT_ORIGINS
} from '../../lib/platform/rendererContentSecurityPolicy';

const PLACEHOLDER = '__FOLIOLE_COMPANION_CONTENT_SECURITY_POLICY__';
const DEV_CONNECT_SOURCES = 'http://localhost:* http://127.0.0.1:* ws://localhost:* ws://127.0.0.1:*';

// Attachments and every packaged file share the WebView origin on both phones. Sync and WebDAV go through
// the native bridge, and remote images load from their original address.
export function companionContentSecurityPolicy(options: { dev?: boolean } = {}) {
  return buildRendererContentSecurityPolicy({
    connect: `'self' ${RENDERER_CONNECT_ORIGINS}${options.dev ? ` ${DEV_CONNECT_SOURCES}` : ''}`,
    img: "'self' data: blob: https: http:",
    media: "'self' data: blob:"
  });
}

/**
 * Fills the policy `<meta>` in the companion entry. A `<meta>` policy only governs what follows it, so the inline
 * scripts that the dev server puts at the start of `<head>` keep working under the packaged script restriction.
 */
export function companionContentSecurityPolicyPlugin(): Plugin {
  let dev = false;
  return {
    name: 'companion-content-security-policy',
    configResolved(config) { dev = config.command === 'serve'; },
    transformIndexHtml(html) {
      if (!html.includes(PLACEHOLDER)) throw new Error('The companion entry has no content security policy placeholder.');
      return html.replace(PLACEHOLDER, companionContentSecurityPolicy({ dev }));
    }
  };
}
