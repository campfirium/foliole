import { type FormEvent, useState } from 'react';

import type { CloudFetchingProgressEvent } from '../../../../lib/platform/nativeFeedContract';
import { useLocalization } from '../../../shared/localization/LocalizationProvider';
import { openExternalUrl } from '../../../shared/platform/runtimeExternalNavigation';
import {
  AppButton, AppDialog, AppDialogActions, AppDialogBody, AppDialogClose, AppDialogContent, AppDialogDescription,
  AppDialogOverlay, AppDialogPortal, AppDialogTitle, settingsFieldClassName
} from '../../../shared/ui';

import type { useCloudFetchingDeployment } from './useCloudFetchingDeployment';

type Respond = ReturnType<typeof useCloudFetchingDeployment>['respond'];
type AccountPrompt = Extract<CloudFetchingProgressEvent, { stage: 'needs-account' }>;
type SubdomainPrompt = Extract<CloudFetchingProgressEvent, { stage: 'needs-subdomain' }>;

const FIELD_CLASS_NAME = settingsFieldClassName('w-full max-w-[320px]');
const WORKERS_DASHBOARD = 'https://dash.cloudflare.com/?to=/:account/workers-and-pages';

export function CloudFetchingAccountPrompt({ event, respond, responding }: {
  event: AccountPrompt; respond: Respond; responding: boolean;
}) {
  const { t } = useLocalization();
  const [accountId, setAccountId] = useState('');
  const submit = (submission: FormEvent) => {
    submission.preventDefault();
    if (!responding && accountId) void respond({ kind: 'account', accountId, promptId: event.promptId });
  };
  return (
    <form className="flex flex-wrap items-end gap-2" onSubmit={submit}>
      <label className="grid min-w-0 gap-1 text-ui-md">
        {t('desktop.feed.cloudFetching.account')}
        <select className={FIELD_CLASS_NAME} disabled={responding} onChange={(change) => setAccountId(change.target.value)} value={accountId}>
          <option value="">{t('desktop.feed.cloudFetching.chooseAccount')}</option>
          {event.accounts.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
        </select>
      </label>
      <AppButton disabled={!accountId || responding} type="submit">{t('desktop.feed.cloudFetching.continue')}</AppButton>
    </form>
  );
}

function suggestedSubdomain() {
  const suffix = Array.from(crypto.getRandomValues(new Uint8Array(3)), (value) => value.toString(16).padStart(2, '0')).join('');
  return `foliole-${suffix}`;
}

export function CloudFetchingSubdomainPrompt({ event, respond, responding }: {
  event: SubdomainPrompt; respond: Respond; responding: boolean;
}) {
  const { t } = useLocalization();
  const [subdomain, setSubdomain] = useState(() => event.previous ?? suggestedSubdomain());
  const needsTerms = event.issue === 'workers-terms';
  const submit = (submission: FormEvent) => {
    submission.preventDefault();
    if (!responding && subdomain.trim()) void respond({ kind: 'subdomain', subdomain, promptId: event.promptId });
  };
  return (
    <form className="grid gap-2" onSubmit={submit}>
      {event.issue ? <p className="text-ui-md text-destructive" role="alert">{t(`desktop.feed.cloudFetching.prompt.${event.issue}`)}</p> : null}
      <label className="grid gap-1 text-ui-md">
        {t('desktop.feed.cloudFetching.subdomain')}
        <input autoCapitalize="none" autoComplete="off" className={FIELD_CLASS_NAME} disabled={responding}
          maxLength={63} onChange={(change) => setSubdomain(change.target.value)} spellCheck={false} value={subdomain}
        />
      </label>
      <div className="flex flex-wrap gap-2">
        {needsTerms ? (
          <AppButton onClick={() => void openExternalUrl(WORKERS_DASHBOARD)} type="button" variant="subtle">
            {t('desktop.feed.cloudFetching.openWorkers')}
          </AppButton>
        ) : null}
        <AppButton disabled={!subdomain.trim() || responding} type="submit">
          {t(needsTerms ? 'desktop.feed.cloudFetching.acceptedTerms' : 'desktop.feed.cloudFetching.continue')}
        </AppButton>
      </div>
    </form>
  );
}

export function CloudFetchingRemoveDialog({ remove, close }: {
  remove(action: 'disconnect' | 'delete'): void; close(): void;
}) {
  const { t } = useLocalization();
  const [deleteResources, setDeleteResources] = useState(false);
  return (
    <AppDialog onOpenChange={(open) => { if (!open) close(); }} open>
      <AppDialogPortal>
        <AppDialogOverlay />
        <AppDialogContent className="w-[min(460px,calc(100vw-32px))]" layout="task">
          <AppDialogBody className="grid gap-3">
            <AppDialogTitle className="text-ui-lg font-medium">{t('desktop.feed.cloudFetching.remove')}</AppDialogTitle>
            <AppDialogDescription className="text-ui-md text-muted-foreground">{t('desktop.feed.cloudFetching.disconnectDescription')}</AppDialogDescription>
            <label className="flex items-start gap-2 text-ui-md">
              <input checked={deleteResources} className="mt-1" onChange={(event) => setDeleteResources(event.target.checked)} type="checkbox" />
              {t('desktop.feed.cloudFetching.deleteResources')}
            </label>
            {deleteResources ? <p className="text-ui-md text-destructive">{t('desktop.feed.cloudFetching.deleteDescription')}</p> : null}
          </AppDialogBody>
          <AppDialogActions>
            <AppDialogClose asChild><AppButton variant="ghost">{t('common.cancel')}</AppButton></AppDialogClose>
            <AppButton onClick={() => remove(deleteResources ? 'delete' : 'disconnect')} variant={deleteResources ? 'danger' : 'emphasis'}>
              {t(deleteResources ? 'desktop.feed.cloudFetching.deleteService' : 'desktop.feed.cloudFetching.disconnect')}
            </AppButton>
          </AppDialogActions>
        </AppDialogContent>
      </AppDialogPortal>
    </AppDialog>
  );
}
