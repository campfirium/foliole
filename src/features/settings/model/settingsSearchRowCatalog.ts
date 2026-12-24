import type { TranslationKey } from '../../../shared/localization/translations';

import { QUIT_ON_CLOSE_SEARCH_ROW_ID } from './quitOnCloseAvailability';
import type { SettingsCategoryId } from './settingsPanelOptions';
import type { SettingsSearchRowMeta } from './settingsSearch';

type Translate = (key: TranslationKey) => string;

interface SearchRowDefinition {
  categoryId: SettingsCategoryId;
  descriptionKey: TranslationKey;
  id: string;
  searchTermsKeys?: TranslationKey[];
  titleKey: TranslationKey;
}

export const SETTINGS_CLI_SEARCH_ROW_ID = 'about-cli';
export const SETTINGS_LEARNING_IMPORT_SEARCH_ROW_ID = 'general-learning-import';
export const SETTINGS_BROWSER_EXTENSION_SEARCH_ROW_ID = 'general-browser-extension';
export const SETTINGS_SUPER_MEMO_SEARCH_ROW_ID = 'general-supermemo-migration';
export const SETTINGS_MODELS_SEARCH_ROW_ID = 'general-models';

export const SETTINGS_CAPTURE_SEARCH_ROW_ID = 'general-global-capture';
export const SETTINGS_MARKDOWN_ASSOCIATION_SEARCH_ROW_ID = 'general-markdown-file-association';
export const SETTINGS_CAPTURE_POSITION_SEARCH_ROW_ID = 'capture-confirmation-position';
export const SETTINGS_BACKUP_SEARCH_ROW_ID = 'backups-search-content';
export const SETTINGS_LIBRARY_MERGE_SEARCH_ROW_ID = 'backups-merge-library';
export const SETTINGS_WEB_PAGE_RULES_SEARCH_ROW_ID = 'import-web-page-rules';
export const SETTINGS_LOCAL_ATTACHMENTS_SEARCH_ROW_ID = 'library-local-attachments';

export const SETTINGS_CUSTOM_CSS_ROW_ID = 'appearance-css-snippets';

const SETTINGS_SEARCH_ROW_DEFINITIONS: SearchRowDefinition[] = [
  row('about', 'about-foliole-desktop', 'settings.search.aboutVersion.title', 'settings.search.aboutVersion.description', 'settings.search.aboutVersion.terms'),
  row('about', 'about-feedback', 'settings.search.aboutFeedback.title', 'settings.search.aboutFeedback.description', 'settings.search.aboutFeedback.terms'),
  row('about', 'about-logs', 'supportLog.title', 'supportLog.desktopDescription'),
  row('about', 'about-community', 'settings.search.aboutCommunity.title', 'settings.search.aboutCommunity.description', 'settings.search.aboutCommunity.terms'),
  row('general', 'general-search-enhancement', 'settings.search.generalSearchEnhancement.title', 'settings.search.generalSearchEnhancement.description', 'settings.search.generalSearchEnhancement.terms'),
  row('general', 'general-search-aliases', 'settings.general.searchAliases.title', 'settings.general.searchAliases.description'),
  row('general', 'general-language', 'settings.search.language.title', 'settings.search.language.description', 'settings.search.language.terms'),
  row('general', 'general-open-at-login', 'settings.search.generalOpenAtLogin.title', 'settings.search.generalOpenAtLogin.description', 'settings.search.generalOpenAtLogin.terms'),
  row('general', SETTINGS_CAPTURE_SEARCH_ROW_ID, 'settings.capture.sectionTitle', 'settings.capture.searchDescription', 'settings.capture.searchTerms'),
  row('general', SETTINGS_MARKDOWN_ASSOCIATION_SEARCH_ROW_ID, 'settings.markdownAssociation.title', 'settings.markdownAssociation.description', 'settings.markdownAssociation.searchTerms'),
  row('general', QUIT_ON_CLOSE_SEARCH_ROW_ID, 'settings.general.quitOnClose.title', 'settings.general.quitOnClose.description'),
  row('general', 'general-custom-copy', 'settings.customCopy.row', 'settings.customCopy.description', 'settings.customCopy.searchTerms'),
  row('general', 'general-action-help', 'settings.appearance.actionHelp.row', 'settings.appearance.actionHelp.description'),
  row('general', SETTINGS_BROWSER_EXTENSION_SEARCH_ROW_ID, 'settings.general.browserExtension.title', 'settings.general.browserExtension.description', 'settings.general.browserExtension.searchTerms'),
  row('general', SETTINGS_CLI_SEARCH_ROW_ID, 'settings.search.aboutCli.title', 'settings.search.aboutCli.description', 'settings.search.aboutCli.terms', 'settings.general.externalAccess.section'),
  row('general', SETTINGS_LEARNING_IMPORT_SEARCH_ROW_ID, 'settings.general.agentControl.learningImport', 'settings.general.agentControl.learningImportDescription', 'settings.general.agentControl.searchTerms'),
  row('general', SETTINGS_SUPER_MEMO_SEARCH_ROW_ID, 'settings.general.dataMigration.superMemo', 'desktop.superMemoDrafts.description', 'desktop.superMemoDrafts.title', 'desktop.superMemoDrafts.searchTerms', 'settings.general.dataMigration.section'),
  row('general', SETTINGS_MODELS_SEARCH_ROW_ID, 'settings.general.aide.settingsRow', 'settings.general.aide.settingsDescription', 'settings.models.searchTerms'),
  row('typography', 'typography-text-font', 'settings.appearance.textFont.title', 'settings.appearance.textFont.description'),
  row('typography', 'typography-monospace-font', 'settings.appearance.monospaceFont.title', 'settings.appearance.monospaceFont.description'),
  row('typography', 'typography-reading-font-size', 'settings.appearance.fontSize.title', 'settings.appearance.fontSize.description'),
  row('typography', 'typography-reading-font-weight', 'settings.appearance.fontWeight.title', 'settings.appearance.fontWeight.description'),
  row('typography', 'typography-reading-line-height', 'settings.appearance.lineHeight.title', 'settings.appearance.lineHeight.description'),
  row('typography', 'typography-paragraph-spacing', 'settings.appearance.paragraphSpacing.title', 'settings.appearance.paragraphSpacing.description'),
  row('typography', 'typography-reading-width', 'settings.appearance.readingWidth.title', 'settings.appearance.readingWidth.description'),
  row('typography', 'typography-topic-list-font-size', 'settings.appearance.topicList.fontSize.title', 'settings.appearance.topicList.fontSize.description'),
  row('typography', 'typography-navigation-row-spacing', 'settings.appearance.topicList.rowSpacing.title', 'settings.appearance.topicList.rowSpacing.description'),
  row('typography', 'typography-topic-list-title-lines', 'settings.appearance.topicList.titleLines.title', 'settings.appearance.topicList.titleLines.description'),
  row('appearance', SETTINGS_CUSTOM_CSS_ROW_ID, 'companion.settings.appearance.css.title', 'companion.settings.appearance.css.globalDescription'),
  row('appearance', 'appearance-folder-section-gap', 'settings.appearance.folderSections.gap', 'settings.appearance.folderSections.gapDescription'),
  row('editor', 'editor-immersive-double-click-edit', 'settings.search.editorImmersiveDoubleClick.title', 'settings.search.editorImmersiveDoubleClick.description'),
  row('editor', 'editor-save-remote-images-locally', 'settings.search.editorRemoteImages.title', 'settings.search.editorRemoteImages.description', 'settings.search.editorRemoteImages.terms'),
  row('editor', 'editor-highlight-annotation-prefix', 'settings.search.editorHighlightPrefix.title', 'settings.search.editorHighlightPrefix.description'),
  row('editor', 'editor-frontmatter-meta', 'settings.search.editorFrontmatter.title', 'settings.search.editorFrontmatter.description'),
  row('editor', 'editor-feed-frontmatter-meta', 'settings.search.editorFeedFrontmatter.title', 'settings.search.editorFeedFrontmatter.description'),
  row('editor', 'editor-long-cloze-mistake-guard', 'settings.search.editorLongCloze.title', 'settings.search.editorLongCloze.description'),
  row('review', 'review-desired-retention', 'settings.search.reviewRetention.title', 'settings.scheduling.retention'),
  row('review', 'review-maximum-interval', 'settings.scheduling.intervalTitle', 'settings.scheduling.interval'),
  row('review', 'review-new-day-starts-at', 'settings.search.reviewDayStart.title', 'settings.search.reviewDayStart.description'),
  row('review', 'review-default-topic-priority', 'settings.search.reviewDefaultPriority.title', 'settings.search.reviewDefaultPriority.description'),
  row('review', 'review-reading-vs-review-mix', 'settings.search.reviewMix.title', 'settings.scheduling.mix'),
  row('review', 'review-priority-weight', 'settings.scheduling.priorityTitle', 'settings.scheduling.prioritySearch', 'settings.review.priorityWeight.aria'),
  row('review', 'review-reading-initial-interval', 'settings.scheduling.readingInitialTitle', 'settings.search.reviewInitialInterval.description'),
  row('review', 'review-reading-interval-growth', 'settings.scheduling.readingGrowthTitle', 'settings.scheduling.readingGrowth'),
  row('review', 'review-reading-later', 'settings.scheduling.laterTitle', 'settings.review.later.description'),
  row('review', 'review-new-item-load-balancing', 'settings.scheduling.firstReviewTitle', 'settings.scheduling.firstReview', 'settings.review.newItemLoadBalancing.title'),
  row('mouse-gestures', 'mouse-gestures-appearance', 'settings.mouseGestures.display.title', 'settings.category.mouseGestures.description',
    'settings.search.gestureLineColor.title', 'settings.search.gestureLineWidth.title',
    'settings.search.gestureThreshold.title', 'settings.mouseGestures.trail.opacity.title',
    'settings.mouseGestures.thresholds.pointSpacing.title'),
  row('mouse-gestures', 'mouse-gestures-bindings', 'settings.mouseGestures.bindings.title', 'settings.mouseGestures.enabled.description'),
  row('general', SETTINGS_CAPTURE_POSITION_SEARCH_ROW_ID, 'settings.capture.position.title', 'settings.capture.position.description'),
  row('backups', SETTINGS_BACKUP_SEARCH_ROW_ID, 'settings.backups.search.sectionTitle', 'settings.backups.search.description', 'settings.backups.search.terms'),
  row('backups', SETTINGS_LIBRARY_MERGE_SEARCH_ROW_ID, 'settings.backups.merge.title', 'settings.backups.merge.description', 'settings.backups.merge.searchTerms'),
  row('import', SETTINGS_WEB_PAGE_RULES_SEARCH_ROW_ID, 'settings.import.webRules.title', 'settings.import.webRules.description', 'settings.import.webRules.searchTerms'),
  row('library', SETTINGS_LOCAL_ATTACHMENTS_SEARCH_ROW_ID, 'settings.attachments.title', 'settings.attachments.automaticHint', 'settings.attachments.searchTerms'),
  row('library', 'library-home', 'settings.search.libraryHome.title', 'settings.search.libraryHome.description'),
  row('library', 'library-assets', 'settings.search.libraryAssets.title', 'settings.search.libraryAssets.description'),
  row('library', 'library-inbox', 'settings.search.libraryInbox.title', 'settings.search.libraryInbox.description'),
  row('library', 'library-import-root', 'settings.search.libraryImportRoot.title', 'settings.search.libraryImportRoot.description'),
  row('library', 'library-mirror', 'settings.search.libraryMirror.title', 'settings.search.libraryMirror.description'),
  row('library', 'library-mirror-output', 'settings.search.libraryMirrorOutput.title', 'settings.search.libraryMirrorOutput.description'),
  row('library', 'library-mirror-links', 'settings.search.libraryMirrorLinks.title', 'settings.search.libraryMirrorLinks.description')
];

function row(
  categoryId: SettingsCategoryId,
  id: string,
  titleKey: TranslationKey,
  descriptionKey: TranslationKey,
  ...searchTermsKeys: TranslationKey[]
): SearchRowDefinition {
  return {
    categoryId,
    descriptionKey,
    id,
    titleKey,
    ...(searchTermsKeys.length ? { searchTermsKeys } : {})
  };
}

function splitSearchTerms(value: string) {
  return value.split('|').map((term) => term.trim()).filter(Boolean);
}

export function createSettingsSearchRows(t: Translate): SettingsSearchRowMeta[] {
  return SETTINGS_SEARCH_ROW_DEFINITIONS.map((definition) => {
    const searchTerms = definition.searchTermsKeys?.flatMap((key) => splitSearchTerms(t(key))) ?? [];
    return {
      categoryId: definition.categoryId,
      description: t(definition.descriptionKey),
      id: definition.id,
      title: t(definition.titleKey),
      ...(searchTerms.length ? { searchTerms } : {})
    };
  });
}

export const SETTINGS_SEARCH_ROWS = createSettingsSearchRows((key) => key);
