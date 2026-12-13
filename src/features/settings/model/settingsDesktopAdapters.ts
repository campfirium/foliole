import type { ReactNode } from 'react';

import type { Translate } from '../../../shared/localization/LocalizationProvider';

import type { DocumentHeaderMenuItemConfig } from './documentHeaderMenuSettings';
import type { WorkspaceSurfaceTarget } from './workspaceSurfaceScope';

export interface SettingsDesktopAdapters {
  /** Temporarily switches the underlying desktop workspace for live surface preview and returns a restore callback. */
  previewWorkspaceSurfaceTarget?(target: WorkspaceSurfaceTarget): (() => void) | void;
  /** Settings → Feed: the master switch in the page's title row. */
  renderFeedHeaderControl?(): ReactNode;
  /** Settings → Feed: the shortcuts under the page description. */
  renderFeedQuickLinks?(options?: { onCloseSettings?: () => void; onOpenAppearance?: () => void }): ReactNode;
  /** Settings → Feed: the desktop fetcher's settings. */
  renderFeedSettings?(): ReactNode;
  renderRailItemIcon(commandId: string, iconId?: string): ReactNode;
  resolveDocumentMenuLabel(item: DocumentHeaderMenuItemConfig, t: Translate): string;
}
