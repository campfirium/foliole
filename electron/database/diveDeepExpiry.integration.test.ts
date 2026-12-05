import { expect, it } from 'vitest';

import { deepLibrary } from './diveDeepFlow.testSupport.js';

it('reports a passed target date on the checkpoint once the regular round is clear', async () => {
  const { dive, open, target, clearRegular } = await deepLibrary();
  await target('2026-10-01');
  const checkpoint = await clearRegular();
  expect(checkpoint.dive).toMatchObject({ phase: 'today', targetExpired: true });
  expect(checkpoint.dive).not.toHaveProperty('deepAvailable');
  const reading = (await open({ dive, mode: 'reading-only' })).session;
  expect(reading.dive).not.toHaveProperty('deepAvailable');
});

it('drops the passed-date report when the date is cleared and offers deep dive for a new one', async () => {
  const { dive, open, target, clearRegular } = await deepLibrary();
  await target('2026-10-01');
  const checkpoint = await clearRegular();
  await target(null);
  const cleared = (await open({ dive, seed: checkpoint })).session;
  expect(cleared.dive).not.toHaveProperty('targetExpired');
  expect(cleared.dive).not.toHaveProperty('deepAvailable');
  await target('2026-11-10');
  const renewed = (await open({ dive, seed: cleared })).session;
  expect(renewed.dive).toMatchObject({ phase: 'today', deepAvailable: true });
  expect(renewed.dive).not.toHaveProperty('targetExpired');
});

it.each([
  ['cleared', null],
  ['passed', '2026-10-01']
])('leaves deep dive after the card in hand once the target date is %s', async (_label, targetDate) => {
  const { dive, open, target, clearRegular, step, grade } = await deepLibrary();
  await target('2026-11-10');
  const entered = await step(await clearRegular(), 'deep');
  expect(entered.dive).toMatchObject({ phase: 'deep' });
  await target(targetDate);
  const after = (await grade(entered, 'deep-last')).session;
  expect(after).toMatchObject({ currentNodeId: null, dive: { phase: 'today' } });
  expect(after.dive).not.toHaveProperty('deepAvailable');
  expect(Boolean(after.dive!.targetExpired)).toBe(targetDate !== null);
  const reopened = (await open({ dive, seed: entered })).session;
  expect(reopened.dive).toMatchObject({ phase: 'today' });
});
