import { useState } from 'react';

import { clampReadingMargin, READING_MARGIN_MAX, READING_MARGIN_MIN, standardReadingSideMargin } from './companionReadingMargins';
import { CompanionReadingNumberControl } from './CompanionReadingNumberControl';
import type { CompanionReadingTypographySettings } from './companionReadingTypographySettings';

import { useTranslation } from '@/shared/localization/LocalizationProvider';

function MarginControl(props: { label: string; value: number; onChange(value: number): void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft !== null && /^\d+$/.test(draft)) {
      const next = clampReadingMargin(Number(draft));
      if (next !== props.value) props.onChange(next);
    }
    setDraft(null);
  };
  return <CompanionReadingNumberControl label={props.label} value={props.value} onChange={props.onChange}
    min={READING_MARGIN_MIN} max={READING_MARGIN_MAX} step={1}
    valueControl={<span className="flex items-center text-sm tabular-nums text-companion-text-secondary">
      <input aria-label={props.label} inputMode="numeric" value={draft ?? String(props.value)}
        className="min-h-11 w-12 border-b border-transparent bg-transparent text-right outline-none focus:border-companion-accent"
        onBlur={commit} onChange={event => setDraft(event.currentTarget.value.trim())}
        onFocus={event => event.currentTarget.select()}
        onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); }} />px
    </span>} />;
}

export function CompanionReadingMarginControls(props: {
  onChange(settings: CompanionReadingTypographySettings): void;
  settings: CompanionReadingTypographySettings;
}) {
  const t = useTranslation();
  const { settings, onChange } = props;
  return <>
    <MarginControl label={t('companion.reading.font.sideMargin')} value={settings.sideMargin ?? standardReadingSideMargin()}
      onChange={sideMargin => onChange({ ...settings, sideMargin })} />
    <MarginControl label={t('companion.reading.font.topMargin')} value={settings.topMargin}
      onChange={topMargin => onChange({ ...settings, topMargin })} />
    <MarginControl label={t('companion.reading.font.bottomMargin')} value={settings.bottomMargin}
      onChange={bottomMargin => onChange({ ...settings, bottomMargin })} />
  </>;
}
