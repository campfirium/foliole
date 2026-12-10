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
    <form
      className="mb-2 flex items-center gap-3 border-b border-foreground/[0.08] px-2 has-[input:focus]:border-[color:var(--app-focus-line)]"
      onSubmit={(event) => void submit(event)}
    >
      <AppInput
        aria-label={t('desktop.feed.urlLabel')}
        autoComplete="off"
        className="app-focus-caret min-w-0 rounded-none border-0 bg-transparent px-0 hover:bg-transparent focus-visible:ring-0"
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
      <AppButton
        className="app-focus-caret rounded-none px-0 text-foreground underline-offset-4 hover:underline focus-visible:underline focus-visible:ring-0"
        disabled={busy || !address.trim()}
        type="submit"
        variant="subtle"
      >
        {t('desktop.feed.addSubmit')}
      </AppButton>
    </form>
  );
}
