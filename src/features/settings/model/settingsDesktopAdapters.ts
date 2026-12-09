import type { ReactNode } from 'react';

import type { Translate } from '../../../shared/localization/LocalizationProvider';

import type { DocumentHeaderMenuItemConfig } from './documentHeaderMenuSettings';
import type { WorkspaceSurfaceTarget } from './workspaceSurfaceScope';

export interface SettingsDesktopAdapters {
  /** Temporarily switches the underlying desktop workspace for live surface preview and returns a restore callback. */
  previewWorkspaceSurfaceTarget?(target: WorkspaceSurfaceTarget): (() => void) | void;
  /** Settings → Feed: the desktop fetcher's settings and subscriptions. */
  renderFeedSettings?(options?: { onCloseSettings?: () => void; onOpenAppearance?: () => void }): ReactNode;
  renderRailItemIcon(commandId: string, iconId?: string): ReactNode;
  resolveDocumentMenuLabel(item: DocumentHeaderMenuItemConfig, t: Translate): string;
}
