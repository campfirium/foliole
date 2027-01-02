import type { AppLocale } from '../localization/appLanguage';

export const WEB_CLIPPER_STORE_LINKS = {
  chrome: 'https://chromewebstore.google.com/detail/foliole-web-clipper/cjkdecachhidpgcdljhnaplpmlhoajce',
  firefox: 'https://addons.mozilla.org/firefox/addon/foliole-web-clipper/'
} as const;

/** The Web Clipper section of the website's Download page, in the app's language. */
export function webClipperDownloadUrl(locale: AppLocale) {
  const segment = locale === 'en' ? '' : `${locale === 'pt-BR' ? 'pt' : locale.toLowerCase()}/`;
  return `https://foliole.app/${segment}download/#web-clipper`;
}
