import { NATIVE_WEB_PAGE_RULE_COMMANDS, type WebPageRuleSaveArgs } from '../../../../lib/platform/nativeWebPageRuleContract';
import { getRuntimeInvoke } from '../runtimeInvoke';

/** Web page rules are edited on the desktop only; other hosts get null. */
export function getWebPageRuleRepository() {
  const invoke = getRuntimeInvoke();
  if (!invoke) return null;
  return {
    deleteRule: (scope: string) => invoke(NATIVE_WEB_PAGE_RULE_COMMANDS.deleteWebPageRule, { scope }),
    load: () => invoke(NATIVE_WEB_PAGE_RULE_COMMANDS.listWebPageRules),
    saveRule: (args: WebPageRuleSaveArgs) => invoke(NATIVE_WEB_PAGE_RULE_COMMANDS.saveWebPageRule, args)
  };
}
