import {
  APP_SETTINGS_STORAGE_KEYS,
  DEFAULT_PERSISTED_APP_SETTINGS
} from '../../../shared/config/appSettings';
import { getWhitelistedLocalStorageItem, setWhitelistedLocalStorageItem } from '../../../shared/platform/storage';

const FRONTMATTER_META_FIELDS_KEY = APP_SETTINGS_STORAGE_KEYS.frontmatterMetaFields;
export const FRONTMATTER_META_FIELDS_DEFAULT = DEFAULT_PERSISTED_APP_SETTINGS.frontmatterMetaFields;

export function parseFrontmatterMetaFieldGroups(value: string): string[][] {
  return value
    .split(',')
    .map((group) => group
      .split('|')
      .map((field) => field.trim())
      .filter(Boolean))
    .filter((group) => group.length > 0);
}

export function getFrontmatterMetaFields(): string {
  return getWhitelistedLocalStorageItem(FRONTMATTER_META_FIELDS_KEY) ?? FRONTMATTER_META_FIELDS_DEFAULT;
}

export function setFrontmatterMetaFields(value: string) {
  setWhitelistedLocalStorageItem(FRONTMATTER_META_FIELDS_KEY, value);
  return value;
}

export function resetFrontmatterMetaFields() {
  return setFrontmatterMetaFields(FRONTMATTER_META_FIELDS_DEFAULT);
}

/** The Feed reader keeps its own list: publish time matters there and not in library documents. */
const FEED_FRONTMATTER_META_FIELDS_KEY = APP_SETTINGS_STORAGE_KEYS.feedFrontmatterMetaFields;
export const FEED_FRONTMATTER_META_FIELDS_DEFAULT = DEFAULT_PERSISTED_APP_SETTINGS.feedFrontmatterMetaFields;

export function getFeedFrontmatterMetaFields(): string {
  return getWhitelistedLocalStorageItem(FEED_FRONTMATTER_META_FIELDS_KEY) ?? FEED_FRONTMATTER_META_FIELDS_DEFAULT;
}

export function setFeedFrontmatterMetaFields(value: string) {
  setWhitelistedLocalStorageItem(FEED_FRONTMATTER_META_FIELDS_KEY, value);
  return value;
}

export function resetFeedFrontmatterMetaFields() {
  return setFeedFrontmatterMetaFields(FEED_FRONTMATTER_META_FIELDS_DEFAULT);
}
