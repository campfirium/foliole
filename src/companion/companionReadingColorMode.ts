import { getBaseColorMode, setBaseColorMode } from '../features/settings/model/appearanceReadingModeSettings';
import { isBaseColorMode, type BaseColorMode } from '../features/settings/model/baseColorMode';

import { companionReadingScope } from './companionReadingScope';

const FEED_KEY = 'foliole-companion-base-color-feed';

/** The library's choice is the app setting; Feed keeps its own once chosen. */
export function readCompanionColorMode(): BaseColorMode {
  try {
    if (companionReadingScope() === 'feed') {
      const own = window.localStorage.getItem(FEED_KEY);
      if (own && isBaseColorMode(own)) return own;
    }
    return getBaseColorMode();
  } catch { return 'system'; }
}

export function saveCompanionColorMode(mode: BaseColorMode) {
  if (companionReadingScope() === 'feed') window.localStorage.setItem(FEED_KEY, mode);
  else setBaseColorMode(mode);
}
