import { createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';

import type { NativeDatabaseUpgradeStatus } from '../../../lib/platform/nativeDatabaseUpgradeContract';
import { createCoalescedRefresh } from '../lib/coalescedRefresh';
import { getStoredAppLocale } from '../localization/appLanguage';
import { translate, type TranslationKey } from '../localization/translations';

import { StartupLoadingSurface } from './StartupLoadingSurface';

function t(key: TranslationKey) {
  return translate(getStoredAppLocale(), key);
}

/** Shares quiet, spinner and detailed waiting phases with companion startup. */
export function watchStartupDatabaseUpgrade(
  loadStatus: () => Promise<NativeDatabaseUpgradeStatus>,
  subscribeChanges: (listener: () => void) => () => void
) {
  const startedAt = Date.now();
  let overlay: HTMLElement | null = null;
  let root: Root | null = null;
  let unsubscribe: (() => void) | undefined;
  let disposed = false;
  const dispose = () => {
    disposed = true;
    unsubscribe?.();
    root?.unmount();
    overlay?.remove();
  };
  const show = (status: Exclude<NativeDatabaseUpgradeStatus, { state: 'ready' }>) => {
    if (!overlay) {
      overlay = document.createElement('div');
      // A later sibling at the skeleton's stacking level paints above it.
      overlay.className = 'fixed inset-0 z-[2147483647]';
      overlay.dataset.startupUpgrade = 'true';
      document.body.append(overlay);
      root = createRoot(overlay);
    }
    const upgrading = status.state === 'upgrading';
    root?.render(createElement(StartupLoadingSurface, {
      startedAt,
      title: t(upgrading ? 'shared.startup.upgradeTitle' : 'shared.startup.bootTitle'),
      ...(upgrading ? {
        description: t('shared.startup.upgradeHelp'),
        progress: status,
        progressLabel: t('shared.startup.upgradeProgress')
      } : {})
    }));
  };
  const check = createCoalescedRefresh(async () => {
    if (disposed) return;
    const status = await loadStatus().catch(() => ({ state: 'ready' as const }));
    if (disposed) return;
    if (status.state === 'ready') {
      dispose();
      return;
    }
    show(status);
  });
  // Subscribe first, so a change between the first answer and the subscription cannot be missed.
  unsubscribe = subscribeChanges(check);
  check();
  return dispose;
}
