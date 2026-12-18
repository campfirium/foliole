import { useEffect, useRef, useState, type FormEvent } from 'react';

import { webListAddress } from '../../../../lib/core/feed/webListRule';
import { useLocalization } from '../../../shared/localization/LocalizationProvider';
import { AppButton, AppInput } from '../../../shared/ui';

import { addFeedSubscriptionWithNotice, type FeedWebPage } from './feedSubscriptionActions';
import { FeedWebListPreview } from './FeedWebListPreview';

export const FEED_SUBSCRIPTION_ADDRESS_ID = 'feed-subscription-address';

/** Adds an address; a page without a feed is kept until one of its lists is picked. */
function useFeedAdd(onAdded: () => void) {
  const { t } = useLocalization();
  const [busy, setBusy] = useState(false);
  const [webPage, setWebPage] = useState<FeedWebPage | null>(null);
  const add = async (url: string) => {
    if (busy) return;
    setBusy(true);
    try {
      const outcome = await addFeedSubscriptionWithNotice(url, t);
      setWebPage(typeof outcome === 'object' ? outcome : null);
      if (outcome === true) onAdded();
    } finally {
      setBusy(false);
    }
  };
  return { add, busy, setWebPage, webPage };
}

export function FeedSubscriptionForm() {
  const { t } = useLocalization();
  const inputRef = useRef<HTMLInputElement>(null);
  const [address, setAddress] = useState('');
  const { add, busy, setWebPage, webPage } = useFeedAdd(() => setAddress(''));
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (address.trim()) void add(address);
  };

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  return (
    <>
      <form
        className="mb-2 flex items-center gap-3 border-b border-foreground/[0.08] px-2 has-[input:focus]:border-[color:var(--app-focus-line)]"
        onSubmit={submit}
      >
        <AppInput
          aria-label={t('desktop.feed.urlLabel')}
          autoComplete="off"
          className="app-focus-caret min-w-0 rounded-none border-0 bg-transparent px-0 hover:bg-transparent focus-visible:ring-0"
          id={FEED_SUBSCRIPTION_ADDRESS_ID}
          inputMode="url"
          onChange={(event) => {
            setAddress(event.target.value);
            setWebPage(null);
          }}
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
      {webPage ? (
        <FeedWebListPreview
          busy={busy}
          key={webPage.url}
          onCancel={() => setWebPage(null)}
          onSubscribe={(shape) => void add(webListAddress(webPage.url, shape))}
          page={webPage}
        />
      ) : null}
    </>
  );
}
