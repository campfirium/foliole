import type { NativeReadwiseSourceCutoverPreview } from '../../../lib/platform/nativeReadwiseSourceCutoverContract';
import type { Translate } from '../../shared/localization/LocalizationProvider';
import { previewReadwiseSourceCutoverInRuntime } from '../../shared/platform/import/readwiseSourceCutoverRuntimeRepository';
import { requestAppConfirmation } from '../../shared/ui';

import type { useReadwiseEnableOwnership } from './useReadwiseEnableOwnership';

type EnableOwnership = Pick<ReturnType<typeof useReadwiseEnableOwnership>, 'acquire' | 'setStatus' | 'status'>;

/** Asks before taking over: a declined request must leave the group's import computer as it was. */
export async function requestReadwiseApiMigration(input: {
  beforeStart: () => Promise<void> | void;
  ownership: EnableOwnership;
  start: (initialTotalCount?: number) => Promise<void>;
  t: Translate;
}) {
  const previousStatus = input.ownership.status;
  let preview = await previewForEnabling(input.ownership, { countUnrecognized: true });
  if (!isEnableable(preview) && preview.status !== 'not_active_host') return;
  const unrecognized = preview.unrecognized_topic_count ?? 0;
  if (preview.status !== 'already_completed' && (preview.topic_count > 0 || unrecognized > 0)
    && !await confirmMigration(preview.topic_count, unrecognized, input.t)) {
    // An earlier request may still be waiting, and its message has to stay.
    input.ownership.setStatus(previousStatus);
    return;
  }
  if (preview.status === 'not_active_host') {
    input.ownership.setStatus('checking');
    // A failed or waiting takeover leaves the status the user reads next.
    if (!await input.ownership.acquire()) return;
    preview = await previewForEnabling(input.ownership);
    if (preview.status === 'not_active_host') input.ownership.setStatus('failed');
    if (!isEnableable(preview)) return;
  }
  await input.beforeStart();
  await input.start(preview.topic_count);
}

function isEnableable(preview: NativeReadwiseSourceCutoverPreview) {
  return preview.status === 'ready' || preview.status === 'already_completed';
}

async function previewForEnabling(ownership: EnableOwnership, options?: { countUnrecognized: boolean }) {
  ownership.setStatus('checking');
  try {
    return await previewReadwiseSourceCutoverInRuntime(options);
  } finally {
    ownership.setStatus(null);
  }
}

function confirmMigration(topicCount: number, unrecognizedCount: number, t: Translate) {
  return requestAppConfirmation({
    cancelLabel: t('shared.confirm.cancel'),
    confirmLabel: t('desktop.readwise.cutover.confirm'),
    description: [
      ...(topicCount > 0 ? [
        t('desktop.readwise.cutover.count', { count: topicCount }),
        t('desktop.readwise.cutover.effect')
      ] : []),
      ...(unrecognizedCount > 0 ? [
        t('desktop.readwise.cutover.unrecognized', { count: unrecognizedCount }),
        t('desktop.readwise.cutover.unrecognizedOtherComputer')
      ] : [])
    ],
    title: t('desktop.readwise.cutover.title')
  });
}
