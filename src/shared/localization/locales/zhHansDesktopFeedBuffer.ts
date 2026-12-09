import type { TranslationKey } from '../translations';

export const ZH_HANS_DESKTOP_FEED_BUFFER_TRANSLATIONS: Partial<Record<TranslationKey, string>> = {
  'desktop.feed.buffer.deploy': '部署',
  'desktop.feed.buffer.deployDescription': '需要免费的 GitHub 和 Cloudflare 账号，不用终端。先生成令牌，再部署，部署页里把令牌填进 BUFFER_TOKEN；完成后把 Worker 地址和同一个令牌填到下面。免费账号不产生费用；开通了 Workers Paid 的账号，超出额度会按量计费。',
  'desktop.feed.buffer.generateToken': '生成令牌',
  'desktop.feed.buffer.tokenCopied': '已生成令牌并复制，部署时粘贴到 BUFFER_TOKEN。',
  'desktop.feed.buffer.tokenGenerated': '已生成令牌。请从令牌框复制，部署时粘贴到 BUFFER_TOKEN。',
  'desktop.feed.buffer.deployAction': '部署到 Cloudflare',
  'desktop.feed.buffer.deployGuide': '部署说明',
  'desktop.feed.buffer.error.unreachable': '连不上 Worker。请检查地址和这台电脑的网络。',
  'desktop.feed.buffer.error.refused': 'Worker 不接受这个令牌。请填写 Worker 上设置的 BUFFER_TOKEN。',
  'desktop.feed.buffer.error.missing': '这个地址上没有 Worker。请检查 Worker 地址。',
  'desktop.feed.buffer.error.edge': '回应的是 Cloudflare 而不是 Worker：可能免费版当天额度已用完，或 Worker 出错，通常次日自动恢复。',
  'desktop.feed.buffer.error.unexpected': '这个地址上回应的不是 Foliole 的 Worker。',
  'desktop.feed.buffer.error.outdated': '这个 Worker 版本过旧，这版 Foliole 用不了。请按部署说明重新部署，再填入新的地址和令牌。',
  'desktop.feed.buffer.checkFailed': '未保存：{message}',
  'desktop.feed.buffer.stalled': 'Worker 自 {date} 起没有再抓取：可能免费版当天额度已用完，或 Worker 已停用。',
  'desktop.feed.buffer.storageFull': 'Worker 的存储空间快满了，暂停存新文章，等这台电脑收走后恢复。',
  'desktop.feed.buffer.backlog': '云端还有积压待收，下一轮继续收取；收完后才直接抓取订阅。',
  'desktop.feed.buffer.cannotFetch': '云端代抓屡次抓不到这个订阅，而这台电脑能抓到，可能该站拦截了 Cloudflare。',
  'desktop.feed.buffer.cannotFetchAction': '改为仅在本机抓取',
  'desktop.feed.display.title': '显示',
  'desktop.feed.display.railDot': '没有未读时淡化 Feed 按钮',
  'desktop.feed.display.railDotDescription': '没有未读文章时，左侧窄栏的 Feed 图标变淡，有未读时恢复正常。',
  'desktop.feed.fetch.allowLocal': '允许局域网地址',
  'desktop.feed.fetch.allowLocalDescription': '可以订阅本机或局域网里的源，例如 NAS 上的订阅；这类订阅只在这台电脑上抓取。公网上的订阅仍不能跳转或链接到局域网地址。'
};
