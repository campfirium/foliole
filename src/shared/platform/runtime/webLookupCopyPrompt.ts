import { APP_SETTINGS_STORAGE_KEYS } from '../../config/appSettings';

import { getWhitelistedLocalStorageItem, setWhitelistedLocalStorageItem } from '../storage';

/** Whether the user no longer wants to be told to paste text that is too long to send in a link. */
export function isWebLookupCopyPromptDismissed() {
  return getWhitelistedLocalStorageItem(APP_SETTINGS_STORAGE_KEYS.webLookupCopyPromptDismissed) === 'true';
}

export function dismissWebLookupCopyPrompt() {
  setWhitelistedLocalStorageItem(APP_SETTINGS_STORAGE_KEYS.webLookupCopyPromptDismissed, 'true');
}
