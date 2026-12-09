/** Feed 管理订阅页：订阅状态、刷新频率与全文策略集中在 Feed 工作区。 */
export const ZH_HANS_DESKTOP_FEED_MANAGE_TRANSLATIONS = {
  'desktop.feed.enabled.title': '启用 Feed',
  'desktop.feed.enabled.description': '抓取订阅并在应用里显示 Feed。关闭后停止后台抓取并隐藏 Feed 入口，订阅和文章数据都会保留。',
  'desktop.feed.enabled.offDescription': 'Feed 已关闭。订阅和文章数据已保留，重新打开后继续。',
  'desktop.feed.manage.open': '管理订阅',
  'desktop.feed.manage.title': '管理订阅',
  'desktop.feed.manage.close': '完成',
  'desktop.feed.manage.description': '每个订阅的状态、上次更新、刷新频率和全文策略都在这里；右键订阅或点“…”可刷新、编辑、退订。',
  'desktop.feed.manage.inSettingsTitle': '订阅在 Feed 里管理',
  'desktop.feed.manage.inSettingsDescription': '每个订阅的状态、刷新频率和全文策略，以及 OPML 导入导出，现在在 Feed 工作区的“管理订阅”里。',
  'desktop.feed.failure.temporary': '暂时无法抓取，会自动重试。',
  'desktop.feed.failure.longTerm': '长期无法抓取，地址可能已失效，可以编辑地址或取消订阅。',
  'desktop.feed.failure.longTermShort': '长期无法抓取，详情在管理订阅',
  'desktop.feed.failure.detail': '原因：{message}'
} as const;
