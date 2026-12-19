import { loadCompanionDiscoveryCandidates, type CompanionDiscoveryResult } from '../companionWorkspaceDiscovery';
import type { CompanionNativeDiscoveryEvent } from '../companionWorkspaceSyncPluginTypes';

/** The first requests after a fresh network permission can fail although the peer stays advertised. */
const RETRY_DELAYS_MS = [1_000, 3_000, 8_000];

type Advertisement = CompanionNativeDiscoveryEvent['candidates'][number];
export type DiscoveryAnswers = {
  answered: CompanionDiscoveryResult[];
  event: CompanionNativeDiscoveryEvent;
  settled: boolean;
};

function advertisementKey(candidate: Advertisement) {
  return `${candidate.endpoint_url} ${JSON.stringify(candidate.protocol_txt ?? null)}`;
}

/**
 * Keeps one answer per advertised endpoint for the latest native list. An endpoint has one request in flight
 * at a time, so an older answer can neither replace a newer one nor empty the list.
 */
export function createDiscoveryQueries(onAnswers: (answers: DiscoveryAnswers) => void) {
  const answers = new Map<string, CompanionDiscoveryResult[]>();
  const pending = new Set<string>();
  const retries = new Map<string, ReturnType<typeof setTimeout>>();
  let latest: CompanionNativeDiscoveryEvent | null = null;

  const publish = () => {
    if (!latest) return;
    const keys = latest.candidates.map(advertisementKey);
    onAnswers({
      answered: keys.flatMap((key) => answers.get(key) ?? []),
      event: latest,
      settled: keys.every((key) => answers.has(key))
    });
  };
  const cancelRetry = (key: string) => {
    clearTimeout(retries.get(key));
    retries.delete(key);
  };
  const advertised = (key: string) => latest?.candidates.some((candidate) => advertisementKey(candidate) === key);

  const query = async (candidate: Advertisement, attempt: number) => {
    const key = advertisementKey(candidate);
    if (pending.has(key)) return;
    cancelRetry(key);
    pending.add(key);
    const result = await loadCompanionDiscoveryCandidates([{
      endpointUrl: candidate.endpoint_url,
      protocolTxt: candidate.protocol_txt ?? null,
      source: candidate.source
    }]).catch(() => []);
    pending.delete(key);
    if (!advertised(key)) return;
    answers.set(key, result);
    const delay = result.length === 0 ? RETRY_DELAYS_MS[attempt] : undefined;
    if (delay !== undefined) retries.set(key, setTimeout(() => void query(candidate, attempt + 1), delay));
    publish();
  };

  const clear = () => {
    latest = null;
    answers.clear();
    for (const key of [...retries.keys()]) cancelRetry(key);
  };

  return {
    clear,
    update(event: CompanionNativeDiscoveryEvent) {
      latest = event;
      for (const key of [...answers.keys()]) if (!advertised(key)) answers.delete(key);
      for (const key of [...retries.keys()]) if (!advertised(key)) cancelRetry(key);
      // Answers already held stand until this round replaces them.
      if (answers.size > 0) publish();
      for (const candidate of event.candidates) void query(candidate, 0);
    }
  };
}
