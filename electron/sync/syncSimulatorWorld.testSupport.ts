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
}

export interface SimWrite {
  id: number;
  nodeId: string;
  kind: 'content' | 'reading' | 'undo' | 'structure' | 'purge';
  /** For an edit: the text and version it added. */
  marker?: string;
  versionId?: string;
  /** For an undo: the reading it put back, and the writes its device had seen by then. */
  reading?: ReadingProfile | null;
  seen?: ReadonlySet<number>;
}

export class SimWorld {
  readonly trace: string[] = [];
  readonly writes: SimWrite[] = [];
  readonly purged = new Set<string>();
  readonly reviews: { opId: string; nodeId: string }[] = [];
  private now = Date.parse('2026-10-01T00:00:00.000Z');
  private sequence = 0;
  constructor(readonly random: SimRandom, readonly devices: SimDevice[]) {}

  next() { return ++this.sequence; }

  /** Lets time pass for the whole group, so a skewed clock can fall between two earlier acts. */
  wait(ms: number) { this.now += ms; }

  /** Moves the group's time on and sets this process to the given device's clock. */
  at(device: SimDevice) {
    this.now += 1000 + this.random.int(4000);
    const time = this.now + device.skewMs;
    vi.setSystemTime(time);
    return new Date(time).toISOString();
  }

  record(device: SimDevice, write: Omit<SimWrite, 'id' | 'seen'>) {
    const entry = { ...write, id: this.next(), ...(write.kind === 'undo' ? { seen: new Set(device.known) } : {}) };
    this.writes.push(entry);
    device.known.add(entry.id);
    return entry;
  }

  log(device: SimDevice, text: string) {
    const clock = device.skewMs ? `(clock ${device.skewMs / 60_000}m)` : '';
    this.trace.push(`${this.trace.length + 1}. ${device.id}${clock} ${text}`);
  }
}

export interface SimNode {
  id: string; parent_id: string | null; kind: string; title: string; content: string; reveal: string | null;
  created_at: string; current_version_id: string | null; deleted_at: string | null;
}

/** The simulator's own nodes as one device holds them; system and virtual nodes are left out. */
export function simNodes(device: SimDevice) {
  return device.peer.sqlite.prepare(`SELECT id, parent_id, kind, title, content, reveal, created_at, current_version_id,
    deleted_at FROM nodes WHERE id LIKE 'sim-%' ORDER BY id`).all() as SimNode[];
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
