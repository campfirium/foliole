import { RotateCcw } from 'lucide-react';

import { useTranslation } from '../../../../shared/localization/LocalizationProvider';
import { SETTINGS_AUTO_CONTROL_WIDTH_CLASS_NAME, SETTINGS_INPUT_VALUE_WIDTH_CLASS_NAME, SettingsControlSlot, SettingsRow, SettingsSection, settingsFieldClassName, settingsResetButtonClassName } from '../../../../shared/ui';
import { DEFAULT_NAVIGATION_TITLE_FONT_SIZE, MAX_NAVIGATION_TITLE_FONT_SIZE, MIN_NAVIGATION_TITLE_FONT_SIZE } from '../../../nodes/components/navigationTypographySettings';
import { DEFAULT_NODE_LIST_ROW_SPACING } from '../../../nodes/components/nodeListRowSpacingSettings';
import { TOPIC_LIST_TITLE_LINES, type TopicListTitleLines } from '../../../nodes/components/topicListTitleLinesSettings';
import { useAppearanceSettings } from '../../context/AppearanceSettingsProvider';

const FONT_SIZE_CHOICES = Array.from({ length: MAX_NAVIGATION_TITLE_FONT_SIZE - MIN_NAVIGATION_TITLE_FONT_SIZE + 1 }, (_, index) => MIN_NAVIGATION_TITLE_FONT_SIZE + index);

export function NodeListRowSpacingSection() {
  const t = useTranslation();
  const appearance = useAppearanceSettings();
  return (
    <SettingsSection ariaLabel={t('settings.appearance.topicList.sectionAria')} title={t('settings.appearance.topicList.section')}>
      <SettingsRow data-settings-search-row-id="typography-topic-list-font-size" description={t('settings.appearance.topicList.fontSize.description', { defaultValue: DEFAULT_NAVIGATION_TITLE_FONT_SIZE })} title={t('settings.appearance.topicList.fontSize.title')}>
        <SettingsControlSlot className={SETTINGS_AUTO_CONTROL_WIDTH_CLASS_NAME}>
          <button aria-label={t('settings.appearance.topicList.fontSize.reset')} className={settingsResetButtonClassName()} disabled={appearance.topicListFontSize === DEFAULT_NAVIGATION_TITLE_FONT_SIZE} onClick={appearance.resetTopicListFontSize} type="button"><RotateCcw aria-hidden="true" size={18} /></button>
          <label className="inline-flex items-center gap-2">
            <select aria-label={t('settings.appearance.topicList.fontSize.title')} className={settingsFieldClassName(SETTINGS_INPUT_VALUE_WIDTH_CLASS_NAME)} onChange={(event) => appearance.setTopicListFontSize(Number(event.target.value))} value={appearance.topicListFontSize}>
              {FONT_SIZE_CHOICES.map((size) => <option key={size} value={size}>{size}</option>)}
            </select>
            <span className="text-sm text-foreground/65">px</span>
          </label>
        </SettingsControlSlot>
      </SettingsRow>
      <SettingsRow data-settings-search-row-id="typography-navigation-row-spacing" description={t('settings.appearance.topicList.rowSpacing.description', { defaultValue: DEFAULT_NODE_LIST_ROW_SPACING })} title={t('settings.appearance.topicList.rowSpacing.title')}>
        <SettingsControlSlot className={SETTINGS_AUTO_CONTROL_WIDTH_CLASS_NAME}>
          <button aria-label={t('settings.appearance.topicList.rowSpacing.reset')} className={settingsResetButtonClassName()} disabled={appearance.nodeListRowSpacing === DEFAULT_NODE_LIST_ROW_SPACING} onClick={appearance.resetNodeListRowSpacing} type="button"><RotateCcw aria-hidden="true" size={18} /></button>
          <label className="inline-flex items-center gap-2">
            <input aria-label={t('settings.appearance.topicList.rowSpacing.aria')} className={settingsFieldClassName(SETTINGS_INPUT_VALUE_WIDTH_CLASS_NAME)} max={24} min={0} onChange={(event) => appearance.setNodeListRowSpacing(Number(event.target.value))} step={1} type="number" value={appearance.nodeListRowSpacing} />
            <span className="text-sm text-foreground/65">px</span>
          </label>
        </SettingsControlSlot>
      </SettingsRow>
      <SettingsRow data-settings-search-row-id="typography-topic-list-title-lines" description={t('settings.appearance.topicList.titleLines.description')} title={t('settings.appearance.topicList.titleLines.title')}>
        <SettingsControlSlot className={SETTINGS_AUTO_CONTROL_WIDTH_CLASS_NAME}>
          <select aria-label={t('settings.appearance.topicList.titleLines.title')} className={settingsFieldClassName()} onChange={(event) => appearance.setTopicListTitleLines(event.target.value as TopicListTitleLines)} value={appearance.topicListTitleLines}>
            {TOPIC_LIST_TITLE_LINES.map((lines) => <option key={lines} value={lines}>{t(`settings.appearance.topicList.titleLines.${lines}`)}</option>)}
          </select>
        </SettingsControlSlot>
      </SettingsRow>
    </SettingsSection>
  );
}
