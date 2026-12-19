import { NATIVE_COMMANDS } from '../../../../lib/platform/nativeCommands';
import type { WebPageRuleSaveArgs } from '../../../../lib/platform/nativeWebPageRuleContract';
import { getRuntimeInvoke } from '../runtimeInvoke';

/** Web page rules are edited on the desktop only; other hosts get null. */
export function getWebPageRuleRepository() {
  const invoke = getRuntimeInvoke();
  if (!invoke) return null;
  return {
    deleteRule: (scope: string) => invoke(NATIVE_COMMANDS.deleteWebPageRule, { scope }),
    load: () => invoke(NATIVE_COMMANDS.listWebPageRules),
    saveRule: (args: WebPageRuleSaveArgs) => invoke(NATIVE_COMMANDS.saveWebPageRule, args)
  };
}
