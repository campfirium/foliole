import { APP_SETTINGS_STORAGE_KEYS } from '../../../shared/config/appSettings';
import {
  getWhitelistedLocalStorageItem,
  removeWhitelistedLocalStorageItem,
  setWhitelistedLocalStorageItem
} from '../../../shared/platform/storage';

/** one: a single line; upToTwo: long titles wrap once; two: every row is two lines tall. */
export const TOPIC_LIST_TITLE_LINES = ['one', 'upToTwo', 'two'] as const;
export type TopicListTitleLines = (typeof TOPIC_LIST_TITLE_LINES)[number];
export const DEFAULT_TOPIC_LIST_TITLE_LINES: TopicListTitleLines = 'one';

export function getTopicListTitleLines(): TopicListTitleLines {
  const stored = getWhitelistedLocalStorageItem(APP_SETTINGS_STORAGE_KEYS.topicListTitleLines);
  return TOPIC_LIST_TITLE_LINES.find((value) => value === stored) ?? DEFAULT_TOPIC_LIST_TITLE_LINES;
}

export function setTopicListTitleLines(value: TopicListTitleLines) {
  if (value === DEFAULT_TOPIC_LIST_TITLE_LINES) removeWhitelistedLocalStorageItem(APP_SETTINGS_STORAGE_KEYS.topicListTitleLines);
  else setWhitelistedLocalStorageItem(APP_SETTINGS_STORAGE_KEYS.topicListTitleLines, value);
}
