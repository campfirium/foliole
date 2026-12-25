import {
  READWISE_SOURCE_CUTOVER_COMPLETION_VERSION
} from '../../lib/core/readwise/readwiseSourceCutover.js';
import type { NativeReadwiseSourceCutoverPreview } from '../../lib/platform/nativeReadwiseSourceCutoverContract.js';
import { openDatabaseConnection, runWithDatabaseConnectionOwner } from '../database/connection.js';
import { loadReadwiseApiCandidates } from '../database/readwiseApiCandidateStage.js';
import { loadReadwiseHostAssignment } from '../database/readwiseHostAssignment.js';
import { loadReadwiseRemoteSource } from '../database/readwiseRemoteIdentity.js';
import { loadReadwiseSourceCutover, loadReadwiseSourceMigrationProgress } from '../database/readwiseSourceCutover.js';

import { readCutoverDownloadProgress } from './readwiseCutoverDownload.js';
import { countUnrecognizedReadwiseTopics } from './readwiseUnrecognizedTopics.js';

interface SourceCountRow { [column: string]: unknown; count: number }

export async function previewReadwiseSourceCutover(
  options: { countUnrecognized?: boolean } = {}
): Promise<NativeReadwiseSourceCutoverPreview> {
  const preview = await runWithDatabaseConnectionOwner(previewOwnedCutover);
  // The user is asked before this computer takes over importing, so the count cannot wait for that.
  const canStillEnable = preview.status === 'ready' || preview.status === 'not_active_host';
  if (!options.countUnrecognized || !canStillEnable) return preview;
  // This reads the old exported files, so it runs only when the user asks to enable API mode.
  return { ...preview, unrecognized_topic_count: await countUnrecognizedReadwiseTopics() };
}

function previewOwnedCutover(): NativeReadwiseSourceCutoverPreview {
  const current = loadReadwiseSourceCutover();
  const completed = current?.version === 2 && current.status === 'api'
    && current.completionVersion === READWISE_SOURCE_CUTOVER_COMPLETION_VERSION;
  if (current && (current.status === 'migration-in-progress' || completed)) {
    const connectionRef = loadReadwiseRemoteSource()?.connectionRef ?? '';
    const indexing = current.status !== 'api' && current.version === 2
      ? current.phase !== 'merging' : current.status !== 'api';
    const topicCount = countCurrentHostTopics(current.sourceHost);
    const download = readCutoverDownloadProgress(connectionRef);
    const update = loadReadwiseSourceMigrationProgress();
    return {
      completed_count: indexing ? download.completed : update.completedCount,
      error_reason: current.version === 2
        ? current.errorReason ?? firstReadwiseCandidateFailureReason()
        : firstReadwiseCandidateFailureReason(),
      ...(current.version === 2 && current.failures?.length ? {
        failed_items: current.failures.map((item) => ({
          reason: item.reason,
          remote_id: item.remoteId,
          stage: item.stage,
          title: item.title
        }))
      } : {}),
      phase: completed ? null : indexing ? 'indexing' : 'merging',
      status: completed ? 'already_completed' : 'migration_in_progress',
      topic_count: topicCount,
      total_count: indexing ? download.total : update.totalCount
    };
  }
  const assignment = loadReadwiseHostAssignment();
  return {
    completed_count: 0, error_reason: null, phase: null,
    status: assignment.is_active ? 'ready' : 'not_active_host',
    topic_count: countCurrentHostTopics(assignment.current_host_name), total_count: null
  };
}

export function firstReadwiseCandidateFailureReason() {
  const connectionRef = loadReadwiseRemoteSource()?.connectionRef;
  if (!connectionRef) return null;
  return loadReadwiseApiCandidates(connectionRef)
    .find((candidate) => candidate.status === 'failed')?.failure?.reason ?? null;
}

function countCurrentHostTopics(hostName: string) {
  return openDatabaseConnection().driver.queryOne<SourceCountRow>(
    'SELECT COUNT(DISTINCT i.latest_node_id) count FROM import_sources i ' +
      'JOIN desktop_sources d ON d.source_ref = i.source_ref ' +
      'JOIN nodes n ON n.id = i.latest_node_id AND n.deleted_at IS NULL ' +
      "WHERE d.source_type = 'readwise' AND d.host_name = ?",
    [hostName]
  )?.count ?? 0;
}
