import type { SyntheticEvent } from 'react';

import { useTranslation } from '../../../shared/localization/LocalizationProvider';
import { AppButton } from '../../../shared/ui';

import type { useMarkdownTablePreviewHighlight } from './useMarkdownTablePreviewHighlight';

// Pressing the button must not collapse the selection it is about to act on.
const keepSelection = (event: SyntheticEvent) => event.preventDefault();

export function MarkdownTablePreviewHighlightAction({ className, highlight }: {
  className?: string;
  highlight: ReturnType<typeof useMarkdownTablePreviewHighlight>;
}) {
  const t = useTranslation();
  if (!highlight.action) return null;
  return (
    <div className={`flex select-none items-center justify-center gap-3 ${className ?? ''}`}>
      {highlight.failed ? <span className="text-ui-sm text-foreground" role="alert">
        {t(highlight.failed === 'create' ? 'companion.selection.createError' : 'companion.selection.saveError')}
      </span> : null}
      <AppButton disabled={highlight.busy} onClick={() => void highlight.run()} onMouseDown={keepSelection} onPointerDown={keepSelection}>
        {t(highlight.action.kind === 'create' ? 'companion.selection.highlight' : 'companion.selection.closeHighlight')}
      </AppButton>
    </div>
  );
}
