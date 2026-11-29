import type { RegisteredAppLocale } from './appLocaleRegistry.js';

const TITLES: Record<RegisteredAppLocale, string> = {
  en: 'Recovered when merging',
  de: 'Beim Zusammenführen wiederhergestellt',
  es: 'Recuperado al combinar',
  fr: 'Récupéré lors de la fusion',
  hi: 'मर्ज करते समय वापस मिला',
  it: 'Recuperato durante l’unione',
  ja: '統合時に復元',
  ko: '병합할 때 복원됨',
  pl: 'Odzyskane przy scalaniu',
  'pt-BR': 'Recuperado ao mesclar',
  ru: 'Восстановлено при объединении',
  'zh-Hans': '合并时找回',
  'zh-Hant': '合併時找回'
};

/** The index syncs as ordinary content, so its title is fixed in the joining device's language. */
export function syncGroupMergeRecoveredIndexTitle(locale: RegisteredAppLocale, committedAt: string) {
  const date = new Date(committedAt);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${TITLES[locale]} (${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())})`;
}
