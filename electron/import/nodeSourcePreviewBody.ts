import { loadNodeBodyResolution, NodeBodyUnavailableError } from '../../lib/core/database/nodeBodyResolution.js';
import { joinNodeFrontmatterAndBody } from '../../lib/core/markdown/leadingFrontmatter.js';
import { openDatabaseConnection } from '../database/connection.js';

export interface SourceNodeRow {
  content: string;
  id: string;
  updated_at: string;
}

export function readSourceNode(nodeId: string): SourceNodeRow | null {
  const driver = openDatabaseConnection().driver;
  const row = driver.queryOne<{ frontmatter: string | null; id: string; updated_at: string }>(
    'SELECT id, frontmatter, updated_at FROM nodes WHERE id = ?', [nodeId]);
  if (!row) return null;
  const body = loadNodeBodyResolution(driver, row.id);
  if (!body) throw new NodeBodyUnavailableError([row.id]);
  // Previews compare whole texts, so the YAML field goes back in front of the body.
  return { id: row.id, updated_at: row.updated_at, content: joinNodeFrontmatterAndBody(row.frontmatter, body.content) };
}
