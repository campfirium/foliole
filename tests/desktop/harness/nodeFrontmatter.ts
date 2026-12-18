import type { ElectronApplication } from '@playwright/test';

import { expect } from './fixtures';

/**
 * `seedNodes` writes content as given. Run the product's one-time YAML move on the seeded library so the
 * listed nodes hold their leading YAML in `frontmatter`; reload the window afterwards.
 */
export async function moveSeededFrontmatter(desktopApp: ElectronApplication, nodeIds: string[]) {
  const migrated: string[] = await desktopApp.evaluate(async () => {
    const pathApi = process.getBuiltinModule('path')!;
    const require = process.getBuiltinModule('module')!.createRequire(pathApi.join(process.cwd(), 'package.json'));
    const connection = require(pathApi.join(process.cwd(), 'dist/electron/database/connection.js'));
    const migration = require(pathApi.join(process.cwd(), 'dist/lib/core/database/frontmatterMigration.js'));
    return connection.runWithDatabaseConnectionOwner(() => {
      const { sqlite } = connection.openDatabaseConnection();
      return sqlite.transaction(() => migration.migrateNodeFrontmatter(sqlite))()
        .migrated.map((step: { nodeId: string }) => step.nodeId);
    });
  });
  expect(migrated).toEqual(expect.arrayContaining(nodeIds));
}
