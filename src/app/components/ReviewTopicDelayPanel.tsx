import { ChevronDown } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { useTranslation } from '../../shared/localization/LocalizationProvider';
import { onWindowKeydownCapture } from '../../shared/platform/keyboard';
import {
  AppButton, AppDropdownMenu, AppDropdownMenuCheckItem, AppDropdownMenuContent,
  AppDropdownMenuTrigger, appFloatingSurfaceClassName
} from '../../shared/ui';
import { useDismissibleSurface } from '../../shared/ui/useDismissibleSurface';
import type { useReviewTopicDelayPanel } from '../hooks/useReviewTopicDelayPanel';

import { ReviewTopicPostponeForm } from './ReviewTopicPostponeForm';

type ReviewTopicDelayPanelProps = ReturnType<typeof useReviewTopicDelayPanel>;

function isDigitKey(value: string) {
  return /^[0-9]$/.test(value);
}

function useReviewTopicDelayPanelKeys(
  props: ReviewTopicDelayPanelProps, menuOpen: boolean
) {
  useEffect(() => {
    if (!props.isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (!menuOpen && props.unit === 'weeks' && isDigitKey(event.key)) {
        event.preventDefault();
        void props.submit(Number(event.key));
      }
    };
    // Flow binds the same digits to its own actions, so the panel has to take them first.
    const unlistenKeydown = onWindowKeydownCapture(handleKeyDown);
    return () => {
      unlistenKeydown();
    };
  }, [menuOpen, props]);
  // The unit menu takes its own layer above this one.
  useDismissibleSurface({ enabled: props.isOpen, onDismiss: props.close });
}

function PostponeUnitMenu({ unit, changeUnit, open, onOpenChange }: Pick<ReviewTopicDelayPanelProps, 'unit' | 'changeUnit'> & {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslation();
  const skipTriggerFocus = useRef(false);
  return (
    <AppDropdownMenu open={open} onOpenChange={onOpenChange}>
      <AppDropdownMenuTrigger asChild>
        <AppButton className="gap-1 pl-2 pr-0 text-xs text-foreground/65" size="sm" type="button" variant="ghost">
          {t(`desktop.reviewDelay.mode.${unit}`)}
          <ChevronDown aria-hidden="true" size={13} />
        </AppButton>
      </AppDropdownMenuTrigger>
      <AppDropdownMenuContent align="end" className="min-w-28"
        onCloseAutoFocus={event => {
          if (skipTriggerFocus.current) event.preventDefault();
          skipTriggerFocus.current = false;
        }}>
        {(['weeks', 'days'] as const).map(option => (
          <AppDropdownMenuCheckItem key={option} checked={unit === option} role="menuitemradio"
            onClick={event => { skipTriggerFocus.current = event.detail > 0; }}
            onSelect={() => {
              if (option === unit) return;
              if (option === 'days') skipTriggerFocus.current = true;
              changeUnit(option);
            }}>
            {t(`desktop.reviewDelay.mode.${option}`)}
          </AppDropdownMenuCheckItem>
        ))}
      </AppDropdownMenuContent>
    </AppDropdownMenu>
  );
}

export function ReviewTopicDelayPanel(props: ReviewTopicDelayPanelProps) {
  const t = useTranslation();
  const [menuOpen, setMenuOpen] = useState(false);
  useReviewTopicDelayPanelKeys(props, menuOpen);
  if (!props.isOpen) return null;
  return (
    <div className="fixed inset-0 z-modal flex items-center justify-center px-4" role="presentation">
      <section
        aria-label={t('desktop.reviewDelay.dialog')}
        className={appFloatingSurfaceClassName('popover', 'grid w-full max-w-md gap-4 px-5 py-4 text-foreground/72')}
        role="dialog"
      >
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-foreground/50">
            <span className="size-2 rounded-full bg-foreground/32" aria-hidden="true" />
            {t('desktop.reviewDelay.title')}
          </div>
          <PostponeUnitMenu unit={props.unit} changeUnit={props.changeUnit} open={menuOpen} onOpenChange={setMenuOpen} />
        </div>

        <ReviewTopicPostponeForm key={props.unit} {...props} />
        {props.saveFailed ? <p className="text-sm text-destructive" role="alert">{t('companion.selection.saveError')}</p> : null}
      </section>
    </div>
  );
}
