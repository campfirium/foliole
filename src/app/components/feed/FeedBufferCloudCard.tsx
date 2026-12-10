import { useState } from 'react';

import type { FeedBufferSettingsView } from '../../../../lib/platform/nativeFeedContract';
import { useLocalization } from '../../../shared/localization/LocalizationProvider';
import { AppButton, SettingsRow } from '../../../shared/ui';

import { FeedBufferCloudAccountPrompt, FeedBufferCloudRemoveDialog, FeedBufferCloudSubdomainPrompt } from './FeedBufferCloudPrompts';
import type { useFeedBufferCloud } from './useFeedBufferCloud';

type Cloud = ReturnType<typeof useFeedBufferCloud>;

const failureReasons = [
  'busy', 'connection-unavailable', 'different-account', 'forbidden', 'missing-database', 'network', 'no-accounts',
  'oauth-browser', 'oauth-denied', 'oauth-exchange', 'oauth-loopback', 'oauth-permissions', 'oauth-timeout',
  'oauth-unconfigured', 'rate-limit', 'unauthorized', 'unavailable', 'verification'
] as const;

function FeedBufferCloudProgress({ cloud }: { cloud: Cloud }) {
  const { t } = useLocalization();
  const { event, respond, responding } = cloud;
  if (event?.stage === 'needs-account') {
    return <FeedBufferCloudAccountPrompt event={event} key={event.promptId} respond={respond} responding={responding} />;
  }
  if (event?.stage === 'needs-subdomain') {
    return <FeedBufferCloudSubdomainPrompt event={event} key={event.promptId} respond={respond} responding={responding} />;
  }
  const stage = event?.stage ?? 'starting';
  return <p className="text-ui-md text-muted-foreground" role="status">{t(`desktop.feed.buffer.cloud.progress.${stage}`)}</p>;
}

function FeedBufferCloudResult({ result }: { result: Cloud['result'] }) {
  const { t } = useLocalization();
  if (!result || result.status === 'cancelled') return null;
  const failure = result.status === 'failed' ? failureReasons.find((reason) => reason === result.reason) ?? 'unexpected' : null;
  return (
    <div className="space-y-1 px-settings-panel-x pb-settings-panel-y text-ui-md text-destructive">
      {failure ? <p role="alert">{t(`desktop.feed.buffer.cloud.failure.${failure}`)}</p> : null}
      {result.revocationFailed ? <p role="alert">{t('desktop.feed.buffer.cloud.revocationFailed')}</p> : null}
    </div>
  );
}

export function FeedBufferCloudCard({ anchorId, cloud, disabled, view }: {
  anchorId?: string | undefined; cloud: Cloud; disabled: boolean; view: FeedBufferSettingsView;
}) {
  const { t } = useLocalization();
  const [removeOpen, setRemoveOpen] = useState(false);
  const managed = view.managed === true;
  const description = managed
    ? view.url
    : t('desktop.feed.buffer.cloud.connectDescription');
  return (
    <div data-testid="feed-buffer-cloud">
      <SettingsRow className="items-center" controlLayout="inline" description={description}
        title={t('desktop.feed.buffer.cloud.service')}>
        {cloud.busy ? null : managed ? (
          <div className="flex flex-wrap gap-2">
            <AppButton disabled={disabled} onClick={() => void cloud.start('upgrade')} variant="default">
              {t('desktop.feed.buffer.cloud.update')}
            </AppButton>
            <AppButton disabled={disabled} onClick={() => setRemoveOpen(true)} variant="subtle">
              {t('desktop.feed.buffer.cloud.remove')}
            </AppButton>
          </div>
        ) : (
          <AppButton disabled={disabled} id={anchorId} onClick={() => void cloud.start('connect')} variant="emphasis">
            {t('desktop.feed.buffer.cloud.connect')}
          </AppButton>
        )}
      </SettingsRow>
      {cloud.busy ? (
        <div className="flex flex-wrap items-end justify-between gap-3 px-settings-panel-x pb-settings-panel-y">
          <FeedBufferCloudProgress cloud={cloud} />
          {cloud.event?.stage !== 'collecting' ? <AppButton onClick={cloud.cancel} variant="subtle">{t('common.cancel')}</AppButton> : null}
        </div>
      ) : <FeedBufferCloudResult result={cloud.result} />}
      {removeOpen ? (
        <FeedBufferCloudRemoveDialog close={() => setRemoveOpen(false)} remove={(action) => {
          setRemoveOpen(false);
          void cloud.start(action);
        }} />
      ) : null}
    </div>
  );
}
