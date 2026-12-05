import { z } from 'zod';

import { resolveCurrentDayStart } from '../review/reviewDayBoundary.js';

export const DIVE_TARGET_KEY_PREFIX = 'dive_target/';
export const DEFAULT_DIVE_LEAD_DAYS = 21;
export const MAX_DIVE_LEAD_DAYS = 3650;

const calendarDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(isCalendarDate, 'Invalid calendar date');

export const diveTargetSchema = z.object({
  targetDate: calendarDate,
  leadDays: z.number().int().min(0).max(MAX_DIVE_LEAD_DAYS)
}).strict();

export type DiveTarget = z.infer<typeof diveTargetSchema>;
export type DeepDiveState = 'none' | 'before' | 'enabled' | 'expired';

export function diveTargetKey(diveId: string) {
  return `${DIVE_TARGET_KEY_PREFIX}${encodeURIComponent(diveId)}`;
}

export function isDiveTargetKey(key: string) {
  return /^dive_target\/[^:/]+$/.test(key);
}

/** A cleared target is stored as JSON null so the removal reaches every device. */
export function parseDiveTarget(valueJson: string): DiveTarget | null {
  return diveTargetSchema.nullable().parse(JSON.parse(valueJson));
}

/** The calendar date of the learning day that contains `now`. */
export function resolveLearningDate(now: Date, newDayStartsAtHour: number) {
  const start = resolveCurrentDayStart(now, newDayStartsAtHour);
  return formatDate(start.getFullYear(), start.getMonth() + 1, start.getDate());
}

export function resolveDeepDiveEnableDate(target: DiveTarget) {
  const [year, month, day] = splitDate(target.targetDate);
  const date = new Date(Date.UTC(year, month - 1, day - target.leadDays));
  return formatDate(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
}

export function deepDiveState(target: DiveTarget | null, today: string): DeepDiveState {
  if (!target) return 'none';
  if (today > target.targetDate) return 'expired';
  return today < resolveDeepDiveEnableDate(target) ? 'before' : 'enabled';
}

function splitDate(value: string): [number, number, number] {
  return [Number(value.slice(0, 4)), Number(value.slice(5, 7)), Number(value.slice(8, 10))];
}

function formatDate(year: number, month: number, day: number) {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function isCalendarDate(value: string) {
  const [year, month, day] = splitDate(value);
  const date = new Date(Date.UTC(year, month - 1, day));
  return year >= 1000 && date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}
