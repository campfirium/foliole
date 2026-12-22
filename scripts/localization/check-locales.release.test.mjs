import { expect, it } from 'vitest';

import { checkAllLocales } from './check-locales.mjs';

// Holds only once release localization has filled every catalog, so routine quality does not run it.
it('keeps all formal locale catalogs aligned with English', async () => {
  await expect(checkAllLocales()).resolves.toEqual([]);
});
