// Settings and the records that are not nodes: what every member must show alike, and what must not go missing.
import { WORKSPACE_SETTING_KEYS } from '../../lib/core/database/settingDataPolicy.js';

import { isMember, type SimDevice, type SimWorld } from './syncSimulatorWorld.testSupport.js';

const rows = <T>(device: SimDevice, sql: string, ...params: unknown[]) =>
  device.peer.sqlite.prepare(sql).all(...params) as T[];

export const STATE_PARTS = ['settings', 'dailyCounts', 'dailyTotals', 'importSources', 'lists'] as const;

/**
 * The same queries read desktop and phone libraries. Device-local values stay out: a setting's local time, when an
 * import last ran here, and since when this library counts days.
 */
export function stateDigest(device: SimDevice) {
  const keys = WORKSPACE_SETTING_KEYS.map(key => `'${key}'`).join(',');
  return {
    settings: rows(device, `SELECT key, platform, form_factor, value_json FROM setting_records
      WHERE scope = 'user_space' AND deleted_at IS NULL AND key IN (${keys}) ORDER BY key, platform, form_factor`),
    dailyCounts: rows(device, 'SELECT id, day_key, node_id FROM topic_daily_count_entries ORDER BY id'),
    // What the calendar shows.
    dailyTotals: rows(device, 'SELECT day_key, count FROM topic_daily_counts WHERE count > 0 ORDER BY day_key'),
    importSources: rows(device, `SELECT source_fingerprint, provider, source_kind, source_name, first_imported_at,
      last_content_fingerprint, latest_node_id, remote_document_id FROM import_sources ORDER BY source_fingerprint`),
    // Dives, manual indexes and hand-sorted folders.
    lists: rows(device, `SELECT id, manual_child_order FROM nodes WHERE manual_child_order IS NOT NULL
      AND manual_child_order <> '[]' AND deleted_at IS NULL ORDER BY id`)
  };
}

/** A computer reads its own `settings` table: it must hold what was synced to it. Phone-written retention is not
 * materialized there, which grading does not depend on. */
const staleSettings = (device: SimDevice) => rows<{ key: string }>(device, `SELECT record.key FROM setting_records record
  LEFT JOIN settings local ON local.key = record.key
  WHERE record.scope = 'user_space' AND record.platform = 'windows' AND record.deleted_at IS NULL
    AND record.key <> 'review_scheduler_settings' AND record.key IN (${WORKSPACE_SETTING_KEYS.map(key => `'${key}'`).join(',')})
    AND local.value IS NOT record.value_json`).map(row => row.key);

export function stateProblems(world: SimWorld) {
  const problems: string[] = [];
  const records = world.writes.filter(write => write.held && !write.discarded && (!write.away || isMember(write.away)));
  for (const device of world.members) {
    // Deleting a node permanently leaves its import record and the days it was counted on.
    for (const { held } of records) {
      if (!rows(device, `SELECT 1 FROM ${held!.table} WHERE ${held!.column} = ?`, held!.value).length) {
        problems.push(`not lost: ${device.id} no longer holds ${held!.table} ${held!.value}`);
      }
    }
    if (device.desktop) {
      for (const key of staleSettings(device)) problems.push(`same content: ${device.id} still reads an older ${key}`);
    }
    const totals = rows<{ day_key: string; count: number }>(device,
      'SELECT day_key, count FROM topic_daily_counts WHERE count > 0 ORDER BY day_key');
    const counted = rows(device,
      'SELECT day_key, COUNT(*) AS count FROM topic_daily_count_entries GROUP BY day_key ORDER BY day_key');
    if (JSON.stringify(totals) !== JSON.stringify(counted)) {
      problems.push(`same content: ${device.id} shows ${JSON.stringify(totals)} for days counted ${JSON.stringify(counted)}`);
    }
    // A merging join keeps held content under a new id with its title, which here is the old id: lists must follow.
    for (const list of rows<{ id: string; manual_child_order: string }>(device,
      'SELECT id, manual_child_order FROM nodes WHERE manual_child_order IS NOT NULL AND deleted_at IS NULL')) {
      for (const member of JSON.parse(list.manual_child_order) as string[]) {
        if (!rows(device, 'SELECT 1 FROM nodes WHERE id = ?', member).length
          && rows(device, 'SELECT 1 FROM nodes WHERE title = ? AND deleted_at IS NULL', member).length) {
          problems.push(`not lost: ${device.id} list ${list.id} still names ${member}, now kept under another id`);
        }
      }
    }
  }
  return problems;
}
