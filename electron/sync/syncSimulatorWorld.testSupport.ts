// Devices, virtual clock, seeded choices and the record of what each device did. See README-sync-tests.md.
import { vi } from 'vitest';

import type { RestorePeer } from '../database/requestSyncRestoreRecovery.testSupport.js';

export interface SimRandom {
  next(): number;
  int(bound: number): number;
  pick<T>(values: readonly T[]): T;
  uuid(): `${string}-${string}-${string}-${string}-${string}`;
}

/** mulberry32: small, seedable and stable across Node versions. */
export function simRandom(seed: number): SimRandom {
  let state = seed >>> 0;
  let ids = 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
  const int = (bound: number) => Math.floor(next() * bound);
  return { next, int, pick: values => values[int(values.length)]!,
    uuid: () => `${(seed >>> 0).toString(16).padStart(8, '0')}-0000-4000-8000-${(++ids).toString(16).padStart(12, '0')}` };
}

export interface ReadingProfile {
  intervalDurationMs: number; intervalGrowthFactor: number; lastHandledAt: string; nextAt: string;
  priority: number; readingPosition: number; repetitionCount: number; state: string;
}

export interface SimDevice {
  id: string;
  peer: RestorePeer;
  desktop: boolean;
  /** How far this device's clock is from the group's. */
  skewMs: number;
  /** Writes this device has seen: its own, plus all of a peer's after a round left no difference. */
  known: Set<number>;
  /** The last reading act made here, which this device may still undo. */
  undoable: Map<string, { before: ReadingProfile | null; after: ReadingProfile }>;
  /** The topic a phone has open for editing, and the version that edit started from. */
  opened?: { nodeId: string; versionId: string; content: string };
}

export interface SimWrite {
  id: number;
  nodeId: string;
  kind: 'content' | 'reading' | 'review' | 'undo' | 'structure' | 'purge' | 'state';
  /** For a record that outlives its node: where every member must still find it. */
  held?: { table: 'import_sources' | 'topic_daily_count_entries'; column: string; value: string };
  /** For an edit: the text and version it added. */
  marker?: string;
  versionId?: string;
  /** For an undo: the reading it put back, and the writes its device had seen by then. */
  reading?: ReadingProfile | null;
  seen?: ReadonlySet<number>;
  /** The device that made it. */
  origin: SimDevice;
  /** The one device that alone keeps it outside the group: it was made there, or left with that device. */
  away?: SimDevice;
  /** Replaced by another library before any other device had it; nothing is expected to keep it. */
  discarded?: boolean;
  /** A permanent deletion its computer later imposed on the group by joining with overwrite. */
  imposed?: boolean;
}

export const isMember = (device: SimDevice) => Boolean(device.peer.sqlite
  .prepare(`SELECT 1 FROM sync_group_local_state WHERE singleton_id = 1 AND state = 'active'`).get());

export class SimWorld {
  readonly trace: string[] = [];
  readonly writes: SimWrite[] = [];
  /** Phones that left: a phone announces nothing, so others may keep listing it. */
  readonly leftSilently = new Set<string>();
  /** Computers that left and told the other computers. */
  readonly leftByNotice = new Set<string>();
  readonly reviews: { opId: string; nodeId: string; write: SimWrite }[] = [];
  private now = Date.parse('2026-10-01T00:00:00.000Z');
  private sequence = 0;
  constructor(readonly random: SimRandom, readonly devices: SimDevice[]) {}

  /**
   * Permanent deletions the group must keep. One made outside the group, or never passed on before its device left
   * or was replaced, stays with that device: joining only adds.
   */
  get purged() {
    return new Set(this.writes.filter(write => write.kind === 'purge' && !write.away && !write.discarded)
      .map(write => write.nodeId));
  }

  /** Nodes the group may therefore no longer hold. */
  get gone() {
    return new Set([...this.purged, ...this.writes.filter(write => write.imposed).map(write => write.nodeId)]);
  }

  /** The devices in the group now. */
  get members() { return this.devices.filter(isMember); }

  next() { return ++this.sequence; }

  /** Lets time pass for the whole group, so a skewed clock can fall between two earlier acts. */
  wait(ms: number) { this.now += ms; }

  /** Lets time pass until this device's clock is past `time`. */
  waitPast(device: SimDevice, time: number) {
    const short = time - (this.now + device.skewMs);
    if (short < 0) return;
    this.wait(short + 1000);
    this.trace.push(`${device.id} waits until ${new Date(time).toISOString()} is past`);
  }

  /** Moves the group's time on and sets this process to the given device's clock. */
  at(device: SimDevice) {
    this.now += 1000 + this.random.int(4000);
    const time = this.now + device.skewMs;
    vi.setSystemTime(time);
    return new Date(time).toISOString();
  }

  record(device: SimDevice, write: Omit<SimWrite, 'id' | 'seen' | 'origin'>) {
    const entry: SimWrite = { ...write, id: this.next(), origin: device, ...(isMember(device) ? {} : { away: device }),
      ...(write.kind === 'undo' ? { seen: new Set(device.known) } : {}) };
    this.writes.push(entry);
    device.known.add(entry.id);
    return entry;
  }

  /** Marks what only this device has: replacing its library, or its leaving, takes that away from the group. */
  private onlyOn(device: SimDevice) {
    const others = this.devices.filter(other => other !== device && isMember(other));
    return this.writes.filter(write => device.known.has(write.id) && !others.some(other => other.known.has(write.id)));
  }

  discardOnlyCopies(device: SimDevice) {
    for (const write of this.onlyOn(device)) write.discarded = true;
  }

  leaveBehind(device: SimDevice) {
    for (const write of this.onlyOn(device)) write.away = device;
  }

  log(device: SimDevice, text: string) {
    const clock = device.skewMs ? `(clock ${device.skewMs / 60_000}m)` : '';
    this.trace.push(`${this.trace.length + 1}. ${device.id}${clock} ${text}`);
  }
}

export interface SimNode {
  id: string; parent_id: string | null; kind: string; title: string; content: string; reveal: string | null;
  created_at: string; current_version_id: string | null; deleted_at: string | null; anchor_link: string | null;
}

/** The simulator's own nodes as one device holds them, imported ones included; system and virtual nodes are not. */
export function simNodes(device: SimDevice) {
  return device.peer.sqlite.prepare(`SELECT id, parent_id, kind, title, content, reveal, created_at, current_version_id,
    deleted_at, anchor_link FROM nodes WHERE virtual_filter IS NULL AND (id LIKE 'sim-%' OR title LIKE 'sim-import-%') ORDER BY id`).all() as SimNode[];
}

export function subtreeIds(nodes: readonly SimNode[], rootId: string): string[] {
  const seen = new Set([rootId]);
  for (let grew = true; grew;) {
    grew = false;
    for (const node of nodes) {
      if (node.parent_id && seen.has(node.parent_id) && !seen.has(node.id)) { seen.add(node.id); grew = true; }
    }
  }
  return [...seen].sort();
}

export function storedReading(device: SimDevice, nodeId: string): ReadingProfile | null {
  const row = device.peer.sqlite.prepare(`SELECT interval_duration_ms AS intervalDurationMs,
    interval_growth_factor AS intervalGrowthFactor, last_handled_at AS lastHandledAt, next_at AS nextAt, priority,
    repetition_count AS repetitionCount, state FROM node_reading WHERE node_id = ?`)
    .get(nodeId) as Omit<ReadingProfile, 'readingPosition'> | undefined;
  return row ? { ...row, readingPosition: 0 } : null;
}
