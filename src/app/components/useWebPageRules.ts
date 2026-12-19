import { useCallback, useEffect, useState } from 'react';

import type { WebPageRuleDraft, WebPageRuleOverview } from '../../../lib/platform/nativeWebPageRuleContract';
import { getWebPageRuleRepository } from '../../shared/platform/desktop/webPageRuleRepository';

/** The library's web page rules; null without a desktop library. Read again on return to the window: an agent may have saved one. */
export function useWebPageRules() {
  const [repository] = useState(getWebPageRuleRepository);
  const [overview, setOverview] = useState<WebPageRuleOverview | null>(null);
  const [failed, setFailed] = useState(false);
  const reload = useCallback(async () => {
    if (!repository) return;
    try {
      setOverview(await repository.load());
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [repository]);
  useEffect(() => {
    const read = () => void reload();
    read();
    window.addEventListener('focus', read);
    return () => window.removeEventListener('focus', read);
  }, [reload]);
  if (!repository) return null;
  return {
    failed,
    overview,
    remove: async (scope: string) => {
      await repository.deleteRule(scope);
      await reload();
    },
    save: async (draft: WebPageRuleDraft, editing: string | null) => {
      const result = await repository.saveRule({ draft, editing });
      if (result.status === 'saved') await reload();
      return result;
    }
  };
}
