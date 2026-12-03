import { ArrowRight } from 'lucide-react';

import { useTranslation } from '../shared/localization/LocalizationProvider';
import { AppButton } from '../shared/ui';

import { isFlowArticleEndVisible } from './CompanionBottomReviewBar';

export function CompanionNextTopicFooter(props: {
  disabled?: boolean;
  onOpen(button: HTMLButtonElement): void;
}) {
  const t = useTranslation();
  return <div className="companion-page-end-actions mx-auto flex w-full max-w-[760px] justify-center py-6">
    <AppButton className="min-h-11 min-w-36 px-5 text-base opacity-30 disabled:opacity-30" disabled={props.disabled}
      onClick={event => props.onOpen(event.currentTarget)}>
      {t('companion.reading.nextTopic')}
    </AppButton>
  </div>;
}

export function CompanionFlowNextTopicFooter(props: {
  nodeId: string;
  disabled: boolean;
  onRead(): void;
  onDismiss(): void;
}) {
  const t = useTranslation();
  const choices = [
    { key: 'companion.reading.readNextTopic', run: props.onRead },
    { key: 'companion.reading.dismissNextTopic', run: props.onDismiss }
  ] as const;
  return <div className="companion-page-end-actions mx-auto flex w-full max-w-[760px] flex-col gap-3 py-6">
    {choices.map(choice => <AppButton key={choice.key} className="min-h-12 w-full gap-2 px-5 text-base" disabled={props.disabled}
      onClick={event => {
        if (isFlowArticleEndVisible(event.currentTarget, props.nodeId)) choice.run();
      }}>
      {t(choice.key)}
      <ArrowRight aria-hidden="true" className="size-4" />
    </AppButton>)}
  </div>;
}
