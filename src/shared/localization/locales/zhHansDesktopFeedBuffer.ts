import type { TranslationKey } from '../translations';

export const ZH_HANS_DESKTOP_FEED_BUFFER_TRANSLATIONS: Partial<Record<TranslationKey, string>> = {
  'desktop.feed.buffer.error.unreachable': '连不上缓冲器。请检查地址和这台电脑的网络。',
  'desktop.feed.buffer.error.refused': '缓冲器不接受这个令牌。请填写 Worker 上设置的 BUFFER_TOKEN。',
  'desktop.feed.buffer.error.missing': '这个地址上没有缓冲器。请检查 Worker 地址。',
  'desktop.feed.buffer.error.edge': '回应的是 Cloudflare 而不是缓冲器：可能免费版当天额度已用完，或 Worker 出错，通常次日自动恢复。',
  'desktop.feed.buffer.error.unexpected': '这个地址上回应的不是 Foliole 缓冲器。',
  'desktop.feed.buffer.checkFailed': '未保存：{message}',
  'desktop.feed.buffer.stalled': '缓冲器自 {date} 起没有再抓取：可能免费版当天额度已用完，或 Worker 已停用。',
  'desktop.feed.buffer.storageFull': '缓冲器空间快满了，暂停存新文章，等这台电脑收走后恢复。',
  'desktop.feed.buffer.backlog': '云端还有积压待收，下一轮继续收取；收完后才直接抓取订阅。',
  'desktop.feed.buffer.cannotFetch': '云端缓冲器屡次抓不到这个订阅，而这台电脑能抓到，可能该站拦截了 Cloudflare。',
  'desktop.feed.buffer.cannotFetchAction': '改为仅在本机抓取'
};
