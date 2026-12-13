import type { SettingsDesktopAdapters } from '../model/settingsDesktopAdapters';
import type { SettingsCategoryId } from '../model/settingsPanelOptions';

import { SettingsMouseGesturesHeaderControl } from './sections/SettingsMouseGesturesSection';

import { definedProps } from '@/shared/lib/definedProps';

/** The controls a category adds to its page header: beside the title and under the description. */
export function resolveSettingsPageHeader(
  props: { activeCategory: SettingsCategoryId; desktopAdapters?: SettingsDesktopAdapters; onClose: () => void },
  onOpenFeedAppearance: () => void
) {
  if (props.activeCategory === 'mouse-gestures') {
    return { headerActions: <SettingsMouseGesturesHeaderControl /> };
  }
  if (props.activeCategory !== 'feed') return {};
  return definedProps({
    headerActions: props.desktopAdapters?.renderFeedHeaderControl?.(),
    headerFooter: props.desktopAdapters?.renderFeedQuickLinks?.({
      onCloseSettings: props.onClose,
      onOpenAppearance: onOpenFeedAppearance
    })
  });
}
