import type { NativeReadwiseImportRunProgressEvent } from '../../lib/platform/nativeImportContract.js';

export type ReadwiseImportProgressWindow = {
  isDestroyed: () => boolean;
  webContents: {
    send: (channel: string, payload: NativeReadwiseImportRunProgressEvent) => void;
  };
};
