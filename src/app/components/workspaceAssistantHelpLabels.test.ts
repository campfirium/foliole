import { afterEach, expect, it } from 'vitest';

import { setStoredAppLocale } from '../../shared/localization/appLanguage';
import { setCustomCopyOverride } from '../../shared/localization/customCopyOverrides';
import { setSystemEntryDisplayNames } from '../../shared/localization/systemEntryDisplayNamesStore';
import { preloadTranslationCatalog } from '../../shared/localization/translations';

import { readAssistantHelpLabels } from './workspaceAssistantHelpLabels';

const RELEARN = 'desktop.nodeList.menu.relearn';

afterEach(() => {
  setCustomCopyOverride('zh-Hans', RELEARN, null);
  setSystemEntryDisplayNames({ customDisplayNameById: {}, version: 1 });
  setStoredAppLocale('en');
});

it('sends every name the help uses in the current language', async () => {
  await preloadTranslationCatalog('zh-Hans');
  setStoredAppLocale('zh-Hans');
  const labels = readAssistantHelpLabels();
  expect(labels[`ui:${RELEARN}`]).toEqual({ current: '重新学习', english: 'Relearn' });
  expect(labels['sys:trash']).toEqual({ current: '回收站', english: 'Trash' });
  expect(Object.values(labels).every(({ current, english }) => current && english && !/(?:\.\.\.|…|\{\w+\})/u.test(current))).toBe(true);
});

it("uses the person's own wording and folder names", async () => {
  await preloadTranslationCatalog('zh-Hans');
  setStoredAppLocale('zh-Hans');
  setCustomCopyOverride('zh-Hans', RELEARN, '从头再来');
  setSystemEntryDisplayNames({ customDisplayNameById: { trash: '杂物' }, version: 1 });
  const labels = readAssistantHelpLabels();
  expect(labels[`ui:${RELEARN}`]?.current).toBe('从头再来');
  expect(labels['sys:trash']?.current).toBe('杂物');
});
