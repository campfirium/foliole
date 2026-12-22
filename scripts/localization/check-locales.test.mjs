import { expect, it } from 'vitest';

import { readTranslatedDomain } from './check-locales.mjs';

it('reports a missing locale catalog as absent instead of failing the whole check', async () => {
  await expect(readTranslatedDomain('/nonexistent/foliole-locale/domain.json')).resolves.toBeNull();
});
