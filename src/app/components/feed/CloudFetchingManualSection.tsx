import { useState } from 'react';

import { CLOUD_FETCHING_GUIDE_URL } from '../../../../lib/core/feed/cloudFetchingRules';
import type { CloudFetchingSettingsView } from '../../../../lib/platform/nativeFeedContract';
import { useLocalization } from '../../../shared/localization/LocalizationProvider';
import { openExternalUrl } from '../../../shared/platform/runtimeExternalNavigation';
import { AppButton, settingsFieldClassName, SettingsRow, SettingsSection } from '../../../shared/ui';

const FIELD_CLASS_NAME = settingsFieldClassName('w-[320px] max-w-full');

interface ManualSectionProps {
  disabled: boolean;
  save(url: string, token: string): Promise<boolean>;
  view: CloudFetchingSettingsView;
}

function ManualFields({ disabled, save, view }: ManualSectionProps) {
  const { t } = useLocalization();
  const [url, setUrl] = useState(view.url);
  const [token, setToken] = useState('');
  const submit = async () => { if (await save(url, token)) setToken(''); };
  return (
    <>
      <SettingsRow controlLayout="inline" title={t('desktop.feed.cloudFetching.url')}>
        <input aria-label={t('desktop.feed.cloudFetching.url')} autoComplete="off" className={FIELD_CLASS_NAME} data-testid="cloud-fetching-url"
          disabled={disabled} onChange={(event) => setUrl(event.target.value)} placeholder="https://foliole-cloud-fetching.example.workers.dev"
          type="url" value={url}
        />
      </SettingsRow>
      <SettingsRow controlLayout="inline" title={t('desktop.feed.cloudFetching.token')}>
        <input aria-label={t('desktop.feed.cloudFetching.token')} autoComplete="off" className={FIELD_CLASS_NAME} data-testid="cloud-fetching-token"
          disabled={disabled} onChange={(event) => setToken(event.target.value)} placeholder={view.hasToken ? t('desktop.feed.cloudFetching.tokenSaved') : undefined}
          type="password" value={token}
        />
      </SettingsRow>
      <SettingsRow controlLayout="inline">
        <div className="flex flex-wrap gap-2">
          <AppButton disabled={disabled || !url.trim() || (url.trim() === view.url && !token.trim())} onClick={() => void submit()}>
            {t('desktop.feed.cloudFetching.save')}
          </AppButton>
          <AppButton onClick={() => void openExternalUrl(CLOUD_FETCHING_GUIDE_URL)} variant="subtle">
            {t('desktop.feed.cloudFetching.cliGuide')}
          </AppButton>
        </div>
      </SettingsRow>
    </>
  );
}

export function CloudFetchingManualSection(props: ManualSectionProps) {
  const { t } = useLocalization();
  const [expanded, setExpanded] = useState(false);
  return (
    <SettingsSection expanded={expanded} onExpandedChange={setExpanded} title={t('desktop.feed.cloudFetching.manual')}>
      <ManualFields {...props} key={props.view.url} />
    </SettingsSection>
  );
}
