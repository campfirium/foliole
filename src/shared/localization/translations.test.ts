import { describe, expect, it } from 'vitest';

import { APP_LOCALES } from '../../../lib/core/localization/appLocaleRegistry';

import {
  hasTranslationCatalog,
  preloadTranslationCatalog,
  resolveTranslationTemplate,
  safelyLoadTranslationCatalog,
  translate
} from './translations';

const FRONTMATTER_DESCRIPTIONS = {
  de: 'Passen Sie an, welche Felder direkt in der Metadatenleiste des Haupttexts angezeigt werden; die übrigen YAML-Metadaten lassen sich über die Schaltfläche meta in der Leiste aufklappen.',
  en: 'Customize which fields appear directly in the body metadata bar; use the meta button in the bar to expand the remaining YAML metadata.',
  es: 'Personaliza los campos que se muestran directamente en la barra de metadatos del texto principal; el resto de los metadatos YAML se puede desplegar con el botón meta de la barra.',
  fr: 'Personnalisez les champs affichés directement dans la barre de métadonnées du corps du texte ; les autres métadonnées YAML peuvent être développées avec le bouton meta de la barre.',
  hi: 'चुनें कि मुख्य पाठ के मेटाडेटा बार में कौन से फ़ील्ड सीधे दिखें। बाकी YAML मेटाडेटा देखने के लिए बार में meta बटन दबाएँ।',
  it: 'Personalizza i campi mostrati direttamente nella barra dei metadati del testo principale; gli altri metadati YAML possono essere espansi con il pulsante meta nella barra.',
  ja: '本文のメタデータ欄に直接表示するフィールドをカスタマイズします。その他の YAML メタデータは、欄内の meta ボタンから展開できます。',
  ko: '본문 메타데이터 표시줄에 직접 표시할 필드를 사용자 지정합니다. 나머지 YAML 메타데이터는 표시줄의 meta 버튼으로 펼쳐 볼 수 있습니다.',
  pl: 'Dostosuj pola wyświetlane bezpośrednio na pasku metadanych treści; pozostałe metadane YAML można rozwinąć przyciskiem meta na pasku.',
  'pt-BR': 'Escolha os campos exibidos diretamente na barra de metadados do texto principal. Use o botão meta na barra para exibir os demais metadados YAML.',
  ru: 'Настройте поля, которые отображаются непосредственно на панели метаданных текста; остальные метаданные YAML можно развернуть кнопкой meta на панели.',
  'zh-Hans': '自定义正文元信息栏中直接显示的字段；其余 YAML 元信息可通过栏内的 meta 按钮展开查看。',
  'zh-Hant': '自訂正文中繼資料欄中直接顯示的欄位；其餘 YAML 中繼資料可透過欄內的 meta 按鈕展開查看。'
} satisfies Record<(typeof APP_LOCALES)[number], string>;

describe('translation catalog loading', () => {
  it('falls back to English before a target catalog is available', () => {
    expect(translate('de', 'settings.title')).toBe('Settings');
    expect(resolveTranslationTemplate({}, 'settings.title')).toBeUndefined();
  });

  it('loads every target catalog independently', async () => {
    for (const locale of APP_LOCALES) {
      expect(await preloadTranslationCatalog(locale)).toBe(true);
      expect(hasTranslationCatalog(locale)).toBe(true);
    }
  });

  it('uses the selected language for previously unloaded catalog domains', async () => {
    await expect(preloadTranslationCatalog('de')).resolves.toBe(true);
    expect(translate('de', 'settings.reminders.snoozeConfirmation', { time: '09:30' }))
      .toBe('Verschoben bis 09:30');
    expect(translate('de', 'settings.backups.restore.sync.noGroup')).toBe('Keine Synchronisierungsgruppe');
    expect(translate('de', 'companion.imageCloze.confirm')).toBe('Bestätigen');
    expect(translate('de', 'desktop.formatCleanup.title')).toBe('Formatierung bereinigen');
    expect(translate('de', 'desktop.readwise.manual.title')).toBe('Manueller Import');
    expect(translate('de', 'desktop.readwise.behavior.importTag.description'))
      .toBe('Auch Inhalte mit diesem Reader-Dokument-Tag importieren.');
    expect(translate('de', 'desktop.watchedFolder.connections.title')).toBe('Andere Geräte');
    expect(translate('de', 'settings.models.section')).toBe('Modellverbindungen');
    expect(translate('de', 'settings.attachments.daysUnit')).toBe('Tage');
    expect(translate('de', 'settings.backups.search.sectionTitle')).toBe('Sicherungsinhalte durchsuchen');
    expect(translate('de', 'settings.backups.database.sectionTitle')).toBe('Datenbank');
    expect(translate('de', 'settings.search.editorImmersiveDoubleClick.title'))
      .toBe('Haupttext zum Bearbeiten doppelt anklicken');
  });

  it('keeps a rejected catalog load recoverable', async () => {
    await expect(safelyLoadTranslationCatalog(() => Promise.reject(new Error('missing chunk'))))
      .resolves.toBeNull();
    expect(translate('en', 'settings.title')).toBe('Settings');
  });

  it('describes the visible metadata fields and meta expansion in every locale', async () => {
    for (const locale of APP_LOCALES) {
      await preloadTranslationCatalog(locale);
      expect(translate(locale, 'settings.search.editorFrontmatter.description')).toBe(FRONTMATTER_DESCRIPTIONS[locale]);
      expect(translate(locale, 'settings.editor.frontmatter.description')).toBe(FRONTMATTER_DESCRIPTIONS[locale]);
    }
    expect(translate('zh-Hans', 'settings.search.editorFrontmatter.title')).toBe('文档元信息');
  });

  it('keeps the approved Simplified Chinese Readwise settings copy', () => {
    expect(translate('zh-Hans', 'settings.category.readwiseReader.description')).toBe(
      '将 Readwise Reader 内容导入为主题或纳入外部文档库。'
    );
    expect(translate('zh-Hans', 'desktop.readwise.section.behavior.description')).toBe(
      '设置导入类型和导入位置。'
    );
    expect(translate('zh-Hans', 'desktop.readwise.behavior.importTag.description')).toBe(
      '同时导入带有此 Reader 文档标签的内容。'
    );
    expect(translate('zh-Hans', 'desktop.readwise.sync.description')).toBe(
      '应用运行期间，自动同步 Readwise Reader 中新增和变更的内容。'
    );
    expect(translate('zh-Hans', 'desktop.readwise.sync.action')).toBe('立即同步');
  });
});

it('uses the Hindi catalog for the SuperMemo copy in the Hindi interface', async () => {
  expect(await preloadTranslationCatalog('hi')).toBe(true);
  expect(translate('hi', 'settings.title')).toBe('सेटिंग');
  expect(translate('hi', 'desktop.superMemoDrafts.title')).toBe('SuperMemo इम्पोर्ट');
});

it('localizes the repeated Soon notice in every registered interface language', async () => {
  const key = 'shared.flow.soonNoOtherTopics';
  const english = translate('en', key);
  expect(english).toBe('No other topics to read.');
  for (const locale of APP_LOCALES.filter(value => value !== 'en')) {
    expect(await preloadTranslationCatalog(locale)).toBe(true);
    expect(translate(locale, key)).not.toBe(english);
  }
});

it('uses localized scheduling labels and examples in every interface language', async () => {
  const titleKey = 'settings.scheduling.title';
  const exampleKey = 'settings.scheduling.priorityEmpty';
  const params = { p1: '80%', p9: '20%' };
  for (const locale of APP_LOCALES.filter(value => value !== 'en')) {
    expect(await preloadTranslationCatalog(locale)).toBe(true);
    expect(translate(locale, titleKey), locale).not.toBe(translate('en', titleKey));
    const example = translate(locale, exampleKey, params);
    expect(example, locale).not.toBe(translate('en', exampleKey, params));
    expect(example, locale).toContain(params.p1);
    expect(example, locale).toContain(params.p9);
  }
});
