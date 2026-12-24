import type { EN_SETTINGS_BROWSER_EXTENSION_TRANSLATIONS } from './enSettingsBrowserExtension';

export const ZH_HANS_SETTINGS_BROWSER_EXTENSION_TRANSLATIONS: Record<keyof typeof EN_SETTINGS_BROWSER_EXTENSION_TRANSLATIONS, string> = {
  'settings.general.browserExtension.title': '浏览器扩展',
  'settings.general.browserExtension.description': '点扩展图标，保存正在看的网页。第一次使用时，Foliole 会询问是否允许。',
  'settings.general.browserExtension.searchTerms': '网页剪藏 | 保存网页 | Chrome | Edge',
  'settings.general.browserExtension.failed': '无法读取或更改这项设置，请重试。',
  'settings.general.browserExtension.notListening': '其他应用占用了端口，扩展连不上 Foliole。退出那些应用后，关闭再打开这项设置。',
  'settings.general.browserExtension.official': '{browser} 中的 Foliole 扩展',
  'settings.general.browserExtension.unknown': '{browser} 中的未知扩展',
  'settings.general.browserExtension.connected': '{date} 允许',
  'settings.general.browserExtension.connectedUnknown': '{date} 允许。扩展编号：{id}',
  'settings.general.browserExtension.disconnect': '断开'
};
