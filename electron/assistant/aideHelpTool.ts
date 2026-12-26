import type { NativeAssistantHelpLabels } from '../../lib/platform/nativeAssistantContract.js';

import { searchAideHelp } from './aideHelpSearch.js';
import { AIDE_HELP_ENTRIES } from './generated/aideHelpEntries.js';

const MAX_QUERY_CHARS = 200;

// Help describes Foliole itself, so it needs neither Agent Control, AI permissions, nor the read budget.
export const AIDE_HELP_TOOL = {
  description: 'Search the Foliole user guide and product rules for how a feature works, where it is, or why Foliole behaves as it does. It does not search the library. Results of kind rule state how Foliole behaves; results of kind guide say how to use it. When a related entry is needed to answer fully, call again with its id. Names in “ ” are what the interface shows this person; repeat them exactly.',
  inputSchema: {
    additionalProperties: false,
    properties: {
      query: {
        description: 'Two to five English keywords for the feature or problem, plus any interface name the person used, as they wrote it. Or one entry id from related, exactly and alone.',
        minLength: 1,
        type: 'string'
      }
    },
    required: ['query'],
    type: 'object'
  } as Record<string, unknown>,
  name: 'search_help'
};

export function executeAideHelpTool(args: unknown, labels: NativeAssistantHelpLabels | undefined) {
  const query = (args as { query?: unknown } | null)?.query;
  if (typeof query !== 'string' || !query.trim()) {
    return { ok: false, payload: { error: 'invalid_arguments', message: 'Pass the keywords as query.' } };
  }
  const found = searchAideHelp(AIDE_HELP_ENTRIES, query.slice(0, MAX_QUERY_CHARS), labels);
  if (found.kind === 'matches') return { ok: true, payload: { results: found.matches } };
  return {
    ok: true,
    payload: {
      message: 'Nothing in the guide clearly matches. If one of these titles fits, search for it; otherwise say the guide does not cover this and do not guess.',
      related_titles: found.titles,
      results: []
    }
  };
}
