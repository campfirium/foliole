import type { SettingsDesktopAdapters } from '../../features/settings/model/settingsDesktopAdapters';
import { getActiveWorkspaceSurfaceTarget } from '../../features/settings/model/workspaceSurfaceScope';
import { APP_PALETTE_COMMANDS } from '../hooks/appPaletteCommandList';
import { localizePaletteCommandTitle } from '../hooks/appPaletteCommandLocalization';

import { FeedSettingsSection } from './feed/FeedSettingsSection';
import { closeFeedView, openFeedView } from './feed/feedViewStore';
import { RailItemIcon } from './WorkspaceRailActions';

export const settingsDesktopAdapters: SettingsDesktopAdapters = {
  previewWorkspaceSurfaceTarget(target) {
    const previousTarget = getActiveWorkspaceSurfaceTarget();
    if (previousTarget === target) {
      return undefined;
    }
    if (target === 'feed') openFeedView(); else closeFeedView();
    return () => {
      if (previousTarget === 'feed') openFeedView(); else closeFeedView();
    };
  },
  renderFeedSettings(options) {
    return <FeedSettingsSection {...(options?.onOpenAppearance ? { onOpenAppearance: options.onOpenAppearance } : {})} {...(options?.onCloseSettings ? { onCloseSettings: options.onCloseSettings } : {})} />;
  },
  renderRailItemIcon(commandId, iconId) {
    return <RailItemIcon commandId={commandId} {...(iconId ? { iconId } : {})} />;
  },
  resolveDocumentMenuLabel(item, t) {
    const command = APP_PALETTE_COMMANDS.find((candidate) => candidate.id === item.commandId);
    return item.labelOverride ?? localizePaletteCommandTitle(item.commandId, command?.title ?? item.commandId, t);
  }
};
