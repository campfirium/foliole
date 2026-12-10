import { useEffect, useRef, useState, type FormEvent } from 'react';

import { useLocalization } from '../../../shared/localization/LocalizationProvider';
import { AppButton, AppInput } from '../../../shared/ui';

import { addFeedSubscriptionWithNotice } from './feedSubscriptionActions';

export const FEED_SUBSCRIPTION_ADDRESS_ID = 'feed-subscription-address';

export function FeedSubscriptionForm() {
  const { t } = useLocalization();
  const inputRef = useRef<HTMLInputElement>(null);
  const [address, setAddress] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy || !address.trim()) return;
    setBusy(true);
    try {
      if (await addFeedSubscriptionWithNotice(address, t)) setAddress('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="mb-3 flex items-center gap-2" onSubmit={(event) => void submit(event)}>
      <AppInput
        aria-label={t('desktop.feed.urlLabel')}
        autoComplete="off"
        className="min-w-0"
        id={FEED_SUBSCRIPTION_ADDRESS_ID}
        inputMode="url"
        onChange={(event) => setAddress(event.target.value)}
        placeholder={t('desktop.feed.addPlaceholder')}
        readOnly={busy}
        ref={inputRef}
        spellCheck={false}
        type="text"
        value={address}
      />
      <AppButton disabled={busy || !address.trim()} type="submit" variant="emphasis">
        {t('desktop.feed.addSubmit')}
      </AppButton>
    </form>
  );
}
