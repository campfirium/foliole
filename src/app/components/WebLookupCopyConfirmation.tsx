import { CheckCircle2 } from 'lucide-react';
import { useState, type MouseEvent, type PointerEvent } from 'react';

import { useTranslation } from '../../shared/localization/LocalizationProvider';
import { dismissWebLookupCopyPrompt } from '../../shared/platform/runtime/webLookupCopyPrompt';
import { AppButton } from '../../shared/ui';

function keepEventInMenu(event: MouseEvent<HTMLElement> | PointerEvent<HTMLElement>) {
  event.preventDefault();
  event.stopPropagation();
}

const menuEventGuards = { onMouseDown: keepEventInMenu, onPointerDown: keepEventInMenu };

// The checkbox must keep its own default behavior, so only the propagation is stopped.
function stopInMenu(event: MouseEvent<HTMLElement> | PointerEvent<HTMLElement>) {
  event.stopPropagation();
}

export function WebLookupCopyConfirmation(props: {
  message: string;
  onCancel: () => void;
  onContinue: () => void;
}) {
  const t = useTranslation();
  const [dontShowAgain, setDontShowAgain] = useState(false);
  return (
    <div className="w-80 p-3">
      <div
        aria-live="polite"
        className="flex items-start gap-2 text-sm leading-6 text-foreground/78"
        role="status"
      >
        <CheckCircle2 aria-hidden="true" className="mt-1 size-4 shrink-0 text-success" strokeWidth={1.8} />
        <span>{props.message}</span>
      </div>
      <div className="mt-3 flex items-center justify-end gap-2">
        <label className="mr-auto flex items-center gap-1.5 text-ui-xs text-foreground/62" onMouseDown={stopInMenu} onPointerDown={stopInMenu}>
          <input checked={dontShowAgain} onChange={(event) => setDontShowAgain(event.target.checked)}
            type="checkbox" />
          {t('desktop.webLookup.dontShowAgain')}
        </label>
        <AppButton onClick={props.onCancel} size="sm" variant="ghost" {...menuEventGuards}>
          {t('desktop.webLookup.cancel')}
        </AppButton>
        <AppButton
          className="min-w-24"
          onClick={() => {
            if (dontShowAgain) dismissWebLookupCopyPrompt();
            props.onContinue();
          }}
          size="sm"
          variant="default"
          {...menuEventGuards}
        >
          {t('desktop.webLookup.continue')}
        </AppButton>
      </div>
    </div>
  );
}
