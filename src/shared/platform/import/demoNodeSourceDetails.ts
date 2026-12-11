import type { RuntimeNodeSourceDetails } from '../nodeSourceRuntimePayloads';

const registry = new Map<string, () => RuntimeNodeSourceDetails>();

/** The Demo has no native runtime, so nodes backed by a PDF register their source details here. */
export function registerDemoNodeSourceDetails(nodeId: string, createDetails: () => RuntimeNodeSourceDetails) {
  registry.set(nodeId, createDetails);
}

export function lookupDemoNodeSourceDetails(nodeId: string): RuntimeNodeSourceDetails | null {
  return registry.get(nodeId)?.() ?? null;
}

export function clearDemoNodeSourceDetailsForTests() {
  registry.clear();
}

export function toDemoStaticAssetAbsoluteUrl(storageKey: string) {
  const baseUrl = import.meta.env.BASE_URL || './';
  const base = `${baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`}demo-assets/${storageKey}`;
  return new URL(base, window.location.href).href;
}
