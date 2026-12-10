import { useState } from 'react';

import type { CloudFetchingSettingsView } from '../../../../lib/platform/nativeFeedContract';
import { useLocalization } from '../../../shared/localization/LocalizationProvider';
import { AppButton, SettingsRow } from '../../../shared/ui';

import { CloudFetchingAccountPrompt, CloudFetchingRemoveDialog, CloudFetchingSubdomainPrompt } from './CloudFetchingPrompts';
import type { useCloudFetchingDeployment } from './useCloudFetchingDeployment';

type Cloud = ReturnType<typeof useCloudFetchingDeployment>;

const failureReasons = [
  'busy', 'connection-unavailable', 'different-account', 'forbidden', 'missing-database', 'network', 'no-accounts',
  'oauth-browser', 'oauth-denied', 'oauth-exchange', 'oauth-loopback', 'oauth-permissions', 'oauth-timeout',
  'oauth-unconfigured', 'rate-limit', 'unauthorized', 'unavailable', 'verification'
] as const;

function CloudFetchingProgress({ cloud }: { cloud: Cloud }) {
  const { t } = useLocalization();
  const { event, respond, responding } = cloud;
  if (event?.stage === 'needs-account') {
    return <CloudFetchingAccountPrompt event={event} key={event.promptId} respond={respond} responding={responding} />;
  }
  if (event?.stage === 'needs-subdomain') {
    return <CloudFetchingSubdomainPrompt event={event} key={event.promptId} respond={respond} responding={responding} />;
  }
  const stage = event?.stage ?? 'starting';
  return <p className="text-ui-md text-muted-foreground" role="status">{t(`desktop.feed.cloudFetching.progress.${stage}`)}</p>;
}

function CloudFetchingResult({ result }: { result: Cloud['result'] }) {
  const { t } = useLocalization();
  if (!result || result.status === 'cancelled') return null;
  const failure = result.status === 'failed' ? failureReasons.find((reason) => reason === result.reason) ?? 'unexpected' : null;
  return (
    <div className="space-y-1 px-settings-panel-x pb-settings-panel-y text-ui-md text-destructive">
      {failure ? <p role="alert">{t(`desktop.feed.cloudFetching.failure.${failure}`)}</p> : null}
      {result.revocationFailed ? <p role="alert">{t('desktop.feed.cloudFetching.revocationFailed')}</p> : null}
    </div>
  );
}

export function CloudFetchingCard({ anchorId, cloud, disabled, view }: {
  anchorId?: string | undefined; cloud: Cloud; disabled: boolean; view: CloudFetchingSettingsView;
}) {
  const { t } = useLocalization();
  const [removeOpen, setRemoveOpen] = useState(false);
  const managed = view.managed === true;
  const description = managed
    ? view.url
    : t('desktop.feed.cloudFetching.connectDescription');
  return (
    <div data-testid="cloud-fetching-cloud">
      <SettingsRow className="items-center" controlLayout="inline" description={description}
        title={t('desktop.feed.cloudFetching.service')}>
        {cloud.busy ? null : managed ? (
          <div className="flex flex-wrap gap-2">
            <AppButton disabled={disabled} onClick={() => void cloud.start('upgrade')} variant="default">
              {t('desktop.feed.cloudFetching.update')}
            </AppButton>
            <AppButton disabled={disabled} onClick={() => setRemoveOpen(true)} variant="subtle">
              {t('desktop.feed.cloudFetching.remove')}
            </AppButton>
          </div>
        ) : (
          <AppButton disabled={disabled} id={anchorId} onClick={() => void cloud.start('connect')} variant="emphasis">
            {t('desktop.feed.cloudFetching.connect')}
          </AppButton>
        )}
      </SettingsRow>
      {cloud.busy ? (
        <div className="flex flex-wrap items-end justify-between gap-3 px-settings-panel-x pb-settings-panel-y">
          <CloudFetchingProgress cloud={cloud} />
          {cloud.event?.stage !== 'collecting' ? <AppButton onClick={cloud.cancel} variant="subtle">{t('common.cancel')}</AppButton> : null}
        </div>
      ) : <CloudFetchingResult result={cloud.result} />}
      {removeOpen ? (
        <CloudFetchingRemoveDialog close={() => setRemoveOpen(false)} remove={(action) => {
          setRemoveOpen(false);
          void cloud.start(action);
        }} />
      ) : null}
    </div>
  );
}
