import type { RuntimeStateTopic } from '../../../../lib/platform/runtimeStateContract';
import { getElectronAPI } from '../electronApi';

/** Subscribe first, then read the current value, so a change in between is not missed. */
export function subscribeRuntimeStateChanged(topic: RuntimeStateTopic, listener: () => void): () => void {
  return getElectronAPI()?.onRuntimeStateChanged?.((change) => {
    if (change.topic === topic) listener();
  }) ?? (() => undefined);
}
