import type { NativeWebLinkFallback } from '../lib/platform/nativeContract.js';

export type GlobalClipToastStatus = 'pending' | 'success';

export interface GlobalClipDesktopToast {
  close: () => void;
  update: (
    status: GlobalClipToastStatus,
    targetNodeId?: string | null,
    previewTitle?: string | null,
    webLinkReason?: GlobalClipWebLinkReason | null
  ) => void;
}

export type GlobalClipWebLinkReason = NativeWebLinkFallback['reason'];

export type GlobalClipToastLocale = 'en' | 'zh-Hans';

// Reasons without a line here still saved the page itself, so the ordinary "Saved to Inbox" stays true.
const WEB_LINK_META: Record<GlobalClipToastLocale, Partial<Record<GlobalClipWebLinkReason, string>>> = {
  en: {
    blocked: 'Link only · Page needs a sign-in or check',
    existing: 'Already in your library · Open',
    no_article: 'Link only · No readable text found',
    not_web_page: 'Link only · Not a web page',
    restored: 'Restored from trash · Open',
    too_large: 'Link only · PDF is over 100 MB',
    unreachable: 'Link only · Page could not be opened'
  },
  'zh-Hans': {
    blocked: '只保存了链接 · 网页需要登录或验证',
    existing: '已在资料库里 · 打开',
    no_article: '只保存了链接 · 没有可提取的正文',
    not_web_page: '只保存了链接 · 不是网页',
    restored: '已从回收站恢复 · 打开',
    too_large: '只保存了链接 · PDF 超过 100 MB',
    unreachable: '只保存了链接 · 打不开此网页'
  }
};

const EXPLAINING_TOAST_MS = 8000;

export function resolveWebLinkToastMeta(
  reason: GlobalClipWebLinkReason | null | undefined,
  locale: GlobalClipToastLocale = 'en'
) {
  return reason ? WEB_LINK_META[locale][reason] ?? null : null;
}

export function resolveToastDisplayMs(
  status: GlobalClipToastStatus,
  platform: NodeJS.Platform = process.platform,
  webLinkReason: GlobalClipWebLinkReason | null = null
) {
  if (status === 'success' && resolveWebLinkToastMeta(webLinkReason)) return EXPLAINING_TOAST_MS;
  if (status === 'success') return platform === 'darwin' ? 5000 : 3000;
  return 0;
}

function resolveZhHansToastText(status: GlobalClipToastStatus) {
  switch (status) {
    case 'success':
      return { meta: '已保存到收件箱 · 打开', title: '已剪辑' };
    case 'pending':
    default:
      return { meta: '', title: '' };
  }
}

function resolveEnglishToastText(status: GlobalClipToastStatus) {
  switch (status) {
    case 'success':
      return {
        meta: 'Saved to Inbox · Open',
        title: 'Clipped'
      };
    case 'pending':
    default:
      return {
        meta: '',
        title: ''
      };
  }
}

export function resolveToastText(status: GlobalClipToastStatus, locale: GlobalClipToastLocale = 'en') {
  return locale === 'zh-Hans' ? resolveZhHansToastText(status) : resolveEnglishToastText(status);
}

export function serializeToastState(status: GlobalClipToastStatus, locale: GlobalClipToastLocale = 'en') {
  return JSON.stringify({
    status,
    ...resolveToastText(status, locale)
  });
}
