// @vitest-environment node
import { readFileSync } from 'node:fs';

import { FSRS7_DEFAULT_WEIGHTS, FSRS7Model } from 'ts-fsrs/models/fsrs-7';
import { beforeAll, expect, it, vi } from 'vitest';

import { reviewTrainingModelSchema, type ReviewTrainingEvent, type ReviewTrainingInput } from '../../../../lib/core/review/trainingModel';

let train: typeof import('./trainFolderReviewModel').trainFolderReviewModel;
beforeAll(async () => {
  vi.stubGlobal('self', new EventTarget());
  const { initializeReviewTrainingBinding } = await import('./reviewTrainingBinding');
  await initializeReviewTrainingBinding(await WebAssembly.compile(readFileSync(
    'src/features/review/model/vendor/fsrs-training/fsrs-training.wasm')));
  train = (await import('./trainFolderReviewModel')).trainFolderReviewModel;
});

/** Seeded history of a learner who forgets somewhat faster than the default model predicts. */
function learnerEvents() {
  const model = FSRS7Model.create({ config: { weights: [...FSRS7_DEFAULT_WEIGHTS] } });
  let seed = 11;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const events: ReviewTrainingEvent[] = [];
  for (let item = 0; item < 500; item += 1) {
    let time = Date.UTC(2025, 0, 1) + Math.floor(random() * 300) * 86400000;
    const history: { rating: 1 | 3; deltaT: number }[] = [];
    let delta = 0;
    for (let index = 0; index < 8; index += 1) {
      let rating: 1 | 3 = random() < 0.15 ? 1 : 3;
      if (index) rating = random() < model.forgettingCurve(model.forward({ history }).at(-1)!, delta) ** 1.5 ? 3 : 1;
      history.push({ rating, deltaT: delta });
      events.push({ nodeId: `n${item}`, opId: `${item}-${index}`, reviewedAt: new Date(time).toISOString(),
        grade: rating, kind: 'review' });
      delta = random() < 0.05 ? 0.005 + random() * 0.05 : 1 + random() * 6 * (index + 1);
      time += Math.round(delta * 86400000);
    }
  }
  return events;
}

function input(reviewIntervalPenalties: boolean, baselineWeights: number[] | null = null): ReviewTrainingInput {
  const events = learnerEvents();
  return { folderId: 'folder', reviewCount: events.length, events, baselineWeights, enableShortTerm: false,
    libraryScope: 'scope', recencyWeighting: true, reviewIntervalPenalties };
}

it('enables penalized weights when the same history qualifies without penalties', async () => {
  const plain = await train(input(false));
  expect(plain.enabled).toBe(true);
  const penalized = await train(input(true));
  expect(penalized.weights).not.toEqual(plain.weights);
  expect(penalized.enabled).toBe(true);
  // The stored metrics are the ones that qualified the history, so synced records keep their contract.
  expect(penalized.candidate).toEqual(plain.candidate);
  expect(reviewTrainingModelSchema.parse(penalized)).toEqual(penalized);
}, 120_000);

it('keeps penalized weights disabled when the history does not qualify without penalties either', async () => {
  const plain = await train(input(false));
  const penalized = await train(input(true, plain.weights));
  expect(penalized.enabled).toBe(false);
  expect(reviewTrainingModelSchema.parse(penalized)).toEqual(penalized);
}, 120_000);
