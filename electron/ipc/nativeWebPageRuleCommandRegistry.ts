import { NATIVE_WEB_PAGE_RULE_COMMANDS as NATIVE_COMMANDS } from '../../lib/platform/nativeWebPageRuleContract.js';

export const NATIVE_WEB_PAGE_RULE_COMMAND_REGISTRY = [
  { command: NATIVE_COMMANDS.listWebPageRules, route: 'storage', capability: 'read' },
  { command: NATIVE_COMMANDS.saveWebPageRule, route: 'storage', capability: 'settingsMutation' },
  { command: NATIVE_COMMANDS.deleteWebPageRule, route: 'storage', capability: 'settingsMutation' },
] as const;
