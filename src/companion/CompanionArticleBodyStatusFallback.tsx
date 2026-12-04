import type { ReactNode } from 'react';

import { definedProps } from '../shared/lib/definedProps';
import { useTranslation } from '../shared/localization/LocalizationProvider';
import { AppEmptyState, AppErrorState, AppLoadingState } from '../shared/ui';

type ArticleBodyStatus = 'empty' | 'failed' | 'fetching' | 'missing' | 'ready';

export function CompanionArticleBodyStatusFallback(props: {
  bodyStatus: ArticleBodyStatus;
  title?: string;
}) {
  const t = useTranslation();
  const heading = definedProps({ heading: props.title });
  if (props.bodyStatus === 'ready') return null;
  // An empty body is ordinary content: a quiet placeholder where the text would start, not a state notice.
  if (props.bodyStatus === 'empty') {
    return <ArticleBodyShell {...heading}><p className="m-0">{t('companion.topicBody.empty.placeholder')}</p></ArticleBodyShell>;
  }
  if (props.bodyStatus === 'missing') {
    return <ArticleBodyMessage detail={t('companion.topicBody.waiting.detail')} state="empty" title={t('companion.topicBody.waiting.title')} {...heading} />;
  }
  if (props.bodyStatus === 'fetching') {
    return <ArticleBodyMessage detail={t('companion.topicBody.loading.detail')} state="loading" title={t('companion.topicBody.loading.title')} {...heading} />;
  }
  return <ArticleBodyMessage detail={t('companion.topicBody.error.detail')} state="error" title={t('companion.topicBody.error.title')} {...heading} />;
}

function ArticleBodyMessage(props: { detail: string; heading?: string; state: 'empty' | 'error' | 'loading'; title: string }) {
  const StateComponent = props.state === 'loading'
    ? AppLoadingState
    : props.state === 'error'
      ? AppErrorState
      : AppEmptyState;
  return (
    <ArticleBodyShell {...definedProps({ heading: props.heading })}>
      <StateComponent
        className="min-h-[50vh] text-companion-text-secondary"
        description={props.detail}
        surface="floating"
        title={props.title}
      />
    </ArticleBodyShell>
  );
}

function ArticleBodyShell(props: { children?: ReactNode; heading?: string }) {
  return (
    <section className="px-1 py-6 text-sm leading-6 text-companion-text-secondary">
      {props.heading ? <h1 className="mb-4 text-2xl font-semibold leading-8 text-foreground">{props.heading}</h1> : null}
      {props.children}
    </section>
  );
}
