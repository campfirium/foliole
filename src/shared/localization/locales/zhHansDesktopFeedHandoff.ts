import type { EN_DESKTOP_FEED_HANDOFF_TRANSLATIONS } from './enDesktopFeedHandoff';

export const ZH_HANS_DESKTOP_FEED_HANDOFF_TRANSLATIONS: Record<keyof typeof EN_DESKTOP_FEED_HANDOFF_TRANSLATIONS, string> = {
  'desktop.feed.remoteGroupSummary': '{device} · {count} 个订阅',
  'desktop.feed.remoteGroupSummaryOne': '{device} · 1 个订阅',
  'desktop.feed.takeOverAll': '全部改由这台电脑抓取',
  'desktop.feed.takeOverAllTitle': '把这 {count} 个订阅全部改由这台电脑抓取？',
  'desktop.feed.takeOverAllDescription': '{device} 下次同步时会把这些订阅全部交出并停止抓取，已有文章、已读状态和阅读位置都会保留。如果 {device} 开启了云端代抓，转移完成后在本机重新连接 Cloudflare 即可。',
  'desktop.feed.takeOverAllRequested': '已请求从 {device} 转移 {count} 个订阅，对方同步后完成交接。',
  'desktop.feed.takeOverAllPending': '等待交接（{count}）'
};
