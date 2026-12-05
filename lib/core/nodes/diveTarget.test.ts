import { describe, expect, it } from 'vitest';

import { resolveSettingDataPolicy } from '../database/settingDataPolicy.js';

import { deepDiveState, diveTargetKey, diveTargetSchema, parseDiveTarget, resolveDeepDiveEnableDate,
  resolveLearningDate } from './diveTarget.js';

const target = { targetDate: '2027-01-15', leadDays: 21 };

describe('deepDiveState', () => {
  it('enables from the lead date through the target date and expires the next day', () => {
    expect(resolveDeepDiveEnableDate(target)).toBe('2026-12-25');
    expect(deepDiveState(target, '2026-12-24')).toBe('before');
    expect(deepDiveState(target, '2026-12-25')).toBe('enabled');
    expect(deepDiveState(target, '2027-01-15')).toBe('enabled');
    expect(deepDiveState(target, '2027-01-16')).toBe('expired');
  });

  it('enables at once when the date is closer than the lead days and ends when cleared', () => {
    expect(deepDiveState({ targetDate: '2026-12-10', leadDays: 21 }, '2026-12-05')).toBe('enabled');
    expect(deepDiveState(null, '2026-12-05')).toBe('none');
  });

  it('changes day at the learning day boundary', () => {
    expect(resolveLearningDate(new Date(2027, 0, 16, 3, 59), 4)).toBe('2027-01-15');
    expect(resolveLearningDate(new Date(2027, 0, 16, 4, 0), 4)).toBe('2027-01-16');
  });
});

describe('Dive target setting', () => {
  it('is a saved workspace setting', () => {
    expect(resolveSettingDataPolicy(diveTargetKey('dive:1'))).toEqual({
      declared: true, scope: 'user_space', ownership: 'workspace', recovery: 'saved'
    });
  });

  it('keeps a cleared target and rejects impossible values', () => {
    expect(parseDiveTarget('null')).toBeNull();
    expect(parseDiveTarget(JSON.stringify(target))).toEqual(target);
    expect(diveTargetSchema.safeParse({ targetDate: '2027-02-29', leadDays: 21 }).success).toBe(false);
    expect(diveTargetSchema.safeParse({ ...target, leadDays: -1 }).success).toBe(false);
    expect(diveTargetSchema.safeParse({ ...target, leadDays: 1.5 }).success).toBe(false);
  });
});
