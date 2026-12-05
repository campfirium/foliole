import { subscribeCompanionForegroundTimeChanged } from '../companion/runtime/companionForegroundTimeChanges';
import { subscribeRuntimeStateChanged } from '../runtime/runtimeStateEvents';
import { onWorkspaceSyncApplied } from '../runtimeShellEvents';

/** Every way recorded foreground time can change under an open view: local saves and received sync data. */
export function subscribeForegroundTimeChanges(listener: () => void) {
  let disposed = false;
  let releaseSync: (() => void) | null = null;
  const releases = [subscribeRuntimeStateChanged('foreground-time', listener),
    subscribeCompanionForegroundTimeChanged(listener)];
  void onWorkspaceSyncApplied((payload) => {
    // Received time changes no topic, so batches that only carry topics are left alone.
    if (!disposed && payload.appliedNodeIds.length === 0) listener();
  }).then((release) => {
    if (disposed) release?.();
    else releaseSync = release;
  }).catch(() => undefined);
  return () => {
    disposed = true;
    releaseSync?.();
    releases.forEach((release) => release());
  };
}
