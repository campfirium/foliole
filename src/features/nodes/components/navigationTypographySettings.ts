import { APP_SETTINGS_STORAGE_KEYS } from '../../../shared/config/appSettings';
import {
  getWhitelistedLocalStorageItem,
  removeWhitelistedLocalStorageItem,
  setWhitelistedLocalStorageItem
} from '../../../shared/platform/storage';

export const DEFAULT_NAVIGATION_TITLE_FONT_SIZE = 14;
export const DEFAULT_NAVIGATION_META_FONT_SIZE = 12;

export const MIN_NAVIGATION_TITLE_FONT_SIZE = 12;
export const MAX_NAVIGATION_TITLE_FONT_SIZE = 18;

function normalizeTitleFontSize(value: number) {
  if (!Number.isFinite(value) || value === 0) return DEFAULT_NAVIGATION_TITLE_FONT_SIZE;
  return Math.max(MIN_NAVIGATION_TITLE_FONT_SIZE, Math.min(MAX_NAVIGATION_TITLE_FONT_SIZE, Math.round(value)));
}

/** Topic list text size chosen on this computer. */
export function getNavigationTitleFontSize() {
  return normalizeTitleFontSize(Number(getWhitelistedLocalStorageItem(APP_SETTINGS_STORAGE_KEYS.topicListFontSize)));
}

/** Counts and secondary lines stay two pixels under the titles. */
export function getNavigationMetaFontSize() {
  return getNavigationTitleFontSize() - (DEFAULT_NAVIGATION_TITLE_FONT_SIZE - DEFAULT_NAVIGATION_META_FONT_SIZE);
}

export function applyNavigationFontSize() {
  const style = document.documentElement.style;
  const title = getNavigationTitleFontSize();
  const meta = getNavigationMetaFontSize();
  style.setProperty('--navigation-title-font-size', `${title}px`);
  style.setProperty('--navigation-title-line-height', `${resolveNavigationTitleLineHeight(title)}px`);
  style.setProperty('--navigation-meta-font-size', `${meta}px`);
  style.setProperty('--navigation-meta-line-height', `${resolveNavigationMetaLineHeight(meta)}px`);
}

export function setNavigationTitleFontSize(value: number) {
  const size = normalizeTitleFontSize(value);
  if (size === DEFAULT_NAVIGATION_TITLE_FONT_SIZE) removeWhitelistedLocalStorageItem(APP_SETTINGS_STORAGE_KEYS.topicListFontSize);
  else setWhitelistedLocalStorageItem(APP_SETTINGS_STORAGE_KEYS.topicListFontSize, String(size));
  applyNavigationFontSize();
}

export function resolveNavigationTitleLineHeight(fontSize: number) {
  return Math.max(20, Math.ceil(fontSize * 1.4));
}

export function resolveNavigationMetaLineHeight(fontSize: number) {
  return Math.max(18, Math.ceil(fontSize * 1.4));
}
