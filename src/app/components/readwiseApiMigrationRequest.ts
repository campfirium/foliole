import type { Translate } from '../../shared/localization/LocalizationProvider';
import { previewReadwiseSourceCutoverInRuntime } from '../../shared/platform/import/readwiseSourceCutoverRuntimeRepository';
import { requestAppConfirmation } from '../../shared/ui';

import type { useReadwiseEnableOwnership } from './useReadwiseEnableOwnership';

type EnableOwnership = Pick<ReturnType<typeof useReadwiseEnableOwnership>, 'acquire' | 'setStatus'>;

export async function requestReadwiseApiMigration(input: {
  beforeStart: () => Promise<void> | void;
  ownership: EnableOwnership;
  start: (initialTotalCount?: number) => Promise<void>;
  t: Translate;
}) {
  const preview = await previewForEnabling(input.ownership);
  if (!preview) return;
  const completed = preview.status === 'already_completed';
  if (preview.status !== 'ready' && !completed) return;
  const unrecognized = preview.unrecognized_topic_count ?? 0;
  if (!completed && (preview.topic_count > 0 || unrecognized > 0)
    && !await confirmMigration(preview.topic_count, unrecognized, input.t)) return;
  await input.beforeStart();
  await input.start(preview.topic_count);
}

/** The status left behind by a failed or waiting takeover is what the user reads next. */
async function previewForEnabling(ownership: EnableOwnership) {
  ownership.setStatus('checking');
  try {
    let preview = await previewReadwiseSourceCutoverInRuntime({ countUnrecognized: true });
    if (preview.status === 'not_active_host') {
      if (!await ownership.acquire()) return null;
      preview = await previewReadwiseSourceCutoverInRuntime({ countUnrecognized: true });
    }
    ownership.setStatus(preview.status === 'not_active_host' ? 'failed' : null);
    return preview;
  } catch (error) {
    ownership.setStatus(null);
    throw error;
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
