import { normalizeWebPageRuleScope } from '../../../lib/core/import/webPageRule';
import type { Translate } from '../../shared/localization/LocalizationProvider';

import type { WebPageRepairTarget } from './webPageRepairRequest';

/** What Aide's input is filled with. It ends where the person goes on to say what is wrong. */
export function webPageRepairPrompt({ kind, url }: WebPageRepairTarget, t: Translate) {
  return `${url}\n${t(kind === 'list' ? 'desktop.webPageRepair.listPrompt' : 'desktop.webPageRepair.prompt')}`;
}

/** An address comes from outside, so every character a shell could act on inside double quotes is percent-encoded. */
function shellUrl(url: string) {
  return `"${new URL(url).toString().replace(/["'`$\\!]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`)}"`;
}

/** A complete request for an agent outside Foliole: the page, the task and the commands that do it. */
export function webPageRepairAgentText(target: WebPageRepairTarget, t: Translate) {
  const url = shellUrl(target.url);
  const { origin, host } = new URL(target.url);
  const scope = normalizeWebPageRuleScope(origin) ?? host;
  const list = target.kind === 'list';
  const commands = list ? [
    `foliole web-capture/inspect --url ${url} --show posts`,
    `foliole web-capture/inspect --url ${url} --links-selector "SELECTOR"`,
    `foliole web-capture/rules-save --url ${url} --links-selector "SELECTOR"`
  ] : [
    `foliole web-capture/inspect --url ${url}`,
    `foliole web-capture/inspect --url ${url} --content-selector "SELECTOR"`,
    `foliole web-capture/rules-save --scope ${scope} --content-selector "SELECTOR"`
  ];
  return [
    t(list ? 'desktop.webPageRepair.agent.listTask' : 'desktop.webPageRepair.agent.task'),
    target.url,
    '',
    t('desktop.webPageRepair.agent.cli'),
    `1. ${t('desktop.webPageRepair.agent.inspect')}\n   ${commands[0]}`,
    `2. ${t('desktop.webPageRepair.agent.try')}\n   ${commands[1]}`,
    `3. ${t('desktop.webPageRepair.agent.save')}\n   ${commands[2]}`,
    '',
    `${t('desktop.webPageRepair.agent.help')} foliole web-capture --help`
  ].join('\n');
}
