import { useEffect, useState } from 'react';

import type { NativeCompanionBootstrapState } from '../../lib/platform/nativeCompanionContract';
import { CompanionLibraryOpenError, loadCompanionBootstrapState } from '../shared/platform/companionBootstrap';

/** The library that could not be opened: the phone it belongs to, and whether only an app update can open it. */
export interface CompanionUnopenedLibrary {
  hostName: string;
  newerVersion: boolean;
}

export type CompanionBootstrapStatus =
  | { status: 'booting' }
  | { status: 'failed'; message: string; library?: CompanionUnopenedLibrary }
  | { status: 'ready'; state: NativeCompanionBootstrapState };

const INITIAL_STATUS: CompanionBootstrapStatus = { status: 'booting' };

export function useCompanionBootstrap() {
  const [bootstrap, setBootstrap] = useState<CompanionBootstrapStatus>(INITIAL_STATUS);

  useEffect(() => {
    let disposed = false;

    void loadCompanionBootstrapState()
      .then((state) => {
        if (disposed) {
          return;
        }
        setBootstrap({ status: 'ready', state });
      })
      .catch((error) => {
        if (disposed) {
          return;
        }
        const message = error instanceof Error && error.message.trim() ? error.message : 'Companion runtime bootstrap failed.';
        setBootstrap({ status: 'failed', message,
          ...(error instanceof CompanionLibraryOpenError
            ? { library: { hostName: error.hostName, newerVersion: error.newerVersion } } : {}) });
      });

    return () => {
      disposed = true;
    };
  }, []);

  return bootstrap;
}
