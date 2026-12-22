import type { KeepImportRuleConfig } from './keepImportService.js';

const runsByRuleId = new Map<string, Promise<unknown>>();

export function requestKeepImportRun<T>(
  config: KeepImportRuleConfig,
  run: () => Promise<T>
): Promise<T> {
  const existing = runsByRuleId.get(config.ruleId) as Promise<T> | undefined;
  if (existing) {
    return existing;
  }
  const active = run().finally(() => {
    if (runsByRuleId.get(config.ruleId) === active) {
      runsByRuleId.delete(config.ruleId);
    }
  });
  runsByRuleId.set(config.ruleId, active);
  return active;
}
