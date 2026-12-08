import type { TranslationKey } from '../translations';

export const ZH_HANS_DESKTOP_FEED_TRANSLATIONS: Partial<Record<TranslationKey, string>> = {
  'desktop.command.dev.openFeedPreview': 'DEV 打开 Feed 预览',
  'desktop.feed.preview.title': 'Feed',
  'desktop.feed.preview.urlLabel': '订阅源或网站地址',
  'desktop.feed.preview.add': '订阅',
  'desktop.feed.preview.refresh': '刷新全部订阅',
  'desktop.feed.preview.allowLocal': '允许局域网地址',
  'desktop.feed.preview.empty': '还没有文章。订阅一个源后开始。',
  'desktop.feed.preview.working': '处理中…',
  'desktop.feed.preview.added': '已订阅 {title}：新增 {count} 篇文章。',
  'desktop.feed.preview.refreshed': '已刷新：新增 {count} 篇文章。',
  'desktop.feed.preview.failed': '失败：{message}'
};
