// @vitest-environment node

import { describe, expect, it } from 'vitest';

import { createDefaultAideToolPermissionSettings } from '../../lib/core/assistant/aideToolPermissionSettings.js';
import { readAssistantHelpLabels } from '../ipc/assistantCommandInputs.js';

import { AIDE_PRODUCT_RULES } from './aideProductContext.js';
import { executeAideTool } from './aideToolExecutor.js';
import { createAideToolSession } from './aideToolSession.js';
import { createFolioleDynamicTools } from './codexAppServerDynamicTools.js';
import { FOLIOLE_AIDE_AGENTS_CONTENT } from './folioleAideRuntime.js';
import { createChatCompletionsAideTools } from './openAiCompatibleTools.js';

async function search(query: unknown, session = createAideToolSession()) {
  const outcome = await executeAideTool({ arguments: { query }, tool: 'search_help' }, { descriptor: null, session });
  return { payload: JSON.parse(outcome.contentItems[0]?.text ?? 'null') as Record<string, unknown>, success: outcome.success };
}

describe('Aide help tool', () => {
  it('is offered to both providers when the library cannot be read or changed', () => {
    expect(createFolioleDynamicTools()[0]?.tools.map(({ name }) => name)).toEqual(['search_help']);
    expect(createChatCompletionsAideTools().map((tool) => tool.function.name)).toEqual(['search_help']);
  });

  it('answers without Agent Control and without using the read limit', async () => {
    const session = createAideToolSession({ ...createDefaultAideToolPermissionSettings(), readBudget: 1 });
    const found = await search('postpone topic', session);
    expect(found.success).toBe(true);
    expect((found.payload.results as { title: string }[])[0]?.title).toBe('Postpone a topic');
    expect(session.readUsed).toBe(0);
  });

  it('uses the names the window sent for this reply', async () => {
    const session = createAideToolSession();
    session.helpLabels = readAssistantHelpLabels({
      'ui:desktop.command.openCommandPalette': { current: '找功能', english: 'Command Palette' }, 'ui:broken': 'text'
    });
    expect(Object.keys(session.helpLabels)).toEqual(['ui:desktop.command.openCommandPalette']);
    expect(JSON.stringify((await search('command palette', session)).payload)).toContain('“找功能”');
  });

  it('tells the model not to guess when nothing matches, and rejects a missing query', async () => {
    const missed = await search('handwriting stylus');
    expect(missed).toMatchObject({ success: true, payload: { results: [] } });
    expect(missed.payload.message).toContain('do not guess');
    expect(await search(undefined)).toMatchObject({ success: false, payload: { error: 'invalid_arguments' } });
  });

  it('keeps the rule to search first in the Codex instructions', () => {
    expect(FOLIOLE_AIDE_AGENTS_CONTENT).toContain(AIDE_PRODUCT_RULES.productHelp);
  });
});
