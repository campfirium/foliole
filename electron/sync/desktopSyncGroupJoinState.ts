import type { RegisteredAppLocale } from '../../lib/core/localization/appLocaleRegistry.js';
import type {
  DesktopSyncGroupJoinCandidatePayload,
  DesktopSyncGroupJoinRequestPayload
} from '../../lib/platform/nativeCompanionSyncContract.js';
import type { SyncGroupJoinMode } from '../../lib/platform/syncGroupJoinMode.js';

type JoinKey = Awaited<ReturnType<typeof import('./desktopSyncGroupJoinCrypto.js')['createDesktopSyncGroupJoinKey']>>;

export interface DesktopSyncGroupPendingJoin {
  candidate: DesktopSyncGroupJoinCandidatePayload;
  key: JoinKey;
  /** Set once the pre-merge backup exists, so a retried completion does not write another. */
  libraryPreserved?: boolean;
  /** Interface language at request time; names what a merging join creates. */
  locale: RegisteredAppLocale;
  mode: SyncGroupJoinMode;
  request: DesktopSyncGroupJoinRequestPayload;
}

let candidates: DesktopSyncGroupJoinCandidatePayload[] = [];
let pending: DesktopSyncGroupPendingJoin | null = null;

export function loadDesktopSyncGroupJoinState() { return { candidates, pending }; }
export function saveDesktopSyncGroupCandidates(next: DesktopSyncGroupJoinCandidatePayload[]) { candidates = next; }
export function saveDesktopSyncGroupPendingJoin(next: DesktopSyncGroupPendingJoin | null) { pending = next; }
